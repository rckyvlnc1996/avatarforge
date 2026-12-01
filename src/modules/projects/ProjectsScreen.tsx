import { useId, useMemo, useState } from 'react';
import { filterProjects, type ProjectFilter } from '../core/projects';
import { STATUS_INFO } from '../core/publishing';
import { PUBLISH_STATUSES, type ProjectDocument, type PublishStatus } from '../core/schema';
import { AvatarThumb } from '../avatar-preview/AvatarThumb';
import { ProjectCard, ProjectThumb } from '../shared/ProjectCard';
import { useRoute } from '../shared/router';
import { buttonClass, EmptyState, Spinner } from '../shared/ui';
import { useProjectList } from '../shared/useProjects';
import { ProjectActionsSheet } from './ProjectActions';
import { ProjectScreen } from './ProjectScreen';

const FILTERS: { value: ProjectFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'favorites', label: '★ Favorites' },
  { value: 'tshirt', label: 'T-shirts' },
  { value: 'shirt', label: 'Shirts' },
  { value: 'pants', label: 'Pants' },
  { value: 'accessory', label: '3D Accessories' },
  { value: 'body', label: 'Game characters' },
  { value: 'archived', label: 'Archived' },
];

function ProjectList() {
  const list = useProjectList();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ProjectFilter>('all');
  const [status, setStatus] = useState<PublishStatus | 'any'>('any');
  const statusId = useId();
  const [selected, setSelected] = useState<ProjectDocument | null>(null);
  const searchId = useId();

  const all = list.status === 'ready' ? list.data : null;
  const visible = useMemo(() => (all ? filterProjects(all, query, filter, status) : []), [all, query, filter, status]);

  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <h1>My Library</h1>
        <a className={buttonClass({ variant: 'secondary' })} href="#/collections">
          Collections
        </a>
        <a className={buttonClass({ variant: 'primary' })} href="#/create">
          + New
        </a>
      </header>

      {list.status === 'loading' && <Spinner label="Loading projects" />}
      {list.status === 'error' && (
        <EmptyState icon="⚠️" title="Couldn’t load your projects">
          {list.message}
        </EmptyState>
      )}
      {all && all.length === 0 && (
        <EmptyState
          icon="🎨"
          title="No projects yet"
          action={
            <a className={buttonClass({ variant: 'primary' })} href="#/create">
              Create your first design
            </a>
          }
        >
          Everything you make is saved here automatically.
        </EmptyState>
      )}
      {all && all.length > 0 && (
        <>
          <div className="af-search">
            <label htmlFor={searchId} className="visually-hidden">
              Search projects
            </label>
            <input
              id={searchId}
              className="af-input"
              type="search"
              placeholder="Search projects"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            <div className="af-chips" role="group" aria-label="Filter projects">
              {FILTERS.map((f) => (
                <button key={f.value} type="button" className="af-chip" aria-pressed={filter === f.value} onClick={() => setFilter(f.value)}>
                  {f.label}
                </button>
              ))}
            </div>
            <div className="af-field" style={{ marginTop: 'var(--space-2)' }}>
              <label htmlFor={statusId}>Publishing status</label>
              <select id={statusId} className="af-input" value={status} onChange={(e) => setStatus(e.target.value as PublishStatus | 'any')}>
                <option value="any">Any status</option>
                {PUBLISH_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_INFO[s].label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {visible.length === 0 ? (
            <EmptyState icon="🔍" title="Nothing matches">
              Try another search or filter.
            </EmptyState>
          ) : (
            <div className="af-project-grid">
              {visible.map((p) => (
                <ProjectCard key={p.id} doc={p} onMore={setSelected} thumb={<AvatarThumb doc={p} fallback={<ProjectThumb doc={p} />} />} />
              ))}
            </div>
          )}
        </>
      )}
      <ProjectActionsSheet doc={selected} onClose={() => setSelected(null)} />
    </main>
  );
}

/** `#/projects` shows the list; `#/projects/<id>` opens one project. */
export function ProjectsScreen() {
  const route = useRoute();
  const id = route.segments[1];
  return id ? <ProjectScreen key={id} id={id} /> : <ProjectList />;
}
