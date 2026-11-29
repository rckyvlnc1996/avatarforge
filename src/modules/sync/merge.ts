import type { MemberClock } from '../core/storage';

/**
 * Merge rules for the small things that sync besides projects (collections and Academy progress). They are
 * order-independent (merging A into B gives the same result as B into A), so two devices always end up agreeing,
 * whatever order their changes arrive in. The database applies the same rules in triggers
 * (supabase/migrations/20261201090000_library_sync.sql), so a write based on an older read can't undo a newer change.
 */

/** Later of two ISO times (null = never). */
export function later(a: string | null, b: string | null): string | null {
  if (a === null) return b;
  if (b === null) return a;
  return a > b ? a : b;
}

/** A project is in a collection when it was added after it was last removed (a tie counts as removed). */
export function isMember(c: MemberClock | undefined): boolean {
  return !!c && c.addedAt !== null && (c.removedAt === null || c.addedAt > c.removedAt);
}

export function mergeClock(a: MemberClock | undefined, b: MemberClock | undefined): MemberClock {
  return { addedAt: later(a?.addedAt ?? null, b?.addedAt ?? null), removedAt: later(a?.removedAt ?? null, b?.removedAt ?? null) };
}

export const sameClock = (a: MemberClock | undefined, b: MemberClock | undefined): boolean =>
  (a?.addedAt ?? null) === (b?.addedAt ?? null) && (a?.removedAt ?? null) === (b?.removedAt ?? null);

export interface CollectionSide {
  name: string;
  nameUpdatedAt: string;
  members: Record<string, MemberClock>;
  /** Display order of the projects in it. */
  order: string[];
}

/**
 * Name: last writer wins (ties go to the alphabetically later name, so both devices pick the same one).
 * Membership: union of both sides' adds and removals; the latest add or removal of each project decides.
 * Order: this device's order first, then projects only the other side has, in its order.
 */
export function mergeCollection(local: CollectionSide, remote: CollectionSide): CollectionSide {
  const remoteWins =
    remote.nameUpdatedAt > local.nameUpdatedAt || (remote.nameUpdatedAt === local.nameUpdatedAt && remote.name > local.name);
  const members: Record<string, MemberClock> = {};
  for (const id of new Set([...Object.keys(local.members), ...Object.keys(remote.members)])) {
    members[id] = mergeClock(local.members[id], remote.members[id]);
  }
  const order: string[] = [];
  for (const id of [...local.order, ...remote.order, ...Object.keys(members).sort()]) {
    if (isMember(members[id]) && !order.includes(id)) order.push(id);
  }
  return {
    name: remoteWins ? remote.name : local.name,
    nameUpdatedAt: remoteWins ? remote.nameUpdatedAt : local.nameUpdatedAt,
    members,
    order,
  };
}

/** Latest time anything in the collection changed (used to decide whether a deletion elsewhere still applies). */
export function lastChange(side: Pick<CollectionSide, 'nameUpdatedAt' | 'members'>): string {
  let at = side.nameUpdatedAt;
  for (const c of Object.values(side.members)) at = later(later(at, c.addedAt), c.removedAt) ?? at;
  return at;
}

export interface ProgressEntry {
  step: number;
  completed: boolean;
  updatedAt: string;
}

/** Academy progress per tutorial: the furthest step reached, completed if completed on either side. */
export function mergeProgressEntry(a: ProgressEntry | undefined, b: ProgressEntry | undefined): ProgressEntry {
  if (!a) return b!;
  if (!b) return a;
  return { step: Math.max(a.step, b.step), completed: a.completed || b.completed, updatedAt: later(a.updatedAt, b.updatedAt) ?? '' };
}

export function mergeProgress(a: Record<string, ProgressEntry>, b: Record<string, ProgressEntry>): Record<string, ProgressEntry> {
  const out: Record<string, ProgressEntry> = {};
  for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) out[id] = mergeProgressEntry(a[id], b[id]);
  return out;
}
