import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject, getProject, saveProject } from '../core/projects';
import type { ProjectDocument } from '../core/schema';
import { ToastProvider } from '../shared/ui';
import { clothingAreaMask } from './validate';

// jsdom has no 2D canvas. Stand-ins: the flattened design is fully opaque inside the template parts, and the
// export canvas "encodes" to a PNG header of its own size (so the real file checks still run).
function pngHeader(width: number, height: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  const v = new DataView(b.buffer);
  v.setUint32(16, width);
  v.setUint32(20, height);
  return b;
}

vi.mock('../avatar-preview/flatten', () => ({
  renderProjectFlat: async (doc: ProjectDocument) => {
    const c = document.createElement('canvas');
    c.width = doc.canvas.width;
    c.height = doc.canvas.height;
    const mask = clothingAreaMask(doc.clothingType, c.width, c.height);
    const data = new Uint8ClampedArray(c.width * c.height * 4);
    mask.forEach((m, i) => (data[i * 4 + 3] = m ? 255 : 0));
    (c as unknown as { getContext: () => unknown }).getContext = () => ({ getImageData: () => ({ data, width: c.width, height: c.height }) });
    return c;
  },
}));

beforeEach(() => {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => ({ putImageData() {} }) as never);
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(function (this: HTMLCanvasElement, cb: BlobCallback) {
    cb(new Blob([pngHeader(this.width, this.height) as BlobPart], { type: 'image/png' }));
  });
});
afterEach(() => vi.restoreAllMocks());

async function shirtWithFill() {
  const p = await createProject('shirt', 'Night Shirt');
  const fill = { id: 'f', type: 'fill' as const, name: 'Base', visible: true, locked: false, opacity: 1, x: 0, y: 0, width: 585, height: 559, rotation: 0, color: '#112233', regionId: null };
  return saveProject({ ...p, layers: [fill] });
}

describe('ExportScreen', () => {
  it('validates, generates a checked PNG, records history and marks the project exported', async () => {
    const p = await shirtWithFill();
    const { ExportScreen } = await import('./ExportScreen');
    render(
      <ToastProvider>
        <ExportScreen id={p.id} />
      </ToastProvider>,
    );
    expect(await screen.findByText('Size: 585 × 559 px', {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByText('Every part is covered')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Create PNG file' }));
    expect(await screen.findByText(/Ready: night-shirt-shirt\.png · 585 × 559 px/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Save to phone/ })).toBeTruthy();
    expect(await screen.findByText('Clothing image')).toBeTruthy();
    await waitFor(async () => expect((await getProject(p.id))?.metadata.publishStatus).toBe('exported'));
    expect((await getProject(p.id))?.publishing.exportedDesignHash).toMatch(/^[0-9a-f]{8}$/);
  }, 20_000);

  it('blocks exporting an empty design', async () => {
    const p = await createProject('shirt', 'Empty');
    vi.doMock('../avatar-preview/flatten', () => ({
      renderProjectFlat: async () => {
        const c = document.createElement('canvas');
        c.width = 585;
        c.height = 559;
        const data = new Uint8ClampedArray(585 * 559 * 4);
        (c as unknown as { getContext: () => unknown }).getContext = () => ({ getImageData: () => ({ data, width: 585, height: 559 }) });
        return c;
      },
    }));
    vi.resetModules();
    const { ExportScreen } = await import('./ExportScreen');
    const { ToastProvider: Toasts } = await import('../shared/ui');
    render(
      <Toasts>
        <ExportScreen id={p.id} />
      </Toasts>,
    );
    expect(await screen.findByText('The design is empty', {}, { timeout: 5000 })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Create PNG file' }) as HTMLButtonElement).disabled).toBe(true);
    vi.doUnmock('../avatar-preview/flatten');
  });
});
