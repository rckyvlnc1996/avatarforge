import { describe, expect, it } from 'vitest';
import { emptyBody } from './body';
import {
  createBodyProject,
  createProject,
  deleteProject,
  duplicateProject,
  editPath,
  filterProjects,
  getProject,
  isClothingProject,
  listProjects,
  projectTypeLabel,
  renameProject,
  restoreVersion,
  updateProject,
} from './projects';
import { designHash } from './publishing';
import { createBodyDocument, createProjectDocument, CURRENT_SCHEMA_VERSION, migrateProject } from './schema';
import { listVersions } from './storage';

describe('game character projects (projectType body)', () => {
  it('a new body document round-trips as plain JSON', () => {
    const doc = createBodyDocument('  Hero  ');
    expect(doc).toMatchObject({ projectType: 'body', name: 'Hero', clothingType: 'tshirt', accessory: null, templateVersion: null, schemaVersion: CURRENT_SCHEMA_VERSION });
    expect(doc.body).toEqual(emptyBody());
    expect(migrateProject(JSON.parse(JSON.stringify(doc)))).toEqual(doc);
    expect(createBodyDocument('').name).toBe('My character');
  });

  it('older projects load with body: null; a body project repairs a broken or missing body', () => {
    const old = JSON.parse(JSON.stringify(createProjectDocument('shirt', 'Old'))) as Record<string, unknown>;
    delete old.body;
    old.schemaVersion = CURRENT_SCHEMA_VERSION - 1;
    const loaded = migrateProject(old);
    expect(loaded.body).toBeNull();
    expect(loaded.projectType).toBe('classic-clothing');

    const raw = JSON.parse(JSON.stringify(createBodyDocument('B'))) as Record<string, unknown>;
    raw.body = { shape: { headWidth: 99 }, skin: 'nope', addons: ['wings'] };
    const fixed = migrateProject(raw);
    expect(fixed.body?.shape.headWidth).toBe(3);
    expect(fixed.body?.skin).toBe(emptyBody().skin);
    expect(fixed.body?.addons).toEqual([]);
    delete raw.body;
    expect(migrateProject(raw).body).toEqual(emptyBody());
    // A clothing project never carries a body.
    expect(migrateProject({ ...JSON.parse(JSON.stringify(createProjectDocument('pants', 'P'))), body: emptyBody() }).body).toBeNull();
  });

  it('labels, routes and the design fingerprint know characters', () => {
    const doc = createBodyDocument('Tank');
    expect(projectTypeLabel(doc)).toBe('Game character');
    expect(editPath(doc)).toBe(`/body/${doc.id}`);
    expect(isClothingProject(doc)).toBe(false);
    expect(designHash({ ...doc, body: { ...doc.body!, skin: '#000000' } })).not.toBe(designHash(doc));
  });

  it('create, rename, edit, duplicate, version history and delete', async () => {
    const doc = await createBodyProject('Runner', { ...emptyBody(), skin: '#c68642' });
    expect((await getProject(doc.id))?.body?.skin).toBe('#c68642');
    await renameProject(doc.id, 'Sprinter');
    await updateProject(doc.id, (d) => ({ ...d, body: d.body && { ...d.body, symmetry: false } }));
    const saved = (await getProject(doc.id))!;
    expect(saved).toMatchObject({ name: 'Sprinter', projectType: 'body', body: { symmetry: false, skin: '#c68642' } });

    const copy = await duplicateProject(doc.id);
    expect(copy).toMatchObject({ projectType: 'body', name: 'Sprinter (copy)', body: saved.body });
    expect(copy.id).not.toBe(doc.id);

    const [created] = await listVersions(doc.id);
    expect(created?.reason).toBe('created');
    const restored = await restoreVersion(created!.id);
    expect(restored.body?.symmetry).toBe(true);
    expect(restored.name).toBe('Runner');

    await deleteProject(doc.id);
    expect(await getProject(doc.id)).toBeNull();
    expect((await listProjects()).map((p) => p.id)).toEqual([copy.id]);
  });

  it('the Game characters filter shows only characters; clothing filters never show them', async () => {
    const tee = await createProject('tshirt', 'Tee');
    const body = await createBodyProject('Hero');
    const all = await listProjects();
    expect(filterProjects(all, '', 'body').map((p) => p.id)).toEqual([body.id]);
    expect(filterProjects(all, '', 'tshirt').map((p) => p.id)).toEqual([tee.id]);
    expect(filterProjects(all, 'game character', 'all').map((p) => p.id)).toEqual([body.id]);
    expect(filterProjects(all, '', 'all')).toHaveLength(2);
  });
});
