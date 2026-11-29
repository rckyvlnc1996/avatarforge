import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { applyTheme, readThemePreference } from './modules/shared/theme';
import { markNeedRefresh, markOfflineReady, setPwaUpdater } from './modules/shared/pwa';
import './styles/tokens.css';
import './styles/base.css';
import './styles/ui.css';

applyTheme(readThemePreference());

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
    })
    .catch((err: unknown) => console.warn('Offline support unavailable:', err));
}
