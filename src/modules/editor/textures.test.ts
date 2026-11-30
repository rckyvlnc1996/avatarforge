import { describe, expect, it } from 'vitest';
import { TEXTURE_KINDS } from '../core/schema';
import { cachedTextureAlpha, textureAlpha } from './textures';

describe('procedural fabric textures', () => {
  for (const kind of TEXTURE_KINDS) {
    it(`${kind}: same seed gives the same pixels, another seed differs`, () => {
      const a = textureAlpha(kind, 8, 42);
      const b = textureAlpha(kind, 8, 42);
      expect(a.side).toBeGreaterThanOrEqual(8);
      expect(a.side).toBeLessThanOrEqual(128);
      expect(a.alpha.length).toBe(a.side * a.side);
      expect(Array.from(b.alpha)).toEqual(Array.from(a.alpha));
      const c = textureAlpha(kind, 8, 43);
      expect(Array.from(c.alpha)).not.toEqual(Array.from(a.alpha));
      // Not blank and not solid.
      const set = new Set(a.alpha);
      expect(set.size).toBeGreaterThan(4);
    });
  }

  it('caches a generated tile', () => {
    expect(cachedTextureAlpha('noise', 8, 1)).toBe(cachedTextureAlpha('noise', 8, 1));
  });
});
