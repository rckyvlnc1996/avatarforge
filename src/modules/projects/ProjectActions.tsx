import { useId, useState, type FormEvent } from 'react';
import { deleteProject, duplicateProject, editPath, renameProject, setArchived, setFavorite } from '../core/projects';
import type { ProjectDocument } from '../core/schema';
import { navigate } from '../shared/router';
import { BottomSheet, Button, ConfirmDialog, Dialog, useToast } from '../shared/ui';

export function RenameDialog({ doc, open, onClose, onRenamed }: { doc: ProjectDocument; open: boolean; onClose: () => void; onRenamed?: (name: string) => void }) {
  const [name, setName] = useState(doc.name);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const toast = useToast();

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    try {
      if (onRenamed) onRenamed(name.trim());
      else await renameProject(doc.id, name);
      toast.show('Renamed');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t rename.');
    }
  };

  return (
    <Dialog open={open} onClose={onClose} title="Rename project">
      <form className="stack" onSubmit={submit}>
        <div className="af-field">
          <label htmlFor={inputId}>Name</label>
          <input id={inputId} className="af-input" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </div>
        {error && <p className="af-form-error">{error}</p>}
        <div className="af-dialog-actions">
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={!name.trim()}>
            Save
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

type Pending = 'rename' | 'delete' | null;

const OPEN_LABEL: Record<ProjectDocument['projectType'], string> = {
  'classic-clothing': 'Open in editor',
  accessory: 'Open in 3D Accessory Studio',
  body: 'Open in Body Morph Studio',
};

/**
 * Options for one project (bottom sheet). Used from the project list (⋯ / long-press) and the project screen.
 * `onRenamed` lets an open editing session apply the rename itself so autosave can't overwrite it.
 */
export function ProjectActionsSheet({
  doc,
  onClose,
  afterDelete,
  onRenamed,
  onToggle,
  flush,
}: {
  doc: ProjectDocument | null;
  onClose: () => void;
  afterDelete?: () => void;
  onRenamed?: (name: string) => void;
  onToggle?: (key: 'favorite' | 'archived', value: boolean) => void;
  /** Save pending edits first so duplicates are current and deletes can't be undone by a late autosave. */
  flush?: () => Promise<void>;
}) {
  const toast = useToast();
  const [pending, setPending] = useState<Pending>(null);

  if (!doc) return null;

  const fail = (err: unknown) => toast.show(err instanceof Error ? err.message : 'Something went wrong.', 'error');

  const act = async (fn: () => Promise<unknown>, message: string) => {
    onClose();
    try {
      await fn();
      toast.show(message);
    } catch (err) {
      fail(err);
    }
  };

  const toggle = (key: 'favorite' | 'archived') => {
    const value = !doc.metadata[key];
    const msg = key === 'favorite' ? (value ? 'Added to favorites' : 'Removed from favorites') : value ? 'Archived' : 'Moved out of archive';
    if (onToggle) {
      onToggle(key, value);
      onClose();
      toast.show(msg);
      return;
    }
    void act(() => (key === 'favorite' ? setFavorite(doc.id, value) : setArchived(doc.id, value)), msg);
  };

  return (
    <>
      <BottomSheet open={pending === null} onClose={onClose} title={doc.name}>
        <div className="af-sheet-list">
          <button type="button" className="af-sheet-item" onClick={() => navigate(editPath(doc))}>
            {OPEN_LABEL[doc.projectType]}
          </button>
          <button type="button" className="af-sheet-item" onClick={() => navigate(`/projects/${doc.id}`)}>
            Details and version history
          </button>
          {doc.projectType === 'classic-clothing' && (
            <button type="button" className="af-sheet-item" data-tour="project-product" onClick={() => navigate(`/product/${doc.id}`)}>
              Product page: pictures, variations, outfits
            </button>
          )}
          <button type="button" className="af-sheet-item" onClick={() => setPending('rename')}>
            Rename
          </button>
          <button
            type="button"
            className="af-sheet-item"
            onClick={() => void act(async () => {
                await flush?.();
                await duplicateProject(doc.id);
              }, 'Copy created')}
          >
            Duplicate
          </button>
          <button type="button" className="af-sheet-item" onClick={() => toggle('favorite')}>
            {doc.metadata.favorite ? 'Remove from favorites' : 'Add to favorites'}
          </button>
          <button type="button" className="af-sheet-item" onClick={() => toggle('archived')}>
            {doc.metadata.archived ? 'Move out of archive' : 'Archive'}
          </button>
          <button type="button" className="af-sheet-item af-sheet-item--danger" onClick={() => setPending('delete')}>
            Delete…
          </button>
        </div>
      </BottomSheet>
      {pending === 'rename' && (
        <RenameDialog
          doc={doc}
          open
          onRenamed={onRenamed}
          onClose={() => {
            setPending(null);
            onClose();
          }}
        />
      )}
      <ConfirmDialog
        open={pending === 'delete'}
        title={`Delete “${doc.name}”?`}
        message="This removes the project, its images and its version history from this device. This can’t be undone."
        confirmLabel="Delete"
        danger
        onCancel={() => {
          setPending(null);
          onClose();
        }}
        onConfirm={() => {
          setPending(null);
          void act(async () => {
            await flush?.();
            await deleteProject(doc.id);
            afterDelete?.();
          }, 'Project deleted');
        }}
      />
    </>
  );
}
