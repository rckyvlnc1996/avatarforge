import { EmptyState } from '../shared/ui';

export function ProjectsScreen() {
  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <h1>Projects</h1>
      </header>
      <EmptyState icon="🗂️" title="No projects yet">
        Your saved designs will appear here.
      </EmptyState>
    </main>
  );
}
