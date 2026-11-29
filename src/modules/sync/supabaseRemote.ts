import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProjectRow, RemoteAssetMeta, RemoteProject, RemoteProjectMeta, SyncRemote } from './engine';

/**
 * The real cloud for the sync engine: Supabase Postgres tables `projects` / `assets` and the private Storage bucket
 * `assets` (see supabase/migrations/20261130090000_cloud_sync.sql). Row Level Security limits every query to the
 * signed-in user, so no owner filter is needed for safety (it is still set on inserts, as the policies require).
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

function rowFields(row: ProjectRow) {
  return {
    name: row.name,
    description: row.description,
    clothing_type: row.clothingType,
    schema_version: row.schemaVersion,
    document: row.document,
    thumbnail_asset_id: row.thumbnailAssetId && UUID.test(row.thumbnailAssetId) ? row.thumbnailAssetId : null,
  };
}

export function createSupabaseRemote(client: SupabaseClient): SyncRemote {
  return {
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
