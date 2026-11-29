import { lazy, Suspense } from 'react';
import { ForgeAiCard } from '../ai/ComingSoon';
import { needsPublishingAttention } from '../core/publishing';
import { ProjectCard, ProjectThumb, relativeTime } from '../shared/ProjectCard';
import { href } from '../shared/router';
import { StatusBadge } from '../shared/StatusBadge';
import { buttonClass, Card } from '../shared/ui';
import { useProjectList } from '../shared/useProjects';

// Template previews are drawn on the phone, so this loads after Home's own content.
const RecommendedTemplates = lazy(() => import('../templates/RecommendedTemplates').then((m) => ({ default: m.RecommendedTemplates })));

export function HomeScreen() {
  const list = useProjectList();
  const active = list.status === 'ready' ? list.data.filter((p) => !p.metadata.archived) : [];
  const [latest, ...others] = active;
  const publishing = active.filter(needsPublishingAttention).slice(0, 3);

  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <h1>AvatarForge</h1>
      </header>
      <p className="muted">Design Roblox clothing right on your phone.</p>

      <a className={buttonClass({ variant: 'primary', block: true, size: 'lg' })} href={href('/create')}>
        + Create New Design
      </a>

      {latest && (
        <section className="af-section" aria-labelledby="home-continue">
          <h2 id="home-continue">Continue editing</h2>
          <a className="af-card row" href={href(`/edit/${latest.id}`)} style={{ textDecoration: 'none', flexWrap: 'nowrap' }}>
            <span style={{ width: 72, flex: 'none' }}>
              <ProjectThumb doc={latest} />
            </span>
            <span>
              <strong>{latest.name}</strong>
              <span className="muted small" style={{ display: 'block' }}>
                Edited {relativeTime(latest.updatedAt)}
              </span>
            </span>
          </a>
        </section>
      )}

      {publishing.length > 0 && (
        <section className="af-section" aria-labelledby="home-publishing">
          <h2 id="home-publishing" style={{ fontSize: 'var(--text-lg)' }}>
            Publishing
          </h2>
          <div className="stack">
            {publishing.map((p) => (
              <a key={p.id} className="af-card row" href={href(`/publish/${p.id}`)} style={{ textDecoration: 'none', flexWrap: 'nowrap' }}>
                <span style={{ width: 56, flex: 'none' }}>
                  <ProjectThumb doc={p} />
                </span>
                <span>
                  <strong>{p.name}</strong>
                  <span style={{ display: 'block' }}>
                    <StatusBadge status={p.metadata.publishStatus} />
                  </span>
                </span>
              </a>
            ))}
          </div>
        </section>
      )}

      {others.length > 0 && (
        <section className="af-section" aria-labelledby="home-recent">
          <div className="row-between">
            <h2 id="home-recent" style={{ fontSize: 'var(--text-lg)', margin: 0 }}>
              Recent projects
            </h2>
            <a href={href('/projects')}>See all</a>
          </div>
          <div className="af-project-grid" style={{ marginTop: 'var(--space-3)' }}>
            {others.slice(0, 4).map((p) => (
              <ProjectCard key={p.id} doc={p} />
            ))}
          </div>
        </section>
      )}

      {list.status === 'ready' && active.length === 0 && (
        <section className="af-section" aria-labelledby="home-start">
          <h2 id="home-start">Start here</h2>
          <Card>
            <h3>How it works</h3>
            <ol className="muted" style={{ margin: 0, paddingLeft: 'var(--space-5)' }}>
              <li>Pick what to make: a T-shirt, Shirt or Pants.</li>
              <li>Design it with touch tools.</li>
              <li>It saves automatically on this phone, even offline.</li>
            </ol>
          </Card>
        </section>
      )}

      <section className="af-section stack" aria-label="More tools">
        <a className="af-card" href={href('/academy')} style={{ textDecoration: 'none', display: 'block' }}>
          <strong>🎓 Forge Academy</strong>
          <span className="muted small" style={{ display: 'block' }}>
            Short hands-on tutorials: your first shirt, matching outfits, layers, exporting and uploading.
          </span>
        </a>
        <a className="af-card" href={href('/collections')} style={{ textDecoration: 'none', display: 'block' }}>
          <strong>🗂️ Collections</strong>
          <span className="muted small" style={{ display: 'block' }}>
            Group designs into drops and outfit sets.
          </span>
        </a>
        <a className="af-card" data-tour="home-export" href={href('/export')} style={{ textDecoration: 'none', display: 'block' }}>
          <strong>📤 Export & publish</strong>
          <span className="muted small" style={{ display: 'block' }}>
            Check a design, save the PNG for Roblox, make product pictures or restore a backup.
          </span>
        </a>
        <ForgeAiCard />
      </section>

      <Suspense fallback={null}>
        <RecommendedTemplates />
      </Suspense>
    </main>
  );
}
