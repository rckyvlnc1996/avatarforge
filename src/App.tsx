import { lazy, Suspense, type ReactNode } from 'react';
import { AuthProvider } from './modules/auth';
import { BottomNav, type Tab } from './modules/shared/BottomNav';
import { dismissPwaNotice, applyPwaUpdate, usePwaStatus } from './modules/shared/pwa';
import { useRoute, type Route } from './modules/shared/router';
import { useOnline } from './modules/shared/useOnline';
import { Button, EmptyState, ErrorBoundary, Spinner, ToastProvider } from './modules/shared/ui';
import { HomeScreen } from './modules/home/HomeScreen';

// Screens other than Home load on demand to keep startup light on low-end phones.
const CreateScreen = lazy(() => import('./modules/create/CreateScreen').then((m) => ({ default: m.CreateScreen })));
const ProjectsScreen = lazy(() => import('./modules/projects/ProjectsScreen').then((m) => ({ default: m.ProjectsScreen })));
const ProfileScreen = lazy(() => import('./modules/profile/ProfileScreen').then((m) => ({ default: m.ProfileScreen })));

interface Resolved {
  tab: Tab | null;
  screen: ReactNode;
}

export function resolveRoute(route: Route): Resolved {
  const [first] = route.segments;
  switch (first) {
    case undefined:
      return { tab: 'home', screen: <HomeScreen /> };
    case 'create':
      return { tab: 'create', screen: <CreateScreen /> };
    case 'projects':
      return { tab: 'projects', screen: <ProjectsScreen /> };
    case 'profile':
      return { tab: 'profile', screen: <ProfileScreen /> };
    default:
      return {
        tab: null,
        screen: (
          <main className="af-screen">
            <EmptyState
              icon="🧭"
              title="Page not found"
              action={
                <a className="af-btn af-btn--primary" href="#/">
                  Go to Home
                </a>
              }
            >
              That link doesn’t lead anywhere in AvatarForge.
            </EmptyState>
          </main>
        ),
      };
  }
}

function Banners() {
  const online = useOnline();
  const pwa = usePwaStatus();
  return (
    <>
      {!online && (
        <div className="af-banner af-banner--warning" role="status">
          You’re offline. Your designs still save on this device.
        </div>
      )}
      {pwa.needRefresh && (
        <div className="af-banner af-banner--info" role="status">
          A new version of AvatarForge is ready.
          <Button variant="primary" onClick={() => void applyPwaUpdate()}>
            Update
          </Button>
          <Button variant="ghost" onClick={dismissPwaNotice}>
            Later
          </Button>
        </div>
      )}
      {pwa.offlineReady && !pwa.needRefresh && (
        <div className="af-banner af-banner--info" role="status">
          AvatarForge now works offline.
          <Button variant="ghost" onClick={dismissPwaNotice}>
            OK
          </Button>
        </div>
      )}
    </>
  );
}

export function App() {
  const route = useRoute();
  const { tab, screen } = resolveRoute(route);
  return (
    <ErrorBoundary>
      <AuthProvider>
        <ToastProvider>
          <div className="af-app">
            <Banners />
            <Suspense fallback={<Spinner />}>{screen}</Suspense>
          </div>
          <BottomNav active={tab} />
        </ToastProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
