import { describe, expect, it } from 'vitest';
import { AI_FACE_IDS, AI_PATTERNS, AI_SHAPES, normalizeColor, OP_LIMITS, targetsFor, validatePlan } from '../../../supabase/functions/_shared/opSchema.ts';
import { COLOR_PROPS, COLOR_ROLES, PATTERN_KINDS, SHAPE_KINDS } from '../core/schema';
import { CLASSIC_TEMPLATE } from '../templates/geometry';

const shirt = { clothingType: 'shirt' as const, layerIds: ['a', 'b'] };
const tee = { clothingType: 'tshirt' as const, layerIds: ['a'] };

describe('op schema parity with the app', () => {
  it('face ids match the verified template regions', () => {
    expect([...AI_FACE_IDS].sort()).toEqual(CLASSIC_TEMPLATE.regions.map((r) => r.id).sort());
  });
  it('patterns, roles and colour props exist in the project schema', () => {
    for (const p of AI_PATTERNS) expect(PATTERN_KINDS).toContain(p);
    for (const s of AI_SHAPES) expect(SHAPE_KINDS).toContain(s);
    expect([...COLOR_ROLES]).toEqual(['primary', 'secondary', 'accent']);
    expect(COLOR_PROPS).toEqual(['color', 'background', 'from', 'to', 'fill', 'stroke']);
  });
  it('a T-shirt only has the canvas target', () => {
    expect(targetsFor('tshirt')).toEqual(['canvas']);
    expect(targetsFor('pants')).toContain('part-left');
  });
});

describe('normalizeColor', () => {
  it('accepts #rgb and #rrggbb, rejects everything else', () => {
    expect(normalizeColor('#ABC')).toBe('#aabbcc');
    expect(normalizeColor(' #112233 ')).toBe('#112233');
    expect(normalizeColor('red')).toBeNull();
    expect(normalizeColor('#12345')).toBeNull();
    expect(normalizeColor(5)).toBeNull();
  });
});

describe('validatePlan', () => {
  it('accepts a valid plan and clamps numbers', () => {
    const r = validatePlan(
      {
        summary: 'Purple flames',
        ops: [
          { op: 'setRoleColor', role: 'primary', color: '#000' },
          { op: 'addPattern', target: 'torso-F', pattern: 'stars', color: '#ffffff', size: 9999, angle: 400 },
          { op: 'addShape', target: 'part-right', shape: 'star', color: '#ff00ff', scale: 5 },
          { op: 'setLayerColor', layerId: 'a', color: '#123456' },
        ],
      },
      shirt,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.plan.summary).toBe('Purple flames');
    expect(r.plan.ops[0]).toEqual({ op: 'setRoleColor', role: 'primary', color: '#000000' });
    expect(r.plan.ops[1]).toMatchObject({ size: 128, angle: 180, background: null });
    expect(r.plan.ops[2]).toMatchObject({ scale: 1 });
    expect(r.plan.ops[3]).toMatchObject({ prop: null });
  });

  it.each([
    ['unknown op', { op: 'deleteEverything' }],
    ['unknown layer id', { op: 'removeLayer', layerId: 'zzz' }],
    ['bad colour', { op: 'fillPart', target: 'torso-F', color: 'purple' }],
    ['bad target', { op: 'fillPart', target: 'head-F', color: '#ffffff' }],
    ['bad role', { op: 'setRoleColor', role: 'tertiary', color: '#ffffff' }],
    ['empty text', { op: 'addText', target: 'canvas', text: '   ', color: '#ffffff' }],
    ['non-boolean visibility', { op: 'setLayerVisibility', layerId: 'a', visible: 'yes' }],
    ['matching same type', { op: 'createMatchingProject', clothingType: 'shirt' }],
    ['simplify unknown id', { op: 'simplify', removeLayerIds: ['a', 'nope'] }],
  ])('rejects the whole plan for %s', (_name, op) => {
    const r = validatePlan({ summary: 'x', ops: [{ op: 'setRoleColor', role: 'primary', color: '#000000' }, op] }, shirt);
    expect(r.ok).toBe(false);
  });

  it('rejects face targets on a T-shirt', () => {
    expect(validatePlan({ ops: [{ op: 'fillPart', target: 'torso-F', color: '#ffffff' }] }, tee).ok).toBe(false);
    expect(validatePlan({ ops: [{ op: 'fillPart', target: 'canvas', color: '#ffffff' }] }, tee).ok).toBe(true);
  });

  it('enforces limits', () => {
    const many = Array.from({ length: OP_LIMITS.maxOps + 1 }, () => ({ op: 'setBackground', color: '#ffffff' }));
    expect(validatePlan({ ops: many }, shirt).ok).toBe(false);
    expect(validatePlan({ ops: [] }, shirt).ok).toBe(false);
    expect(validatePlan('nope', shirt).ok).toBe(false);
    const r = validatePlan({ ops: [{ op: 'addText', target: 'canvas', text: 'x'.repeat(100) + '\u0007', color: '#ffffff' }] }, shirt);
    expect(r.ok && r.plan.ops[0]!.op === 'addText' && r.plan.ops[0]!.text.length).toBe(OP_LIMITS.maxTextChars);
  });

  it('dedupes simplify ids and allows a single matching project', () => {
    const r = validatePlan({ ops: [{ op: 'simplify', removeLayerIds: ['a', 'a', 'b'] }, { op: 'createMatchingProject', clothingType: 'pants', style: 'streetwear' }] }, shirt);
    expect(r.ok && r.plan.ops[0]).toEqual({ op: 'simplify', removeLayerIds: ['a', 'b'] });
    const two = validatePlan(
      { ops: [{ op: 'createMatchingProject', clothingType: 'pants' }, { op: 'createMatchingProject', clothingType: 'tshirt' }] },
      shirt,
    );
    expect(two.ok).toBe(false);
    expect(validatePlan({ summary: '', ops: [{ op: 'setBackground', color: null }] }, shirt)).toMatchObject({ ok: true, plan: { summary: 'Suggested changes' } });
  });
});
