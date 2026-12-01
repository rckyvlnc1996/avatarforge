import { act, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ showcase: vi.fn(async () => new Blob(['png'])) }));
vi.mock('./avatarThumbs', () => ({
  SHOWCASE_ID: 'showcase',
  getShowcaseBlob: m.showcase,
  getAvatarThumbBlob: vi.fn(async () => null),
  getSetBlob: vi.fn(async () => null),
}));

import { putAvatarThumb } from '../core/storage';
import { afterFirstInteractionAndIdle, SHOWCASE_PLACEHOLDER, ShowcaseAvatar } from './AvatarThumb';

afterEach(() => {
  m.showcase.mockClear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('ShowcaseAvatar', () => {
  it('shows the static placeholder and defers the 3D render on a first visit', async () => {
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:showcase', revokeObjectURL: () => undefined }));
    let start: (() => void) | null = null;
    const defer = vi.fn((s: () => void) => {
      start = s;
      return () => undefined;
    });
    const { container } = render(<ShowcaseAvatar defer={defer} />);
    await waitFor(() => expect(defer).toHaveBeenCalled());
    expect(container.querySelector('img')?.getAttribute('src')).toBe(SHOWCASE_PLACEHOLDER);
    expect(m.showcase).not.toHaveBeenCalled();
    await act(async () => start!());
    expect(m.showcase).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(container.querySelector('img')?.getAttribute('src')).toBe('blob:showcase'));
  });

  it('loads at once when a showcase picture is already cached', async () => {
    await putAvatarThumb({ projectId: 'showcase', sourceKey: 'any', blob: new Blob(['x']), createdAt: new Date().toISOString() });
    const defer = vi.fn(() => () => undefined);
    render(<ShowcaseAvatar defer={defer} />);
    await waitFor(() => expect(m.showcase).toHaveBeenCalledTimes(1));
    expect(defer).not.toHaveBeenCalled();
  });
});

describe('afterFirstInteractionAndIdle', () => {
  it('starts after the first interaction plus an idle moment, or after the timeout; cancel stops it', () => {
    vi.useFakeTimers();
    const ric = vi.fn((cb: () => void) => setTimeout(cb, 1) as unknown as number);
    vi.stubGlobal('requestIdleCallback', ric);
    const a = vi.fn();
    afterFirstInteractionAndIdle(a);
    vi.advanceTimersByTime(1000);
    expect(a).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('pointerdown'));
    vi.advanceTimersByTime(5);
    expect(a).toHaveBeenCalledTimes(1);

    const b = vi.fn();
    afterFirstInteractionAndIdle(b);
    vi.advanceTimersByTime(4010);
    expect(b).toHaveBeenCalledTimes(1);

    const c = vi.fn();
    const cancel = afterFirstInteractionAndIdle(c);
    cancel();
    vi.advanceTimersByTime(5000);
    expect(c).not.toHaveBeenCalled();
  });
});
