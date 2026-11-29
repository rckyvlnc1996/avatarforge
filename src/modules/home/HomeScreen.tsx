import { useAuth } from '../auth';
import { buttonClass, Card } from '../shared/ui';
import { href } from '../shared/router';

export function HomeScreen() {
  const auth = useAuth();
  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <h1>AvatarForge</h1>
      </header>
      <p className="muted">Design Roblox clothing right on your phone.</p>

      <a className={buttonClass({ variant: 'primary', block: true, size: 'lg' })} href={href('/create')}>
        + Create New Design
      </a>

      <section className="af-section" aria-labelledby="home-start">
        <h2 id="home-start">Start here</h2>
        <Card>
          <h3>How it works</h3>
          <ol className="muted" style={{ margin: 0, paddingLeft: 'var(--space-5)' }}>
            <li>Pick what to make: a T-shirt, Shirt or Pants.</li>
            <li>Design it with touch tools.</li>
            <li>Save — your work is kept on this phone, even offline.</li>
          </ol>
        </Card>
      </section>

      {auth.status === 'signed-out' && (
        <section className="af-section">
          <Card>
            <h3>Back up your work</h3>
            <p className="muted small">Create a free account in Profile to keep your projects safe in the cloud.</p>
            <a className={buttonClass({ variant: 'secondary' })} href={href('/profile')}>
              Go to Profile
            </a>
          </Card>
        </section>
      )}
    </main>
  );
}
