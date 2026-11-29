import { CLOTHING_TYPE_LIST } from '../core/clothing';
import { Card } from '../shared/ui';

export function CreateScreen() {
  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <h1>Create</h1>
      </header>
      <p className="muted">What would you like to make?</p>
      <div className="stack">
        {CLOTHING_TYPE_LIST.map((t) => (
          <Card key={t.type}>
            <h3>{t.label}</h3>
            <p className="muted small">{t.description}</p>
            <p className="small">
              {t.width} × {t.height} pixels
            </p>
          </Card>
        ))}
      </div>
      <p className="muted small" style={{ marginTop: 'var(--space-4)' }}>
        Saving projects is the next feature being built, so new designs can’t be started yet.
      </p>
    </main>
  );
}
