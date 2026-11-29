import { useId, useState } from 'react';
import { useAuth } from '../auth';
import { relativeTime } from '../shared/ProjectCard';
import { useSync, type ConflictChoice, type ConflictInfo } from '../shared/syncContext';
import { useOnline } from '../shared/useOnline';
import { Button, Card, Dialog, useToast } from '../shared/ui';

/** Cloud backup status, "Sync now" / "Restore from cloud", and choosing a version when two devices disagree. */
export function CloudCard() {
  const sync = useSync();
  const online = useOnline();
  const toast = useToast();
  const [choosing, setChoosing] = useState<ConflictInfo | null>(null);
  if (!sync?.available) return null;

  const status = sync.running
    ? sync.progress && sync.progress.total > 0
      ? `Backing up… ${sync.progress.done} of ${sync.progress.total}`
      : 'Checking for changes…'
    : !online
      ? 'Offline. Changes will back up when you reconnect.'
      : sync.lastError
        ? sync.lastError
        : sync.lastSyncedAt
          ? `Up to date · checked ${relativeTime(sync.lastSyncedAt)}`
          : 'Not backed up yet.';

  const syncNow = async () => {
    await sync.syncNow();
  };

  return (
    <Card className="stack">
      <h3 style={{ margin: 0 }}>Cloud backup</h3>
      <p className="muted small" style={{ margin: 0 }}>
        Your designs are saved on this phone first and backed up to your account, so you can get them back on a new phone. Only you can see
        them.
      </p>
      <p role="status" aria-live="polite" className={sync.lastError ? 'af-form-error' : 'muted'} style={{ margin: 0 }}>
        {status}
      </p>
      {sync.errorCount > 0 && !sync.running && (
        <p className="muted small" style={{ margin: 0 }}>
          {sync.errorCount === 1 ? '1 design' : `${sync.errorCount} designs`} couldn’t back up yet. It will retry automatically; the reason is
          shown on the design in your Library.
        </p>
      )}
      <div className="af-sync-row">
        <Button variant="secondary" onClick={syncNow} disabled={sync.running || !online}>
          Sync now
        </Button>
        <Button
          variant="ghost"
          disabled={sync.running || !online}
          onClick={async () => {
            await sync.syncNow();
            toast.show('Checked the cloud. Any designs from your account are now on this phone.', 'info');
          }}
        >
          Restore from cloud
        </Button>
      </div>

      {sync.conflicts.length > 0 && (
        <>
          <h4 style={{ margin: 'var(--space-2) 0 0' }}>Choose which version to keep</h4>
          <ul className="af-sync-list">
            {sync.conflicts.map((c) => (
              <li key={c.projectId}>
                <strong>{c.name}</strong>
                <span className="muted small">
                  {c.remoteDeleted
                    ? 'You edited this here, but it was deleted on another device.'
                    : `Changed here and on another device${c.remoteUpdatedAt ? ` (${relativeTime(c.remoteUpdatedAt)})` : ''}.`}
                </span>
                <Button variant="primary" onClick={() => setChoosing(c)}>
                  Choose
                </Button>
              </li>
            ))}
          </ul>
        </>
      )}

      <ConflictDialog
        conflict={choosing}
        onClose={() => setChoosing(null)}
        onChoose={async (choice) => {
          if (!choosing) return;
          try {
            await sync.resolve(choosing.projectId, choice);
            toast.show(choice === 'both' ? 'Kept both versions.' : 'Done. Your choice is saved.', 'info');
            setChoosing(null);
          } catch (err) {
            toast.show(err instanceof Error ? err.message : 'Couldn’t save your choice. Try again.', 'error');
          }
        }}
      />
    </Card>
  );
}

function ConflictDialog({ conflict, onClose, onChoose }: { conflict: ConflictInfo | null; onClose: () => void; onChoose: (c: ConflictChoice) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const choose = async (c: ConflictChoice) => {
    setBusy(true);
    try {
      await onChoose(c);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={conflict !== null} onClose={onClose} title={conflict ? `“${conflict.name}”` : 'Choose a version'}>
      <div className="stack">
        <p className="muted small" style={{ margin: 0 }}>
          {conflict?.remoteDeleted
            ? 'This design was deleted on another device after you edited it here.'
            : 'This design was changed on this phone and on another device. Nothing has been overwritten yet.'}
        </p>
        <Button variant="primary" block disabled={busy} onClick={() => choose('mine')}>
          {conflict?.remoteDeleted ? 'Keep it (back it up again)' : 'Keep this phone’s version'}
        </Button>
        <Button variant="secondary" block disabled={busy} onClick={() => choose('cloud')}>
          {conflict?.remoteDeleted ? 'Delete it here too' : 'Use the other device’s version'}
        </Button>
        {!conflict?.remoteDeleted && (
          <Button variant="secondary" block disabled={busy} onClick={() => choose('both')}>
            Keep both (as two designs)
          </Button>
        )}
        <p className="muted small" style={{ margin: 0 }}>
          {conflict?.remoteDeleted
            ? 'Deleting keeps nothing; keeping it puts it back in your cloud backup.'
            : 'The version you don’t keep stays in the design’s history, so you can still go back.'}
        </p>
      </div>
    </Dialog>
  );
}

/** Account deletion with a typed confirmation (spec §13: user data deletion workflow). */
export function DeleteAccount() {
  const auth = useAuth();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  if (auth.status !== 'signed-in' || !auth.user) return null;
  const userId = auth.user.id;

  const confirm = async () => {
    setBusy(true);
    setError(null);
    const result = await auth.deleteAccount();
    if (result.ok) {
      const { forgetAccountSync } = await import('../sync/engine');
      await forgetAccountSync(userId).catch(() => undefined);
      setOpen(false);
      toast.show(result.message, 'info');
    } else {
      setError(result.message);
    }
    setBusy(false);
  };

  return (
    <>
      <Button variant="danger" onClick={() => setOpen(true)}>
        Delete account
      </Button>
      <Dialog open={open} onClose={() => !busy && setOpen(false)} title="Delete your account?">
        <div className="stack">
          <p className="muted small" style={{ margin: 0 }}>
            This permanently deletes your account and every design and picture backed up in the cloud. It can’t be undone. Designs saved on this
            phone stay here.
          </p>
          <div className="af-field">
            <label htmlFor={inputId}>Type DELETE to confirm</label>
            <input id={inputId} className="af-input" value={typed} autoComplete="off" autoCapitalize="characters" onChange={(e) => setTyped(e.target.value)} />
          </div>
          {error && (
            <p className="af-form-error" role="alert" style={{ margin: 0 }}>
              {error}
            </p>
          )}
          <Button variant="danger" block disabled={busy || typed.trim() !== 'DELETE'} onClick={confirm}>
            {busy ? 'Deleting…' : 'Delete my account'}
          </Button>
          <Button variant="ghost" block disabled={busy} onClick={() => setOpen(false)}>
            Cancel
          </Button>
        </div>
      </Dialog>
    </>
  );
}
