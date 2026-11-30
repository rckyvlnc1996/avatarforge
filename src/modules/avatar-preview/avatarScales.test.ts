import { describe, expect, it } from 'vitest';
import { ATTACHMENTS } from '../accessories/attachments';
import {
  attachmentTransform,
  clampScale,
  clampScales,
  DEFAULT_SCALES,
  dimsForScales,
  effectiveScales,
  ignoredScales,
  SCALE_KEYS,
  SCALE_PRESETS,
  SCALE_RANGES,
} from './avatarScales';
import { attachmentPoints, buildRig, DEFAULT_DIMS, rigHeight, type AttachmentName } from './rig';
import { buildBevelBox, buildBox, rectUvs } from './uv';

describe('Roblox body scale ranges (avatar-rules, checked 2026-12-01)', () => {
  it('uses the verified ranges', () => {
    expect(SCALE_RANGES.height).toMatchObject({ min: 0.9, max: 1.05 });
    expect(SCALE_RANGES.width).toMatchObject({ min: 0.7, max: 1 });
    expect(SCALE_RANGES.head).toMatchObject({ min: 0.95, max: 1 });
    expect(SCALE_RANGES.proportion).toMatchObject({ min: 0, max: 1 });
    expect(SCALE_RANGES.bodyType).toMatchObject({ min: 0, max: 1 });
    for (const k of SCALE_KEYS) expect(SCALE_RANGES[k].step).toBe(0.01);
  });

  it.each(SCALE_KEYS)('clamps %s to its range and the 1 %% step', (k) => {
    const { min, max } = SCALE_RANGES[k];
    expect(clampScale(k, min - 0.5)).toBe(min);
    expect(clampScale(k, max + 0.5)).toBe(max);
    expect(clampScale(k, Number.NaN)).toBe(DEFAULT_SCALES[k]);
    expect(clampScale(k, 'big')).toBe(DEFAULT_SCALES[k]);
    const mid = clampScale(k, (min + max) / 2 + 0.0037);
    expect(Math.abs(mid * 100 - Math.round(mid * 100))).toBeLessThan(1e-9);
  });

  it('clampScales fills missing values with Roblox defaults', () => {
    expect(clampScales(null)).toEqual(DEFAULT_SCALES);
    expect(clampScales({ width: 2 })).toEqual({ ...DEFAULT_SCALES, width: 1 });
  });

  it('R6 ignores every scale; R15 ignores none', () => {
    expect(ignoredScales('R6')).toEqual([...SCALE_KEYS]);
    expect(ignoredScales('R15')).toEqual([]);
    const tall = { height: 1.05, width: 0.7, head: 0.95, proportion: 1, bodyType: 1 };
    expect(effectiveScales('R6', tall)).toEqual(DEFAULT_SCALES);
    expect(dimsForScales('R6', tall)).toEqual(DEFAULT_DIMS);
    expect(effectiveScales('R15', tall)).toEqual(tall);
  });

  it('default scales give the default body; presets are all inside the ranges', () => {
    expect(dimsForScales('R15', DEFAULT_SCALES)).toEqual(DEFAULT_DIMS);
    for (const p of SCALE_PRESETS) expect(clampScales(p.scales)).toEqual(p.scales);
    expect(new Set(SCALE_PRESETS.map((p) => p.id)).size).toBe(SCALE_PRESETS.length);
  });

  it('height, width and head move the body the right way', () => {
    const base = rigHeight(DEFAULT_DIMS);
    expect(rigHeight(dimsForScales('R15', { ...DEFAULT_SCALES, height: 1.05 }))).toBeGreaterThan(base);
    expect(rigHeight(dimsForScales('R15', { ...DEFAULT_SCALES, height: 0.9 }))).toBeLessThan(base);
    expect(dimsForScales('R15', { ...DEFAULT_SCALES, width: 0.7 }).torso[0]).toBeCloseTo(1.4);
    expect(dimsForScales('R15', { ...DEFAULT_SCALES, head: 0.95 }).head[0]).toBeCloseTo(1.14);
    // Height doesn't scale the head (HeadScale does).
    expect(dimsForScales('R15', { ...DEFAULT_SCALES, height: 1.05 }).head).toEqual(DEFAULT_DIMS.head);
  });

  it('proportions do nothing while body type is 0; body type 1 is about 6 studs and slimmer', () => {
    expect(dimsForScales('R15', { ...DEFAULT_SCALES, proportion: 1 })).toEqual(DEFAULT_DIMS);
    const rthro = dimsForScales('R15', { ...DEFAULT_SCALES, bodyType: 1 });
    expect(rigHeight(rthro)).toBeGreaterThan(5.8);
    expect(rigHeight(rthro)).toBeLessThan(6.6);
    const narrow = dimsForScales('R15', { ...DEFAULT_SCALES, bodyType: 1, proportion: 1 });
    expect(narrow.torso[0]).toBeLessThan(rthro.torso[0]);
  });
});

