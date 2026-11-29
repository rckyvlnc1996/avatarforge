import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { authRedirectUrl, readSupabaseConfig, type SupabaseConfig } from './config';

export interface AuthUser {
  id: string;
  email: string;
  emailConfirmed: boolean;
}

export type AuthStatus =
  /** Supabase isn't configured: the app works fully offline, without accounts. */
  | 'local'
  | 'loading'
  | 'signed-out'
  | 'signed-in'
  /** User followed a password-reset link and must choose a new password. */
  | 'recovering';

export interface AuthResult {
  ok: boolean;
  message: string;
}

export interface AuthApi {
  status: AuthStatus;
  user: AuthUser | null;
  signUp(email: string, password: string): Promise<AuthResult>;
  signIn(email: string, password: string): Promise<AuthResult>;
  signOut(): Promise<AuthResult>;
  sendPasswordReset(email: string): Promise<AuthResult>;
  updatePassword(password: string): Promise<AuthResult>;
  /** The Supabase client (loaded on demand), or null in local mode. Used by cloud sync. */
  getClient(): Promise<SupabaseClient> | null;
  /**
   * Deletes the account and everything stored for it in the cloud (server function `delete-account`), then signs out.
   * Designs saved on this phone are not touched.
   */
  deleteAccount(): Promise<AuthResult>;
}

const AuthContext = createContext<AuthApi | null>(null);

let clientPromise: Promise<SupabaseClient> | null = null;
/** Lazily loads supabase-js so it never weighs down startup or local mode. */
function getClient(config: SupabaseConfig): Promise<SupabaseClient> {
  clientPromise ??= import('@supabase/supabase-js').then(({ createClient }) =>
    createClient(config.url, config.anonKey, {
      auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    }),
  );
  return clientPromise;
}

function toUser(u: { id: string; email?: string | null; email_confirmed_at?: string | null } | null | undefined): AuthUser | null {
  if (!u) return null;
  return { id: u.id, email: u.email ?? '', emailConfirmed: Boolean(u.email_confirmed_at) };
}

/** Turns errors into messages a beginner can act on. */
export function friendlyAuthError(err: unknown): string {
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (/invalid login credentials/i.test(msg)) return 'That email and password don’t match. Check them and try again.';
  if (/email not confirmed/i.test(msg)) return 'Please confirm your email first — check your inbox for the link.';
  if (/already registered|already exists/i.test(msg)) return 'An account with this email already exists. Try signing in.';
  if (/password should be at least|weak password/i.test(msg)) return 'Choose a longer password (at least 8 characters).';
  if (/rate limit|too many/i.test(msg)) return 'Too many attempts. Wait a minute and try again.';
  if (/failed to fetch|network|load failed/i.test(msg) || (typeof navigator !== 'undefined' && !navigator.onLine))
    return 'You appear to be offline. Connect to the internet and try again.';
  return msg ? `Something went wrong: ${msg}` : 'Something went wrong. Please try again.';
}

const LOCAL_MODE_RESULT: AuthResult = {
  ok: false,
  message: 'Accounts aren’t set up for this copy of AvatarForge yet. Your work is saved on this device.',
};

const ENV_CONFIG = readSupabaseConfig();

export function AuthProvider({ children, config = ENV_CONFIG }: { children: ReactNode; config?: SupabaseConfig | null }) {
  const [status, setStatus] = useState<AuthStatus>(config ? 'loading' : 'local');
  const [user, setUser] = useState<AuthUser | null>(null);

  useEffect(() => {
    if (!config) return;
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;
    getClient(config)
      .then(async (client) => {
        const { data } = client.auth.onAuthStateChange((event, session) => {
          if (cancelled) return;
          setUser(toUser(session?.user));
          if (event === 'PASSWORD_RECOVERY') setStatus('recovering');
          else setStatus((prev) => (prev === 'recovering' && session ? 'recovering' : session ? 'signed-in' : 'signed-out'));
        });
        unsubscribe = () => data.subscription.unsubscribe();
        const { data: sessionData } = await client.auth.getSession();
        if (cancelled) return;
        setUser(toUser(sessionData.session?.user));
        setStatus((prev) => (prev === 'recovering' ? prev : sessionData.session ? 'signed-in' : 'signed-out'));
      })
      .catch((err: unknown) => {
        console.error('Could not start accounts:', err);
        if (!cancelled) setStatus('signed-out');
      });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, [config]);

  const run = useCallback(
    async (fn: (client: SupabaseClient) => Promise<AuthResult>): Promise<AuthResult> => {
      if (!config) return LOCAL_MODE_RESULT;
      try {
        return await fn(await getClient(config));
      } catch (err) {
        return { ok: false, message: friendlyAuthError(err) };
      }
    },
    [config],
  );

  const api = useMemo<AuthApi>(
    () => ({
      status,
      user,
      signUp: (email, password) =>
        run(async (c) => {
          const { data, error } = await c.auth.signUp({ email, password, options: { emailRedirectTo: authRedirectUrl() } });
          if (error) return { ok: false, message: friendlyAuthError(error) };
          return data.session
            ? { ok: true, message: 'Account created. You’re signed in.' }
            : { ok: true, message: 'Almost done! We sent a confirmation link to your email. Open it to activate your account.' };
        }),
      signIn: (email, password) =>
        run(async (c) => {
          const { error } = await c.auth.signInWithPassword({ email, password });
          return error ? { ok: false, message: friendlyAuthError(error) } : { ok: true, message: 'Signed in.' };
        }),
      signOut: () =>
        run(async (c) => {
          const { error } = await c.auth.signOut();
          return error ? { ok: false, message: friendlyAuthError(error) } : { ok: true, message: 'Signed out.' };
        }),
      sendPasswordReset: (email) =>
        run(async (c) => {
          const { error } = await c.auth.resetPasswordForEmail(email, { redirectTo: authRedirectUrl() });
          return error
            ? { ok: false, message: friendlyAuthError(error) }
            : { ok: true, message: 'If an account exists for that email, a reset link is on its way.' };
        }),
      getClient: () => (config ? getClient(config) : null),
      deleteAccount: () =>
        run(async (c) => {
          const { error } = await c.functions.invoke('delete-account', { method: 'POST' });
          if (error) {
            const status = (error as { context?: { status?: number } }).context?.status;
            if (status === 404) return { ok: false, message: 'Account deletion isn’t available yet: the server function hasn’t been deployed.' };
            return { ok: false, message: friendlyAuthError(error) };
          }
          await c.auth.signOut().catch(() => undefined);
          return { ok: true, message: 'Your account and cloud backups were deleted. Designs on this phone are still here.' };
        }),
      updatePassword: (password) =>
        run(async (c) => {
          const { error } = await c.auth.updateUser({ password });
          if (error) return { ok: false, message: friendlyAuthError(error) };
          setStatus('signed-in');
          return { ok: true, message: 'Password updated.' };
        }),
    }),
    [status, user, run, config],
  );

  return <AuthContext.Provider value={api}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthApi {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
