import { describe, expect, it } from 'vitest';
import { AutosaveSession } from './autosave';
import {
  changedSinceExport,
  checkListingText,
  checklistProgress,
  CHECKLIST,
  designHash,
  markExported,
  MAX_HISTORY,
  needsPublishingAttention,
  reconcileAfterEdit,
  resetPublishing,
  setChecklistItem,
  setStatusByUser,
  validateListing,
} from './publishing';
import { createProjectDocument, CURRENT_SCHEMA_VERSION, migrateProject, type FillLayer, type ProjectDocument } from './schema';

const t0 = new Date('2026-11-29T10:00:00.000Z');
const t1 = new Date('2026-11-29T11:00:00.000Z');

function fill(color: string): FillLayer {
  return {
    id: 'f1',
    name: 'Fill',
    type: 'fill',
    visible: true,
    locked: false,
    opacity: 1,
    x: 0,
    y: 0,
    width: 585,
    height: 559,
    rotation: 0,
    color,
    regionId: null,
  };
}

function shirt(): ProjectDocument {
  return { ...createProjectDocument('shirt', 'Test', t0), layers: [fill('#ff0000')] };
}

describe('designHash', () => {
  it('is stable across key order, null/absent fields and a storage round-trip', () => {
    const doc = shirt();
    const reordered = { ...doc, layers: doc.layers.map((l) => Object.fromEntries(Object.entries(l).reverse()) as typeof l) };
    expect(designHash(reordered)).toBe(designHash(doc));
    expect(designHash(migrateProject(JSON.parse(JSON.stringify(doc))))).toBe(designHash(doc));
    const withNull = { ...doc, layers: doc.layers.map((l) => ({ ...l, clipRegionId: null })) };
    expect(designHash(withNull)).toBe(designHash(doc));
  });

  it('ignores name, metadata and publishing data but notices design changes', () => {
    const doc = shirt();
    const h = designHash(doc);
    const renamed: ProjectDocument = { ...doc, name: 'Other', metadata: { ...doc.metadata, favorite: true } };
    expect(designHash(renamed)).toBe(h);
    expect(designHash({ ...doc, layers: [fill('#00ff00')] })).not.toBe(h);
    expect(designHash({ ...doc, canvas: { ...doc.canvas, background: null } })).not.toBe(h);
  });
});

describe('status transitions', () => {
  it('a verified export moves Draft to Exported, logged as done by the app', () => {
    const out = markExported(shirt(), t1);
    expect(out.metadata.publishStatus).toBe('exported');
    expect(out.publishing.exportedAt).toBe(t1.toISOString());
    expect(out.publishing.history).toEqual([{ status: 'exported', at: t1.toISOString(), source: 'app', note: expect.any(String) }]);
    expect(changedSinceExport(out)).toBe(false);
  });

  it('an export after submission keeps the Roblox-side status but remembers the export', () => {
    const submitted = setStatusByUser(shirt(), 'submitted', '', t0);
    const out = markExported(submitted, t1);
    expect(out.metadata.publishStatus).toBe('submitted');
    expect(out.publishing.exportedDesignHash).toBe(designHash(submitted));
    expect(out.publishing.history).toHaveLength(1);
  });

  it('editing after export goes back to Editing once, and only before submission', () => {
    const exported = markExported(shirt(), t0);
    expect(reconcileAfterEdit(exported)).toBe(exported); // unchanged design: nothing happens
    const edited = { ...exported, layers: [fill('#0000ff')] };
    expect(changedSinceExport(edited)).toBe(true);
    const back = reconcileAfterEdit(edited, t1);
    expect(back.metadata.publishStatus).toBe('editing');
    expect(back.publishing.history.at(-1)).toMatchObject({ status: 'editing', source: 'app' });
    expect(reconcileAfterEdit(back)).toBe(back); // idempotent
    // Submitted items are never changed automatically, only flagged as changed.
    const submitted = setStatusByUser(exported, 'submitted');
    const editedAfterSubmit = reconcileAfterEdit({ ...submitted, layers: [fill('#0000ff')] });
    expect(editedAfterSubmit.metadata.publishStatus).toBe('submitted');
    expect(changedSinceExport(editedAfterSubmit)).toBe(true);
  });

  it('records user updates with notes and caps the log', () => {
    let doc = setStatusByUser(shirt(), 'rejected', '  Logo looked like a brand  ', t1);
    expect(doc.publishing.history.at(-1)).toEqual({ status: 'rejected', at: t1.toISOString(), source: 'user', note: 'Logo looked like a brand' });
    expect(setStatusByUser(doc, 'rejected')).toBe(doc); // same status, no note: no new entry
    for (let i = 0; i < MAX_HISTORY + 20; i++) doc = setStatusByUser(doc, i % 2 ? 'submitted' : 'approved');
    expect(doc.publishing.history).toHaveLength(MAX_HISTORY);
  });

  it('copies start fresh but keep the prepared text', () => {
    let doc = markExported(shirt());
    doc = { ...doc, publishing: { ...doc.publishing, listing: { name: 'Cool tee', description: 'd', priceNote: '' } } };
    doc = setChecklistItem(doc, 'export', true);
    const copy = resetPublishing(doc);
    expect(copy.metadata.publishStatus).toBe('draft');
    expect(copy.publishing.history).toEqual([]);
    expect(copy.publishing.checklist).toEqual({});
    expect(copy.publishing.exportedDesignHash).toBeNull();
    expect(copy.publishing.listing.name).toBe('Cool tee');
  });

  it('autosave edits reconcile the status immediately', () => {
    const session = new AutosaveSession(markExported(shirt()), { save: async (d) => d, delayMs: 10_000 });
    session.update((d) => ({ ...d, layers: [fill('#123456')] }));
    expect(session.current.metadata.publishStatus).toBe('editing');
    session.update((d) => ({ ...d, name: 'Renamed' }));
    expect(session.current.publishing.history.filter((e) => e.status === 'editing')).toHaveLength(1);
  });
});

