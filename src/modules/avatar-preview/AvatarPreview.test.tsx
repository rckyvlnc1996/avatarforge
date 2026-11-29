import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { createProject } from '../core/projects';
import { ToastProvider } from '../shared/ui';
import { AvatarPreview, PREVIEW_DISCLAIMER } from './AvatarPreview';
import * as flatten from './flatten';

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

// jsdom has no WebGL (and no 2D canvas), so these cover the screen's behaviour, not the pixels.
describe('3D preview', () => {
  it('explains clearly when the device has no WebGL, shows the disclaimer, and closes', async () => {
    const doc = await createProject('shirt', 'Night Shirt');
    const onClose = vi.fn();
    render(
      <ToastProvider>
        <AvatarPreview doc={doc} onClose={onClose} />
      </ToastProvider>,
    );
    expect(screen.getByRole('alert').textContent).toContain('3D preview isn’t available on this device');
    expect(screen.getByText(PREVIEW_DISCLAIMER)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Save screenshot' })?.hasAttribute('disabled')).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Close 3D preview' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('shows an honest error (no fake avatar) when the design can’t be drawn', async () => {
    vi.spyOn(flatten, 'hasWebGL').mockReturnValue(true);
    vi.spyOn(flatten, 'renderProjectFlat').mockResolvedValue(null);
    const doc = await createProject('pants', 'Cargo');
    render(
      <ToastProvider>
        <AvatarPreview doc={doc} onClose={() => undefined} />
      </ToastProvider>,
    );
    expect((await screen.findByRole('alert')).textContent).toContain('can’t draw the design');
  });

  it('offers projects of other clothing types to wear together', async () => {
    const shirt = await createProject('shirt', 'Top');
    await createProject('pants', 'Jeans');
    await createProject('shirt', 'Other shirt');
    render(
      <ToastProvider>
        <AvatarPreview doc={shirt} onClose={() => undefined} />
      </ToastProvider>,
    );
    const select = await screen.findByRole('combobox');
    await screen.findByRole('option', { name: 'Jeans (Classic Pants)' });
    const names = Array.from((select as HTMLSelectElement).options).map((o) => o.textContent);
    expect(names).toContain('Jeans (Classic Pants)');
    expect(names.some((n) => n?.startsWith('Other shirt'))).toBe(false);
  });

  it('opens from the project screen route', async () => {
    const doc = await createProject('tshirt', 'Tee');
    render(<App />);
    await go(`#/preview/${doc.id}`);
    expect(await screen.findByRole('heading', { name: '3D preview · Tee' }, { timeout: 8000 })).toBeTruthy();
    await go('#/preview/does-not-exist');
    expect(await screen.findByText('Project not found', {}, { timeout: 8000 })).toBeTruthy();
  });
});
