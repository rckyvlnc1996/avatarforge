import { useEffect, useState } from 'react';
import { AuthForms, NewPasswordForm, useAuth } from '../auth';
import { AvatarThumb } from '../avatar-preview/AvatarThumb';
import { Button, Card, Spinner, useToast } from '../shared/ui';
import { useProjectList } from '../shared/useProjects';
import { CloudCard, DeleteAccount } from './CloudCard';
import './profile.css';

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 ** 2) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 ** 3) return `${(n / 1024 ** 2).toFixed(1)} MB`;
  return `${(n / 1024 ** 3).toFixed(2)} GB`;
}

/** StorageManager is missing on some older or embedded browsers, despite the DOM typings. */
function storageManager(): Partial<StorageManager> | undefined {
  return (navigator as Navigator & { storage?: Partial<StorageManager> }).storage;
}

function StorageInfo() {
  const [estimate, setEstimate] = useState<{ usage: number; quota: number } | null | 'unsupported'>(() =>
    typeof storageManager()?.estimate === 'function' ? null : 'unsupported',
  );
  const [persisted, setPersisted] = useState<boolean | null>(null);

  useEffect(() => {
    const storage = storageManager();
    if (typeof storage?.estimate !== 'function') return;
    storage
      .estimate()
      .then((e) => setEstimate({ usage: e.usage ?? 0, quota: e.quota ?? 0 }))
      .catch(() => setEstimate('unsupported'));
    if (typeof storage.persisted === 'function') {
      storage.persisted().then(setPersisted).catch(() => setPersisted(null));
    }
  }, []);

  const requestPersist = async () => {
    const storage = storageManager();
    if (typeof storage?.persist !== 'function') return;
    setPersisted(await storage.persist());
  };

  return (
    <Card>
      <h2>Storage on this device</h2>
      {estimate === null && <p className="muted">Checking…</p>}
      {estimate === 'unsupported' && <p className="muted">This browser doesn’t report storage usage.</p>}
      {estimate && estimate !== 'unsupported' && (
        <p className="muted">
          Using {formatBytes(estimate.usage)}
          {estimate.quota > 0 && ` of about ${formatBytes(estimate.quota)} available`}.
        </p>
      )}
      {persisted === true && <p className="af-form-ok">Protected: the browser won’t clear your projects automatically.</p>}
      {persisted === false && (
        <>
          <p className="muted small">Ask the browser to keep your projects even when the phone is low on space.</p>
          <Button variant="secondary" onClick={requestPersist}>
            Protect my projects
          </Button>
        </>
      )}
    </Card>
  );
}

function AccountCard() {
  const auth = useAuth();
  const toast = useToast();

  if (auth.status === 'local') {
    return (
      <Card>
        <h2>Account</h2>
        <p className="muted">
          Accounts aren’t set up for this copy of AvatarForge yet, so there’s nothing to sign in to. Everything you make is saved on
          this device and works offline.
        </p>
        <p className="muted small">Cloud backup needs an account, which this copy of the app doesn’t have set up.</p>
      </Card>
    );
  }
  if (auth.status === 'loading') return <Spinner label="Checking your account" />;
  if (auth.status === 'recovering') {
    return (
      <Card>
        <NewPasswordForm />
      </Card>
    );
  }
  if (auth.status === 'signed-in' && auth.user) {
    return (
      <Card className="stack">
        <h2 style={{ margin: 0 }}>Account</h2>
        <p className="muted" style={{ margin: 0 }}>
          Signed in as <strong>{auth.user.email}</strong>
        </p>
        <Button
          variant="secondary"
          onClick={async () => {
            const r = await auth.signOut();
            toast.show(r.message, r.ok ? 'info' : 'error');
          }}
        >
          Sign out
        </Button>
        <DeleteAccount />
      </Card>
    );
  }
  return (
    <Card>
      <h2>Account</h2>
      <p className="muted small">You can design without an account. Sign in to back up your designs to the cloud and get them back on another phone.</p>
      <AuthForms />
    </Card>
  );
}

const ROBLOX_SIDE = new Set(['exported', 'ready-for-submission', 'submitted', 'moderation-pending', 'approved', 'published']);

/** Profile header: your latest design on the avatar and counts from this phone (no social stats). */
function ProfileHero() {
  const auth = useAuth();
  const list = useProjectList();
  const projects = list.status === 'ready' ? list.data.filter((p) => !p.metadata.archived) : [];
  const latest = projects[0];
  const exported = projects.filter((p) => ROBLOX_SIDE.has(p.metadata.publishStatus)).length;
  const published = projects.filter((p) => p.metadata.publishStatus === 'published').length;
  const name = auth.user?.email.split('@')[0] || 'Creator';
  return (
    <section className="af-profile-hero" aria-label="Your stats">
      <div className="af-profile-avatar" aria-hidden="true">
        {latest ? <AvatarThumb doc={latest} fallback={<span className="af-profile-initial">{name.slice(0, 1).toUpperCase()}</span>} /> : <span className="af-profile-initial">{name.slice(0, 1).toUpperCase()}</span>}
      </div>
      <p className="af-profile-name">{name}</p>
      <p className="muted small">{auth.status === 'signed-in' ? 'Signed in' : 'Designing on this phone'}</p>
      <dl className="af-stats">
        <div>
          <dt>Designs</dt>
          <dd>{projects.length}</dd>
        </div>
        <div>
          <dt>Exported</dt>
          <dd>{exported}</dd>
        </div>
        <div>
          <dt>Published</dt>
          <dd>{published}</dd>
        </div>
      </dl>
    </section>
  );
}

export function ProfileScreen() {
  return (
    <main className="af-screen af-profile-screen">
      <header className="af-screen-header">
        <h1>Profile</h1>
      </header>
      <div className="stack">
        <ProfileHero />
        <AccountCard />
        <CloudCard />
        <Card>
          <h2>Forge Academy</h2>
          <p className="muted small">Hands-on tutorials that run inside the app. Your progress is saved on this device.</p>
          <a className="af-btn af-btn--secondary" href="#/academy">
            Open Forge Academy
          </a>
        </Card>
        <StorageInfo />
        <Card>
          <h2>About</h2>
          <p className="muted small">
            AvatarForge is an independent tool and isn’t made by or affiliated with Roblox. Roblox decides creator eligibility, upload
            fees, moderation and Marketplace publishing.
          </p>
          <p className="af-sync-row" style={{ margin: 0 }}>
            <a href="#/privacy">Privacy policy</a>
            <a href="#/terms">Terms of use</a>
          </p>
          <p className="muted small">Version {__APP_VERSION__}</p>
        </Card>
      </div>
    </main>
  );
}
