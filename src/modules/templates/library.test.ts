import { describe, expect, it } from 'vitest';
import { CLOTHING_TYPES } from '../core/clothing';
import { applyPalette, PALETTE_PRESETS } from '../core/palette';
import { getProject } from '../core/projects';
import { COLOR_ROLES, migrateProject, type Layer } from '../core/schema';
import { CLASSIC_TEMPLATE, getRegion } from './geometry';
import { pickMatchingTemplate } from '../products/matching';
import {
  filterTemplates,
  getTemplate,
  instantiateTemplate,
  matchingTemplateFor,
  STARTER_TEMPLATES,
  TEMPLATE_LICENSE,
  TEMPLATE_STYLES,
  templateLayers,
} from './library';
import { previewCacheKey } from './preview';
import { recommended } from './RecommendedTemplates';
import { createProjectFromTemplate } from './useTemplate';

/** Axis-aligned bounds of a layer (lines may have negative width/height; rotation ignored except we allow some slack). */
function bounds(l: Layer) {
  const x1 = Math.min(l.x, l.x + l.width);
  const x2 = Math.max(l.x, l.x + l.width);
  const y1 = Math.min(l.y, l.y + l.height);
  const y2 = Math.max(l.y, l.y + l.height);
  return { x1, x2, y1, y2 };
}

const overlaps = (a: ReturnType<typeof bounds>, r: { x: number; y: number; w: number; h: number }) =>
  a.x1 < r.x + r.w && a.x2 > r.x && a.y1 < r.y + r.h && a.y2 > r.y;

describe('starter template library', () => {
  it('has unique ids, required metadata and at least 4 templates per clothing type', () => {
    const ids = new Set(STARTER_TEMPLATES.map((t) => t.id));
    expect(ids.size).toBe(STARTER_TEMPLATES.length);
    for (const type of ['tshirt', 'shirt', 'pants'] as const) {
      expect(filterTemplates(STARTER_TEMPLATES, type, 'all').length).toBeGreaterThanOrEqual(4);
    }
    for (const t of STARTER_TEMPLATES) {
      expect(t.name).toBeTruthy();
      expect(t.description.length).toBeGreaterThan(10);
      expect(t.creator).toBe('AvatarForge');
      expect(t.license).toBe(TEMPLATE_LICENSE);
      expect(t.premium).toBe(false);
      expect(TEMPLATE_STYLES.some((s) => s.id === t.style)).toBe(true);
      expect(getTemplate(t.id)).toBe(t);
    }
  });

  it('covers every requested style (illusion has its own set)', () => {
    const used = new Set(STARTER_TEMPLATES.map((t) => t.style));
    for (const s of TEMPLATE_STYLES) if (s.id !== 'illusion') expect(used.has(s.id), s.id).toBe(true);
  });

  for (const tpl of STARTER_TEMPLATES) {
    describe(tpl.name, () => {
      const doc = instantiateTemplate(tpl);

      it('is a valid project that survives a save/load round trip unchanged', () => {
        expect(doc.layers.length).toBeGreaterThan(0);
        const loaded = migrateProject(JSON.parse(JSON.stringify(doc)));
        expect(loaded).toEqual(doc);
        expect(doc.canvas).toMatchObject({ width: CLOTHING_TYPES[tpl.clothingType].width, height: CLOTHING_TYPES[tpl.clothingType].height });
      });

      it('keeps every layer inside the canvas and on a real template part', () => {
        for (const l of doc.layers) {
          const b = bounds(l);
          expect(b.x1, `${l.name} left`).toBeGreaterThanOrEqual(0);
          expect(b.y1, `${l.name} top`).toBeGreaterThanOrEqual(0);
          expect(b.x2, `${l.name} right`).toBeLessThanOrEqual(doc.canvas.width);
          expect(b.y2, `${l.name} bottom`).toBeLessThanOrEqual(doc.canvas.height);
          if (tpl.clothingType !== 'tshirt') {
            expect(CLASSIC_TEMPLATE.regions.some((r) => overlaps(b, r)), `${l.name} touches a template part`).toBe(true);
          }
          if (l.clipRegionId) expect(getRegion(l.clipRegionId), `${l.name} clip`).toBeTruthy();
        }
      });

      it('maps its colours to palette roles', () => {
        const roles = new Set(doc.layers.flatMap((l) => Object.values(l.colorRoles ?? {})));
        expect(roles.has('primary')).toBe(true);
        for (const r of roles) expect(COLOR_ROLES).toContain(r);
      });
    });
  }

  it('creates independent copies with fresh ids each time', () => {
    const tpl = STARTER_TEMPLATES[0]!;
    const a = instantiateTemplate(tpl);
    const b = instantiateTemplate(tpl);
    expect(a.id).not.toBe(b.id);
    const aIds = new Set(a.layers.map((l) => l.id));
    expect(b.layers.some((l) => aIds.has(l.id))).toBe(false);
    (a.layers[0] as { color: string }).color = '#abcdef';
    expect(templateLayers(tpl)[0]).not.toMatchObject({ color: '#abcdef' });
    expect(a.metadata.tags).toContain(`template:${tpl.id}`);
  });

  it('recolours a template by role without touching other layers', () => {
    const tpl = getTemplate('shirt-midnight-flames')!;
    const doc = instantiateTemplate(tpl);
    const mine: Layer = { ...doc.layers[0]!, id: 'mine', colorRoles: undefined, name: 'My block' };
    delete (mine as { colorRoles?: unknown }).colorRoles;
    const palette = PALETTE_PRESETS.find((p) => p.id === 'ocean')!.colors;
    const out = applyPalette([...doc.layers, mine], palette);
    expect(out[0]).toMatchObject({ color: palette.primary });
    expect(out.find((l) => l.name === 'Flame hem')).toMatchObject({ color: palette.accent });
    expect(out.at(-1)).toBe(mine);
    // Same result as instantiating with the palette directly.
    const direct = instantiateTemplate(tpl, palette);
    expect(direct.layers.map((l) => ('color' in l ? l.color : null))).toEqual(out.slice(0, -1).map((l) => ('color' in l ? l.color : null)));
  });

  it('stores a project made from a template', async () => {
    const tpl = getTemplate('pants-track-stripes')!;
    const doc = await createProjectFromTemplate(tpl);
    const stored = await getProject(doc.id);
    expect(stored?.name).toBe('Track Stripes');
    expect(stored?.layers).toHaveLength(doc.layers.length);
    expect(stored?.clothingType).toBe('pants');
  });

  it('recommends a mix of clothing types', () => {
    const rec = recommended(STARTER_TEMPLATES, 6);
    expect(rec).toHaveLength(6);
    expect(new Set(rec.slice(0, 3).map((t) => t.clothingType)).size).toBe(3);
  });
});

