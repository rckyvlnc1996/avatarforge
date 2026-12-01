import type { ClothingType } from './clothing';
import { CLOTHING_TYPES } from './clothing';
import { reconcileAfterEdit, resetPublishing } from './publishing';
import { emitAppEvent } from './events';
import type { BodyDesign } from './body';
import { createAccessoryDocument, createBodyDocument, createProjectDocument, newId, type AccessoryAttachment, productForCopy, type ProjectDocument, type PublishStatus } from './schema';
import {
  deleteAssets,
  deleteProjectRecords,
  getProject,
  getSyncState,
  putSyncState,
  getVersion,
  listAssets,
  listProjects,
  listVersions,
  pruneVersions,
  putAsset,
  putProject,
  putVersion,
  type VersionReason,
  type VersionRecord,
} from './storage';

/** How many history snapshots to keep per project. */
export const MAX_VERSIONS = 30;

// ---------- change notifications (so lists refresh after any mutation) ----------

type Listener = () => void;
const listeners = new Set<Listener>();
export function onProjectsChanged(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
function notify() {
  listeners.forEach((l) => l());
}

/** Owner-facing name of what a project is ("3D Accessory", "Game character", "Classic Shirt", …). */
export function projectTypeLabel(doc: Pick<ProjectDocument, 'projectType' | 'clothingType'>): string {
  if (doc.projectType === 'accessory') return '3D Accessory';
  if (doc.projectType === 'body') return 'Game character';
  return CLOTHING_TYPES[doc.clothingType].label;
}

/** Classic clothing (T-shirt, Shirt, Pants): the only projects with a 2D template, PNG export and Roblox publishing. */
export function isClothingProject(doc: Pick<ProjectDocument, 'projectType'>): boolean {
  return doc.projectType === 'classic-clothing';
}

/** Route that edits a project: the accessory studio, the Body Morph Studio or the clothing editor. */
export function editPath(doc: Pick<ProjectDocument, 'id' | 'projectType'>): string {
  if (doc.projectType === 'accessory') return `/accessory/${doc.id}`;
  if (doc.projectType === 'body') return `/body/${doc.id}`;
  return `/edit/${doc.id}`;
}

// ---------- operations ----------

export function defaultProjectName(type: ClothingType, existing: ProjectDocument[]): string {
  const base = `My ${CLOTHING_TYPES[type].label.replace('Classic ', '')}`;
  const names = new Set(existing.map((p) => p.name));
  if (!names.has(base)) return base;
  for (let i = 2; ; i++) if (!names.has(`${base} ${i}`)) return `${base} ${i}`;
}

export async function snapshotVersion(doc: ProjectDocument, reason: VersionReason): Promise<VersionRecord> {
  const record: VersionRecord = { id: newId(), projectId: doc.id, createdAt: new Date().toISOString(), reason, document: doc };
  await putVersion(record);
  await pruneVersions(doc.id, MAX_VERSIONS);
  return record;
}

export async function createProject(type: ClothingType, name: string): Promise<ProjectDocument> {
  const doc = createProjectDocument(type, name);
  await putProject(doc);
  await snapshotVersion(doc, 'created');
  notify();
  emitAppEvent({ type: 'project-created', clothingType: doc.clothingType });
  return doc;
}

/**
 * New 3D accessory project. No 'project-created' event: that event carries a clothing type and drives the clothing
 * tutorials, which an accessory must not complete.
 */
export async function createAccessoryProject(name: string, attachment: AccessoryAttachment = 'HatAttachment'): Promise<ProjectDocument> {
  const doc = createAccessoryDocument(name, attachment);
  await putProject(doc);
  await snapshotVersion(doc, 'created');
  notify();
  return doc;
}

/** New game character project (Body Morph Studio). Like accessories, no clothing 'project-created' event. */
export async function createBodyProject(name: string, body?: BodyDesign): Promise<ProjectDocument> {
  const doc = createBodyDocument(name, body);
  await putProject(doc);
  await snapshotVersion(doc, 'created');
  notify();
  return doc;
}

/** Stores a brand-new document built elsewhere (e.g. from a starter template) and records its first version. */
export async function addNewProject(doc: ProjectDocument): Promise<ProjectDocument> {
  if (await getProject(doc.id)) throw new Error('A project with this ID already exists.');
  await putProject(doc);
  await snapshotVersion(doc, 'created');
  notify();
  emitAppEvent({ type: 'project-created', clothingType: doc.clothingType });
  return doc;
}

/** Persists a document, bumping its version number and update time. Returns the saved document. */
export async function saveProject(doc: ProjectDocument): Promise<ProjectDocument> {
  const saved: ProjectDocument = {
    ...reconcileAfterEdit(doc),
    version: doc.version + 1,
    updatedAt: new Date().toISOString(),
    sync: { local: 'saved', cloud: doc.sync.cloud === 'local-only' ? 'local-only' : 'pending' },
  };
  await putProject(saved);
  notify();
  return saved;
}

async function mustGet(id: string): Promise<ProjectDocument> {
  const doc = await getProject(id);
  if (!doc) throw new Error('That project no longer exists on this device.');
  return doc;
}

export async function updateProject(id: string, change: (doc: ProjectDocument) => ProjectDocument): Promise<ProjectDocument> {
  return saveProject(change(await mustGet(id)));
}

export function renameProject(id: string, name: string) {
  const clean = name.trim().slice(0, 80);
  if (!clean) return Promise.reject(new Error('Give your project a name.'));
  return updateProject(id, (d) => ({ ...d, name: clean }));
}

export function setFavorite(id: string, favorite: boolean) {
  return updateProject(id, (d) => ({ ...d, metadata: { ...d.metadata, favorite } }));
}

export function setArchived(id: string, archived: boolean) {
  return updateProject(id, (d) => ({ ...d, metadata: { ...d.metadata, archived } }));
}

/** Full copy with new IDs, including its images, so the copy can be edited independently. */
export async function duplicateProject(id: string): Promise<ProjectDocument> {
  const source = await mustGet(id);
  const copyId = newId();
  const now = new Date().toISOString();
  const assetIdMap = new Map<string, string>();
  for (const asset of await listAssets(id)) {
    const newAssetId = newId();
    assetIdMap.set(asset.id, newAssetId);
    await putAsset({ ...asset, id: newAssetId, projectId: copyId, createdAt: now });
  }
  const remap = (assetId: string) => assetIdMap.get(assetId) ?? assetId;
  const copy: ProjectDocument = resetPublishing({
    ...structuredClone(source),
    id: copyId,
    ownerId: source.ownerId,
    name: `${source.name} (copy)`.slice(0, 80),
    layers: source.layers.map((l) =>
      l.type === 'image' || l.type === 'paint' ? { ...l, id: newId(), assetId: remap(l.assetId) } : { ...l, id: newId() },
    ),
    thumbnailAssetId: source.thumbnailAssetId ? remap(source.thumbnailAssetId) : null,
    product: productForCopy(source.product, (assetId) => (assetIdMap.has(assetId) ? remap(assetId) : null)),
    metadata: { ...source.metadata, favorite: false, archived: false, publishStatus: 'draft' },
    createdAt: now,
    updatedAt: now,
    version: 1,
    sync: { local: 'saved', cloud: 'local-only' },
  });
  await putProject(copy);
  await snapshotVersion(copy, 'created');
  notify();
  return copy;
}

/**
 * Deletes a project from this device. If it was backed up to the cloud, its sync record stays behind as a
 * "tombstone" so the next sync deletes the cloud copy too (and not before checking nobody changed it meanwhile).
 */
export async function deleteProject(id: string): Promise<void> {
  const syncState = await getSyncState(id).catch(() => null);
  await deleteProjectRecords(id);
  if (syncState) await putSyncState({ ...syncState, deleted: true, conflict: null, error: null, failures: 0, nextRetryAt: null });
  notify();
}

/** Lets other modules (cloud sync) refresh lists after changing projects directly in storage. */
export function notifyProjectsChanged(): void {
  notify();
}

/**
 * Restores an earlier version. The current state is snapshotted first, so restoring is itself undoable.
 * The project keeps its id and its version counter keeps increasing (important for sync conflict detection).
 */
export async function restoreVersion(versionId: string): Promise<ProjectDocument> {
  const version = await getVersion(versionId);
  if (!version) throw new Error('That version is no longer available.');
  const current = await mustGet(version.projectId);
  await snapshotVersion(current, 'before-restore');
  const restored: ProjectDocument = {
    ...version.document,
    id: current.id,
    ownerId: current.ownerId,
    createdAt: current.createdAt,
    version: current.version,
    metadata: { ...version.document.metadata, favorite: current.metadata.favorite, archived: current.metadata.archived },
    sync: current.sync,
  };
  return saveProject(restored);
}

export { listProjects, getProject };

/** Asset ids a document needs (image and drawing layers, its thumbnail and saved product pictures). */
export function documentAssetIds(doc: ProjectDocument): Set<string> {
  const ids = new Set<string>();
  for (const l of doc.layers) if (l.type === 'image' || l.type === 'paint') ids.add(l.assetId);
  if (doc.thumbnailAssetId) ids.add(doc.thumbnailAssetId);
  doc.product.pictureAssetIds.forEach((id) => ids.add(id));
  return ids;
}

/**
 * Drawings are saved as a new immutable asset after every stroke (that's what makes undo cheap), so old ones pile up.
 * This deletes a project's assets that neither the saved project, any history version, nor `keep` refers to.
 * Run it when the editor opens, before any new strokes exist. Returns how many were removed.
 */
export async function pruneUnusedAssets(projectId: string, keep: Iterable<string> = []): Promise<number> {
  const used = new Set(keep);
  const current = await getProject(projectId);
  if (current) documentAssetIds(current).forEach((id) => used.add(id));
  for (const v of await listVersions(projectId)) documentAssetIds(v.document).forEach((id) => used.add(id));
  const unused = (await listAssets(projectId)).filter((a) => !used.has(a.id)).map((a) => a.id);
  await deleteAssets(unused);
  return unused.length;
}

// ---------- search & filter (pure) ----------

export type ProjectFilter = 'all' | 'favorites' | 'archived' | 'accessory' | 'body' | ClothingType;

export function filterProjects(projects: ProjectDocument[], query: string, filter: ProjectFilter, status: PublishStatus | 'any' = 'any'): ProjectDocument[] {
  const q = query.trim().toLowerCase();
  return projects.filter((p) => {
    if (status !== 'any' && p.metadata.publishStatus !== status) return false;
    if (filter === 'archived') {
      if (!p.metadata.archived) return false;
    } else {
      if (p.metadata.archived) return false;
      if (filter === 'favorites' && !p.metadata.favorite) return false;
      if (filter === 'accessory' && p.projectType !== 'accessory') return false;
      if (filter === 'body' && p.projectType !== 'body') return false;
      if ((filter === 'tshirt' || filter === 'shirt' || filter === 'pants') && (p.projectType !== 'classic-clothing' || p.clothingType !== filter)) return false;
    }
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.metadata.tags.some((t) => t.toLowerCase().includes(q)) ||
      projectTypeLabel(p).toLowerCase().includes(q)
    );
  });
}
