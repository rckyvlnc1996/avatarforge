import { describe, expect, it, vi } from 'vitest';
import { handleDeleteAccount, type DeleteAccountDeps } from '../../../supabase/functions/_shared/deleteAccount.ts';

const USER = '11111111-1111-4111-8111-111111111111';

function deps(overrides: Partial<DeleteAccountDeps> = {}): DeleteAccountDeps {
  const tree: Record<string, { name: string; isFolder: boolean }[]> = {
    [USER]: [{ name: 'p1', isFolder: true }, { name: 'p2', isFolder: true }],
    [`${USER}/p1`]: [{ name: 'a.png', isFolder: false }, { name: 'b.png', isFolder: false }],
    [`${USER}/p2`]: [{ name: 'c.webp', isFolder: false }],
  };
  return {
    verifyUser: vi.fn(async (t: string) => (t === 'good' ? USER : null)),
    listFolder: vi.fn(async (p: string) => tree[p] ?? []),
    removeFiles: vi.fn(async () => undefined),
    deleteUser: vi.fn(async () => undefined),
    ...overrides,
  };
}

describe('delete-account function', () => {
  it('needs a valid sign-in', async () => {
    const d = deps();
    expect((await handleDeleteAccount({ method: 'POST', headers: {} }, d)).status).toBe(401);
    expect((await handleDeleteAccount({ method: 'POST', headers: { authorization: 'Bearer bad' } }, d)).status).toBe(401);
    expect((await handleDeleteAccount({ method: 'GET', headers: { authorization: 'Bearer good' } }, d)).status).toBe(405);
    expect(d.deleteUser).not.toHaveBeenCalled();
  });

  it('removes only the caller’s files, then the user', async () => {
    const d = deps();
    const res = await handleDeleteAccount({ method: 'POST', headers: { authorization: 'Bearer good' } }, d);
    expect(res).toEqual({ status: 200, body: { ok: true, removedFiles: 3 } });
    expect(d.removeFiles).toHaveBeenCalledWith([`${USER}/p1/a.png`, `${USER}/p1/b.png`, `${USER}/p2/c.webp`]);
    expect(d.deleteUser).toHaveBeenCalledWith(USER);
  });

  it('keeps the user if files can’t be removed, with a safe message', async () => {
    const d = deps({ removeFiles: vi.fn(async () => Promise.reject(new Error('storage down: secret detail'))) });
    const res = await handleDeleteAccount({ method: 'POST', headers: { authorization: 'Bearer good' } }, d);
    expect(res.status).toBe(500);
    expect(res.body.error).not.toMatch(/secret/);
    expect(d.deleteUser).not.toHaveBeenCalled();
  });
});
