import { beforeEach, describe, expect, it } from 'vitest';
import { currentPalette } from '../core/palette';
import { addNewProject, createProject, getProject, listProjects } from '../core/projects';
import { setProductCategory, outfitMembers } from '../core/product';
import { resetDatabaseForTests } from '../core/storage';
import { getTemplate, instantiateTemplate, matchingTemplateFor, STARTER_TEMPLATES } from '../templates/library';
import { createMatchingProject, detectStyle, matchingType, pickMatchingTemplate, planMatching, sourcePalette } from './matching';

beforeEach(async () => {
  await resetDatabaseForTests();
});

const tpl = (id: string) => {
  const t = getTemplate(id);
  if (!t) throw new Error(id);
  return t;
};

describe('matching outfit pieces', () => {
  it('pairs tops with pants and pants with a shirt', () => {
    expect(matchingType('shirt')).toBe('pants');
    expect(matchingType('tshirt')).toBe('pants');
    expect(matchingType('pants')).toBe('shirt');
  });

  it('picks the same style when the library has one, otherwise an everyday design (never illusion by accident)', () => {
    expect(pickMatchingTemplate('streetwear', 'pants').id).toBe('pants-cargo-street');
    expect(pickMatchingTemplate('sportswear', 'pants').style).toBe('sportswear');
    // Cute now has its own pants (Bow Pleat Skirt).
    expect(pickMatchingTemplate('cute', 'pants').style).toBe('cute');
    // A library without that style falls back to an everyday design.
    const fallback = pickMatchingTemplate('cute', 'pants', STARTER_TEMPLATES.filter((t) => t.style !== 'cute'));
    expect(fallback.clothingType).toBe('pants');
    expect(fallback.style).toBe('casual');
    expect(pickMatchingTemplate(null, 'shirt').style).not.toBe('illusion');
  });

  it('reads the style and colours from a template-made design, including recolours', () => {
    const doc = instantiateTemplate(tpl('shirt-midnight-flames'), { primary: '#101010', accent: '#ff00aa' });
    expect(detectStyle(doc)).toBe('streetwear');
    const palette = sourcePalette(doc);
    expect(palette.primary).toBe('#101010');
    expect(palette.accent).toBe('#ff00aa');
    expect(palette.secondary).toBeTruthy();
    const plan = planMatching({ ...doc, name: 'Flame Fit' });
    expect(plan.type).toBe('pants');
    expect(plan.template.id).toBe('pants-cargo-street');
    expect(plan.name).toBe('Flame Fit – matching pants');
  });

  it('uses the exact partner of a starter that belongs to an outfit set, in both directions', () => {
    const sets = STARTER_TEMPLATES.filter((t) => t.matches);
    expect(sets.length).toBeGreaterThan(0);
    for (const half of sets) {
      const partner = matchingTemplateFor(half)!;
      expect(planMatching(instantiateTemplate(half)).template.id).toBe(partner.id);
      expect(planMatching(instantiateTemplate(partner)).template.id).toBe(half.id);
    }
  });

  it('falls back to the product category and the background colour for a design made from scratch', async () => {
    const plain = await createProject('pants', 'Plain');
    const doc = { ...plain, canvas: { ...plain.canvas, background: '#334455' }, product: { ...plain.product, category: 'fantasy' } };
    expect(detectStyle(doc)).toBe('fantasy');
    expect(sourcePalette(doc).primary).toBe('#334455');
    expect(planMatching(doc).type).toBe('shirt');
  });

  it('creates the matching project in the same colours and links both as an outfit set', async () => {
    const source = await addNewProject(instantiateTemplate(tpl('shirt-midnight-flames'), { primary: '#101010', secondary: '#eeeeee', accent: '#ff00aa' }, 'Flame Fit'));
    await setProductCategory(source.id, 'streetwear');
    const pants = await createMatchingProject(source.id);
    expect(pants.clothingType).toBe('pants');
    expect(pants.layers.length).toBeGreaterThan(0);
    expect(pants.product.category).toBe('streetwear');
    const used = currentPalette(pants.layers);
    for (const [role, color] of Object.entries(used)) expect(color).toBe({ primary: '#101010', secondary: '#eeeeee', accent: '#ff00aa' }[role]);
    const updated = await getProject(source.id);
    expect(updated?.product.outfitId).toBeTruthy();
    expect(updated?.product.outfitId).toBe(pants.product.outfitId);
    expect(outfitMembers(updated!, await listProjects()).map((p) => p.id)).toEqual([pants.id]);
    expect(source.layers).toEqual(updated?.layers); // the original design is untouched
  });
});
