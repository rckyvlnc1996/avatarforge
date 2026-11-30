import { applyPalette, type Palette } from './palette';
import { createProject, duplicateProject, getProject, listProjects, updateProject } from './projects';
import { newId, type ProjectDocument } from './schema';
export { productForCopy } from './schema';
import {
  deleteAssets,
  deleteCollectionRecord,
  getCollection,
  listCollections,
  putAsset,
  putCollection,
  type CollectionRecord,
} from './storage';
import { emitAppEvent } from './events';

/**
 * Product preparation (spec Module 8): listing category, colour variations, matching outfit sets, saved product
 * pictures and collections. Name/description come from `publishing.listing` (one source of truth).
 */

export const PRODUCT_CATEGORIES = [
  { id: 'streetwear', label: 'Streetwear' },
  { id: 'casual', label: 'Casual' },
  { id: 'cute', label: 'Cute' },
  { id: 'sportswear', label: 'Sportswear' },
  { id: 'fantasy', label: 'Fantasy' },
  { id: 'futuristic', label: 'Futuristic' },
  { id: 'formal', label: 'Formal / luxury-inspired' },
  { id: 'anime', label: 'Anime-inspired' },
  { id: 'y2k', label: 'Y2K' },
  { id: 'minimalist', label: 'Minimalist' },
  { id: 'illusion', label: 'Illusion' },
  { id: 'seasonal', label: 'Seasonal / holiday' },
  { id: 'other', label: 'Other' },
] as const;
export type ProductCategory = (typeof PRODUCT_CATEGORIES)[number]['id'];

export function categoryLabel(id: string | null): string {
  return PRODUCT_CATEGORIES.find((c) => c.id === id)?.label ?? 'Not chosen';
}

// ---------- outfit sets & variants (pure) ----------

