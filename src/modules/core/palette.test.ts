import { describe, expect, it } from 'vitest';
import { applyPalette, currentPalette, PALETTE_PRESETS, usedRoles } from './palette';
import type { Layer } from './schema';

const base = { name: 'L', visible: true, locked: false, opacity: 1, x: 0, y: 0, width: 10, height: 10, rotation: 0 };
const layers: Layer[] = [
  { ...base, id: 'body', type: 'fill', color: '#000000', regionId: null, colorRoles: { color: 'primary' } },
  { ...base, id: 'print', type: 'pattern', pattern: 'stars', color: '#ff00ff', background: '#ffffff', size: 20, angle: 0, colorRoles: { color: 'accent', background: 'secondary' } },
  { ...base, id: 'mine', type: 'fill', color: '#123456', regionId: null },
  { ...base, id: 'logo', type: 'shape', shape: 'heart', fill: '#ff00ff', stroke: null, strokeWidth: 0, colorRoles: { fill: 'accent', stroke: 'secondary' } },
];

describe('colour roles', () => {
  it('reads the current palette from role layers only', () => {
    expect(currentPalette(layers)).toEqual({ primary: '#000000', accent: '#ff00ff', secondary: '#ffffff' });
    expect(usedRoles(layers)).toEqual(['primary', 'secondary', 'accent']);
  });

  it('recolours only role-mapped properties and leaves other layers untouched', () => {
    const out = applyPalette(layers, { primary: '#111111', secondary: '#eeeeee', accent: '#00ff00' });
    expect(out[0]).toMatchObject({ color: '#111111' });
    expect(out[1]).toMatchObject({ color: '#00ff00', background: '#eeeeee', size: 20 });
    expect(out[2]).toBe(layers[2]);
    // A role mapped to a property the shape has (fill) changes; stroke stays null because it was null… unless mapped.
    expect(out[3]).toMatchObject({ fill: '#00ff00', stroke: '#eeeeee' });
    // Original array is not mutated.
    expect(layers[0]).toMatchObject({ color: '#000000' });
  });

  it('applies a partial palette and keeps unchanged layers identical', () => {
    const out = applyPalette(layers, { primary: '#000000' });
    expect(out[0]).toBe(layers[0]);
    expect(out[1]).toBe(layers[1]);
  });

  it('has valid preset colours', () => {
    for (const p of PALETTE_PRESETS) for (const c of Object.values(p.colors)) expect(c).toMatch(/^#[0-9a-f]{6}$/);
  });
});