describe('accessory attachments follow the body', () => {
  it('default sizes reproduce the accessory studio positions exactly', () => {
    const pts = attachmentPoints(DEFAULT_DIMS);
    for (const [name, info] of Object.entries(ATTACHMENTS)) {
      const p = pts[name as AttachmentName];
      expect(p, name).toBeDefined();
      for (let k = 0; k < 3; k++) expect(p[k]).toBeCloseTo(info.position[k]!, 6);
    }
  });

  it('a hat rides on top of the scaled head and a back item stays on the torso', () => {
    const dims = dimsForScales('R15', { height: 1.05, width: 0.7, head: 0.95, proportion: 0, bodyType: 1 });
    const pieces = buildRig('R15', dims);
    const head = pieces.find((p) => p.name === 'Head')!;
    const hat = attachmentTransform('HatAttachment', dims);
    expect(hat.position[1]).toBeCloseTo(head.position[1] + head.size[1] / 2, 6);
    expect(hat.scale[0]).toBeCloseTo(dims.head[0] / 1.2, 6);
    const upper = pieces.find((p) => p.name === 'UpperTorso')!;
    const back = attachmentTransform('BodyBackAttachment', dims);
    expect(back.position[2]).toBeCloseTo(-dims.torso[2] / 2, 6);
    expect(back.position[1]).toBeLessThan(upper.position[1] + upper.size[1] / 2);
    const shoulder = attachmentTransform('LeftShoulderAttachment', dims);
    const arm = pieces.find((p) => p.name === 'LeftUpperArm')!;
    expect(shoulder.position[0]).toBeCloseTo(arm.position[0], 6);
  });
});

describe('clothing UVs under scale and bevel', () => {
  it('scaled parts keep exactly the same texture rects', () => {
    const a = buildRig('R15');
    const b = buildRig('R15', dimsForScales('R15', { height: 1.05, width: 0.7, head: 0.95, proportion: 1, bodyType: 1 }));
    expect(b.map((p) => p.name)).toEqual(a.map((p) => p.name));
    b.forEach((p, i) => expect(p.faces).toEqual(a[i]!.faces));
    const opts = { texW: 585, texH: 559, inset: 0.5 };
    const torso = (pieces: typeof a) => pieces.find((p) => p.name === 'UpperTorso')!;
    expect(buildBox(torso(b).size, torso(b).faces, opts).uvs).toEqual(buildBox(torso(a).size, torso(a).faces, opts).uvs);
  });

  it('a beveled box shows each whole rect on its flat middle and only edge pixels on the bevel', () => {
    const torso = buildRig('R6').find((p) => p.name === 'Torso')!;
    const opts = { texW: 585, texH: 559, inset: 0.5 };
    const sharp = buildBox(torso.size, torso.faces, opts);
    const round = buildBevelBox(torso.size, torso.faces, opts, 0.2);
    expect(buildBevelBox(torso.size, torso.faces, opts, 0)).toEqual(sharp);
    // 9 quads per face (middle, 4 edge halves, 4 corner thirds).
    expect(round.positions.length / 3).toBe(6 * 9 * 4);
    const front = rectUvs(torso.faces.F!, opts);
    // The first face is F (textured faces come first in both builders): its middle quad has the full rect.
    const mid = round.uvs.slice(0, 8);
    expect(mid).toEqual(front.flat());
    // Every UV of the front face's 9 quads lies on the rect.
    const fu = round.uvs.slice(0, 9 * 8);
    const [x0, y0] = front[0]!;
    const [x1, y1] = front[2]!;
    for (let i = 0; i < fu.length; i += 2) {
      expect(fu[i]!).toBeGreaterThanOrEqual(Math.min(x0, x1) - 1e-9);
      expect(fu[i]!).toBeLessThanOrEqual(Math.max(x0, x1) + 1e-9);
      expect(fu[i + 1]!).toBeGreaterThanOrEqual(Math.min(y0, y1) - 1e-9);
      expect(fu[i + 1]!).toBeLessThanOrEqual(Math.max(y0, y1) + 1e-9);
    }
    // Stays inside the original box and faces outwards.
    for (let i = 0; i < round.positions.length; i += 3) {
      expect(Math.abs(round.positions[i]!)).toBeLessThanOrEqual(1 + 1e-9);
      expect(Math.abs(round.positions[i + 1]!)).toBeLessThanOrEqual(1 + 1e-9);
      expect(Math.abs(round.positions[i + 2]!)).toBeLessThanOrEqual(0.5 + 1e-9);
    }
    const p = round.positions;
    for (let t = 0; t < round.indices.length; t += 3) {
      const [a, b, c] = [round.indices[t]!, round.indices[t + 1]!, round.indices[t + 2]!].map((k) => [p[k * 3]!, p[k * 3 + 1]!, p[k * 3 + 2]!]);
      const u = [b![0]! - a![0]!, b![1]! - a![1]!, b![2]! - a![2]!];
      const v = [c![0]! - a![0]!, c![1]! - a![1]!, c![2]! - a![2]!];
      const n = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
      const centre = [(a![0]! + b![0]! + c![0]!) / 3, (a![1]! + b![1]! + c![1]!) / 3, (a![2]! + b![2]! + c![2]!) / 3];
      expect(n[0]! * centre[0]! + n[1]! * centre[1]! + n[2]! * centre[2]!).toBeGreaterThan(0);
    }
  });
});
