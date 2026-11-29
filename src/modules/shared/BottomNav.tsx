import { href } from './router';

export type Tab = 'home' | 'projects' | 'create' | 'publish' | 'profile';

const ICONS: Record<Tab, string> = {
  home: 'M3 11 12 3.5 21 11v9a1 1 0 0 1-1 1h-5v-6.5H9V21H4a1 1 0 0 1-1-1z',
  projects: 'M3 6.5A1.5 1.5 0 0 1 4.5 5h4l2 2.5h9A1.5 1.5 0 0 1 21 9v9.5a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z',
  create: 'M12 5v14M5 12h14',
  publish: 'M12 15V4m0 0-4.5 4.5M12 4l4.5 4.5M4 14v4.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V14',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-7.5 8.5a7.5 7.5 0 0 1 15 0',
};

/** Five destinations (owner request, matching the reference design); Create sits in the middle. */
export const NAV_TABS: { tab: Tab; label: string; path: string }[] = [
  { tab: 'home', label: 'Home', path: '/' },
  { tab: 'projects', label: 'Library', path: '/projects' },
  { tab: 'create', label: 'Create', path: '/create' },
  { tab: 'publish', label: 'Publish', path: '/export' },
  { tab: 'profile', label: 'Profile', path: '/profile' },
];

export function BottomNav({ active }: { active: Tab | null }) {
  return (
    <nav className="af-nav" aria-label="Main">
      {NAV_TABS.map(({ tab, label, path }) => (
        <a
          key={tab}
          href={href(path)}
          className={tab === 'create' ? 'af-nav-create' : undefined}
          data-tour={`nav-${tab}`}
          aria-current={active === tab ? 'page' : undefined}
        >
          <span className="af-nav-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={tab === 'create' ? 2.6 : 2} strokeLinecap="round" strokeLinejoin="round">
              <path d={ICONS[tab]} />
            </svg>
          </span>
          <span className="af-nav-label">{label}</span>
        </a>
      ))}
    </nav>
  );
}
