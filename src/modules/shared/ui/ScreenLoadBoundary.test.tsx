import { describe, expect, it, vi, afterEach } from 'vitest';
import { lazy, Suspense } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { isChunkLoadError, ScreenLoadBoundary } from './ScreenLoadBoundary';
import { ErrorBoundary } from './ErrorBoundary';

const failedImport = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module: http://x/assets/AccessoryStudio-a.js'));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('isChunkLoadError', () => {
  it('recognises failed screen downloads in Chromium, Firefox, Safari and Vite CSS preloads', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: x.js'))).toBe(true);
    expect(isChunkLoadError(new TypeError('error loading dynamically imported module: x.js'))).toBe(true);
    expect(isChunkLoadError(new TypeError('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/x.css'))).toBe(true);
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isChunkLoadError('Failed to fetch dynamically imported module')).toBe(false);
  });
});

describe('ScreenLoadBoundary', () => {
  it('shows a friendly offline message with Retry instead of a blank screen when a lazy screen fails to load', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const Screen = lazy(failedImport);
    const onRetry = vi.fn();
    render(
      <ScreenLoadBoundary onRetry={onRetry}>
        <Suspense fallback={<p>Loading</p>}>
          <Screen />
        </Suspense>
      </ScreenLoadBoundary>,
    );
    expect(await screen.findByRole('heading', { name: 'This screen isn’t available offline yet' })).toBeTruthy();
    expect(screen.getByText(/Connect once to download it\./)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('says the screen could not load when online', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const Screen = lazy(failedImport);
    render(
      <ScreenLoadBoundary>
        <Suspense fallback={null}>
          <Screen />
        </Suspense>
      </ScreenLoadBoundary>,
    );
    expect(await screen.findByRole('heading', { name: 'This screen couldn’t load' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeTruthy();
  });

  it('passes other errors on to the app error boundary', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const Broken = () => {
      throw new Error('render bug');
    };
    render(
      <ErrorBoundary>
        <ScreenLoadBoundary>
          <Broken />
        </ScreenLoadBoundary>
      </ErrorBoundary>,
    );
    expect(await screen.findByRole('heading', { name: 'Something went wrong' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });
});
