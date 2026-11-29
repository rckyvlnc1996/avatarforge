import { lazy, Suspense } from 'react';
import { ForgeAiCard } from '../ai/ComingSoon';
import { AvatarThumb, ShowcaseAvatar } from '../avatar-preview/AvatarThumb';
import { editPath, projectTypeLabel } from '../core/projects';
import { needsPublishingAttention } from '../core/publishing';
import type { ProjectDocument } from '../core/schema';
import { ProjectThumb, relativeTime } from '../shared/ProjectCard';
import { href } from '../shared/router';
import { StatusBadge } from '../shared/StatusBadge';
import { buttonClass, EmptyState } from '../shared/ui';
import { useProjectList } from '../shared/useProjects';
import './home.css';

// Template previews are drawn on the phone, so this loads after Home's own content.
const RecommendedTemplates = lazy(() => import('../templates/RecommendedTemplates').then((m) => ({ default: m.RecommendedTemplates })));

function typeLabel(doc: ProjectDocument) {
  return projectTypeLabel(doc).replace('Classic ', '');
}

function CreationCard({ doc, first }: { doc: ProjectDocument; first?: boolean }) {
  return (
    <a className="af-creation" href={href(editPath(doc))}>
      <AvatarThumb doc={doc} fallback={<ProjectThumb doc={doc} />} />
      <span className="af-creation-name">{doc.name}</span>
      <span className="af-creation-meta">{first ? `Continue · ${relativeTime(doc.updatedAt)}` : typeLabel(doc)}</span>
    </a>
  );
}

const LinkIcon = ({ d }: { d: string }) => (
  <span className="af-list-icon" aria-hidden="true">
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
      <path d={d} />
    </svg>
  </span>
);

export function HomeScreen() {
  const list = useProjectList();
  const active = list.status === 'ready' ? list.data.filter((p) => !p.metadata.archived) : [];
  const latest = active[0];
  const publishing = active.filter(needsPublishingAttention).slice(0, 3);
  const readyCount = active.filter((p) => p.metadata.publishStatus === 'exported' || p.metadata.publishStatus === 'ready-for-submission').length;

  return (
    <main className="af-screen af-home">
      <header className="af-home-header">
        <span className="af-logo" aria-hidden="true">
          <svg viewBox="0 0 32 32">
            <path d="M16 3 28 9.5v13L16 29 4 22.5v-13z" fill="url(#af-logo-g)" />
            <path d="M16 3 28 9.5 16 16 4 9.5z" fill="#fff" fillOpacity=".28" />
            <defs>
              <linearGradient id="af-logo-g" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0" stopColor="#a855f7" />
                <stop offset="1" stopColor="#6d28d9" />
              </linearGradient>
            </defs>
          </svg>
        </span>
        <h1>AvatarForge</h1>
        <a className="af-btn af-btn--ghost af-icon-btn" href={href('/profile')} aria-label="Profile and settings">
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3" />
            <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
          </svg>
        </a>
      </header>

      <section className="af-hero" aria-labelledby="home-hero-title">
        <div className="af-hero-copy">
          <h2 id="home-hero-title">Design. Export. Publish.</h2>
          <p>
            {active.length > 0
              ? `${active.length} design${active.length === 1 ? '' : 's'} on this phone${readyCount ? ` · ${readyCount} ready to upload` : ''}`
              : 'Roblox shirts, pants and T-shirts, made on your phone.'}
          </p>
          <a className="af-hero-cta" href={href('/create')}>
            Create New Design
          </a>
        </div>
        {latest ? (
          <AvatarThumb doc={latest} fallback={null} className="af-hero-art" />
        ) : (
          <ShowcaseAvatar className="af-hero-art" />
        )}
      </section>

      <div className="af-tiles">
        <a className="af-tile af-tile--primary" href={href('/guided')}>
          <span className="af-tile-icon" aria-hidden="true">
            🎨
          </span>
          <strong>Guided</strong>
          <span>Pick a style, step by step</span>
        </a>
        <a className="af-tile" href={href('/templates')}>
          <span className="af-tile-icon" aria-hidden="true">
            🧩
          </span>
          <strong>Templates</strong>
          <span>Start from a design</span>
        </a>
      </div>

      <section className="af-section" aria-labelledby="home-creations">
        <div className="af-section-head">
          <h2 id="home-creations">Your creations</h2>
          {active.length > 0 && <a href={href('/projects')}>See all</a>}
        </div>
        {list.status === 'ready' && active.length === 0 ? (
          <EmptyState
            icon="👕"
            title="Nothing here yet"
            action={
              <a className={buttonClass({ variant: 'secondary' })} href={href('/templates')}>
                Browse templates
              </a>
            }
          >
            Your designs appear here, worn by your avatar. They save on this phone automatically, even offline.
          </EmptyState>
        ) : (
          <div className="af-carousel" role="list">
            {active.slice(0, 8).map((p, i) => (
              <div role="listitem" key={p.id}>
                <CreationCard doc={p} first={i === 0} />
              </div>
            ))}
          </div>
        )}
      </section>

      {publishing.length > 0 && (
        <section className="af-section" aria-labelledby="home-publishing">
          <div className="af-section-head">
            <h2 id="home-publishing">Publishing</h2>
            <a href={href('/export')}>Open</a>
          </div>
          <div className="stack">
            {publishing.map((p) => (
              <a key={p.id} className="af-card af-list-card" href={href(`/publish/${p.id}`)}>
                <span className="af-list-thumb">
                  <ProjectThumb doc={p} />
                </span>
                <span className="af-list-text">
                  <strong>{p.name}</strong>
                  <StatusBadge status={p.metadata.publishStatus} />
                </span>
              </a>
            ))}
          </div>
        </section>
      )}

      <section className="af-section" aria-labelledby="home-more">
        <h2 id="home-more">More tools</h2>
        <div className="stack">
          <a className="af-card af-list-card" href={href('/academy')}>
            <LinkIcon d="M3 9.5 12 5l9 4.5-9 4.5zM7 11.5v4c0 1.4 2.2 2.5 5 2.5s5-1.1 5-2.5v-4M21 9.5V15" />
            <span className="af-list-text">
              <strong>Forge Academy</strong>
              <span className="muted small">Short hands-on tutorials, from your first shirt to uploading.</span>
            </span>
          </a>
          <a className="af-card af-list-card" data-tour="home-export" href={href('/export')}>
            <LinkIcon d="M12 15V4m0 0-4.5 4.5M12 4l4.5 4.5M4 14v4.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V14" />
            <span className="af-list-text">
              <strong>Export & publish</strong>
              <span className="muted small">Check a design, save the PNG for Roblox, make product pictures.</span>
            </span>
          </a>
          <a className="af-card af-list-card" href={href('/create?new=accessory')}>
            <LinkIcon d="M12 3 4 7.5v9L12 21l8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9" />
            <span className="af-list-text">
              <strong>3D Accessory</strong>
              <span className="muted small">Build hats, horns, halos, wings and more on your avatar. Export a GLB starting point.</span>
            </span>
          </a>
          <a className="af-card af-list-card" href={href('/collections')}>
            <LinkIcon d="M4 6h16M4 12h16M4 18h10" />
            <span className="af-list-text">
              <strong>Collections</strong>
              <span className="muted small">Group designs into drops and outfit sets.</span>
            </span>
          </a>
          <ForgeAiCard />
        </div>
      </section>

      <Suspense fallback={null}>
        <RecommendedTemplates />
      </Suspense>
    </main>
  );
}
