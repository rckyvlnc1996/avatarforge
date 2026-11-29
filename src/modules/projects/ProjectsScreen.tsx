import { useId, useMemo, useState } from 'react';
import { filterProjects, type ProjectFilter } from '../core/projects';
import type { ProjectDocument } from '../core/schema';
import { ProjectCard } from '../shared/ProjectCard';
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
  { value: 'archived', label: 'Archived' },
];

function ProjectList() {
  const list = useProjectList();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<ProjectFilter>('all');
  const [selected, setSelected] = useState<ProjectDocument | null>(null);
  const searchId = useId();

  const all = list.status === 'ready' ? list.data : null;
  const visible = useMemo(() => (all ? filterProjects(all, query, filter) : []), [all, query, filter]);

  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <h1>Projects</h1>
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
          </div>
          {visible.length === 0 ? (
            <EmptyState icon="🔍" title="Nothing matches">
              Try another search or filter.
            </EmptyState>
          ) : (
            <div className="af-project-grid">
              {visible.map((p) => (
                <ProjectCard key={p.id} doc={p} onMore={setSelected} />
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
