// Account deletion (spec §13 "user data deletion workflow"). Pure logic with injected dependencies so it is
// unit-tested in src/modules/sync/deleteAccount.test.ts; wired to Supabase in ../delete-account/index.ts.

export interface DeleteAccountDeps {
  /** Returns the user id for a valid access token, or null. */
  verifyUser(token: string): Promise<string | null>;
  /** Lists entries directly inside a Storage folder of the private "assets" bucket. Folders have `isFolder: true`. */
  listFolder(path: string): Promise<{ name: string; isFolder: boolean }[]>;
  removeFiles(paths: string[]): Promise<void>;
  /** Deletes the auth user; every table row cascades from auth.users (see the migrations). */
  deleteUser(userId: string): Promise<void>;
}

export interface DeleteAccountResult {
  status: number;
  body: { ok: boolean; error?: string; removedFiles?: number };
}

const BATCH = 100;

async function collectFiles(deps: DeleteAccountDeps, folder: string, depth: number): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await deps.listFolder(folder)) {
    const path = `${folder}/${entry.name}`;
    if (entry.isFolder) {
      if (depth > 0) out.push(...(await collectFiles(deps, path, depth - 1)));
    } else {
      out.push(path);
    }
  }
  return out;
}

export async function handleDeleteAccount(
  req: { method: string; headers: Record<string, string | undefined> },
  deps: DeleteAccountDeps,
): Promise<DeleteAccountResult> {
  if (req.method !== 'POST') return { status: 405, body: { ok: false, error: 'Use POST.' } };
  const auth = req.headers.authorization ?? '';
  const token = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  if (!token) return { status: 401, body: { ok: false, error: 'Sign in first.' } };
  const userId = await deps.verifyUser(token).catch(() => null);
  if (!userId) return { status: 401, body: { ok: false, error: 'Your sign-in expired. Sign in again.' } };
  try {
    // Files first: once the user is gone nothing could find them again. Layout: <user>/<project>/<asset>.
    const files = await collectFiles(deps, userId, 2);
    for (let i = 0; i < files.length; i += BATCH) await deps.removeFiles(files.slice(i, i + BATCH));
    await deps.deleteUser(userId);
    return { status: 200, body: { ok: true, removedFiles: files.length } };
  } catch {
    // Details stay in the server logs; the user gets a safe message.
    return { status: 500, body: { ok: false, error: 'Couldn’t delete the account right now. Please try again later.' } };
  }
}
