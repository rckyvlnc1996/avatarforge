import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyTheme } from './modules/shared/theme';
import { markNeedRefresh, markOfflineReady, requestOfflineWarmup, setPwaUpdater } from './modules/shared/pwa';
import './styles/tokens.css';
import './styles/base.css';
import './styles/ui.css';

applyTheme();

const root = document.getElementById('root');
if (!root) throw new Error('Root element #root not found');
createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  import('virtual:pwa-register')
    .then(({ registerSW }) => {
      const update = registerSW({
        onNeedRefresh: markNeedRefresh,
        onOfflineReady: markOfflineReady,
      });
      setPwaUpdater(update);
      // Keep every screen usable offline, also right after an update (screens are code-split per version).
      void requestOfflineWarmup().catch(() => undefined);
    })
    .catch((err: unknown) => console.warn('Offline support unavailable:', err));
}
