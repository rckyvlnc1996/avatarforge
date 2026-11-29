import { useId, useState } from 'react';
import { addToCollection, createCollection, deleteCollection, outfitMembers, removeFromCollection, renameCollection } from '../core/product';
import type { ProjectDocument } from '../core/schema';
import type { CollectionRecord } from '../core/storage';
import { AvatarThumb } from '../avatar-preview/AvatarThumb';
import { ProjectCard, ProjectThumb } from '../shared/ProjectCard';
import { href, navigate } from '../shared/router';
import { BottomSheet, Button, Card, ConfirmDialog, Dialog, EmptyState, Spinner, useToast } from '../shared/ui';
import { useProjectList } from '../shared/useProjects';
import { useCollections } from './useCollections';
import './products.css';

const errMsg = (e: unknown, fallback: string) => (e instanceof Error ? e.message : fallback);

function NameDialog({ open, title, initial, onClose, onSave }: { open: boolean; title: string; initial: string; onClose: () => void; onSave: (name: string) => Promise<void> }) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const id = useId();
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <form
        className="stack"
        onSubmit={(e) => {
          e.preventDefault();
          setBusy(true);
          void onSave(name).finally(() => setBusy(false));
        }}
      >
        <div className="af-field">
          <label htmlFor={id}>Collection name</label>
          <input id={id} className="af-input" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="e.g. Summer drop" />
        </div>
        <div className="row">
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy || !name.trim()}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

/** `#/collections` lists collections; `#/collections/<id>` shows one. */
export function CollectionsScreen({ id }: { id?: string }) {
  return id ? <CollectionView key={id} id={id} /> : <CollectionList />;
}

function CollectionList() {
  const collections = useCollections();
  const list = useProjectList();
  const toast = useToast();
  const [creating, setCreating] = useState(false);
  const projects = list.status === 'ready' ? list.data : [];

  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <Button variant="ghost" icon aria-label="Back to projects" onClick={() => navigate('/projects')}>
          ←
        </Button>
        <h1>Collections</h1>
        <Button onClick={() => setCreating(true)}>+ New</Button>
      </header>
      <p className="muted" style={{ marginTop: 0 }}>
        Group designs you’ll release together, like a seasonal drop or an outfit line. A design can be in several collections.
      </p>
      {collections.status === 'loading' && <Spinner label="Loading collections" />}
      {collections.status === 'error' && <EmptyState icon="⚠️" title="Couldn’t load collections">{collections.message}</EmptyState>}
      {collections.status === 'ready' && collections.data.length === 0 && (
        <EmptyState icon="🗂️" title="No collections yet" action={<Button onClick={() => setCreating(true)}>Make a collection</Button>}>
          Collections keep your products organised.
        </EmptyState>
      )}
      {collections.status === 'ready' && collections.data.length > 0 && (
        <div className="stack">
          {collections.data.map((c) => {
            const members = c.projectIds.map((pid) => projects.find((p) => p.id === pid)).filter((p): p is ProjectDocument => Boolean(p));
            return (
              <a key={c.id} className="af-card af-collection-card" href={href(`/collections/${c.id}`)}>
                <span className="af-collection-thumbs" aria-hidden="true">
                  {members.slice(0, 3).map((p) => (
                    <ProjectThumb key={p.id} doc={p} />
                  ))}
                </span>
                <span>
                  <strong>{c.name}</strong>
                  <span className="muted small" style={{ display: 'block' }}>
                    {members.length} design{members.length === 1 ? '' : 's'}
                  </span>
                </span>
              </a>
            );
          })}
        </div>
      )}
      {creating && (
        <NameDialog
          open
          title="New collection"
          initial=""
          onClose={() => setCreating(false)}
          onSave={async (name) => {
            try {
              const c = await createCollection(name);
              setCreating(false);
              navigate(`/collections/${c.id}`);
            } catch (e) {
              toast.show(errMsg(e, 'Couldn’t make the collection.'), 'error');
            }
          }}
        />
      )}
    </main>
  );
}

