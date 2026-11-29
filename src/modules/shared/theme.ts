/**
 * AvatarForge has a single dark "violet creator studio" theme (owner's reference look).
 * This only keeps the browser chrome (Android status bar) in step with the background.
 */
export const THEME_COLOR = '#0e0a1f';

export function applyTheme() {
  document.documentElement.dataset.theme = 'dark';
  const meta = document.querySelector('meta[name="theme-color"]');
  meta?.setAttribute('content', THEME_COLOR);
  try {
    // Remove the old System/Dark/Light preference from earlier versions.
    localStorage.removeItem('af-theme');
  } catch {
    // Storage may be unavailable; nothing to clean up then.
  }
}
