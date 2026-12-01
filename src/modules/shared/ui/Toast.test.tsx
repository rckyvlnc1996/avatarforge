import { act, fireEvent, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { INFO_TOAST_MS, ToastProvider, useToast, type ToastApi } from './Toast';

let api: ToastApi;
function Grab({ onApi }: { onApi: (a: ToastApi) => void }) {
  const toast = useToast();
  useEffect(() => {
    onApi(toast);
  }, [toast, onApi]);
  return <button type="button">Somewhere else</button>;
}

function setup() {
  render(
    <ToastProvider>
      <Grab
        onApi={(a) => {
          api = a;
        }}
      />
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Toast', () => {
  it('announces info politely, stays at least 5 s, then closes on its own', () => {
    setup();
    const region = screen.getByRole('status');
    expect(region.getAttribute('aria-live')).toBe('polite');
    act(() => api.show('Saved a copy'));
    expect(region.textContent).toBe('Saved a copy');
    expect(INFO_TOAST_MS).toBeGreaterThanOrEqual(5000);
    act(() => vi.advanceTimersByTime(4999));
    expect(screen.queryByText('Saved a copy')).toBeTruthy();
    act(() => vi.advanceTimersByTime(INFO_TOAST_MS));
    expect(screen.queryByText('Saved a copy')).toBeNull();
  });

  it('pauses while touched, hovered or focused and resumes afterwards', () => {
    setup();
    act(() => api.show('Layer added'));
    const toast = screen.getByText('Layer added').closest('.af-toast')!;
    fireEvent.pointerEnter(toast);
    act(() => vi.advanceTimersByTime(INFO_TOAST_MS * 3));
    expect(screen.queryByText('Layer added')).toBeTruthy();
    fireEvent.pointerLeave(toast);
    act(() => vi.advanceTimersByTime(INFO_TOAST_MS));
    expect(screen.queryByText('Layer added')).toBeNull();

    act(() => api.show('Colour changed'));
    const close = screen.getByRole('button', { name: 'Dismiss notification' });
    fireEvent.focus(close);
    act(() => vi.advanceTimersByTime(INFO_TOAST_MS * 3));
    expect(screen.queryByText('Colour changed')).toBeTruthy();
    fireEvent.blur(close);
    act(() => vi.advanceTimersByTime(INFO_TOAST_MS));
    expect(screen.queryByText('Colour changed')).toBeNull();
  });

  it('announces errors assertively and keeps them until dismissed, without taking focus', () => {
    setup();
    const other = screen.getByRole('button', { name: 'Somewhere else' });
    other.focus();
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => api.show('Couldn’t save', 'error'));
    const alert = screen.getByRole('alert');
    expect(alert.getAttribute('aria-live')).toBe('assertive');
    expect(alert.textContent).toBe('Couldn’t save');
    expect(document.activeElement).toBe(other);
    act(() => vi.advanceTimersByTime(60_000));
    expect(screen.getByRole('alert').textContent).toBe('Couldn’t save');
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss notification' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });
});
