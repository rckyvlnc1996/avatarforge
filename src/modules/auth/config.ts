/**
 * Public Supabase configuration. Both values are safe to ship to the browser:
 * the anon key only grants what Row Level Security allows.
 * Server secrets (service-role key, AI provider keys) never appear in frontend code.
 */
export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export function readSupabaseConfig(
  env: { VITE_SUPABASE_URL?: string; VITE_SUPABASE_ANON_KEY?: string } = import.meta.env,
): SupabaseConfig | null {
  const url = env.VITE_SUPABASE_URL?.trim();
  const anonKey = env.VITE_SUPABASE_ANON_KEY?.trim();
  if (!url || !anonKey) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.hostname !== 'localhost' && parsed.hostname !== '127.0.0.1') return null;
  } catch {
    return null;
  }
  return { url, anonKey };
}

/** Where Supabase sends users back after email verification or password reset. */
export function authRedirectUrl(): string {
  return `${window.location.origin}${window.location.pathname}`;
}
