import type { SupabaseClient } from '@supabase/supabase-js';
import type { ExportRecord } from '../core/storage';
import type { ProjectRow, RemoteAssetMeta, RemoteProject, RemoteProjectMeta, SyncRemote } from './engine';
import type { LibraryRemote, RemoteCollection, RemoteCollectionMeta, RemoteMember, RemoteTutorialProgress } from './library';

/**
 * The real cloud for the sync engine: Supabase Postgres tables `projects` / `assets` and the private Storage bucket
 * `assets` (see supabase/migrations/20261130090000_cloud_sync.sql). Row Level Security limits every query to the
 * signed-in user, so no owner filter is needed for safety (it is still set on inserts, as the policies require).
 * Collections, export history and Academy progress use the tables of 20261201090000_library_sync.sql.
 */

const META = 'id, version, updated_at, deleted_at';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIME: Record<RemoteAssetMeta['format'], string> = { png: 'image/png', jpeg: 'image/jpeg', webp: 'image/webp' };
const EXT: Record<RemoteAssetMeta['format'], string> = { png: 'png', jpeg: 'jpg', webp: 'webp' };

interface MetaRow {
  id: string;
  version: number;
  updated_at: string;
  deleted_at: string | null;
}

interface PgError {
  message: string;
  code?: string;
}

/** Supabase returns plain objects as errors; turn them into Errors so messages and codes survive. */
function fail(error: PgError | Error | { message?: string; statusCode?: string }): never {
  const code = 'code' in error && error.code ? ` (${error.code})` : '';
  throw new Error(`${error.message ?? 'Cloud request failed'}${code}`);
}

function toMeta(r: MetaRow): RemoteProjectMeta {
  return { id: r.id, version: r.version, updatedAt: r.updated_at, deletedAt: r.deleted_at };
}

export function assetPath(ownerId: string, meta: Pick<RemoteAssetMeta, 'id' | 'projectId' | 'format'>): string {
  return `${ownerId}/${meta.projectId}/${meta.id}.${EXT[meta.format]}`;
}