describe('illusion templates', () => {
  it('has the requested shirt and pants illusions, recolourable and kept off Home', () => {
    const ill = filterTemplates(STARTER_TEMPLATES, 'all', 'illusion');
    expect(ill.map((t) => t.id).sort()).toEqual(
      [
        'illusion-athletic-shade',
        'illusion-cropped-layer',
        'illusion-shaded-sleeves',
        'illusion-slim-legs',
        'illusion-slim-waist',
        'illusion-hoodie-over-shirt',
        'illusion-layered-jacket',
        'illusion-belt-tuck',
        'illusion-knee-pads-boots',
      ].sort(),
    );
    expect(ill.some((t) => t.clothingType === 'pants')).toBe(true);
    for (const t of ill) {
      expect(t.clothingType).not.toBe('tshirt');
      const roles = new Set(templateLayers(t).flatMap((l) => Object.values(l.colorRoles ?? {})));
      expect([...roles].sort()).toEqual(['accent', 'primary', 'secondary']);
    }
    expect(recommended(STARTER_TEMPLATES, 50).some((t) => t.style === 'illusion')).toBe(false);
  });
});

describe('bigger starter library', () => {
  const count = (type: string) => STARTER_TEMPLATES.filter((t) => t.clothingType === type && t.style !== 'illusion').length;

  it('has roughly three times the original set, with unique names', () => {
    expect(STARTER_TEMPLATES.length).toBeGreaterThanOrEqual(55);
    expect(count('shirt')).toBeGreaterThanOrEqual(21);
    expect(count('pants')).toBeGreaterThanOrEqual(14);
    expect(count('tshirt')).toBeGreaterThanOrEqual(13);
    expect(new Set(STARTER_TEMPLATES.map((t) => t.name.toLowerCase())).size).toBe(STARTER_TEMPLATES.length);
  });

  it('marks the added starters as new, with lower-case tags, and filters them', () => {
    const fresh = filterTemplates(STARTER_TEMPLATES, 'all', 'new');
    expect(fresh.length).toBeGreaterThanOrEqual(30);
    for (const t of fresh) {
      expect(t.tags?.length, t.id).toBeGreaterThan(0);
      for (const tag of t.tags ?? []) expect(tag).toBe(tag.toLowerCase());
    }
    expect(filterTemplates(STARTER_TEMPLATES, 'pants', 'new').every((t) => t.clothingType === 'pants' && t.isNew)).toBe(true);
    // Home keeps showing the long-standing picks first.
    expect(recommended(STARTER_TEMPLATES, 3).every((t) => !t.isNew)).toBe(true);
  });

  it('resolves every outfit set both ways, with the same style and colours', () => {
    const sets = STARTER_TEMPLATES.filter((t) => t.matches);
    expect(sets.filter((t) => t.clothingType === 'shirt').length).toBeGreaterThanOrEqual(6);
    for (const t of sets) {
      const other = matchingTemplateFor(t);
      expect(other, t.id).toBeTruthy();
      expect(other!.matches, `${other!.id} points back`).toBe(t.id);
      expect(other!.style).toBe(t.style);
      expect(other!.palette).toEqual(t.palette);
      expect(new Set([t.clothingType, other!.clothingType])).toEqual(new Set(['shirt', 'pants']));
    }
    // "Create matching pants" picks a set partner for these styles.
    for (const style of ['futuristic', 'luxury', 'anime'] as const) {
      const pants = pickMatchingTemplate(style, 'pants');
      expect(pants.style).toBe(style);
      expect(pants.matches).toBeTruthy();
    }
  });

  it('keys previews by library version, template version, id and colours', () => {
    const tpl = STARTER_TEMPLATES.at(-1)!;
    const key = previewCacheKey(tpl);
    expect(key).toMatch(/^p\w+\|v\d+\.\d+\|/);
    expect(key).toContain(tpl.id);
    expect(previewCacheKey({ ...tpl, version: 9 })).not.toBe(key);
    expect(previewCacheKey(tpl, { primary: '#000000' })).not.toBe(key);
  });
});

