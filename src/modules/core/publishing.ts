import { emptyPublishing, migrateProject, type ProjectDocument, type PublishEvent, type PublishStatus, type PublishingInfo } from './schema';

/**
 * Publishing workflow logic (spec Module 10). Pure functions, no storage.
 *
 * Honesty rule: AvatarForge never uploads anything to Roblox, so it only ever changes a status by itself when it truly
 * knows (a verified export happened, or the design changed after that export). Every Roblox-side status (Submitted,
 * Moderation pending, Approved, Rejected, Published) is set by the user and recorded as such.
 */

export interface StatusInfo {
  label: string;
  /** Short explanation shown next to the status. */
  hint: string;
  /** Stage on Roblox's side: only the user can know about it. */
  robloxSide: boolean;
}

export const STATUS_INFO: Record<PublishStatus, StatusInfo> = {
  draft: { label: 'Draft', hint: 'Just started.', robloxSide: false },
  editing: { label: 'Editing', hint: 'The design is being worked on.', robloxSide: false },
  'ready-for-export': { label: 'Ready for export', hint: 'You’re happy with the design.', robloxSide: false },
  exported: { label: 'Exported', hint: 'A checked PNG file was made.', robloxSide: false },
  'ready-for-submission': { label: 'Ready for submission', hint: 'File, name and description are prepared.', robloxSide: false },
  submitted: { label: 'Submitted', hint: 'You uploaded it on Roblox.', robloxSide: true },
  'moderation-pending': { label: 'Moderation pending', hint: 'Roblox is reviewing it.', robloxSide: true },
  approved: { label: 'Approved', hint: 'Roblox approved it.', robloxSide: true },
  rejected: { label: 'Rejected', hint: 'Roblox rejected it.', robloxSide: true },
  published: { label: 'Published', hint: 'It’s on sale or public on Roblox.', robloxSide: true },
};

/** Statuses a verified export moves forward to "Exported". Later stages are left alone. */
export const BEFORE_EXPORT: readonly PublishStatus[] = ['draft', 'editing', 'ready-for-export'];
/** Statuses that go back to "Editing" when the design changes after export (nothing was submitted yet). */
const REVERT_ON_CHANGE: readonly PublishStatus[] = ['ready-for-export', 'exported', 'ready-for-submission'];

export const MAX_HISTORY = 100;
export const MAX_NOTE = 300;

export function defaultPublishing(): PublishingInfo {
  return emptyPublishing();
}

