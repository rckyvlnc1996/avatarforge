import { Component, type ReactNode } from 'react';
import { Button } from './Button';
import { EmptyState } from './Feedback';
import { retryScreenLoad } from '../pwa';

/**
 * Whether an error is a failed lazy screen download (a rejected `import()` or Vite's CSS preload), as reported by
 * Chromium, Firefox and Safari.
 */
export function isChunkLoadError(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return (
    error.name === 'ChunkLoadError' ||
    /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS/i.test(
      error.message,
    )
  );
}

interface Props {
  children: ReactNode;
  /** Retry action; defaults to activating a waiting update, then reloading the page (a failed module download is not retried by `import()`). */
  onRetry?: () => void;
}

/**
 * Shows a friendly message with a Retry button when a screen's code can't be downloaded (usually: offline and the
 * screen was never opened). Other errors go on to the app's ErrorBoundary. Key it by route so it resets on navigation.
 */
export class ScreenLoadBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    if (!isChunkLoadError(error)) throw error;
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    return (
      <main className="af-screen" role="alert">
        <EmptyState
          icon="📡"
          headingLevel={1}
          title={offline ? 'This screen isn’t available offline yet' : 'This screen couldn’t load'}
          action={
            <Button variant="primary" onClick={this.props.onRetry ?? (() => void retryScreenLoad())}>
              Retry
            </Button>
          }
        >
          {offline ? 'Connect once to download it.' : 'Check your connection and try again.'} Your saved projects are safe on this device.
        </EmptyState>
      </main>
    );
  }
}
