import { useEffect, useId, useState } from 'react';
import { CLOTHING_TYPES } from '../core/clothing';
import { editPath, projectTypeLabel, restoreVersion } from '../core/projects';
import { listVersions, type VersionRecord } from '../core/storage';
import { ProjectThumb, relativeTime, SaveIndicator } from '../shared/ProjectCard';
import { navigate } from '../shared/router';
import { StatusBadge } from '../shared/StatusBadge';
import { BottomSheet, Button, Card, ConfirmDialog, EmptyState, Spinner, useToast } from '../shared/ui';
import { useProjectSession, type ProjectSessionApi } from '../shared/useProjects';
import { ExportHistory } from '../export/ExportHistory';
import { ProjectActionsSheet } from './ProjectActions';

const REASON_LABEL: Record<VersionRecord['reason'], string> = {
  created: 'Created',
  autosave: 'Autosaved',
  'before-restore': 'Before a restore',
  manual: 'Saved',
  'before-sync': 'Before taking the cloud version',
};

function VersionHistory({ session, open, onClose }: { session: ProjectSessionApi; open: boolean; onClose: () => void }) {
  const [versions, setVersions] = useState<VersionRecord[] | null>(null);
  const [confirm, setConfirm] = useState<VersionRecord | null>(null);
  const toast = useToast();
  const projectId = session.doc.id;
  const flush = session.flush;

  useEffect(() => {
    if (!open) return;
    let alive = true;
    // Save pending edits first so the list and any restore start from the latest state.
    flush()
      .then(() => listVersions(projectId))
      .then((v) => alive && setVersions(v))
      .catch(() => alive && setVersions([]));
    return () => {
      alive = false;
    };
  }, [open, projectId, flush]);

  const doRestore = async (v: VersionRecord) => {
    setConfirm(null);
    onClose();
    try {
      await session.flush();
      const restored = await restoreVersion(v.id);
      session.replace(restored);
      toast.show('Version restored. Your previous state was kept in history.');
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Couldn’t restore that version.', 'error');
    }
  };

  return (
    <>
      <BottomSheet open={open && confirm === null} onClose={onClose} title="Version history">
        {versions === null && <Spinner label="Loading versions" />}
        {versions?.length === 0 && <p className="muted">No earlier versions yet.</p>}
        {versions?.map((v) => (
          <div key={v.id} className="af-version">
            <div>
              <div>{REASON_LABEL[v.reason]}</div>
              <div className="muted small">
                {new Date(v.createdAt).toLocaleString()} · “{v.document.name}”
              </div>
            </div>
            <Button variant="secondary" onClick={() => setConfirm(v)}>
              Restore
            </Button>
          </div>
        ))}
      </BottomSheet>
      <ConfirmDialog
        open={confirm !== null}
        title="Restore this version?"
        message="Your project will go back to how it was then. The current state is saved in history first, so you can undo this."
        confirmLabel="Restore"
        onCancel={() => setConfirm(null)}
        onConfirm={() => confirm && void doRestore(confirm)}
      />
    </>
  );
}

