import { describe, expect, it } from 'vitest';
import { ACCESSORY_ATTACHMENTS, MAX_ACCESSORY_PARTS, emptyAccessory, normalizeAccessory, type AccessoryDesign } from '../core/schema';
import { ATTACHMENTS } from './attachments';
import { MAX_TRIANGLES, runChecks } from './limits';
import { clampCount, createPart, measureParts } from './parts';
import { ACCESSORY_PRESETS, PRESET_CATEGORIES, PRESETS_BY_ID, applyPreset, instantiatePreset, presetsInCategory, presetUsesGlow } from './presets';
import { PRESET_THUMBS_VERSION, presetThumbKey, presetThumbnail } from './presetThumbs';
import { glowNote } from './PresetPicker';

/** Attachment names verified in docs/ROBLOX_REFERENCES.md (rigid accessory specifications). */
const VERIFIED = new Set([
  'HatAttachment',
  'HairAttachment',
  'BodyBackAttachment',
  'WaistFrontAttachment',
  'WaistCenterAttachment',
  'WaistBackAttachment',
  'RightShoulderAttachment',
  'RightCollarAttachment',
  'NeckAttachment',
  'LeftCollarAttachment',
  'LeftShoulderAttachment',
  'FaceFrontAttachment',
  'FaceCenterAttachment',
  'BodyFrontAttachment',
]);

const preset = (id: string) => PRESETS_BY_ID.get(id)!;

describe('preset library', () => {
  it('has about 50 presets with unique ids and names, each in a known category', () => {
    expect(ACCESSORY_PRESETS.length).toBeGreaterThanOrEqual(80);
    expect(new Set(ACCESSORY_PRESETS.map((p) => p.id)).size).toBe(ACCESSORY_PRESETS.length);
    expect(new Set(ACCESSORY_PRESETS.map((p) => p.name.toLowerCase())).size).toBe(ACCESSORY_PRESETS.length);
    for (const c of PRESET_CATEGORIES) expect(presetsInCategory(c).length).toBeGreaterThan(0);
    for (const p of ACCESSORY_PRESETS) {
      expect(p.categories.length).toBeGreaterThan(0);
      expect(p.version).toBeGreaterThanOrEqual(1);
    }
    expect(presetsInCategory('all')).toHaveLength(ACCESSORY_PRESETS.length);
  });

  it.each(ACCESSORY_PRESETS.map((p) => [p.id, p] as const))('%s is a valid document that passes the Roblox checks', (_id, p) => {
    // Valid: survives the schema's normaliser unchanged (no clamped values, no dropped parts).
    expect(normalizeAccessory(JSON.parse(JSON.stringify(p.design)))).toEqual(p.design);
    expect(ACCESSORY_ATTACHMENTS).toContain(p.design.attachment);
    expect(VERIFIED.has(p.design.attachment)).toBe(true);
    expect(p.design.parts.length).toBeGreaterThan(0);
    expect(p.design.parts.length).toBeLessThanOrEqual(MAX_ACCESSORY_PARTS);
    expect(new Set(p.design.parts.map((x) => x.id)).size).toBe(p.design.parts.length);
    for (const part of p.design.parts) {
      expect(part.visible).toBe(true);
      expect(clampCount(part.kind, part.count)).toBe(part.count);
      expect(Object.keys(p.design.palette)).toContain(part.colorRole);
    }

    const triangles = measureParts(p.design.parts).reduce((n, m) => n + m.triangles, 0);
    expect(triangles).toBeLessThanOrEqual(MAX_TRIANGLES * 0.9);
    const checks = runChecks(p.design);
    expect(checks.filter((c) => c.status === 'fail')).toEqual([]);
    // The only warning a preset may carry is the honest glow (500 Robux) note.
    expect(checks.filter((c) => c.status === 'warn').map((c) => c.id)).toEqual(presetUsesGlow(p) ? ['emissive'] : []);
    // Auras show the coverage estimate, and it passes.
    if (p.categories.includes('Aura')) expect(checks.find((c) => c.id === 'coverage')?.status).toBe('pass');
    if (ATTACHMENTS[p.design.attachment].onHead) expect(checks.find((c) => c.id === 'head')?.status).toBe('pass');
  });

  it('has twelve auras, all glowing, each with the 500 Robux note', () => {
    const auras = presetsInCategory('Aura');
    expect(auras).toHaveLength(12);
    for (const p of auras) {
      expect(presetUsesGlow(p)).toBe(true);
      expect(glowNote(p)).toMatch(/500 Robux/);
    }
  });

  it('uses glow sparingly outside auras and explains the 500 Robux fee', () => {
    const glowing = ACCESSORY_PRESETS.filter((p) => presetUsesGlow(p) && !p.categories.includes('Aura'));
    expect(glowing.length).toBeGreaterThan(0);
    expect(glowing.length).toBeLessThanOrEqual(4);
    expect(glowNote(glowing[0]!)).toMatch(/500 Robux/);
    expect(glowNote(preset('royal-crown'))).toBeNull();
  });
});

