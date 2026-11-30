import { describe, expect, it } from 'vitest';
import { currentPalette } from '../core/palette';
import { getProject } from '../core/projects';
import { planMatching } from '../products/matching';
import { getTemplate, instantiateTemplate, STARTER_TEMPLATES } from './library';
import { recommendedSets } from './RecommendedTemplates';
import { deriveSets, getSet, partnerPantsFor, SET_PARTNERS, SETS } from './sets';
import { tabItems } from './TemplatesScreen';
import { createProjectsFromSet } from './useTemplate';

const SHIRTS = STARTER_TEMPLATES.filter((t) => t.clothingType === 'shirt');

describe('outfit sets', () => {
  it('every Shirt starter has a partner Pants starter', () => {
    for (const shirt of SHIRTS) expect(partnerPantsFor(shirt)?.clothingType, shirt.id).toBe('pants');
    expect(SETS).toHaveLength(SHIRTS.length);
    // The pairing table only names real starters of the right types, never overriding an exact partner.
    for (const [shirtId, pantsId] of Object.entries(SET_PARTNERS)) {
      expect(getTemplate(shirtId)?.clothingType, shirtId).toBe('shirt');
      expect(getTemplate(pantsId)?.clothingType, pantsId).toBe('pants');
    }
  });

  it('exposes id, name, style, shirt id and pants id; same-style partners', () => {
    for (const set of SETS) {
      expect(set.id).toBe(`set-${set.shirtId}`);
      expect(set.name).toMatch(/ set$/);
      expect(getSet(set.id)).toBe(set);
      const shirt = getTemplate(set.shirtId)!;
      const pants = getTemplate(set.pantsId)!;
      expect(set.style).toBe(shirt.style);
      expect(pants.style, set.id).toBe(shirt.style);
      if (set.exact) expect(pants.palette).toEqual(shirt.palette);
    }
    expect(SETS.filter((s) => s.exact).length).toBeGreaterThanOrEqual(20);
    expect(deriveSets([])).toEqual([]);
  });

  it('new partner pants exist for Y2K, Cute and Minimalist, as exact pairs', () => {
    for (const [shirt, pants] of <[string, string][]>[
      ['shirt-star-baby', 'pants-starry-flares'],
      ['shirt-cozy-hearts', 'pants-bow-pleat-skirt'],
      ['shirt-clean-line', 'pants-clean-chinos'],
    ]) {
      expect(getSet(`set-${shirt}`)).toMatchObject({ pantsId: pants, exact: true });
      expect(instantiateTemplate(getTemplate(pants)!).layers.length).toBeLessThanOrEqual(44);
    }
  });

  it('"Create matching pants" for a starter shirt uses its set partner', () => {
    const doc = instantiateTemplate(getTemplate('shirt-midnight-flames')!);
    expect(planMatching(doc).template.id).toBe('pants-cargo-street');
  });

  it('"Use this set" creates two independent projects with the same palette, linked as one outfit', async () => {
    const set = getSet('set-shirt-midnight-flames')!;
    const { shirt, pants } = await createProjectsFromSet(set);
    const [s, p] = await Promise.all([getProject(shirt.id), getProject(pants.id)]);
    expect(s?.clothingType).toBe('shirt');
    expect(p?.clothingType).toBe('pants');
    expect(s!.id).not.toBe(p!.id);
    expect(s!.product.outfitId).toBeTruthy();
    expect(p!.product.outfitId).toBe(s!.product.outfitId);
    const shirtTpl = getTemplate(set.shirtId)!;
    expect(currentPalette(s!.layers)).toMatchObject(shirtTpl.palette);
    expect(currentPalette(p!.layers)).toMatchObject(shirtTpl.palette);
    expect(s!.name).toBe('Midnight Flames shirt');
    expect(p!.name).toBe('Midnight Flames pants');
  });
});

describe('template tabs', () => {
  it('Shirts, Pants and T-shirt graphics list only their type; Sets lists sets; styles filter within each', () => {
    expect((tabItems('shirt', 'all') as { clothingType: string }[]).every((t) => t.clothingType === 'shirt')).toBe(true);
    expect((tabItems('pants', 'all') as { clothingType: string }[]).every((t) => t.clothingType === 'pants')).toBe(true);
    expect((tabItems('tshirt', 'all') as { clothingType: string }[]).every((t) => t.clothingType === 'tshirt')).toBe(true);
    expect(tabItems('set', 'all')).toEqual(SETS);
    const anime = tabItems('set', 'anime');
    expect(anime.length).toBeGreaterThan(0);
    expect(anime.every((s) => s.style === 'anime')).toBe(true);
    expect((tabItems('pants', 'luxury') as { style: string; clothingType: string }[]).every((t) => t.style === 'luxury' && t.clothingType === 'pants')).toBe(true);
  });

  it('Home recommends a couple of exact sets of different styles', () => {
    const rec = recommendedSets(SETS);
    expect(rec).toHaveLength(2);
    expect(rec.every((s) => s.exact && s.style !== 'illusion')).toBe(true);
    expect(rec[0]!.style).not.toBe(rec[1]!.style);
  });
});
