import { href } from './router';

export type Tab = 'home' | 'create' | 'projects' | 'profile';

const ICONS: Record<Tab, string> = {
  home: 'M3 11.5 12 4l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  create: 'M12 4v16M4 12h16',
  projects: 'M4 5h6v6H4zM14 5h6v6h-6zM4 15h6v4H4zM14 15h6v4h-6z',
  profile: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm-8 9a8 8 0 0 1 16 0',
};

const TABS: { tab: Tab; label: string; path: string }[] = [
  { tab: 'home', label: 'Home', path: '/' },
  { tab: 'create', label: 'Create', path: '/create' },
  { tab: 'projects', label: 'Projects', path: '/projects' },
  { tab: 'profile', label: 'Profile', path: '/profile' },
];

export function BottomNav({ active }: { active: Tab | null }) {
  return (
    <nav className="af-nav" aria-label="Main">
      {TABS.map(({ tab, label, path }) => (
        <a key={tab} href={href(path)} data-tour={`nav-${tab}`} aria-current={active === tab ? 'page' : undefined}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d={ICONS[tab]} />
          </svg>
          {label}
        </a>
      ))}
    </nav>
  );
}
