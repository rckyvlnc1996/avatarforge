/** Sync failures and the short messages shown for them (shared by the project and library sync). */

export class SyncError extends Error {
  constructor(message: string, readonly retryable = true) {
    super(message);
    this.name = 'SyncError';
  }
}

/** Turns any failure into a short message a beginner can act on. */
export function friendlySyncError(err: unknown): string {
  if (err instanceof SyncError) return err.message;
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/failed to fetch|network|load failed|fetch failed|timeout/i.test(msg)) return 'Couldn’t reach the cloud. It will try again when you’re online.';
  if (/jwt|not authorized|unauthorized|401|invalid claim/i.test(msg)) return 'Your sign-in expired. Sign in again to keep backing up.';
  if (/row-level security|permission denied|42501|403/i.test(msg)) return 'The cloud refused this change. Try signing out and in again.';
  if (/relation .* does not exist|42P01|schema cache|PGRST20/i.test(msg)) return 'Cloud backup isn’t set up on the server yet (database not deployed).';
  if (/quota|storage space/i.test(msg)) return 'This phone is out of storage space.';
  return 'Something went wrong while backing up. It will try again.';
}

const BASE_RETRY_MS = 5_000;
const MAX_RETRY_MS = 10 * 60_000;

/** When to try again after `failures` failures in a row (exponential back-off; errors that won't fix themselves wait longest). */
export function retryAt(now: Date, failures: number, err: unknown): string {
  const retryable = !(err instanceof SyncError) || err.retryable;
  const delay = retryable ? Math.min(MAX_RETRY_MS, BASE_RETRY_MS * 2 ** (failures - 1)) : MAX_RETRY_MS;
  return new Date(now.getTime() + delay).toISOString();
}
