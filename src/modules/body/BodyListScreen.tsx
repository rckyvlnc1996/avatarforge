import { useEffect, useId, useState, type FormEvent } from 'react';
import { href, navigate } from '../shared/router';
import { Button, buttonClass, ConfirmDialog, Dialog, EmptyState, Spinner, useToast } from '../shared/ui';
import { BODY_PRESETS, newBodyDesign, type BodyDesign, type BodyPreset } from './design';
import { deleteBody, listBodies, putBody } from './store';
import './body.css';

/** Copy shared by the list and the studio: what these characters are, and what they are not. */
export function GameCharacterNotice() {
  return (
    <div className="body-notice" role="note">
      <strong>Game characters, not Marketplace bodies.</strong>
      <p className="small">
        Shape an original blocky character for your own Roblox games, for example as a StarterCharacter after rigging it in Studio. Avatar
        bodies sold on the Marketplace are different: they need rigging, cages, a dynamic head and Roblox’s bundle requirements, which
        AvatarForge doesn’t make. To see clothing on the body shapes players pick in the avatar editor, use “Shape” in any 3D preview.
      </p>
    </div>
  );
}

/** `#/body`: the Body Morph Studio's character list and "New character". */
export function BodyListScreen() {
  const toast = useToast();
  const [list, setList] = useState<BodyDesign[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('My character');
  const [preset, setPreset] = useState<BodyPreset>(BODY_PRESETS[0]!);
  const [busy, setBusy] = useState(false);
  const [toDelete, setToDelete] = useState<BodyDesign | null>(null);
  const nameId = useId();

  useEffect(() => {
    let alive = true;
    listBodies()
      .then((l) => alive && setList(l))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, []);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const doc = await putBody(newBodyDesign(name, preset));
      navigate(`/body/${doc.id}`);
    } catch {
      toast.show('Couldn’t save the character on this device.', 'error');
      setBusy(false);
    }
  };

  const remove = async () => {
    const doc = toDelete;
    setToDelete(null);
    if (!doc) return;
    try {
      await deleteBody(doc.id);
      setList((l) => l?.filter((d) => d.id !== doc.id) ?? null);
      toast.show(`Deleted “${doc.name}”.`);
    } catch {
      toast.show('Couldn’t delete the character.', 'error');
    }
  };

  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <a className={buttonClass({ variant: 'ghost', icon: true })} href={href('/create')} aria-label="Back to Create">
          ←
        </a>
        <h1>Body Morph Studio</h1>
      </header>
      <GameCharacterNotice />
      <Button block onClick={() => setCreating(true)}>
        New character
      </Button>
      <p className="small muted">Characters are saved on this device only (no cloud backup yet).</p>
      {list === null ? (
        <Spinner label="Loading characters" />
      ) : list.length === 0 ? (
        <EmptyState icon="🧍" title="No characters yet">
          Start from a preset like Chibi, Hero or Tank, then shape every part.
        </EmptyState>
      ) : (
        <ul className="body-list" aria-label="Your characters">
          {list.map((d) => (
            <li key={d.id} className="af-card row body-list-item">
              <a className="body-list-link" href={href(`/body/${d.id}`)}>
                <span className="body-swatch" style={{ background: d.skin }} aria-hidden="true" />
                <span>
                  <strong>{d.name}</strong>
                  <span className="small muted" style={{ display: 'block' }}>
                    Edited {new Date(d.updatedAt).toLocaleDateString()}
                  </span>
                </span>
              </a>
              <Button variant="ghost" icon aria-label={`Delete ${d.name}`} onClick={() => setToDelete(d)}>
                🗑
              </Button>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={creating} onClose={() => !busy && setCreating(false)} title="New character">
        <form className="stack" onSubmit={create}>
          <div className="af-field">
            <label htmlFor={nameId}>Name</label>
            <input id={nameId} className="af-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="body-presets" role="group" aria-label="Start from">
            {BODY_PRESETS.map((p) => (
              <button key={p.id} type="button" className="af-chip body-preset" aria-pressed={preset.id === p.id} onClick={() => setPreset(p)}>
                <span aria-hidden="true">{p.icon}</span> {p.label}
              </button>
            ))}
          </div>
          <p className="small muted">{preset.note}</p>
          <div className="af-dialog-actions">
            <Button variant="secondary" onClick={() => setCreating(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy ? 'Creating…' : 'Create'}
            </Button>
          </div>
        </form>
      </Dialog>
      <ConfirmDialog
        open={toDelete !== null}
        title="Delete character?"
        message={`“${toDelete?.name ?? ''}” will be removed from this device. This can’t be undone.`}
        confirmLabel="Delete"
        danger
        onConfirm={() => void remove()}
        onCancel={() => setToDelete(null)}
      />
    </main>
  );
}