describe('checklist', () => {
  it('persists ticks, ignores unknown items and counts required items only', () => {
    let doc = setChecklistItem(shirt(), 'export', true);
    doc = setChecklistItem(doc, 'studio', true); // optional
    expect(setChecklistItem(doc, 'nope', true)).toBe(doc);
    const required = CHECKLIST.filter((i) => !i.optional).length;
    expect(checklistProgress(doc)).toEqual({ done: 1, total: required });
    const again = migrateProject(JSON.parse(JSON.stringify(doc)));
    expect(again.publishing.checklist).toEqual({ export: true, studio: true });
  });
});

describe('listing checks', () => {
  it('needs a name and warns about risky text', () => {
    expect(validateListing({ name: '', description: '', priceNote: '' })).toContainEqual(expect.objectContaining({ field: 'name', level: 'fail' }));
    expect(validateListing({ name: 'Purple Flame Hoodie', description: 'Cosy streetwear hoodie.', priceNote: '' })).toEqual([]);
    const msgs = (t: string) => checkListingText('description', t).map((i) => i.message).join(' | ');
    expect(msgs('FREE ROBUX inside')).toMatch(/scam/);
    expect(msgs('visit www.example.com')).toMatch(/link/);
    expect(msgs('add me on discord')).toMatch(/another app/);
    expect(msgs('mail me at a.b@example.org')).toMatch(/email/);
    expect(msgs('call 555 123 4567')).toMatch(/phone/);
    expect(msgs('Hello classic shirt')).toBe('');
    expect(checkListingText('name', 'x'.repeat(51))[0]?.message).toMatch(/AvatarForge suggestion/);
  });
});

describe('schema v4 migration', () => {
  it('upgrades a v3 project with an empty publishing log and keeps its status', () => {
    const v3 = { ...JSON.parse(JSON.stringify(shirt())), schemaVersion: 3, metadata: { favorite: false, archived: false, tags: [], publishStatus: 'submitted' } };
    delete v3.publishing;
    const doc = migrateProject(v3);
    expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(doc.metadata.publishStatus).toBe('submitted');
    expect(doc.publishing).toEqual({ history: [], checklist: {}, listing: { name: '', description: '', priceNote: '' }, exportedDesignHash: null, exportedAt: null });
  });

  it('drops malformed publishing entries', () => {
    const raw = JSON.parse(JSON.stringify(shirt()));
    raw.publishing = {
      history: [{ status: 'bogus', at: 'x' }, { status: 'approved', at: t1.toISOString(), source: 'evil', note: 5 }, 'junk'],
      checklist: { export: 'yes', fee: true },
      listing: { name: 7 },
      exportedDesignHash: 3,
    };
    const doc = migrateProject(raw);
    expect(doc.publishing.history).toEqual([{ status: 'approved', at: t1.toISOString(), source: 'app' }]);
    expect(doc.publishing.checklist).toEqual({ fee: true });
    expect(doc.publishing.listing).toEqual({ name: '', description: '', priceNote: '' });
    expect(doc.publishing.exportedDesignHash).toBeNull();
  });
});

describe('Home publishing section', () => {
  it('shows prepared and waiting items, not drafts or archived ones', () => {
    const doc = shirt();
    expect(needsPublishingAttention(doc)).toBe(false);
    expect(needsPublishingAttention(setStatusByUser(doc, 'ready-for-submission'))).toBe(true);
    expect(needsPublishingAttention(setStatusByUser(doc, 'published'))).toBe(false);
    const archived = { ...setStatusByUser(doc, 'submitted'), metadata: { ...setStatusByUser(doc, 'submitted').metadata, archived: true } };
    expect(needsPublishingAttention(archived)).toBe(false);
  });
});