function ProjectDetails({ session }: { session: ProjectSessionApi }) {
  const { doc, update } = session;
  const info = CLOTHING_TYPES[doc.clothingType];
  const [sheet, setSheet] = useState<'actions' | 'history' | null>(null);
  const nameId = useId();
  const descId = useId();
  const colorId = useId();

  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <Button variant="ghost" icon aria-label="Back to projects" onClick={() => navigate('/projects')}>
          ←
        </Button>
        <h1 style={{ fontSize: 'var(--text-xl)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.name}</h1>
        <SaveIndicator state={session.saveState} error={session.saveError} />
        <Button variant="ghost" icon aria-label="Project options" onClick={() => setSheet('actions')}>
          ⋯
        </Button>
      </header>
      {session.saveState === 'error' && (
        <p className="af-form-error" role="alert">
          {session.saveError} We’ll keep trying; don’t close the app yet.
        </p>
      )}

      <ProjectThumb doc={doc} large />

      <div className="stack" style={{ marginTop: 'var(--space-4)' }}>
        <Card className="stack">
          <p className="muted small" style={{ margin: 0 }}>
            {doc.body
              ? `${projectTypeLabel(doc)} · made in the Body Morph Studio`
              : doc.accessory
              ? `${projectTypeLabel(doc)} · ${doc.accessory.parts.length} part${doc.accessory.parts.length === 1 ? '' : 's'}`
              : `${info.label} · ${doc.canvas.width} × ${doc.canvas.height} px · ${doc.layers.length} layer${doc.layers.length === 1 ? '' : 's'}`}
          </p>
          {doc.body ? (
            <Button block size="lg" onClick={() => void session.flush().then(() => navigate(editPath(doc)))}>
              Open in Body Morph Studio
            </Button>
          ) : doc.accessory ? (
            <Button block size="lg" onClick={() => void session.flush().then(() => navigate(editPath(doc)))}>
              Open in 3D Accessory Studio
            </Button>
          ) : info.editorAvailable ? (
            <>
              <Button block size="lg" onClick={() => navigate(`/edit/${doc.id}`)}>
                Open in editor
              </Button>
              <Button variant="secondary" block onClick={() => navigate(`/preview/${doc.id}`)}>
                View on 3D avatar
              </Button>
              <Button variant="secondary" block onClick={() => void session.flush().then(() => navigate(`/export/${doc.id}`))}>
                Export & download
              </Button>
              <Button variant="secondary" block data-tour="project-product" onClick={() => void session.flush().then(() => navigate(`/product/${doc.id}`))}>
                Product page: pictures, variations, outfits
              </Button>
              <Button variant="secondary" block data-tour="project-publish" onClick={() => void session.flush().then(() => navigate(`/publish/${doc.id}`))}>
                Publish on Roblox · <StatusBadge status={doc.metadata.publishStatus} />
              </Button>
            </>
          ) : (
            <p className="small" style={{ margin: 0 }}>
              {info.unavailableReason}
            </p>
          )}
        </Card>

        <Card className="stack">
          <div className="af-field">
            <label htmlFor={nameId}>Name</label>
            <input
              id={nameId}
              className="af-input"
              value={doc.name}
              maxLength={80}
              onChange={(e) => update((d) => ({ ...d, name: e.target.value }))}
              onBlur={() => {
                if (!doc.name.trim()) update((d) => ({ ...d, name: 'Untitled design' }));
              }}
            />
          </div>
          <div className="af-field">
            <label htmlFor={descId}>Description (optional)</label>
            <textarea
              id={descId}
              className="af-textarea"
              value={doc.description}
              maxLength={1000}
              placeholder="What’s this design about?"
              onChange={(e) => update((d) => ({ ...d, description: e.target.value }))}
            />
          </div>
          {!doc.body && (
          <div className="af-field">
            <label htmlFor={colorId}>Background colour</label>
            <div className="row">
              <input
                id={colorId}
                type="color"
                className="af-color-input"
                value={doc.canvas.background ?? '#ffffff'}
                onChange={(e) => update((d) => ({ ...d, canvas: { ...d.canvas, background: e.target.value } }))}
              />
              <Button
                variant="secondary"
                aria-pressed={doc.canvas.background === null}
                onClick={() => update((d) => ({ ...d, canvas: { ...d.canvas, background: null } }))}
              >
                Transparent
              </Button>
            </div>
          </div>
          )}
        </Card>

        <Button variant="secondary" block onClick={() => setSheet('history')}>
          Version history
        </Button>
        <Card className="stack">
          <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>Export history</h2>
          <ExportHistory projectId={doc.id} limit={5} />
        </Card>
        <p className="muted small">
          Created {new Date(doc.createdAt).toLocaleDateString()} · edited {relativeTime(doc.updatedAt)}
        </p>
      </div>

      <ProjectActionsSheet
        doc={sheet === 'actions' ? doc : null}
        onClose={() => setSheet(null)}
        flush={session.flush}
        onRenamed={(name) => update((d) => ({ ...d, name: name || d.name }))}
        onToggle={(key, value) => update((d) => ({ ...d, metadata: { ...d.metadata, [key]: value } }))}
        afterDelete={() => navigate('/projects', { replace: true })}
      />
      <VersionHistory session={session} open={sheet === 'history'} onClose={() => setSheet(null)} />
    </main>
  );
}

export function ProjectScreen({ id }: { id: string }) {
  const session = useProjectSession(id);
  if (session.status === 'loading') return <Spinner label="Opening project" />;
  if (session.status === 'error') {
    return (
      <main className="af-screen">
        <EmptyState
          icon="🗂️"
          title="Project not found"
          action={
            <Button onClick={() => navigate('/projects')} variant="primary">
              Back to projects
            </Button>
          }
        >
          {session.message}
        </EmptyState>
      </main>
    );
  }
  return <ProjectDetails session={session.data} />;
}
