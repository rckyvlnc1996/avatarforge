import { describe, expect, it } from 'vitest';
import { createProjectDocument } from '../core/schema';
import { applyArt, artOf, History, referencedAssets, type ArtState } from './history';
import { makeFill, makePaint } from './layers';

const state = (n: number): ArtState => ({ layers: [makeFill(`#00000${n}`, { x: 0, y: 0, width: 1, height: 1 })], background: null });

describe('History', () => {
  it('undoes and redoes in order, and a new change clears redo', () => {
    const h = new History();
    const s0 = state(0), s1 = state(1), s2 = state(2);
    h.push(s0);
    h.push(s1);
    expect(h.undo(s2)).toBe(s1);
    expect(h.undo(s1)).toBe(s0);
    expect(h.undo(s0)).toBeNull();
    expect(h.redo(s0)).toBe(s1);
    expect(h.canRedo).toBe(true);
    h.push(s1);
    expect(h.canRedo).toBe(false);
  });

  it('is memory-bounded and ignores duplicate snapshots', () => {
    const h = new History(3);
    const s = state(0);
    h.push(s);
    h.push(s);
    for (let i = 0; i < 10; i++) h.push(state(i));
    let count = 0;
    let cur = state(9);
    for (let next = h.undo(cur); next; next = h.undo(cur)) {
      cur = next;
      count++;
    }
    expect(count).toBe(3);
  });

  it('only touches artwork (layers + background), not name or metadata', () => {
    const doc = createProjectDocument('shirt', 'Mine');
    const art = state(1);
    const out = applyArt({ ...doc, name: 'Renamed' }, { ...art, background: '#123456' });
    expect(out.name).toBe('Renamed');
    expect(out.layers).toBe(art.layers);
    expect(out.canvas).toEqual({ width: 585, height: 559, background: '#123456' });
    expect(artOf(out).background).toBe('#123456');
  });

  it('lists assets that undo may still need', () => {
    const paint = makePaint('p1', { width: 10, height: 10 });
    expect([...referencedAssets([{ layers: [paint], background: null }, state(1)])]).toEqual(['p1']);
  });
});
