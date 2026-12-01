import { describe, expect, it } from 'vitest';
import {
  ACCESSORY_ATTACHMENTS,
  createAccessoryDocument,
  CURRENT_SCHEMA_VERSION,
  DEFAULT_ACCESSORY_PALETTE,
  DEFAULT_AURA_SHAPE,
  DEFAULT_GLOW_COLOR,
  DEFAULT_HAIR_COLOR,
  emptyAccessory,
  MAX_ACCESSORY_PARTS,
  createProjectDocument,
  migrateProject,
  minPartCount,
  ProjectFormatError,
  runMigrations,
  type Migration,
} from './schema';
import { CLASSIC_TEMPLATE_VERSION } from './clothing';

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

  it('uses the verified 585×559 official template for shirts and pants', () => {
    const shirt = createProjectDocument('shirt', 'S');
    expect(shirt.canvas.width).toBe(585);
    expect(shirt.canvas.height).toBe(559);
    expect(shirt.templateVersion).toBe(CLASSIC_TEMPLATE_VERSION);
  });
});

describe('migrateProject', () => {
  it('round-trips a current document unchanged (JSON-safe)', () => {
    const doc = createProjectDocument('tshirt', 'Round trip');
    doc.layers.push(
      { id: 'l1', type: 'fill', name: 'Base', visible: true, locked: false, opacity: 1, x: 0, y: 0, width: 512, height: 512, rotation: 0, color: '#112233', regionId: null },
      { id: 'l3', type: 'pattern', name: 'Stars', visible: true, locked: false, opacity: 1, x: 0, y: 0, width: 512, height: 512, rotation: 0, pattern: 'stars', color: '#ffcc00', background: null, size: 40, angle: 15 },
      { id: 'l4', type: 'gradient', name: 'Fade', visible: false, locked: false, opacity: 0.7, x: 0, y: 0, width: 512, height: 256, rotation: 0, kind: 'radial', from: '#000000', to: '#ff00ff', angle: 90 },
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

describe('schema v1 → v2 migration', () => {
  it('assigns the official template version to old Shirt/Pants projects and keeps their layers', () => {
    const v1 = {
      schemaVersion: 1,
      id: 'old',
      clothingType: 'pants',
      templateVersion: null,
      layers: [{ id: 'f', type: 'fill', name: 'Base', color: '#123456' }],
    };
    const doc = migrateProject(v1);
    expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(doc.templateVersion).toBe(CLASSIC_TEMPLATE_VERSION);
    expect(doc.layers[0]).toMatchObject({ type: 'fill', color: '#123456', regionId: null });
  });

  it('keeps the T-shirt template version', () => {
    const doc = migrateProject({ schemaVersion: 1, id: 't', clothingType: 'tshirt', templateVersion: 'tshirt-square-v1' });
    expect(doc.templateVersion).toBe('tshirt-square-v1');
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

describe('schema v2 → v3 migration', () => {
  it('keeps v2 layers unchanged and accepts the new optional fields and shapes', () => {
    const v2 = {
      schemaVersion: 2,
      id: 'p2',
      clothingType: 'shirt',
      layers: [
        { id: 'a', type: 'shape', shape: 'ellipse', fill: '#ff0000' },
        {
          id: 'b',
          type: 'shape',
          shape: 'heart',
          fill: '#00ff00',
          colorRoles: { fill: 'accent', stroke: 'nonsense' },
          clipRegionId: 'torso-F',
          fitMode: 'fill',
        },
      ],
    };
    const doc = migrateProject(v2);
    expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(doc.layers[0]).toMatchObject({ shape: 'ellipse', fill: '#ff0000' });
    expect(doc.layers[0]).not.toHaveProperty('colorRoles');
    expect(doc.layers[0]).not.toHaveProperty('clipRegionId');
    expect(doc.layers[1]).toMatchObject({ shape: 'heart', colorRoles: { fill: 'accent' }, clipRegionId: 'torso-F', fitMode: 'fill' });
    expect((doc.layers[1] as { colorRoles: object }).colorRoles).not.toHaveProperty('stroke');
  });

  it('round-trips clip and role fields through JSON', () => {
    const doc = migrateProject({
      schemaVersion: 3,
      id: 'p3',
      clothingType: 'pants',
      layers: [{ id: 'i', type: 'image', assetId: 'x', clipRegionId: 'left-F', fitMode: 'fit', colorRoles: {} }],
    });
    const again = migrateProject(JSON.parse(JSON.stringify(doc)));
    expect(again.layers[0]).toMatchObject({ clipRegionId: 'left-F', fitMode: 'fit' });
    expect(again.layers[0]).not.toHaveProperty('colorRoles');
  });
});

describe('3D accessory projects (schema v6)', () => {
  it('migrates a v5 clothing project to the current version with no accessory', () => {
    const v5 = { ...JSON.parse(JSON.stringify(createProjectDocument('shirt', 'Old'))), schemaVersion: 5 } as Record<string, unknown>;
    delete v5.accessory;
    const doc = migrateProject(v5);
    expect(CURRENT_SCHEMA_VERSION).toBe(11);
    expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    expect(doc.projectType).toBe('classic-clothing');
    expect(doc.accessory).toBeNull();
    expect(doc.clothingType).toBe('shirt');
  });

  it('creates an accessory document that round-trips as plain JSON', () => {
    const doc = createAccessoryDocument('  Halo  ', 'HatAttachment');
    expect(doc).toMatchObject({ projectType: 'accessory', name: 'Halo', clothingType: 'tshirt', templateVersion: null });
    expect(doc.accessory).toEqual(emptyAccessory('HatAttachment'));
    const again = migrateProject(JSON.parse(JSON.stringify(doc)));
    expect(again).toEqual(doc);
  });

  it('cleans accessory data: unknown kinds dropped, values clamped, bad colours replaced', () => {
    const raw = JSON.parse(JSON.stringify(createAccessoryDocument('A'))) as Record<string, unknown>;
    raw.accessory = {
      attachment: 'NotAnAttachment',
      palette: { primary: '#123456', secondary: 'red' },
      parts: [
        { id: 'p1', kind: 'crown', size: 99, count: 3.6, position: [100, 'x', -1], rotation: [0, 720, 0], material: 'glass' },
        { id: 'p2', kind: 'rocket' },
        'nope',
      ],
    };
    const doc = migrateProject(raw);
    expect(doc.accessory?.attachment).toBe('HatAttachment');
    expect(doc.accessory?.palette).toEqual({ ...DEFAULT_ACCESSORY_PALETTE, primary: '#123456' });
    expect(doc.accessory?.parts).toHaveLength(1);
    expect(doc.accessory?.parts[0]).toMatchObject({ kind: 'crown', size: 3, count: 4, position: [6, 0, -1], rotation: [0, 180, 0], material: 'matte', visible: true });
  });

  it('caps the number of parts and gives an accessory project a default design when it is missing', () => {
    const raw = JSON.parse(JSON.stringify(createAccessoryDocument('A'))) as Record<string, unknown>;
    raw.accessory = { parts: Array.from({ length: 30 }, (_, i) => ({ id: `p${i}`, kind: 'halo' })) };
    expect(migrateProject(raw).accessory?.parts).toHaveLength(MAX_ACCESSORY_PARTS);
    delete raw.accessory;
    expect(migrateProject(raw).accessory).toEqual(emptyAccessory());
  });

  it('accepts every verified attachment name', () => {
    for (const attachment of ACCESSORY_ATTACHMENTS) {
      expect(migrateProject(JSON.parse(JSON.stringify(createAccessoryDocument('A', attachment)))).accessory?.attachment).toBe(attachment);
    }
  });

  it('keeps count 0 for kinds that allow it (beanie without pompom, backpack without pockets) after a reload', () => {
    const raw = JSON.parse(JSON.stringify(createAccessoryDocument('A'))) as Record<string, unknown>;
    raw.accessory = {
      parts: [
        { id: 'b', kind: 'beanie', count: 0 },
        { id: 'p', kind: 'backpack', count: 0 },
        { id: 'c', kind: 'crown', count: 0 },
      ],
    };
    const once = migrateProject(raw);
    const again = migrateProject(JSON.parse(JSON.stringify(once)));
    expect(again.accessory?.parts.map((p) => p.count)).toEqual([0, 0, 1]);
    expect(minPartCount('beanie')).toBe(0);
    expect(minPartCount('crown')).toBe(1);
  });

  it('v6 accessories open in v7 with default hair colours; hair parts keep a clamped hair shape', () => {
    const raw = JSON.parse(JSON.stringify(createAccessoryDocument('A', 'HairAttachment'))) as Record<string, unknown>;
    raw.schemaVersion = 6;
    raw.accessory = {
      attachment: 'HairAttachment',
      parts: [
        { id: 'h', kind: 'hair-bob', count: 0, hair: { length: 5, volume: -1, fringe: 0.5 } },
        { id: 'c', kind: 'cap', hair: { length: 1 } },
      ],
      hairColor: { root: '#ABCDEF', tip: 'nope', highlight: '#ffffff' },
    };
    const doc = migrateProject(raw);
    expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    const [hair, cap] = doc.accessory!.parts;
    expect(hair).toMatchObject({ count: 0, hair: { length: 1, volume: 0, fringe: 0.5, part: 0, curl: 0, tilt: 0 } });
    expect(cap).not.toHaveProperty('hair');
    expect(doc.accessory!.hairColor).toEqual({ root: '#abcdef', tip: null, highlight: '#ffffff' });
    delete (raw.accessory as Record<string, unknown>).hairColor;
    expect(migrateProject(raw).accessory!.hairColor).toEqual(DEFAULT_HAIR_COLOR);
  });

  it('v7 accessories open in v8 with the default glow; aura parts keep a clamped aura shape and round-trip', () => {
    const raw = JSON.parse(JSON.stringify(createAccessoryDocument('A', 'BodyBackAttachment'))) as Record<string, unknown>;
    raw.schemaVersion = 7;
    raw.accessory = {
      attachment: 'BodyBackAttachment',
      parts: [
        { id: 'a', kind: 'aura-crescent', count: 0, material: 'emissive', aura: { spread: 3, height: -1, twist: 0.25 } },
        { id: 'c', kind: 'cap', aura: { spread: 1 } },
      ],
    };
    const doc = migrateProject(raw);
    expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    const [aura, cap] = doc.accessory!.parts;
    expect(aura).toMatchObject({ kind: 'aura-crescent', count: 0, material: 'emissive', aura: { spread: 1, height: 0, twist: 0.25, taper: DEFAULT_AURA_SHAPE.taper } });
    expect(cap).not.toHaveProperty('aura');
    expect(doc.accessory!.glowColor).toEqual(DEFAULT_GLOW_COLOR);
    const again = migrateProject(JSON.parse(JSON.stringify(doc)));
    expect(again).toEqual(doc);
    expect(minPartCount('aura-crescent')).toBe(0);

    (raw.accessory as Record<string, unknown>).glowColor = { core: '#ABCDEF', edge: null };
    expect(migrateProject(raw).accessory!.glowColor).toEqual({ core: '#abcdef', edge: null });
    (raw.accessory as Record<string, unknown>).glowColor = { core: 'x', edge: 'nope' };
    expect(migrateProject(raw).accessory!.glowColor).toEqual({ core: DEFAULT_GLOW_COLOR.core, edge: null });
  });
});

describe('renderer detail options (schema v9)', () => {
  const v8Layers = [
    { id: 'f', type: 'fill', name: 'Base', x: 0, y: 0, width: 10, height: 10, color: '#ff0000', regionId: null },
    { id: 'g', type: 'gradient', name: 'G', kind: 'radial', from: '#000000', to: '#ffffff', angle: 90 },
    { id: 's', type: 'shape', name: 'S', shape: 'line', fill: null, stroke: '#000000', strokeWidth: 2 },
    { id: 'p', type: 'pattern', name: 'P', pattern: 'dots', color: '#000000', background: null, size: 10, angle: 0 },
  ];

  it('opens v8 projects unchanged: normal blend, no clip, no blur, no groups', () => {
    const raw = { ...JSON.parse(JSON.stringify(createProjectDocument('shirt', 'Old'))), schemaVersion: 8, layers: v8Layers };
    const doc = migrateProject(raw);
    expect(doc.schemaVersion).toBe(CURRENT_SCHEMA_VERSION);
    for (const l of doc.layers) {
      for (const key of ['blend', 'clip', 'blur', 'adaptive', 'group', 'stops', 'dash', 'seed']) expect(l, `${l.id} ${key}`).not.toHaveProperty(key);
    }
    const again = migrateProject(JSON.parse(JSON.stringify(doc)));
    expect(again.layers).toEqual(doc.layers);
  });

  it('keeps valid options and clamps or drops bad ones', () => {
    const raw = {
      ...JSON.parse(JSON.stringify(createProjectDocument('shirt', 'New'))),
      layers: [
        { ...v8Layers[0], blend: 'multiply', clip: 'design', blur: 99, adaptive: true, group: { id: 'grp', name: 'Shading & details' } },
        { ...v8Layers[1], kind: 'elliptical', stops: [{ at: 0.7, color: '#FF0000' }, { at: -2, color: '#00ff00' }, { at: 0.5, color: 'red; x' }, { color: '#123' }] },
        { ...v8Layers[2], dash: { on: 0, off: 500 }, blend: 'normal', clip: 'nope', blur: -3 },
        { ...v8Layers[3], pattern: 'twill', seed: 12.7 },
        { ...v8Layers[3], id: 'p2', seed: 5 },
      ],
    };
    const [fill, grad, line, tex, dots] = migrateProject(raw).layers;
    expect(fill).toMatchObject({ blend: 'multiply', clip: 'design', blur: 16, adaptive: true, group: { id: 'grp', name: 'Shading & details' } });
    expect(grad).toMatchObject({ kind: 'elliptical', stops: [{ at: 0, color: '#00ff00' }, { at: 0.5, color: '#123' }, { at: 0.7, color: '#ff0000' }] });
    expect(line).toMatchObject({ dash: { on: 0.5, off: 64 } });
    expect(line).not.toHaveProperty('blend');
    expect(line).not.toHaveProperty('clip');
    expect(line).not.toHaveProperty('blur');
    expect(tex).toMatchObject({ pattern: 'twill', seed: 12 });
    // Seeds only matter for textures.
    expect(dots).not.toHaveProperty('seed');
  });
});
