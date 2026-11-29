import { useId, useState, type FormEvent } from 'react';
import { CLOTHING_TYPE_LIST, type ClothingTypeInfo } from '../core/clothing';
import { createProject, defaultProjectName } from '../core/projects';
import { href, navigate } from '../shared/router';
import { Button, CardButton, Dialog, useToast } from '../shared/ui';
import { useProjectList } from '../shared/useProjects';

const ICON: Record<ClothingTypeInfo['type'], string> = { tshirt: '👕', shirt: '🧥', pants: '👖' };

export function CreateScreen() {
  const list = useProjectList();
  const toast = useToast();
  const [chosen, setChosen] = useState<ClothingTypeInfo | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const nameId = useId();

  const choose = (t: ClothingTypeInfo) => {
    if (!t.editorAvailable) {
      toast.show(t.unavailableReason ?? 'Not available yet.');
      return;
    }
    setName(defaultProjectName(t.type, list.status === 'ready' ? list.data : []));
    setChosen(t);
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!chosen) return;
    setBusy(true);
    try {
      const doc = await createProject(chosen.type, name);
      navigate(`/edit/${doc.id}`);
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Couldn’t create the project.', 'error');
      setBusy(false);
    }
  };

  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <h1>Create</h1>
      </header>
      <a className="af-card af-start-template af-start-guided" data-tour="create-guided" href={href('/guided')}>
        <span className="af-type-icon" aria-hidden="true">
          🧭
        </span>
        <span>
          <strong>Guided: make one step by step</strong>
          <span className="muted small" style={{ display: 'block' }}>
            Pick a type, a style and colours. Best for beginners.
          </span>
        </span>
      </a>
      <a className="af-card af-start-template" href={href('/templates')}>
        <span className="af-type-icon" aria-hidden="true">
          ✨
        </span>
        <span>
          <strong>Start from a template</strong>
          <span className="muted small" style={{ display: 'block' }}>
            Ready-made designs you can recolour and change.
          </span>
        </span>
      </a>
      <p className="muted">Or start from scratch. What would you like to make?</p>
      <div className="stack">
        {CLOTHING_TYPE_LIST.map((t) => (
          <CardButton key={t.type} className="af-type-card" data-tour={`create-${t.type}`} aria-disabled={!t.editorAvailable} onClick={() => choose(t)}>
            <span className="af-type-icon" aria-hidden="true">
              {ICON[t.type]}
            </span>
            <span>
              <strong>{t.label}</strong>
              <span className="muted small" style={{ display: 'block' }}>
                {t.description}
              </span>
              {!t.editorAvailable && <span className="af-badge">Coming soon</span>}
            </span>
          </CardButton>
        ))}
      </div>

      <Dialog open={chosen !== null} onClose={() => !busy && setChosen(null)} title={`New ${chosen?.label ?? ''}`}>
        <form className="stack" onSubmit={create}>
          <div className="af-field">
            <label htmlFor={nameId}>Project name</label>
            <input id={nameId} className="af-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="af-dialog-actions">
            <Button variant="secondary" onClick={() => setChosen(null)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy ? 'Creating…' : 'Create'}
            </Button>
          </div>
        </form>
      </Dialog>
    </main>
  );
}
