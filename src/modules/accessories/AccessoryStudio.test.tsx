import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { getProject, listProjects } from '../core/projects';

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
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
    // A new accessory offers the presets first; start empty instead.
    const start = await screen.findByRole('dialog', { name: 'Start from a preset' });
    fireEvent.click(within(start).getByRole('button', { name: 'Start empty' }));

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

  it('starts from a preset, then adds or replaces with another one', async () => {
    render(<App />);
    await go('#/create');
    fireEvent.click(await screen.findByRole('button', { name: /3D Accessory/ }, { timeout: 5000 }));
    const dialog = await screen.findByRole('dialog', { name: 'New 3D Accessory' }, { timeout: 5000 });
    fireEvent.change(within(dialog).getByLabelText('Project name'), { target: { value: 'Preset test' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/accessory\/[0-9a-f-]+$/), { timeout: 5000 });
    const id = window.location.hash.split('/')[2]!;

    const start = await screen.findByRole('dialog', { name: 'Start from a preset' }, { timeout: 5000 });
    // Category chips filter the list; without WebGL the cards show the flat picture.
    fireEvent.click(within(start).getByRole('button', { name: 'Tech' }));
    expect(within(start).queryByRole('button', { name: /^Royal crown/ })).toBeNull();
    expect(within(start).getAllByText(/Glows: 500 Robux/).length).toBeGreaterThan(0);
    fireEvent.click(within(start).getByRole('button', { name: 'Headwear' }));
    fireEvent.click(within(start).getByRole('button', { name: /^Royal crown/ }));
    expect(screen.queryByRole('dialog', { name: 'Start from a preset' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Parts (3/12)' })).toBeTruthy();

    // Add another preset: asks Add or Replace.
    fireEvent.click(screen.getByRole('button', { name: /Add preset/ }));
    const add = await screen.findByRole('dialog', { name: 'Add a preset' });
    fireEvent.click(within(add).getByRole('button', { name: /^Demon horns/ }));
    const choice = await screen.findByRole('dialog', { name: 'Use “Demon horns”?' });
    fireEvent.click(within(choice).getByRole('button', { name: 'Add' }));
    expect(screen.getByRole('heading', { name: 'Parts (4/12)' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Add preset/ }));
    const again = await screen.findByRole('dialog', { name: 'Add a preset' });
    fireEvent.click(within(again).getByRole('button', { name: 'Face' }));
    fireEvent.click(within(again).getByRole('button', { name: /^Cyber visor/ }));
    const replace = await screen.findByRole('dialog', { name: 'Use “Cyber visor”?' });
    expect(within(replace).getByText(/500 Robux/)).toBeTruthy();
    fireEvent.click(within(replace).getByRole('button', { name: 'Replace' }));
    expect(screen.getByRole('heading', { name: 'Parts (2/12)' })).toBeTruthy();
    expect(screen.getByText(/Face front/, { selector: '.acc-title span' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(screen.getByRole('heading', { name: 'Parts (4/12)' })).toBeTruthy();
    await waitFor(async () => expect((await getProject(id))?.accessory?.parts.map((p) => p.kind)).toEqual(['crown', 'beanie', 'halo', 'horns']), { timeout: 4000 });
    const saved = (await getProject(id))!.accessory!.parts;
    expect(saved.every((p) => !p.id.startsWith('preset:'))).toBe(true);
  }, 30_000);
});
