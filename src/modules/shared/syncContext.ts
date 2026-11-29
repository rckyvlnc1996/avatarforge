import { createContext, useContext } from 'react';

/**
 * Cloud sync status shared with the whole app. The provider lives in the `sync` module; this file only holds the
 * shape so shared components (project cards, banners) can show it without importing the sync engine.
 */

/** What a project card shows about its cloud backup. */
export type CloudBadge = 'backed-up' | 'waiting' | 'syncing' | 'error' | 'conflict';

export interface ProjectSyncInfo {
  badge: CloudBadge;
  /** Error to show (for 'error'). */
  error: string | null;
}

export interface ConflictInfo {
  projectId: string;
  name: string;
  /** The cloud copy was deleted on another device. */
  remoteDeleted: boolean;
  remoteUpdatedAt: string;
}

export type ConflictChoice = 'mine' | 'cloud' | 'both';

export interface SyncApi {
  /** Signed in with cloud backup available. */
  available: boolean;
  running: boolean;
  /** "3 of 5" while running. */
  progress: { done: number; total: number } | null;
  lastSyncedAt: string | null;
  /** Problem with the whole run (offline, server not set up…). */
  lastError: string | null;
  conflicts: ConflictInfo[];
  errorCount: number;
  /** Cloud badge for a project, or null when it isn't backed up by this account. */
  projectInfo(projectId: string, ownerId: string | null, cloud: string): ProjectSyncInfo | null;
  /** Runs a sync now, ignoring retry back-off (also used for "Restore from cloud"). */
  syncNow(): Promise<void>;
  resolve(projectId: string, choice: ConflictChoice): Promise<void>;
}

export const SyncContext = createContext<SyncApi | null>(null);

/** Null when there is no sync provider (local mode, tests). */
export function useSync(): SyncApi | null {
  return useContext(SyncContext);
}
