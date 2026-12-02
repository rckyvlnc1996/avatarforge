import { beforeEach, describe, expect, it } from 'vitest';
import { getTemplate, instantiateTemplate } from '../templates/library';
import { currentPalette } from './palette';
import {
  addToCollection,
  collectionsWith,
  createCollection,
  createVariant,
  deleteCollection,
  getCollection,
  linkOutfit,
  listCollections,
  outfitMembers,
  removeFromCollection,
  renameCollection,
  saveProductPictures,
  setProductCategory,
  unlinkOutfit,
  variantsOf,
} from './product';
import { addNewProject, createProject, deleteProject, documentAssetIds, duplicateProject, getProject, listProjects } from './projects';
import { CURRENT_SCHEMA_VERSION, migrateProject, newId, type Layer } from './schema';
import { DB_NAME, listAssets, resetDatabaseForTests } from './storage';

beforeEach(async () => {
  await resetDatabaseForTests();
});

function templateDoc(id = 'shirt-midnight-flames') {
  const tpl = getTemplate(id);
  if (!tpl) throw new Error(`missing template ${id}`);
  return instantiateTemplate(tpl);
}

const ownText: Layer = {
  id: newId(),
  type: 'text',
  name: 'My text',
  visible: true,
  locked: false,
  opacity: 1,
  x: 240,
  y: 100,
  width: 100,
  height: 40,
  rotation: 0,
  text: 'Hi',
  fontFamily: 'system-ui',
  fontSize: 30,
  fontWeight: 700,
  color: '#123456',
  align: 'center',
};

describe('schema v5 product info', () => {
  it('upgrades a v4 project with an empty product section', () => {
    const v4 = { ...JSON.parse(JSON.stringify(templateDoc())), schemaVersion: 4 } as Record<string, unknown>;
    delete v4.product;
    const doc = migrateProject(v4);
    expect(CURRENT_SCHEMA_VERSION).toBe(13);
    expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(doc.product).toEqual({ category: null, variantOf: null, variantName: null, outfitId: null, pictureAssetIds: [] });
  });

  it('keeps valid product fields and drops junk', () => {
    const raw = JSON.parse(JSON.stringify(templateDoc())) as Record<string, unknown>;
    raw.product = { category: 'cute', variantOf: 'abc', variantName: 'Ocean', outfitId: 'set1', pictureAssetIds: ['p1', 7, '', 'p2'] };
    expect(migrateProject(raw).product).toEqual({ category: 'cute', variantOf: 'abc', variantName: 'Ocean', outfitId: 'set1', pictureAssetIds: ['p1', 'p2'] });
  });
});

describe('collections', () => {
  it('creates, renames, adds/removes projects and deletes without touching the projects', async () => {
    const a = await createProject('shirt', 'A');
    const b = await createProject('pants', 'B');
    const c = await createCollection('  Summer drop  ', [a.id]);
    expect(c.name).toBe('Summer drop');
    await addToCollection(c.id, b.id);
    await addToCollection(c.id, b.id); // no duplicates
    expect((await getCollection(c.id))?.projectIds).toEqual([a.id, b.id]);
    await removeFromCollection(c.id, a.id);
    await renameCollection(c.id, 'Winter');
    const after = await getCollection(c.id);
    expect(after?.name).toBe('Winter');
    expect(after?.projectIds).toEqual([b.id]);
    expect(collectionsWith(b.id, await listCollections()).map((x) => x.id)).toEqual([c.id]);
    await deleteCollection(c.id);
    expect(await listCollections()).toEqual([]);
    expect(await listProjects()).toHaveLength(2);
  });

  it('rejects empty names', async () => {
    await expect(createCollection('   ')).rejects.toThrow(/name/);
  });

  it('removes a deleted project from its collections', async () => {
    const a = await createProject('shirt', 'A');
    const c = await createCollection('Set', [a.id]);
    await deleteProject(a.id);
    expect((await getCollection(c.id))?.projectIds).toEqual([]);
  });

  it('adds the collections store when upgrading an older database (v2) and migrates its projects', async () => {
    await resetDatabaseForTests();
    const old = templateDoc();
    const v4 = { ...JSON.parse(JSON.stringify(old)), schemaVersion: 4 } as Record<string, unknown>;
    delete v4.product;
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open(DB_NAME, 2);
      open.onupgradeneeded = () => {
        const db = open.result;
        db.createObjectStore('projects', { keyPath: 'id' }).createIndex('updatedAt', 'updatedAt');
        for (const s of ['versions', 'assets', 'exports']) db.createObjectStore(s, { keyPath: 'id' }).createIndex('projectId', 'projectId');
      };
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction('projects', 'readwrite');
        tx.objectStore('projects').put(v4);
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
        tx.onerror = () => reject(tx.error);
      };
      open.onerror = () => reject(open.error);
    });
    expect(await listCollections()).toEqual([]);
    const loaded = await getProject(old.id);
    expect(loaded?.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(loaded?.product.outfitId).toBeNull();
    await createCollection('Works');
    expect(await listCollections()).toHaveLength(1);
  });
});

