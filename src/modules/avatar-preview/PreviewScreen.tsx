import { useEffect, useState } from 'react';
import { getProject } from '../core/projects';
import type { ProjectDocument } from '../core/schema';
import { navigate } from '../shared/router';
import { EmptyState, Spinner } from '../shared/ui';
import { AvatarPreview } from './AvatarPreview';

/** `#/preview/<id>` (optionally `?with=<otherId>` to wear two pieces together): the 3D preview of a saved project. */
export function PreviewScreen({ id, withId }: { id: string; withId?: string }) {
  const [state, setState] = useState<{ kind: 'loading' } | { kind: 'missing' } | { kind: 'ready'; doc: ProjectDocument }>({ kind: 'loading' });
  useEffect(() => {
    let alive = true;
    getProject(id)
      .then((doc) => alive && setState(doc ? { kind: 'ready', doc } : { kind: 'missing' }))
      .catch(() => alive && setState({ kind: 'missing' }));
    return () => {
      alive = false;
    };
  }, [id]);

  const close = () => navigate(`/projects/${id}`, { replace: true });
  if (state.kind === 'loading') return <Spinner label="Opening project" />;
  if (state.kind === 'missing') {
    return (
      <main className="af-screen">
        <EmptyState
          icon="🧭"
          title="Project not found"
          action={
            <a className="af-btn af-btn--primary" href="#/projects">
              Go to Projects
            </a>
          }
        >
          This project isn’t on this device. It may have been deleted.
        </EmptyState>
      </main>
    );
  }
  return <AvatarPreview doc={state.doc} onClose={close} initialPairId={withId} inline />;
}
