import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { getProject, listProjects } from '../core/projects';

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }, 30_000);
}

describe('3D Accessory Studio', () => {
  it('creates an accessory from Create, adds parts, undoes, checks and shows the honest export note', async () => {
    render(<App />);
    await go('#/create');
    fireEvent.click(await screen.findByRole('button', { name: /3D Accessory/ }, { timeout: 5000 }));
    const dialog = await screen.findByRole('dialog', { name: 'New 3D Accessory' }, { timeout: 5000 });
    fireEvent.change(within(dialog).getByLabelText('Project name'), { target: { value: 'Angel set' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(window.location.hash).toMatch(/^#\/accessory\/[0-9a-f-]+$/), { timeout: 5000 });
    const id = window.location.hash.split('/')[2]!;
    expect(await screen.findByRole('heading', { level: 1, name: 'Angel set' }, { timeout: 5000 })).toBeTruthy();
    // No WebGL in jsdom: says so plainly, the rest still works.
    expect(screen.getByText(/no 3D support/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Halo/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Parts' }));
    fireEvent.click(screen.getByRole('button', { name: /Crown/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Parts' }));
    expect(screen.getByRole('heading', { name: 'Parts (2/12)' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('heading', { name: 'Parts (1/12)' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
    expect(screen.getByRole('heading', { name: 'Parts (2/12)' })).toBeTruthy();

    await waitFor(async () => expect((await getProject(id))?.accessory?.parts.map((p) => p.kind)).toEqual(['halo', 'crown']), { timeout: 4000 });
    expect((await listProjects()).find((p) => p.id === id)?.projectType).toBe('accessory');

    // The body-shape card is honest about what isn't built.
    expect(screen.getByText(/Body-shape items: planned for a later phase/)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Checks' }));
    expect(screen.getByText(/Triangles: .* of 4,000/)).toBeTruthy();
    expect(screen.getByText(/^Size:/)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    expect(screen.getByText(/not automatically Marketplace-ready/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download GLB' })).toBeTruthy();
  }, 30_000);
});