describe('colour variations', () => {
  it('copies the design, changes only colour-role layers and links it to the original', async () => {
    const source = await addNewProject({ ...templateDoc(), layers: [...templateDoc().layers, ownText] });
    const palette = { primary: '#010203', secondary: '#040506', accent: '#070809' };
    const variant = await createVariant(source.id, palette, 'Night');

    expect(variant.id).not.toBe(source.id);
    expect(variant.name).toBe(`${source.name} – Night`);
    expect(variant.product.variantOf).toBe(source.id);
    expect(variant.product.variantName).toBe('Night');
    expect(variant.layers).toHaveLength(source.layers.length);
    expect(variant.layers.map((l) => l.type)).toEqual(source.layers.map((l) => l.type));
    // Role layers got the new colours...
    const used = currentPalette(variant.layers);
    for (const [role, color] of Object.entries(used)) expect(color).toBe(palette[role as keyof typeof palette]);
    // ...the user's own layer is untouched (apart from its new id), and geometry is unchanged.
    const mine = variant.layers.find((l) => l.name === 'My text');
    expect(mine && mine.type === 'text' ? mine.color : null).toBe('#123456');
    variant.layers.forEach((l, i) => {
      const s = source.layers[i]!;
      expect([l.x, l.y, l.width, l.height]).toEqual([s.x, s.y, s.width, s.height]);
      expect(l.id).not.toBe(s.id);
    });
    // The original is unchanged and lists the variant.
    expect(await getProject(source.id)).toEqual(source);
    expect(variantsOf(source, await listProjects()).map((p) => p.id)).toEqual([variant.id]);
  });

  it('refuses a design without colour groups', async () => {
    const plain = await createProject('shirt', 'Plain');
    await expect(createVariant(plain.id, { primary: '#000000' }, 'X')).rejects.toThrow(/colour groups/);
  });
});

describe('outfit sets and product details', () => {
  it('links, joins and unlinks outfit sets', async () => {
    const shirt = await createProject('shirt', 'S');
    const pants = await createProject('pants', 'P');
    const tee = await createProject('tshirt', 'T');
    const setId = await linkOutfit(shirt.id, pants.id);
    expect(await linkOutfit(tee.id, pants.id)).toBe(setId); // joins the existing set
    const all = await listProjects();
    const s = all.find((p) => p.id === shirt.id)!;
    expect(outfitMembers(s, all).map((p) => p.id).sort()).toEqual([pants.id, tee.id].sort());
    await unlinkOutfit(tee.id);
    await unlinkOutfit(pants.id); // the shirt would be alone, so it leaves the set too
    for (const p of await listProjects()) expect(p.product.outfitId).toBeNull();
  });

  it('saves product pictures as project assets that copies keep, without the links', async () => {
    const shirt = await createProject('shirt', 'S');
    const pants = await createProject('pants', 'P');
    await linkOutfit(shirt.id, pants.id);
    await setProductCategory(shirt.id, 'sportswear');
    const blob = () => new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
    const first = await saveProductPictures(shirt.id, [{ blob: blob(), size: 420 }]);
    const saved = await saveProductPictures(shirt.id, [{ blob: blob(), size: 420 }, { blob: blob(), size: 420 }]);
    expect(saved.product.pictureAssetIds).toHaveLength(2);
    const assets = await listAssets(shirt.id);
    expect(assets.filter((a) => a.assetType === 'product').map((a) => a.id).sort()).toEqual([...saved.product.pictureAssetIds].sort());
    expect(assets.some((a) => a.id === first.product.pictureAssetIds[0])).toBe(false); // old picture removed
    saved.product.pictureAssetIds.forEach((id) => expect(documentAssetIds(saved).has(id)).toBe(true));

    const copy = await duplicateProject(shirt.id);
    expect(copy.product.category).toBe('sportswear');
    expect(copy.product.outfitId).toBeNull();
    expect(copy.product.pictureAssetIds).toHaveLength(2);
    expect(copy.product.pictureAssetIds.some((id) => saved.product.pictureAssetIds.includes(id))).toBe(false);
  });
});
