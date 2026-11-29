import { describe, expect, it } from 'vitest';
import { stampCollection, type CollectionRecord } from '../core/storage';
import { isMember, lastChange, mergeCollection, mergeProgress, type CollectionSide } from './merge';

const T1 = '2026-12-01T10:00:00.000Z';
const T2 = '2026-12-01T11:00:00.000Z';
const T3 = '2026-12-01T12:00:00.000Z';

const side = (name: string, nameUpdatedAt: string, members: CollectionSide['members'], order = Object.keys(members)): CollectionSide => ({
  name,
  nameUpdatedAt,
  members,
  order: order.filter((id) => isMember(members[id])),
});

describe('collection merge rules', () => {
  it('keeps the newer name (last writer wins) and agrees on ties', () => {
    expect(mergeCollection(side('Mine', T2, {}), side('Theirs', T1, {})).name).toBe('Mine');
    expect(mergeCollection(side('Mine', T1, {}), side('Theirs', T2, {})).name).toBe('Theirs');
    // Same time on both devices: both pick the same name whichever side merges.
    expect(mergeCollection(side('A', T1, {}), side('B', T1, {})).name).toBe('B');
    expect(mergeCollection(side('B', T1, {}), side('A', T1, {})).name).toBe('B');
  });

  it('unions membership and lets the later add or removal of each project win', () => {
    const mine = side('C', T1, { p1: { addedAt: T1, removedAt: null }, p2: { addedAt: T1, removedAt: T3 } });
    const theirs = side('C', T1, { p2: { addedAt: T2, removedAt: null }, p3: { addedAt: T2, removedAt: null } });
    const merged = mergeCollection(mine, theirs);
    expect(merged.order).toEqual(['p1', 'p3']); // p2 was removed here after it was (re)added there
    expect(merged.members.p2).toEqual({ addedAt: T2, removedAt: T3 });
    // Re-adding after a removal brings it back.
    const readded = mergeCollection(merged, side('C', T1, { p2: { addedAt: '2026-12-02T00:00:00.000Z', removedAt: null } }));
    expect(readded.order).toEqual(['p1', 'p3', 'p2']);
    // Order-independent.
    expect(mergeCollection(theirs, mine).members).toEqual(merged.members);
  });

  it('reports the last change for deletion checks', () => {
    expect(lastChange(side('C', T1, { p: { addedAt: T2, removedAt: T3 } }))).toBe(T3);
  });
});

describe('collection clocks', () => {
  const base: CollectionRecord = { id: 'c', name: 'Drop', projectIds: ['a'], createdAt: T1, updatedAt: T1 };

  it('stamps renames, additions and removal tombstones', () => {
    const created = stampCollection(undefined, base, T1);
    expect(created.nameUpdatedAt).toBe(T1);
    expect(created.members).toEqual({ a: { addedAt: T1, removedAt: null } });
    const changed = stampCollection(created, { ...created, name: 'Drop 2', projectIds: ['b'], updatedAt: T2 }, T2);
    expect(changed.nameUpdatedAt).toBe(T2);
    expect(changed.members).toEqual({ a: { addedAt: T1, removedAt: T2 }, b: { addedAt: T2, removedAt: null } });
    const readded = stampCollection(changed, { ...changed, projectIds: ['b', 'a'], updatedAt: T3 }, T3);
    expect(readded.members?.a).toEqual({ addedAt: T3, removedAt: T2 });
    expect(readded.nameUpdatedAt).toBe(T2);
  });

  it('gives two changes in the same millisecond different times (so sync never misses the second)', () => {
    const created = stampCollection(undefined, base, T1);
    const removed = stampCollection(created, { ...created, projectIds: [], updatedAt: T1 }, T1);
    expect(removed.updatedAt > T1).toBe(true);
    expect(isMember(removed.members?.a)).toBe(false);
  });

  it('fills in clocks for collections saved before sync existed', () => {
    const stamped = stampCollection(base, { ...base, projectIds: [], updatedAt: T2 }, T2);
    expect(stamped.members).toEqual({ a: { addedAt: T1, removedAt: T2 } });
  });
});

describe('Academy progress merge', () => {
  it('keeps the furthest step and completed if either side completed', () => {
    const merged = mergeProgress(
      { a: { step: 4, completed: false, updatedAt: T1 }, b: { step: 0, completed: true, updatedAt: T3 } },
      { a: { step: 2, completed: true, updatedAt: T2 }, c: { step: 1, completed: false, updatedAt: T1 } },
    );
    expect(merged).toEqual({
      a: { step: 4, completed: true, updatedAt: T2 },
      b: { step: 0, completed: true, updatedAt: T3 },
      c: { step: 1, completed: false, updatedAt: T1 },
    });
  });
});
