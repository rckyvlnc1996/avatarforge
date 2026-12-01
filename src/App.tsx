import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { TutorialOverlay } from './modules/academy/TutorialOverlay';
import { emitAppEvent } from './modules/core/events';
import { editPath, getProject } from './modules/core/projects';
import { AuthProvider } from './modules/auth';
import { BottomNav, type Tab } from './modules/shared/BottomNav';
import { dismissPwaNotice, applyPwaUpdate, usePwaStatus } from './modules/shared/pwa';
import { navigate, useRoute, type Route } from './modules/shared/router';
import { useOnline } from './modules/shared/useOnline';
import { useSync } from './modules/shared/syncContext';
import { SyncProvider } from './modules/sync/SyncProvider';
import { Button, EmptyState, ErrorBoundary, ScreenLoadBoundary, Spinner, ToastProvider } from './modules/shared/ui';
import { HomeScreen } from './modules/home/HomeScreen';

// Screens other than Home load on demand to keep startup light on low-end phones.
const CreateScreen = lazy(() => import('./modules/create/CreateScreen').then((m) => ({ default: m.CreateScreen })));
const ProjectsScreen = lazy(() => import('./modules/projects/ProjectsScreen').then((m) => ({ default: m.ProjectsScreen })));
const EditorScreen = lazy(() => import('./modules/editor/EditorScreen').then((m) => ({ default: m.EditorScreen })));
const GuidedScreen = lazy(() => import('./modules/create/GuidedScreen').then((m) => ({ default: m.GuidedScreen })));
const TemplatesScreen = lazy(() => import('./modules/templates/TemplatesScreen').then((m) => ({ default: m.TemplatesScreen })));
const AccessoryStudio = lazy(() => import('./modules/accessories/AccessoryStudio').then((m) => ({ default: m.AccessoryStudio })));
const BodyListScreen = lazy(() => import('./modules/body/BodyListScreen').then((m) => ({ default: m.BodyListScreen })));
const BodyStudio = lazy(() => import('./modules/body/BodyStudio').then((m) => ({ default: m.BodyStudio })));
const PreviewScreen = lazy(() => import('./modules/avatar-preview/PreviewScreen').then((m) => ({ default: m.PreviewScreen })));
const ExportScreen = lazy(() => import('./modules/export/ExportScreen').then((m) => ({ default: m.ExportScreen })));
const PublishingScreen = lazy(() => import('./modules/publishing/PublishingScreen').then((m) => ({ default: m.PublishingScreen })));
const ExportHub = lazy(() => import('./modules/export/ExportHub').then((m) => ({ default: m.ExportHub })));
const ProductScreen = lazy(() => import('./modules/products/ProductScreen').then((m) => ({ default: m.ProductScreen })));
const CollectionsScreen = lazy(() => import('./modules/products/CollectionsScreen').then((m) => ({ default: m.CollectionsScreen })));
const AcademyScreen = lazy(() => import('./modules/academy/AcademyScreen').then((m) => ({ default: m.AcademyScreen })));
const ProfileScreen = lazy(() => import('./modules/profile/ProfileScreen').then((m) => ({ default: m.ProfileScreen })));
const LegalScreen = lazy(() => import('./modules/profile/LegalScreen').then((m) => ({ default: m.LegalScreen })));