describe('anime-inspired collection', () => {
  const anime = STARTER_TEMPLATES.filter((t) => t.style === 'anime' && t.isNew);
  const of = (type: string) => anime.filter((t) => t.clothingType === type);

  it('adds new anime shirts, bottoms and T-shirt graphics', () => {
    expect(of('shirt').length).toBeGreaterThanOrEqual(16);
    expect(of('pants').length).toBeGreaterThanOrEqual(10);
    expect(of('tshirt').length).toBeGreaterThanOrEqual(6);
    expect(STARTER_TEMPLATES.length).toBeGreaterThanOrEqual(95);
  });

  it('pairs most new anime bottoms with a shirt from the same set, both ways', () => {
    const paired = of('pants').filter((t) => t.matches);
    expect(paired.length).toBeGreaterThanOrEqual(10);
    for (const p of paired) {
      const shirt = getTemplate(p.matches!);
      expect(shirt?.clothingType, p.id).toBe('shirt');
      expect(shirt?.matches, `${shirt?.id} points back`).toBe(p.id);
      expect(matchingTemplateFor(shirt!)).toBe(p);
      expect(shirt!.palette).toEqual(p.palette);
    }
  });

  it('gives every new template tags and all three recolourable roles', () => {
    for (const t of filterTemplates(STARTER_TEMPLATES, 'all', 'new')) {
      expect(t.tags?.length, t.id).toBeGreaterThan(0);
      const roles = new Set(templateLayers(t).flatMap((l) => Object.values(l.colorRoles ?? {})));
      if (anime.includes(t)) expect([...roles].sort(), t.id).toEqual(['accent', 'primary', 'secondary']);
    }
  });

  it('adds anime-flavoured palettes', () => {
    for (const id of ['sakura', 'neon-tokyo', 'twilight-shrine', 'mecha-steel']) expect(PALETTE_PRESETS.some((p) => p.id === id), id).toBe(true);
  });

  it('keeps new layer names unique within each template', () => {
    for (const t of anime) {
      const names = templateLayers(t).map((l) => l.name);
      expect(new Set(names).size, `${t.id}: ${names.filter((n, i) => names.indexOf(n) !== i).join(', ')}`).toBe(names.length);
    }
  });
});