/** 32-bit FNV-1a, hex. Only used to notice changes, not for security. */
export function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** JSON with sorted keys; undefined and null object fields are left out, so "absent" and "null" match. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? 'null' : stableStringify(v))).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.keys(value as Record<string, unknown>)
      .sort()
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined && (value as Record<string, unknown>)[k] !== null)
      .map((k) => `${JSON.stringify(k)}:${stableStringify((value as Record<string, unknown>)[k])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * Fingerprint of everything that ends up in the exported image: clothing type, canvas and layers.
 * Name, description, favourites and publishing data are excluded. Drawing assets are immutable (a changed drawing
 * gets a new asset id), so layer JSON is enough to notice pixel changes. The design is normalised first (same
 * defaults as loading from storage) and keys are sorted, so saving and reopening never looks like a change.
 */
export function designHash(doc: ProjectDocument): string {
  let design: Pick<ProjectDocument, 'clothingType' | 'canvas' | 'layers'> & { accessory?: ProjectDocument['accessory']; body?: ProjectDocument['body'] } = doc;
  try {
    design = migrateProject(doc);
  } catch {
    // Unloadable document: fall back to hashing it as it is.
  }
  // Accessories add their 3D design; clothing hashes stay exactly as before (no accessory entry).
  const parts: unknown[] = [design.clothingType, design.canvas, design.layers];
  if (design.accessory) parts.push(design.accessory);
  // Game characters likewise add their body design.
  if (design.body) parts.push(design.body);
  return fnv1a(stableStringify(parts));
}

export function changedSinceExport(doc: ProjectDocument): boolean {
  const h = doc.publishing.exportedDesignHash;
  return h !== null && h !== designHash(doc);
}

function withStatus(doc: ProjectDocument, event: PublishEvent): ProjectDocument {
  const history = [...doc.publishing.history, event].slice(-MAX_HISTORY);
  return {
    ...doc,
    metadata: { ...doc.metadata, publishStatus: event.status },
    publishing: { ...doc.publishing, history },
  };
}

/** A status change made by the user (always allowed; the user is the only one who knows Roblox-side stages). */
export function setStatusByUser(doc: ProjectDocument, status: PublishStatus, note = '', now = new Date()): ProjectDocument {
  const clean = note.trim().slice(0, MAX_NOTE);
  if (status === doc.metadata.publishStatus && !clean) return doc;
  return withStatus(doc, { status, at: now.toISOString(), source: 'user', ...(clean ? { note: clean } : {}) });
}

/** Called after a verified PNG export: remembers what was exported and moves early statuses to "Exported". */
export function markExported(doc: ProjectDocument, now = new Date()): ProjectDocument {
  const at = now.toISOString();
  const next: ProjectDocument = { ...doc, publishing: { ...doc.publishing, exportedDesignHash: designHash(doc), exportedAt: at } };
  if (!BEFORE_EXPORT.includes(doc.metadata.publishStatus)) return next;
  return withStatus(next, { status: 'exported', at, source: 'app', note: 'A checked PNG file was made.' });
}

/**
 * Called after every edit. If the design changed after its export and nothing has been submitted yet, the status
 * goes back to "Editing" (the exported file is out of date). Idempotent.
 */
export function reconcileAfterEdit(doc: ProjectDocument, now = new Date()): ProjectDocument {
  if (!REVERT_ON_CHANGE.includes(doc.metadata.publishStatus) || !changedSinceExport(doc)) return doc;
  return withStatus(doc, { status: 'editing', at: now.toISOString(), source: 'app', note: 'The design changed after it was exported.' });
}

/**
 * Clean publishing state for a copy (duplicate, restored backup): it's a new item as far as Roblox is concerned.
 * The prepared name/description text is kept as a starting point.
 */
export function resetPublishing(doc: ProjectDocument): ProjectDocument {
  return { ...doc, metadata: { ...doc.metadata, publishStatus: 'draft' }, publishing: { ...defaultPublishing(), listing: { ...doc.publishing.listing } } };
}

// ---------- submission checklist ----------

export interface ChecklistItem {
  id: string;
  label: string;
  detail: string;
  optional?: boolean;
}

export const CHECKLIST: readonly ChecklistItem[] = [
  { id: 'export', label: 'Export a checked PNG', detail: 'Use Export to make the file and save it to your phone.' },
  { id: 'listing', label: 'Prepare a name and description', detail: 'Fill them in below so you can copy them into Roblox.' },
  { id: 'studio', label: 'Test it in Roblox Studio', detail: 'Optional. Studio needs a computer; testing there is free.', optional: true },
  { id: 'requirements', label: 'Check you meet Roblox’s creator requirements', detail: 'Roblox decides who can upload (for example ID verification or a linked parent account).' },
  { id: 'dashboard', label: 'Open Creator Dashboard → Avatar Items → Classics', detail: 'Use the button below. Sign in on Roblox’s own site.' },
  { id: 'asset-type', label: 'Choose the right asset type', detail: 'T-Shirt, Shirt or Pants: the same type as this design.' },
  { id: 'upload', label: 'Pick your PNG in the upload box', detail: 'Choose the file you saved from your Downloads or Files.' },
  { id: 'fee', label: 'Pay Roblox’s upload fee', detail: 'Paid to Roblox in Robux. Check the current amount on Roblox’s site.' },
  { id: 'submit', label: 'Submit, then wait for moderation', detail: 'Roblox reviews every item. Update the status here when you hear back.' },
];

export function checklistProgress(doc: ProjectDocument): { done: number; total: number } {
  const required = CHECKLIST.filter((i) => !i.optional);
  return { done: required.filter((i) => doc.publishing.checklist[i.id] === true).length, total: required.length };
}

export function setChecklistItem(doc: ProjectDocument, id: string, done: boolean): ProjectDocument {
  if (!CHECKLIST.some((i) => i.id === id)) return doc;
  return { ...doc, publishing: { ...doc.publishing, checklist: { ...doc.publishing.checklist, [id]: done } } };
}

// ---------- listing (name / description) ----------

/**
 * Length guides. Roblox's classic-clothing and Marketplace policy pages (checked 2026-11-29) don't publish name or
 * description limits, so these are AvatarForge suggestions, labelled as such in the UI.
 */
export const LISTING_LIMITS = { name: 50, description: 1000, priceNote: 200 } as const;

export type ListingField = keyof typeof LISTING_LIMITS;

export interface ListingIssue {
  field: ListingField;
  level: 'warn' | 'fail';
  message: string;
}

/**
 * A tiny local check for things that commonly get items rejected or that put young users at risk. It is not
 * moderation: Roblox's moderators decide. Kept deliberately small and mild.
 */
const RISKY: { pattern: RegExp; message: string }[] = [
  { pattern: /free\s*robux|robux\s*(generator|hack)/i, message: 'Mentions free Robux or generators, which Roblox treats as scams.' },
  { pattern: /https?:\/\/|www\.|\.(com|net|gg|io)\b/i, message: 'Contains a link. Links to other sites are usually not allowed.' },
  { pattern: /discord|snapchat|instagram|tiktok|whatsapp|telegram/i, message: 'Mentions another app. Asking people to contact you off Roblox isn’t allowed.' },
  { pattern: /[\w.+-]+@[\w-]+\.\w+/, message: 'Contains an email address. Don’t share contact details.' },
  { pattern: /(\d[\s-]?){8,}/, message: 'Looks like a phone number. Don’t share contact details.' },
  { pattern: /password|\bpin\b|cookie/i, message: 'Mentions passwords or cookies. Never ask for or share these.' },
  { pattern: /\b(damn|hell|crap|sh[i1]t|f+u+c+k+|b[i1]tch|ass(hole)?)\b/i, message: 'Contains a swear word.' },
];

export function checkListingText(field: ListingField, value: string): ListingIssue[] {
  const issues: ListingIssue[] = [];
  const limit = LISTING_LIMITS[field];
  if (value.length > limit) issues.push({ field, level: 'warn', message: `Longer than ${limit} characters (AvatarForge suggestion).` });
  for (const r of RISKY) if (r.pattern.test(value)) issues.push({ field, level: 'warn', message: r.message });
  return issues;
}

export function validateListing(listing: PublishingInfo['listing']): ListingIssue[] {
  const issues: ListingIssue[] = [];
  if (!listing.name.trim()) issues.push({ field: 'name', level: 'fail', message: 'Add a name. Roblox asks for one when you upload.' });
  issues.push(...checkListingText('name', listing.name));
  issues.push(...checkListingText('description', listing.description));
  return issues;
}

export function listingReady(listing: PublishingInfo['listing']): boolean {
  return !validateListing(listing).some((i) => i.level === 'fail');
}

/** Projects worth showing in Home's "Publishing" section: prepared or waiting on Roblox. */
export function needsPublishingAttention(doc: ProjectDocument): boolean {
  if (doc.metadata.archived) return false;
  return ['exported', 'ready-for-submission', 'submitted', 'moderation-pending', 'rejected'].includes(doc.metadata.publishStatus);
}
