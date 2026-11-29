import { describe, expect, it } from 'vitest';
import {
  CURRENT_SCHEMA_VERSION,
  createProjectDocument,
  migrateProject,
  ProjectFormatError,
  runMigrations,
  type Migration,
} from './schema';

describe('createProjectDocument', () => {
  it('creates a structured, versioned T-shirt project at 512×512', () => {
    const doc = createProjectDocument('tshirt', '  Cool Tee  ');
    expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(doc.name).toBe('Cool Tee');
    expect(doc.canvas).toEqual({ width: 512, height: 512, background: null });
    expect(doc.layers).toEqual([]);
    expect(doc.version).toBe(1);
    expect(doc.sync).toEqual({ local: 'saved', cloud: 'local-only' });
    expect(doc.metadata.publishStatus).toBe('draft');
  });

  it('uses the 585×559 template size for shirts and pants without assigning invented geometry', () => {
    const shirt = createProjectDocument('shirt', 'S');
    expect(shirt.canvas.width).toBe(585);
    expect(shirt.canvas.height).toBe(559);
    expect(shirt.templateVersion).toBeNull();
  });
});

describe('migrateProject', () => {
  it('round-trips a current document unchanged (JSON-safe)', () => {
    const doc = createProjectDocument('tshirt', 'Round trip');
    doc.layers.push(
      { id: 'l1', type: 'fill', name: 'Base', visible: true, locked: false, opacity: 1, x: 0, y: 0, width: 512, height: 512, rotation: 0, color: '#112233' },
      {
        id: 'l2', type: 'text', name: 'Title', visible: true, locked: true, opacity: 0.5, x: 10, y: 20, width: 300, height: 60, rotation: 15,
        text: 'Hi', fontFamily: 'system-ui', fontSize: 40, fontWeight: 700, color: '#fff', align: 'center',
      },
    );
    const parsed = migrateProject(JSON.parse(JSON.stringify(doc)));
    expect(parsed).toEqual(doc);
  });

  it('fills defaults for missing optional fields and drops unknown or broken layers', () => {
    const parsed = migrateProject({
      schemaVersion: 1,
      id: 'p1',
      clothingType: 'tshirt',
      layers: [{ id: 'a', type: 'hologram' }, { id: 'b', type: 'image' }, { id: 'c', type: 'shape', opacity: 7 }],
    });
    expect(parsed.name).toBe('Untitled design');
    expect(parsed.canvas.width).toBe(512);
    expect(parsed.layers).toHaveLength(1);
    expect(parsed.layers[0]).toMatchObject({ id: 'c', type: 'shape', shape: 'rect', opacity: 1 });
    expect(parsed.metadata).toEqual({ favorite: false, archived: false, tags: [], publishStatus: 'draft' });
  });

  it('rejects non-projects, unknown clothing types and newer formats with clear errors', () => {
    expect(() => migrateProject('nope')).toThrow(ProjectFormatError);
    expect(() => migrateProject({ id: 'x', clothingType: 'tshirt' })).toThrow(/not an AvatarForge project/);
    expect(() => migrateProject({ schemaVersion: 1, id: 'x', clothingType: 'hat' })).toThrow(/unknown clothing type/);
    expect(() => migrateProject({ schemaVersion: CURRENT_SCHEMA_VERSION + 1, id: 'x', clothingType: 'tshirt' })).toThrow(/newer version/);
  });
});

describe('runMigrations', () => {
  const migrations: Record<number, Migration> = {
    1: (d) => ({ ...d, title: undefined, name: d.title }),
    2: (d) => ({ ...d, layers: d.layers ?? [] }),
  };

  it('applies each step in order up to the target version', () => {
    const out = runMigrations({ schemaVersion: 1, title: 'Old name' }, migrations, 3);
    expect(out).toMatchObject({ schemaVersion: 3, name: 'Old name', layers: [] });
  });

  it('fails loudly when a step is missing', () => {
    expect(() => runMigrations({ schemaVersion: 1 }, { 1: (d) => d }, 3)).toThrow(/Missing upgrade step for project format 2/);
  });
});