/** Other projects in the same outfit set, in a stable order. */
export function outfitMembers(doc: ProjectDocument, all: ProjectDocument[]): ProjectDocument[] {
  if (!doc.product.outfitId) return [];
  return all.filter((p) => p.id !== doc.id && p.product.outfitId === doc.product.outfitId).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Projects made as colour variations of this one. */
export function variantsOf(doc: ProjectDocument, all: ProjectDocument[]): ProjectDocument[] {
  return all.filter((p) => p.product.variantOf === doc.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/** Copy of a document recoloured through its colour roles; layers without roles stay exactly as they were. */
export function recolouredDocument(doc: ProjectDocument, palette: Partial<Palette>): ProjectDocument {
  return { ...doc, layers: applyPalette(doc.layers, palette) };
}

// ---------- operations ----------

export async function setProductCategory(id: string, category: string | null): Promise<ProjectDocument> {
  return updateProject(id, (d) => ({ ...d, product: { ...d.product, category } }));
}

/**
 * A colour variation: an independent copy (own images, new ids) recoloured by colour role, linked to the original.
 * Only layers that declare colour roles change. Throws when the design has no colour roles to change.
 */
export async function createVariant(sourceId: string, palette: Partial<Palette>, label: string): Promise<ProjectDocument> {
  const source = await getProject(sourceId);
  if (!source) throw new Error('That project no longer exists on this device.');
  if (!source.layers.some((l) => l.colorRoles)) {
    throw new Error('This design has no colour groups to change. Variations work with designs made from a template or Guided mode.');
  }
  const copy = await duplicateProject(sourceId);
  const variant = await updateProject(copy.id, (d) => ({
    ...recolouredDocument(d, palette),
    name: `${source.name} – ${label}`.slice(0, 80),
    product: { ...d.product, variantOf: source.id, variantName: label.slice(0, 60), outfitId: null },
  }));
  emitAppEvent({ type: 'variant-created' });
  return variant;
}

/** Links two projects as one outfit set (joining an existing set when either is already in one). */
export async function linkOutfit(aId: string, bId: string): Promise<string> {
  const [a, b] = await Promise.all([getProject(aId), getProject(bId)]);
  if (!a || !b) throw new Error('That project no longer exists on this device.');
  const outfitId = a.product.outfitId ?? b.product.outfitId ?? newId();
  for (const doc of [a, b]) {
    if (doc.product.outfitId !== outfitId) await updateProject(doc.id, (d) => ({ ...d, product: { ...d.product, outfitId } }));
  }
  return outfitId;
}

export async function unlinkOutfit(id: string): Promise<void> {
  const doc = await getProject(id);
  if (!doc?.product.outfitId) return;
  const others = (await listProjects()).filter((p) => p.id !== id && p.product.outfitId === doc.product.outfitId);
  await updateProject(id, (d) => ({ ...d, product: { ...d.product, outfitId: null } }));
  // A set of one isn't a set.
  if (others.length === 1) await updateProject(others[0]!.id, (d) => ({ ...d, product: { ...d.product, outfitId: null } }));
}

export const MAX_PRODUCT_PICTURES = 4;

/**
 * Stores product picture images (front first) without touching the project document, and returns their asset ids.
 * Use with an open editing session: put the ids into the document through the session, save it, then call
 * discardUnusedPictures() for the ids it replaced.
 */
export async function storeProductPictures(project: Pick<ProjectDocument, 'id' | 'ownerId'>, pictures: { blob: Blob; size: number }[]): Promise<string[]> {
  const now = new Date().toISOString();
  const ids: string[] = [];
  for (const p of pictures.slice(0, MAX_PRODUCT_PICTURES)) {
    const assetId = newId();
    await putAsset({ id: assetId, projectId: project.id, ownerId: project.ownerId, blob: p.blob, format: 'png', width: p.size, height: p.size, size: p.blob.size, assetType: 'product', createdAt: now });
    ids.push(assetId);
  }
  return ids;
}

/** Deletes picture assets that the stored project no longer references (never one it still uses). */
export async function discardUnusedPictures(projectId: string, assetIds: string[]): Promise<void> {
  const stored = await getProject(projectId);
  const keep = new Set(stored?.product.pictureAssetIds ?? []);
  const unused = assetIds.filter((a) => !keep.has(a));
  if (unused.length) await deleteAssets(unused);
}

/** Replaces the project's saved product pictures (front first). Old picture assets are deleted. */
export async function saveProductPictures(id: string, pictures: { blob: Blob; size: number }[]): Promise<ProjectDocument> {
  const doc = await getProject(id);
  if (!doc) throw new Error('That project no longer exists on this device.');
  const ids = await storeProductPictures(doc, pictures);
  let old: string[] = [];
  const saved = await updateProject(id, (d) => {
    old = d.product.pictureAssetIds;
    return { ...d, product: { ...d.product, pictureAssetIds: ids } };
  });
  await discardUnusedPictures(id, old);
  return saved;
}

// ---------- collections ----------

type CollectionListener = () => void;
const collectionListeners = new Set<CollectionListener>();
export function onCollectionsChanged(listener: CollectionListener): () => void {
  collectionListeners.add(listener);
  return () => collectionListeners.delete(listener);
}
export function notifyCollections(): void {
  collectionListeners.forEach((l) => l());
}

export const MAX_COLLECTION_NAME = 60;

function cleanName(name: string): string {
  const clean = name.trim().slice(0, MAX_COLLECTION_NAME);
  if (!clean) throw new Error('Give the collection a name.');
  return clean;
}

export { listCollections, getCollection };

export async function createCollection(name: string, projectIds: string[] = []): Promise<CollectionRecord> {
  const now = new Date().toISOString();
  const record: CollectionRecord = { id: newId(), name: cleanName(name), projectIds: [...new Set(projectIds)], createdAt: now, updatedAt: now };
  await putCollection(record);
  notifyCollections();
  return record;
}

async function mustGetCollection(id: string): Promise<CollectionRecord> {
  const c = await getCollection(id);
  if (!c) throw new Error('That collection no longer exists.');
  return c;
}

async function changeCollection(id: string, change: (c: CollectionRecord) => CollectionRecord): Promise<CollectionRecord> {
  const next = { ...change(await mustGetCollection(id)), updatedAt: new Date().toISOString() };
  await putCollection(next);
  notifyCollections();
  return next;
}

export function renameCollection(id: string, name: string): Promise<CollectionRecord> {
  const clean = cleanName(name);
  return changeCollection(id, (c) => ({ ...c, name: clean }));
}

export function addToCollection(id: string, projectId: string): Promise<CollectionRecord> {
  return changeCollection(id, (c) => (c.projectIds.includes(projectId) ? c : { ...c, projectIds: [...c.projectIds, projectId] }));
}

export function removeFromCollection(id: string, projectId: string): Promise<CollectionRecord> {
  return changeCollection(id, (c) => ({ ...c, projectIds: c.projectIds.filter((p) => p !== projectId) }));
}

/** Deletes only the collection; its projects stay. */
export async function deleteCollection(id: string): Promise<void> {
  await deleteCollectionRecord(id);
  notifyCollections();
}

/** Collections that contain the project. */
export function collectionsWith(projectId: string, all: CollectionRecord[]): CollectionRecord[] {
  return all.filter((c) => c.projectIds.includes(projectId));
}

/** Display name of one half of an outfit set ("Night Out" → "Night Out shirt"). */
export const setPartName = (name: string, part: 'shirt' | 'pants') => `${name.trim() || 'My outfit'} ${part}`.slice(0, 80);

/**
 * A new, empty outfit set from scratch: a Classic Shirt and Classic Pants project, linked as one outfit.
 * Returns both; the caller usually opens the shirt.
 */
export async function createBlankSet(name: string): Promise<{ shirt: ProjectDocument; pants: ProjectDocument }> {
  const shirt = await createProject('shirt', setPartName(name, 'shirt'));
  const pants = await createProject('pants', setPartName(name, 'pants'));
  const outfitId = await linkOutfit(shirt.id, pants.id);
  return { shirt: { ...shirt, product: { ...shirt.product, outfitId } }, pants: { ...pants, product: { ...pants.product, outfitId } } };
}
