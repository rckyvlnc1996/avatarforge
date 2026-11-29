import { navigate } from '../shared/router';
import { Button, Card } from '../shared/ui';
import type { Tutorial } from './engine';
import { exitTutorial, startTutorial, useAcademy } from './store';
import { TUTORIALS } from './tutorials';
import './academy.css';

/** Where each tutorial's first step happens, so starting one also takes you there. */
const START_AT: Record<string, string> = {
  'first-shirt': '/',
  'first-pants': '/',
  'matching-outfit': '/',
  layers: '/projects',
  export: '/',
  'first-upload': '/projects',
};

/** `#/academy`: short hands-on tutorials that run inside the real app. */
export function AcademyScreen() {
  const { session, progress } = useAcademy();

  const begin = (t: Tutorial) => {
    startTutorial(t.id);
    navigate(START_AT[t.id] ?? '/');
  };

  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <h1>Forge Academy</h1>
      </header>
      <p className="muted" style={{ marginTop: 0 }}>
        Learn by doing. Each tutorial points at the real buttons and moves on when you’ve done the step. You can skip or leave any time.
      </p>
      {session && !session.finished && (
        <Card className="row-between" style={{ marginBottom: 'var(--space-3)' }}>
          <span className="small">A tutorial is running.</span>
          <Button variant="secondary" onClick={exitTutorial}>
            Stop it
          </Button>
        </Card>
      )}
      <div className="stack">
        {TUTORIALS.map((t) => {
          const p = progress[t.id];
          const total = t.steps.length;
          const done = p?.completed === true;
          const started = !done && p !== undefined && p.step > 0;
          const pct = done ? 100 : started && total ? Math.round((p.step / total) * 100) : 0;
          return (
            <Card key={t.id} className="af-tutorial">
              <span className="af-tutorial-icon" aria-hidden="true">
                {t.icon}
              </span>
              <span className="af-tutorial-text">
                <strong>{t.title}</strong>
                <span className="muted small" style={{ display: 'block' }}>
                  {t.locked ?? `${t.summary} About ${t.minutes} min.`}
                </span>
                {!t.locked && (
                  <span className="small" style={{ display: 'block' }}>
                    {done ? '✓ Completed' : started ? `Step ${p.step + 1} of ${total}` : 'Not started'}
                  </span>
                )}
                {!t.locked && (
                  <span
                    className="af-tutorial-bar"
                    role="progressbar"
                    aria-label={`${t.title} progress`}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={pct}
                    style={{ display: 'block' }}
                  >
                    <span style={{ width: `${pct}%` }} />
                  </span>
                )}
              </span>
              {t.locked ? (
                <span className="af-badge">Coming soon</span>
              ) : (
                <Button variant={done ? 'secondary' : 'primary'} onClick={() => begin(t)} aria-label={`${done ? 'Do again' : started ? 'Resume' : 'Start'}: ${t.title}`}>
                  {done ? 'Again' : started ? 'Resume' : 'Start'}
                </Button>
              )}
            </Card>
          );
        })}
      </div>
    </main>
  );
}
