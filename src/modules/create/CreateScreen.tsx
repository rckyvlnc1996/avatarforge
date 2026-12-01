import { useId, useState, type FormEvent } from 'react';
import { CLOTHING_TYPES, type ClothingTypeInfo } from '../core/clothing';
import { createBlankSet } from '../core/product';
import { createAccessoryProject, createProject, defaultProjectName } from '../core/projects';
import { ACCESSORY_ATTACHMENTS, type AccessoryAttachment } from '../core/schema';
import { href, navigate, useRoute } from '../shared/router';
import { Button, CardButton, Dialog, useToast } from '../shared/ui';
import { useProjectList } from '../shared/useProjects';


/** The three main things to make. A T-shirt (square chest picture) is offered separately below, so it's never mistaken for a shirt. */
const PRIMARY: { id: 'shirt' | 'pants' | 'set'; icon: string; title: string; text: string }[] = [
  { id: 'shirt', icon: '🧥', title: 'Shirt', text: 'A top with sleeves: torso and both arms, on Roblox’s shirt template.' },
  { id: 'pants', icon: '👖', title: 'Pants', text: 'Both legs plus the waist and belt area, on Roblox’s pants template.' },
  { id: 'set', icon: '🧥👖', title: 'Set (Shirt + Pants)', text: 'Makes a shirt and matching pants together, linked as one outfit.' },
];

/** Mini drawing for the T-shirt option: a torso with the square picture on its chest. */
export function TshirtGraphicIllustration() {
  return (
    <svg className="af-tshirt-illustration" viewBox="0 0 48 48" width="48" height="48" aria-hidden="true">
      <path d="M14 6 L20 4 Q24 8 28 4 L34 6 L44 14 L39 21 L35 18 L35 44 L13 44 L13 18 L9 21 L4 14 Z" fill="currentColor" opacity="0.25" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <rect x="17" y="14" width="14" height="14" rx="1" fill="#a855f7" stroke="#fff" strokeWidth="1" />
    </svg>
  );
}

export function CreateScreen() {
  const list = useProjectList();
  const toast = useToast();
  const route = useRoute();
  const [chosen, setChosen] = useState<ClothingTypeInfo | 'accessory' | 'set' | null>(() => (route.query.get('new') === 'accessory' ? 'accessory' : null));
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

  const chooseSet = () => {
    const names = new Set(list.status === 'ready' ? list.data.map((p) => p.name) : []);
    let n = 'My outfit';
    for (let i = 2; names.has(`${n} shirt`) || names.has(`${n} pants`); i++) n = `My outfit ${i}`;
    setName(n);
    setChosen('set');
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
      if (chosen === 'set') {
        const { shirt } = await createBlankSet(name);
        toast.show('Set created: shirt + pants');
        navigate(`/edit/${shirt.id}`);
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
        {PRIMARY.map((c) => (
          <CardButton
            key={c.id}
            className="af-type-card"
            data-tour={`create-${c.id}`}
            onClick={() => (c.id === 'set' ? chooseSet() : choose(CLOTHING_TYPES[c.id]))}
          >
            <span className="af-type-icon" aria-hidden="true">
              {c.icon}
            </span>
            <span>
              <strong>{c.title}</strong>
              <span className="muted small" style={{ display: 'block' }}>
                {c.text}
              </span>
            </span>
          </CardButton>
        ))}
        <p className="muted small" style={{ margin: 'var(--space-2) 0 0' }}>
          More to make
        </p>
        <CardButton className="af-type-card af-type-card--secondary" data-tour="create-tshirt" onClick={() => choose(CLOTHING_TYPES.tshirt)}>
          <span className="af-type-icon" aria-hidden="true">
            <TshirtGraphicIllustration />
          </span>
          <span>
            <strong>T-shirt graphic</strong>
            <span className="muted small" style={{ display: 'block' }}>
              A square picture shown on the chest (no sleeves). Worn on top of any shirt.
            </span>
          </span>
        </CardButton>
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
        <a className="af-card af-type-card af-type-card--secondary" href={href('/body')} style={{ textDecoration: 'none' }}>
          <span className="af-type-icon" aria-hidden="true">
            🧍
          </span>
          <span>
            <strong>Game character (Body Morph Studio)</strong>
            <span className="muted small" style={{ display: 'block' }}>
              Shape an original blocky character for your own games and export a GLB. Not a Marketplace avatar body.
            </span>
          </span>
        </a>
      </div>

      <Dialog open={chosen !== null} onClose={() => !busy && setChosen(null)} title={chosen === 'accessory' ? 'New 3D Accessory' : chosen === 'set' ? 'New set: Shirt + Pants' : chosen?.type === 'tshirt' ? 'New T-shirt graphic' : `New ${chosen?.label.replace('Classic ', '') ?? ''}`}>
        <form className="stack" onSubmit={create}>
          <div className="af-field">
            <label htmlFor={nameId}>{chosen === 'set' ? 'Outfit name' : 'Project name'}</label>
            <input id={nameId} className="af-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </div>
          {chosen === 'set' && <span className="muted small">Creates “{name.trim() || 'My outfit'} shirt” and “{name.trim() || 'My outfit'} pants”, linked as one outfit. The shirt opens first.</span>}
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