describe('creating from a preset', () => {
  it('deep-copies with new ids, so editing the copy never touches the library', () => {
    const p = preset('cat-ear-headphones');
    const before = JSON.stringify(p.design);
    const a = instantiatePreset(p);
    const b = instantiatePreset(p);
    expect(a.attachment).toBe(p.design.attachment);
    expect(a.palette).toEqual(p.design.palette);
    expect(a.palette).not.toBe(p.design.palette);
    a.parts.forEach((part, i) => {
      const src = p.design.parts[i]!;
      expect(part.id).not.toBe(src.id);
      expect(part.id).not.toBe(b.parts[i]!.id);
      expect(part.position).toEqual(src.position);
      expect(part.position).not.toBe(src.position);
      expect(part.rotation).not.toBe(src.rotation);
      expect({ ...part, id: src.id }).toEqual(src);
    });
    a.palette.primary = '#000000';
    a.parts[0]!.position[0] = 2;
    a.parts[0]!.name = 'Changed';
    expect(JSON.stringify(p.design)).toBe(before);
  });

  it('replace swaps everything; merge appends parts and keeps attachment and colours', () => {
    const mine: AccessoryDesign = { ...emptyAccessory('HatAttachment'), parts: [createPart('cap')] };
    const crown = preset('royal-crown');

    const replaced = applyPreset(mine, crown, 'replace');
    expect(replaced.dropped).toBe(0);
    expect(replaced.design.parts.map((x) => x.kind)).toEqual(crown.design.parts.map((x) => x.kind));
    expect(replaced.design.palette).toEqual(crown.design.palette);

    const merged = applyPreset(mine, crown, 'merge');
    expect(merged.design.parts.map((x) => x.kind)).toEqual(['cap', ...crown.design.parts.map((x) => x.kind)]);
    expect(merged.design.parts[0]).toBe(mine.parts[0]);
    expect(merged.design.palette).toEqual(mine.palette);
    expect(merged.design.attachment).toBe('HatAttachment');
    expect(merged.design.parts[1]!.position).toEqual(crown.design.parts[0]!.position);
    expect(mine.parts).toHaveLength(1);
  });

  it('merging into an empty accessory takes the whole preset', () => {
    const wings = preset('bat-wings');
    const { design } = applyPreset(emptyAccessory('HatAttachment'), wings, 'merge');
    expect(design.attachment).toBe('BodyBackAttachment');
    expect(design.palette).toEqual(wings.design.palette);
  });

  it('merge moves parts made for another attachment so they stay in place on the avatar', () => {
    const mine: AccessoryDesign = { ...emptyAccessory('FaceFrontAttachment'), parts: [createPart('mask')] };
    const horns = preset('demon-horns');
    const { design } = applyPreset(mine, horns, 'merge');
    const from = ATTACHMENTS.HatAttachment.position;
    const to = ATTACHMENTS.FaceFrontAttachment.position;
    const src = horns.design.parts[0]!.position;
    design.parts[1]!.position.forEach((v, i) => expect(v).toBeCloseTo(src[i]! + from[i]! - to[i]!, 3));
  });

  it('merge stops at the part limit and reports what was left out', () => {
    const full: AccessoryDesign = { ...emptyAccessory(), parts: Array.from({ length: MAX_ACCESSORY_PARTS - 1 }, () => createPart('halo')) };
    const p = preset('flower-crown');
    const { design, dropped } = applyPreset(full, p, 'merge');
    expect(design.parts).toHaveLength(MAX_ACCESSORY_PARTS);
    expect(dropped).toBe(p.design.parts.length - 1);
  });
});

describe('preset thumbnails', () => {
  it('are keyed by id and version, and fall back to the flat card without WebGL', async () => {
    const p = preset('star-halo');
    expect(presetThumbKey(p)).toBe(`star-halo@2#${PRESET_THUMBS_VERSION}`);
    expect(PRESET_THUMBS_VERSION).toBeGreaterThanOrEqual(2);
    expect(presetThumbKey({ ...p, version: 3 })).not.toBe(presetThumbKey(p));
    // jsdom has no WebGL.
    await expect(presetThumbnail(p)).resolves.toBeNull();
    expect(presetThumbnail(p)).toBe(presetThumbnail(p));
  });
});
