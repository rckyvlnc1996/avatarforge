import { useId, useState, type FormEvent } from 'react';
import { CLOTHING_TYPE_LIST, type ClothingTypeInfo } from '../core/clothing';
import { createAccessoryProject, createProject, defaultProjectName } from '../core/projects';
import { ACCESSORY_ATTACHMENTS, type AccessoryAttachment } from '../core/schema';
import { href, navigate, useRoute } from '../shared/router';
import { Button, CardButton, Dialog, useToast } from '../shared/ui';
import { useProjectList } from '../shared/useProjects';

const ICON: Record<ClothingTypeInfo['type'], string> = { tshirt: '👕', shirt: '🧥', pants: '👖' };

export function CreateScreen() {
  const list = useProjectList();
  const toast = useToast();
  const route = useRoute();
  const [chosen, setChosen] = useState<ClothingTypeInfo | 'accessory' | null>(() => (route.query.get('new') === 'accessory' ? 'accessory' : null));
  const [attachment, setAttachment] = useState<AccessoryAttachment>('HatAttachment');
  const attId = useId();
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

  const chooseAccessory = () => {
    const names = new Set(list.status === 'ready' ? list.data.map((p) => p.name) : []);
    let n = 'My accessory';
    for (let i = 2; names.has(n); i++) n = `My accessory ${i}`;
    setName(n);
    setChosen('accessory');
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    if (!chosen) return;
    setBusy(true);
    try {
      if (chosen === 'accessory') {
        const doc = await createAccessoryProject(name, attachment);
        navigate(`/accessory/${doc.id}`, { replace: route.query.has('new') });
        return;
      }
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
        <CardButton className="af-type-card" onClick={chooseAccessory}>
          <span className="af-type-icon" aria-hidden="true">
            👑
          </span>
          <span>
            <strong>3D Accessory</strong>
            <span className="muted small" style={{ display: 'block' }}>
              Hats, horns, halos, wings and more, built from shapes on your avatar. Exports a GLB to finish in Roblox Studio.
            </span>
          </span>
        </CardButton>
      </div>

      <Dialog open={chosen !== null} onClose={() => !busy && setChosen(null)} title={chosen === 'accessory' ? 'New 3D Accessory' : `New ${chosen?.label ?? ''}`}>
        <form className="stack" onSubmit={create}>
          <div className="af-field">
            <label htmlFor={nameId}>Project name</label>
            <input id={nameId} className="af-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </div>
          {chosen === 'accessory' && (
            <div className="af-field">
              <label htmlFor={attId}>Where it attaches</label>
              <select id={attId} className="af-input" value={attachment} onChange={(e) => setAttachment(e.target.value as AccessoryAttachment)}>
                {ACCESSORY_ATTACHMENTS.map((a) => (
                  <option key={a} value={a}>
                    {a.replace('Attachment', '').replace(/([a-z])([A-Z])/g, '$1 $2')} ({a})
                  </option>
                ))}
              </select>
              <span className="muted small">You can change it later. Adding the first part also picks a fitting one.</span>
            </div>
          )}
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