async function sha256(blob: Blob): Promise<string | null> {
  try {
    const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch {
    return null; // Not essential: only used to spot corrupted files later.
  }
}

/** The cloud `projects` columns written on insert/update (exported for tests). */
export function rowFields(row: ProjectRow) {
  return {
    name: row.name,
    description: row.description,
    project_type: row.projectType,
    clothing_type: row.clothingType,
    schema_version: row.schemaVersion,
    document: row.document,
    thumbnail_asset_id: row.thumbnailAssetId && UUID.test(row.thumbnailAssetId) ? row.thumbnailAssetId : null,
  };
}

/** Postgres returns times as "2026-11-30 10:00:00.123+00"; the app compares ISO strings, so normalise them. */
function iso(t: string): string;
function iso(t: string | null): string | null;
function iso(t: string | null): string | null {
  return t === null ? null : new Date(t).toISOString();
}

interface CollectionRowDb {
  id: string;
  version: number;
  updated_at: string;
  deleted_at: string | null;
}

function toCollectionMeta(r: CollectionRowDb): RemoteCollectionMeta {
  return { id: r.id, version: r.version, updatedAt: iso(r.updated_at), deletedAt: iso(r.deleted_at) };
}

interface ExportRowDb {
  id: string;
  project_id: string;
  export_type: ExportRecord['exportType'];
  format: ExportRecord['format'];
  file_name: string;
  width: number | null;
  height: number | null;
  size_bytes: number;
  validation: ExportRecord['validation'];
  created_at: string;
}

export function createLibraryRemote(client: SupabaseClient): LibraryRemote {
  return {
    async listCollections() {
      const { data, error } = await client.from('collections').select(META);
      if (error) fail(error);
      return (data as CollectionRowDb[]).map(toCollectionMeta);
    },

    async getCollection(id) {
      const { data, error } = await client
        .from('collections')
        .select(`${META}, name, name_updated_at, created_at, collection_projects (project_id, position, added_at, removed_at)`)
        .eq('id', id)
        .maybeSingle();
      if (error) fail(error);
      if (!data) return null;
      const row = data as CollectionRowDb & {
        name: string;
        name_updated_at: string;
        created_at: string;
        collection_projects: { project_id: string; position: number; added_at: string | null; removed_at: string | null }[] | null;
      };
      return {
        ...toCollectionMeta(row),
        name: row.name,
        nameUpdatedAt: iso(row.name_updated_at),
        createdAt: iso(row.created_at),
        members: (row.collection_projects ?? []).map((m) => ({ projectId: m.project_id, position: m.position, addedAt: iso(m.added_at), removedAt: iso(m.removed_at) })),
      } satisfies RemoteCollection;
    },

    async insertCollection(ownerId, c) {
      const { data, error } = await client
        .from('collections')
        .insert({ id: c.id, owner_id: ownerId, name: c.name, name_updated_at: c.nameUpdatedAt, created_at: c.createdAt, version: 1 })
        .select(META)
        .single();
      if (error) {
        if (error.code === '23505') return 'exists';
        fail(error);
      }
      return toCollectionMeta(data as CollectionRowDb);
    },

    async updateCollection(c, expectedVersion) {
      const { data, error } = await client
        .from('collections')
        .update({ name: c.name, name_updated_at: c.nameUpdatedAt, version: expectedVersion + 1, deleted_at: null })
        .eq('id', c.id)
        .eq('version', expectedVersion)
        .select(META);
      if (error) fail(error);
      const first = (data as CollectionRowDb[])[0];
      return first ? toCollectionMeta(first) : null;
    },

    async softDeleteCollection(id, expectedVersion, deletedAt) {
      const { data, error } = await client
        .from('collections')
        .update({ deleted_at: deletedAt, version: expectedVersion + 1 })
        .eq('id', id)
        .eq('version', expectedVersion)
        .select('id');
      if (error) fail(error);
      return (data as unknown[]).length > 0;
    },

    async upsertMembers(ownerId, collectionId, members: RemoteMember[]) {
      if (members.length === 0) return;
      const { error } = await client.from('collection_projects').upsert(
        members.map((m) => ({
          collection_id: collectionId,
          project_id: m.projectId,
          owner_id: ownerId,
          position: m.position,
          added_at: m.addedAt,
          removed_at: m.removedAt,
        })),
        { onConflict: 'collection_id,project_id' },
      );
      if (error) fail(error);
    },

    async listExports() {
      const { data, error } = await client
        .from('exports')
        .select('id, project_id, export_type, format, file_name, width, height, size_bytes, validation, created_at');
      if (error) fail(error);
      return (data as ExportRowDb[]).map((r) => ({
        id: r.id,
        projectId: r.project_id,
        exportType: r.export_type,
        format: r.format,
        fileName: r.file_name,
        width: r.width,
        height: r.height,
        size: r.size_bytes,
        validation: r.validation,
        createdAt: iso(r.created_at),
        synced: true,
      }));
    },

    async insertExports(ownerId, records) {
      if (records.length === 0) return;
      const { error } = await client.from('exports').upsert(
        records.map((r) => ({
          id: r.id,
          owner_id: ownerId,
          project_id: r.projectId,
          export_type: r.exportType,
          format: r.format,
          file_name: r.fileName.slice(0, 200),
          width: r.width,
          height: r.height,
          size_bytes: Math.max(0, Math.round(r.size)),
          validation: r.validation,
          created_at: r.createdAt,
        })),
        { onConflict: 'id', ignoreDuplicates: true },
      );
      if (error) fail(error);
    },

    async listAcademyProgress() {
      const { data, error } = await client.from('academy_progress').select('tutorial_id, step, completed, updated_at');
      if (error) fail(error);
      return (data as { tutorial_id: string; step: number; completed: boolean; updated_at: string }[]).map(
        (r): RemoteTutorialProgress => ({ tutorialId: r.tutorial_id, step: r.step, completed: r.completed, updatedAt: iso(r.updated_at) }),
      );
    },

    async upsertAcademyProgress(ownerId, rows) {
      if (rows.length === 0) return;
      const { error } = await client
        .from('academy_progress')
        .upsert(
          rows.map((r) => ({ owner_id: ownerId, tutorial_id: r.tutorialId, step: r.step, completed: r.completed })),
          { onConflict: 'owner_id,tutorial_id' },
        );
      if (error) fail(error);
    },

    async resetAcademyProgress(before) {
      const { error } = await client.from('academy_progress').delete().lte('updated_at', before);
      if (error) fail(error);
    },
  };
}

export function createSupabaseRemote(client: SupabaseClient): SyncRemote {
  return {
    library: createLibraryRemote(client),
    async listProjects() {
      const { data, error } = await client.from('projects').select(META);
      if (error) fail(error);
      return (data as MetaRow[]).map(toMeta);
    },

    async getProject(id) {
      const { data, error } = await client.from('projects').select(`${META}, document`).eq('id', id).maybeSingle();
      if (error) fail(error);
      if (!data) return null;
      const row = data as MetaRow & { document: unknown };
      return { ...toMeta(row), document: row.document } satisfies RemoteProject;
    },

    async insertProject(row) {
      const { data, error } = await client
        .from('projects')
        .insert({ id: row.id, owner_id: row.ownerId, version: 1, ...rowFields(row) })
        .select(META)
        .single();
      if (error) {
        if (error.code === '23505') return 'exists';
        fail(error);
      }
      return toMeta(data as MetaRow);
    },

    async updateProject(row, expectedVersion) {
      const { data, error } = await client
        .from('projects')
        .update({ ...rowFields(row), version: expectedVersion + 1, deleted_at: null })
        .eq('id', row.id)
        .eq('version', expectedVersion)
        .select(META);
      if (error) fail(error);
      const first = (data as MetaRow[])[0];
      return first ? toMeta(first) : null;
    },

    async softDeleteProject(id, expectedVersion) {
      const { data, error } = await client
        .from('projects')
        .update({ deleted_at: new Date().toISOString(), version: expectedVersion + 1 })
        .eq('id', id)
        .eq('version', expectedVersion)
        .select('id');
      if (error) fail(error);
      return (data as unknown[]).length > 0;
    },

    async listAssets(projectId) {
      const { data, error } = await client
        .from('assets')
        .select('id, project_id, format, width, height, size_bytes, asset_type')
        .eq('project_id', projectId);
      if (error) fail(error);
      return (data as { id: string; project_id: string; format: RemoteAssetMeta['format']; width: number; height: number; size_bytes: number; asset_type: RemoteAssetMeta['assetType'] }[]).map(
        (a) => ({ id: a.id, projectId: a.project_id, format: a.format, width: a.width, height: a.height, size: a.size_bytes, assetType: a.asset_type }),
      );
    },

    async uploadAsset(ownerId, meta, blob) {
      const path = assetPath(ownerId, meta);
      const upload = await client.storage.from('assets').upload(path, blob, { contentType: MIME[meta.format], upsert: false, cacheControl: '31536000' });
      // Assets never change once saved (a new drawing gets a new id), so "already exists" means an earlier
      // interrupted run got this far: carry on.
      if (upload.error && !/exists|duplicate|409/i.test(`${upload.error.message} ${(upload.error as { statusCode?: string }).statusCode ?? ''}`)) {
        fail(upload.error);
      }
      const { error } = await client.from('assets').upsert(
        {
          id: meta.id,
          owner_id: ownerId,
          project_id: meta.projectId,
          storage_path: path,
          format: meta.format,
          width: Math.max(1, Math.round(meta.width)),
          height: Math.max(1, Math.round(meta.height)),
          size_bytes: Math.max(1, blob.size),
          asset_type: meta.assetType,
          sha256: await sha256(blob),
        },
        { onConflict: 'id', ignoreDuplicates: true },
      );
      if (error) fail(error);
    },

    async downloadAsset(ownerId, meta) {
      const { data, error } = await client.storage.from('assets').download(assetPath(ownerId, meta));
      if (error) fail(error);
      return data as Blob;
    },
  };
}
