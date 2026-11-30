import { designHash } from '../core/publishing';
import type { ProjectDocument } from '../core/schema';
import { getAsset, getAvatarThumb, putAvatarThumb } from '../core/storage';

/**
 * Avatar pictures for cards: each design rendered on the 3D avatar, cached in IndexedDB (store `avatarThumbs`) and
 * re-rendered only when the design itself changes (key = design hash). Renders run one at a time so a low-end phone
 * never holds more than one WebGL context for this. Without WebGL nothing is rendered and callers show the flat
 * template thumbnail instead.
 *
 * This file stays tiny on purpose: Three.js and the 2D renderer are imported only when a picture must be drawn.
 */

export const AVATAR_THUMB_SIZE = 320;
/** Bump when the picture style changes so old cached pictures are redrawn. */
const STYLE_VERSION = 'v1';

export type AvatarRenderer = (doc: ProjectDocument) => Promise<Blob | null>;

export function avatarThumbKey(doc: ProjectDocument): string {
  return `${STYLE_VERSION}:${designHash(doc)}`;
}

async function renderDesignOnAvatar(doc: ProjectDocument): Promise<Blob | null> {
  const { hasWebGL, renderProjectFlat } = await import('./flatten');
  if (!hasWebGL()) return null;
  const design = await renderProjectFlat(doc);
  if (!design) return null;
  const { renderOutfitPictures } = await import('./thumbnail');
  const [blob] = await renderOutfitPictures({ [doc.clothingType]: design }, { size: AVATAR_THUMB_SIZE, views: ['hero'], background: null });
  return blob ?? null;
}

let queue: Promise<unknown> = Promise.resolve();
const inFlight = new Map<string, Promise<Blob | null>>();

/** Runs jobs strictly one after another; a failing job doesn't stop the queue. */
function enqueue<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

/**
 * Cached avatar picture of the design, rendering (and caching) it if missing or outdated.
 * Resolves to null when this browser can't render it (no WebGL) or rendering failed.
 */
export async function getAvatarThumbBlob(doc: ProjectDocument, render: AvatarRenderer = renderDesignOnAvatar): Promise<Blob | null> {
  // 3D accessories: the Accessory Studio saves its own picture (avatar wearing the accessory) as the thumbnail.
  if (doc.projectType === 'accessory') return doc.thumbnailAssetId ? ((await getAsset(doc.thumbnailAssetId).catch(() => null))?.blob ?? null) : null;
  const key = avatarThumbKey(doc);
  const cached = await getAvatarThumb(doc.id).catch(() => null);
  if (cached && cached.sourceKey === key) return cached.blob;
  const flightKey = `${doc.id}|${key}`;
  const pending = inFlight.get(flightKey);
  if (pending) return pending;
  const job = enqueue(async () => {
    const blob = await render(doc).catch(() => null);
    if (blob) await putAvatarThumb({ projectId: doc.id, sourceKey: key, blob, createdAt: new Date().toISOString() });
    return blob;
  }).finally(() => inFlight.delete(flightKey));
  inFlight.set(flightKey, job);
  return job;
}

/** Id under which the Home showcase outfit is cached (not a real project). */
export const SHOWCASE_ID = 'showcase';

/**
 * The Home hero picture when there are no designs yet: an original starter shirt + pants from our own template
 * library on the avatar. Cached like a design.
 */
export async function getShowcaseBlob(): Promise<Blob | null> {
  const key = `${STYLE_VERSION}:showcase-2`;
  const cached = await getAvatarThumb(SHOWCASE_ID).catch(() => null);
  if (cached && cached.sourceKey === key) return cached.blob;
  return enqueue(async () => {
    const { hasWebGL } = await import('./flatten');
    if (!hasWebGL()) return null;
    const [{ STARTER_TEMPLATES, instantiateTemplate }, { renderVectorDesign }, { renderOutfitPictures }] = await Promise.all([
      import('../templates/library'),
      import('../templates/preview'),
      import('./thumbnail'),
    ]);
    const shirtTpl = STARTER_TEMPLATES.find((t) => t.clothingType === 'shirt' && t.style === 'streetwear') ?? STARTER_TEMPLATES.find((t) => t.clothingType === 'shirt');
    const pantsTpl = STARTER_TEMPLATES.find((t) => t.clothingType === 'pants' && t.style === 'streetwear') ?? STARTER_TEMPLATES.find((t) => t.clothingType === 'pants');
    const shirt = shirtTpl ? renderVectorDesign(instantiateTemplate(shirtTpl)) : null;
    const pants = pantsTpl ? renderVectorDesign(instantiateTemplate(pantsTpl)) : null;
    if (!shirt && !pants) return null;
    const [blob] = await renderOutfitPictures(
      { ...(shirt ? { shirt } : {}), ...(pants ? { pants } : {}) },
      { size: 480, views: ['hero'], background: null },
    ).catch(() => [] as Blob[]);
    if (blob) await putAvatarThumb({ projectId: SHOWCASE_ID, sourceKey: key, blob, createdAt: new Date().toISOString() });
    return blob ?? null;
  });
}

/**
 * A template outfit set (shirt + its partner pants, in the shirt's colours) worn by the avatar, for Set cards.
 * Cached like a design; null without WebGL (cards then show the two flat previews side by side).
 */
export async function getSetBlob(setId: string): Promise<Blob | null> {
  const [{ getSet, setTemplates }, { TEMPLATE_LIBRARY_VERSION }] = await Promise.all([import('../templates/sets'), import('../templates/kit')]);
  const set = getSet(setId);
  const parts = set ? setTemplates(set) : undefined;
  if (!parts) return null;
  const key = `${STYLE_VERSION}:set:${parts.shirt.id}+${parts.pants.id}:v${TEMPLATE_LIBRARY_VERSION}.${parts.shirt.version ?? 1}.${parts.pants.version ?? 1}`;
  const cacheId = `set:${setId}`;
  const cached = await getAvatarThumb(cacheId).catch(() => null);
  if (cached && cached.sourceKey === key) return cached.blob;
  const flight = inFlight.get(`${cacheId}|${key}`);
  if (flight) return flight;
  const job = enqueue(async () => {
    const { hasWebGL } = await import('./flatten');
    if (!hasWebGL()) return null;
    const [{ instantiateTemplate }, { renderVectorDesign }, { renderOutfitPictures }] = await Promise.all([
      import('../templates/library'),
      import('../templates/preview'),
      import('./thumbnail'),
    ]);
    const shirt = renderVectorDesign(instantiateTemplate(parts.shirt));
    const pants = renderVectorDesign(instantiateTemplate(parts.pants, parts.shirt.palette));
    if (!shirt || !pants) return null;
    const [blob] = await renderOutfitPictures({ shirt, pants }, { size: AVATAR_THUMB_SIZE, views: ['hero'], background: null }).catch(() => [] as Blob[]);
    if (blob) await putAvatarThumb({ projectId: cacheId, sourceKey: key, blob, createdAt: new Date().toISOString() });
    return blob ?? null;
  }).finally(() => inFlight.delete(`${cacheId}|${key}`));
  inFlight.set(`${cacheId}|${key}`, job);
  return job;
}