interface Resolved {
  tab: Tab | null;
  screen: ReactNode;
  /** Full-screen views (the editor) hide the bottom navigation. */
  fullScreen?: boolean;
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
    case 'guided':
      return { tab: 'create', screen: <GuidedScreen /> };
    case 'templates':
      return { tab: 'create', screen: <TemplatesScreen /> };
    case 'edit':
      if (route.segments[1]) return { tab: null, screen: <ProjectTypeGate key={route.segments[1]} id={route.segments[1]} route="edit"><EditorScreen id={route.segments[1]} /></ProjectTypeGate>, fullScreen: true };
      return notFound();
    case 'accessory':
      if (route.segments[1]) return { tab: null, screen: <ProjectTypeGate key={route.segments[1]} id={route.segments[1]} route="accessory"><AccessoryStudio id={route.segments[1]} /></ProjectTypeGate>, fullScreen: true };
      return notFound();
    case 'body':
      if (route.segments[1]) return { tab: null, screen: <ProjectTypeGate key={route.segments[1]} id={route.segments[1]} route="body"><BodyStudio id={route.segments[1]} /></ProjectTypeGate>, fullScreen: true };
      return { tab: 'create', screen: <BodyListScreen /> };
    case 'preview':
      if (route.segments[1]) {
        const withId = route.query.get('with') ?? undefined;
        return { tab: null, screen: <PreviewScreen key={`${route.segments[1]}:${withId ?? ''}`} id={route.segments[1]} withId={withId} />, fullScreen: true };
      }
      return notFound();
    case 'export':
      if (route.segments[1]) return { tab: 'publish', screen: <ExportScreen key={route.segments[1]} id={route.segments[1]} /> };
      return { tab: 'publish', screen: <ExportHub /> };
    case 'publish':
      if (route.segments[1]) return { tab: 'publish', screen: <PublishingScreen key={route.segments[1]} id={route.segments[1]} /> };
      return { tab: 'publish', screen: <ExportHub /> };
    case 'product':
      if (route.segments[1]) return { tab: 'projects', screen: <ProductScreen key={route.segments[1]} id={route.segments[1]} /> };
      return notFound();
    case 'collections':
      return { tab: 'projects', screen: <CollectionsScreen key={route.segments[1] ?? 'list'} id={route.segments[1]} /> };
    case 'academy':
      return { tab: 'home', screen: <AcademyScreen /> };
    case 'profile':
      return { tab: 'profile', screen: <ProfileScreen /> };
    case 'privacy':
      return { tab: 'profile', screen: <LegalScreen key="privacy" page="privacy" /> };
    case 'terms':
      return { tab: 'profile', screen: <LegalScreen key="terms" page="terms" /> };
    default:
      return notFound();
  }
}

/**
 * Sends `#/edit/<id>` of a 3D accessory to the Accessory Studio, of a game character to the Body Morph Studio, and
 * `#/accessory/<id>` or `#/body/<id>` of another project type to its own screen (old links and bookmarks), before either screen opens the project. Missing projects fall through so the
 * screen shows its own "not found" message.
 */
function ProjectTypeGate({ id, route, children }: { id: string; route: 'edit' | 'accessory' | 'body'; children: ReactNode }) {
  const [checked, setChecked] = useState(false);
  useEffect(() => {
    let live = true;
    getProject(id).then(
      (doc) => {
        if (!live) return;
        const target = doc ? editPath(doc) : null;
        if (target && target !== `/${route}/${id}`) navigate(target, { replace: true });
        else setChecked(true);
      },
      () => {
        if (live) setChecked(true);
      },
    );
    return () => {
      live = false;
    };
  }, [id, route]);
  return checked ? children : <Spinner label="Opening project" />;
}

function notFound(): Resolved {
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

function Banners() {
  const online = useOnline();
  const pwa = usePwaStatus();
  const sync = useSync();
  const conflicts = sync?.conflicts.length ?? 0;
  return (
    <>
      {!online && (
        <div className="af-banner af-banner--warning" role="status">
          You’re offline. Your designs still save on this device{sync?.available ? ' and back up when you reconnect' : ''}.
        </div>
      )}
      {conflicts > 0 && (
        <div className="af-banner af-banner--warning" role="status">
          {conflicts === 1 ? '1 design was' : `${conflicts} designs were`} changed on this phone and another device. Choose which version to keep.
          <a className="af-btn af-btn--secondary" href="#/profile">
            Review
          </a>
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
  const { tab, screen, fullScreen } = resolveRoute(route);
  // Forge Academy steps like “Open Create” finish when the screen is reached.
  useEffect(() => {
    emitAppEvent({ type: 'route', path: route.path });
  }, [route.path]);
  // Once: move Body Morph Studio characters from their phase 1 database into the Library (does nothing afterwards).
  useEffect(() => {
    import('./modules/body/legacy')
      .then((m) => m.migrateLegacyBodies())
      .catch((err: unknown) => console.warn('Moving old characters failed; will retry next start', err));
  }, []);
  return (
    <ErrorBoundary>
      <AuthProvider>
        <SyncProvider>
        <ToastProvider>
          <div className="af-app">
            <Banners />
            <ScreenLoadBoundary key={route.path}>
              <Suspense fallback={<Spinner />}>{screen}</Suspense>
            </ScreenLoadBoundary>
          </div>
          {!fullScreen && <BottomNav active={tab} />}
          <TutorialOverlay />
        </ToastProvider>
        </SyncProvider>
      </AuthProvider>
    </ErrorBoundary>
  );
}
