import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { AuthProvider, friendlyAuthError, useAuth } from './AuthProvider';
import { readSupabaseConfig } from './config';

describe('readSupabaseConfig', () => {
  it('returns null unless both public values are present and the URL is valid', () => {
    expect(readSupabaseConfig({})).toBeNull();
    expect(readSupabaseConfig({ VITE_SUPABASE_URL: 'https://x.supabase.co' })).toBeNull();
    expect(readSupabaseConfig({ VITE_SUPABASE_URL: 'not a url', VITE_SUPABASE_ANON_KEY: 'k' })).toBeNull();
    expect(readSupabaseConfig({ VITE_SUPABASE_URL: 'http://evil.example', VITE_SUPABASE_ANON_KEY: 'k' })).toBeNull();
    expect(readSupabaseConfig({ VITE_SUPABASE_URL: ' https://x.supabase.co ', VITE_SUPABASE_ANON_KEY: ' k ' })).toEqual({
      url: 'https://x.supabase.co',
      anonKey: 'k',
    });
  });
});

describe('friendlyAuthError', () => {
  it('maps common Supabase errors to plain language', () => {
    expect(friendlyAuthError(new Error('Invalid login credentials'))).toMatch(/don’t match/);
    expect(friendlyAuthError(new Error('Email not confirmed'))).toMatch(/confirm your email/);
    expect(friendlyAuthError(new Error('User already registered'))).toMatch(/already exists/);
  });
});

function Probe() {
  const auth = useAuth();
  const [msg, setMsg] = useState('');
  return (
    <>
      <p data-testid="status">{auth.status}</p>
      <button onClick={async () => setMsg((await auth.signIn('a@b.c', 'password123')).message)}>try</button>
      <p data-testid="msg">{msg}</p>
    </>
  );
}

describe('AuthProvider in local mode', () => {
  it('reports local status and refuses auth actions without pretending', async () => {
    render(
      <AuthProvider config={null}>
        <Probe />
      </AuthProvider>,
    );
    expect(screen.getByTestId('status').textContent).toBe('local');
    fireEvent.click(screen.getByRole('button', { name: 'try' }));
    await waitFor(() => expect(screen.getByTestId('msg').textContent).toMatch(/aren’t set up/));
  });
});