/** Groups a collection's projects into outfit sets (2+ members of the same set inside this collection). */
export function outfitGroups(members: ProjectDocument[]): ProjectDocument[][] {
  const groups = new Map<string, ProjectDocument[]>();
  for (const p of members) {
    if (!p.product.outfitId) continue;
    groups.set(p.product.outfitId, [...(groups.get(p.product.outfitId) ?? []), p]);
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

function CollectionView({ id }: { id: string }) {
  const collections = useCollections();
  const list = useProjectList();
  const toast = useToast();
  const [renaming, setRenaming] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [adding, setAdding] = useState(false);

  if (collections.status === 'loading' || list.status === 'loading') return <Spinner label="Opening collection" />;
  const collection: CollectionRecord | undefined = collections.status === 'ready' ? collections.data.find((c) => c.id === id) : undefined;
  if (!collection) {
    return (
      <main className="af-screen">
        <EmptyState icon="🧭" title="Collection not found" action={<a className="af-btn af-btn--primary" href="#/collections">See collections</a>}>
          It may have been deleted.
        </EmptyState>
      </main>
    );
  }
  const projects = list.status === 'ready' ? list.data : [];
  const members = collection.projectIds.map((pid) => projects.find((p) => p.id === pid)).filter((p): p is ProjectDocument => Boolean(p));
  const others = projects.filter((p) => !collection.projectIds.includes(p.id) && !p.metadata.archived);
  const sets = outfitGroups(members);

  const act = (action: Promise<unknown>, fallback: string) => void action.catch((e: unknown) => toast.show(errMsg(e, fallback), 'error'));

  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <Button variant="ghost" icon aria-label="Back to collections" onClick={() => navigate('/collections')}>
          ←
        </Button>
        <h1 style={{ fontSize: 'var(--text-xl)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{collection.name}</h1>
        <Button variant="secondary" onClick={() => setAdding(true)}>
          + Add
        </Button>
      </header>

      {members.length === 0 ? (
        <EmptyState icon="🗂️" title="This collection is empty" action={<Button onClick={() => setAdding(true)}>Add designs</Button>}>
          Add designs you want to release together.
        </EmptyState>
      ) : (
        <div className="af-project-grid">
          {members.map((p) => (
            <div key={p.id} className="af-collection-member">
              <ProjectCard doc={p} thumb={<AvatarThumb doc={p} fallback={<ProjectThumb doc={p} />} />} />
              <div className="row">
                <a className="af-btn af-btn--ghost" href={href(`/product/${p.id}`)}>
                  Product
                </a>
                <Button variant="ghost" aria-label={`Remove ${p.name} from this collection`} onClick={() => act(removeFromCollection(collection.id, p.id), 'Couldn’t remove it.')}>
                  Remove
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}

      {sets.length > 0 && (
        <Card className="stack" style={{ marginTop: 'var(--space-4)' }}>
          <h2 className="af-card-title">Outfit sets</h2>
          {sets.map((set) => (
            <div key={set[0]!.product.outfitId} className="af-outfit-row">
              <span className="af-collection-thumbs" aria-hidden="true">
                {set.slice(0, 3).map((p) => (
                  <ProjectThumb key={p.id} doc={p} />
                ))}
              </span>
              <span className="small">{set.map((p) => p.name).join(' + ')}</span>
              <Button variant="secondary" onClick={() => navigate(`/preview/${set[0]!.id}?with=${set[1]!.id}`)}>
                Wear together
              </Button>
            </div>
          ))}
        </Card>
      )}

      <div className="stack" style={{ marginTop: 'var(--space-4)' }}>
        <Button variant="secondary" block onClick={() => setRenaming(true)}>
          Rename collection
        </Button>
        <Button variant="danger" block onClick={() => setConfirmDelete(true)}>
          Delete collection
        </Button>
      </div>

      <BottomSheet open={adding} onClose={() => setAdding(false)} title="Add designs">
        {others.length === 0 ? (
          <p className="muted">Every design is already in this collection.</p>
        ) : (
          <div className="stack">
            {others.map((p) => (
              <button key={p.id} type="button" className="af-sheet-item af-add-member" onClick={() => act(addToCollection(collection.id, p.id), 'Couldn’t add it.')}>
                <ProjectThumb doc={p} />
                <span>
                  {p.name}
                  {outfitMembers(p, projects).length > 0 && <span className="af-badge">Outfit</span>}
                </span>
              </button>
            ))}
          </div>
        )}
      </BottomSheet>
      {renaming && (
        <NameDialog
          open
          title="Rename collection"
          initial={collection.name}
          onClose={() => setRenaming(false)}
          onSave={async (name) => {
            try {
              await renameCollection(collection.id, name);
              setRenaming(false);
            } catch (e) {
              toast.show(errMsg(e, 'Couldn’t rename it.'), 'error');
            }
          }}
        />
      )}
      <ConfirmDialog
        open={confirmDelete}
        title="Delete this collection?"
        message="The designs inside stay in your projects. Only the collection is removed."
        confirmLabel="Delete collection"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          setConfirmDelete(false);
          act(
            deleteCollection(collection.id).then(() => navigate('/collections', { replace: true })),
            'Couldn’t delete the collection.',
          );
        }}
      />
    </main>
  );
}
