import { useId, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { Button } from '../shared/ui';
import { useAuth, type AuthResult } from './AuthProvider';

type Mode = 'sign-in' | 'register' | 'reset';

export const MIN_PASSWORD = 8;

function Field({ label, ...input }: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  return (
    <div className="af-field">
      <label htmlFor={id}>{label}</label>
      <input id={id} className="af-input" {...input} />
    </div>
  );
}

function Result({ result }: { result: AuthResult | null }) {
  if (!result) return null;
  return (
    <p className={result.ok ? 'af-form-ok' : 'af-form-error'} role={result.ok ? 'status' : 'alert'}>
      {result.message}
    </p>
  );
}

/** Sign in / register / forgot password. Only rendered when Supabase is configured. */
export function AuthForms() {
  const auth = useAuth();
  const [mode, setMode] = useState<Mode>('sign-in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AuthResult | null>(null);

  const switchMode = (m: Mode) => {
    setMode(m);
    setResult(null);
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (mode === 'register' && password.length < MIN_PASSWORD) {
      setResult({ ok: false, message: `Choose a password with at least ${MIN_PASSWORD} characters.` });
      return;
    }
    setBusy(true);
    setResult(null);
    const trimmed = email.trim();
    const r =
      mode === 'sign-in'
        ? await auth.signIn(trimmed, password)
        : mode === 'register'
          ? await auth.signUp(trimmed, password)
          : await auth.sendPasswordReset(trimmed);
    setBusy(false);
    setResult(r);
    if (r.ok) setPassword('');
  };

  return (
    <form className="stack" onSubmit={submit} noValidate={false}>
      {mode !== 'reset' && (
        <div className="af-segmented" role="group" aria-label="Account action">
          <button type="button" aria-pressed={mode === 'sign-in'} onClick={() => switchMode('sign-in')}>
            Sign in
          </button>
          <button type="button" aria-pressed={mode === 'register'} onClick={() => switchMode('register')}>
            Create account
          </button>
        </div>
      )}
      {mode === 'reset' && <p className="muted">Enter your email and we’ll send you a link to choose a new password.</p>}
      <Field label="Email" type="email" autoComplete="email" inputMode="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
      {mode !== 'reset' && (
        <Field
          label={mode === 'register' ? `Password (at least ${MIN_PASSWORD} characters)` : 'Password'}
          type="password"
          autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
          required
          minLength={mode === 'register' ? MIN_PASSWORD : undefined}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      )}
      <Result result={result} />
      <Button type="submit" block disabled={busy || !email.trim() || (mode !== 'reset' && !password)}>
        {busy ? 'Please wait…' : mode === 'sign-in' ? 'Sign in' : mode === 'register' ? 'Create account' : 'Send reset link'}
      </Button>
      {mode === 'sign-in' && (
        <Button variant="ghost" block onClick={() => switchMode('reset')}>
          Forgot password?
        </Button>
      )}
      {mode === 'reset' && (
        <Button variant="ghost" block onClick={() => switchMode('sign-in')}>
          Back to sign in
        </Button>
      )}
    </form>
  );
}

/** Shown after following a password-reset email link. */
export function NewPasswordForm() {
  const auth = useAuth();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<AuthResult | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password.length < MIN_PASSWORD) {
      setResult({ ok: false, message: `Choose a password with at least ${MIN_PASSWORD} characters.` });
      return;
    }
    setBusy(true);
    setResult(await auth.updatePassword(password));
    setBusy(false);
  };

  return (
    <form className="stack" onSubmit={submit}>
      <h2>Choose a new password</h2>
      <Field label={`New password (at least ${MIN_PASSWORD} characters)`} type="password" autoComplete="new-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
      <Result result={result} />
      <Button type="submit" block disabled={busy || !password}>
        {busy ? 'Saving…' : 'Save new password'}
      </Button>
    </form>
  );
}
