import { useRef, useState } from 'react';
import { editPath, projectTypeLabel } from '../core/projects';
import { ProjectThumb, relativeTime } from '../shared/ProjectCard';
import { href, navigate } from '../shared/router';
import { Button, buttonClass, Card, EmptyState, Spinner, useToast } from '../shared/ui';
import { useProjectList } from '../shared/useProjects';
import { importBackup, MAX_BACKUP_BYTES } from './backup';
import './export.css';

/** `#/export`: Export & publish centre. Pick a project to export, or restore a backup file. */
export function ExportHub() {
  const list = useProjectList();
  const toast = useToast();
  const fileRef = useRef<HTMLInputElement>(null);
  const [restoring, setRestoring] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const projects = list.status === 'ready' ? list.data.filter((p) => !p.metadata.archived) : [];

  const restore = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (file.size > MAX_BACKUP_BYTES) {
      setError('This file is too large to restore on this phone.');
      return;
    }
    setRestoring(true);
    try {
      const doc = await importBackup(await file.text());
      toast.show(`Restored “${doc.name}” as a new project.`);
      navigate(`/projects/${doc.id}`);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : 'Couldn’t restore this backup.');
    } finally {
      setRestoring(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <h1>Export & publish</h1>
      </header>
      <p className="muted">Check a design, save the PNG for Roblox, make product pictures or back up a project.</p>

      <section className="af-section" aria-labelledby="hub-projects">
        <h2 id="hub-projects">Choose a design</h2>
        {list.status === 'loading' && <Spinner label="Loading projects" />}
        {list.status === 'error' && (
          <EmptyState icon="⚠️" title="Couldn’t load your projects">
            {list.message}
          </EmptyState>
        )}
        {list.status === 'ready' && projects.length === 0 && (
          <EmptyState
            icon="🎨"
            title="Nothing to export yet"
            action={
              <a className={buttonClass({ variant: 'primary' })} href={href('/create')}>
                Create a design
              </a>
            }
          >
            Make a T-shirt, Shirt or Pants first.
          </EmptyState>
        )}
        <div className="stack">
          {projects.map((p) => (
            <a key={p.id} className="af-card row" href={href(p.projectType !== 'classic-clothing' ? `${editPath(p)}?tab=export` : `/export/${p.id}`)} style={{ textDecoration: 'none', flexWrap: 'nowrap' }}>
              <span style={{ width: 64, flex: 'none' }}>
                <ProjectThumb doc={p} />
              </span>
              <span>
                <strong>{p.name}</strong>
                <span className="muted small" style={{ display: 'block' }}>
                  {projectTypeLabel(p)} · edited {relativeTime(p.updatedAt)}
                </span>
              </span>
            </a>
          ))}
        </div>
      </section>

      <section className="af-section" aria-labelledby="hub-restore">
        <h2 id="hub-restore">Restore a backup</h2>
        <Card className="stack">
          <p className="muted small" style={{ margin: 0 }}>
            Pick a <strong>.avatarforge.json</strong> file. It’s added as a new project; nothing you already have is replaced.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept=".json,application/json"
            className="visually-hidden"
            aria-label="Backup file"
            onChange={(e) => void restore(e.target.files?.[0])}
          />
          <Button variant="secondary" block disabled={restoring} onClick={() => fileRef.current?.click()}>
            {restoring ? 'Restoring…' : 'Choose backup file'}
          </Button>
          {error && (
            <p className="af-form-error" role="alert">
              {error}
            </p>
          )}
        </Card>
      </section>
    </main>
  );
}
