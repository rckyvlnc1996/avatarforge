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
    // An empty accessory isn't "failing" yet: a neutral prompt instead of the red badge.
    expect(screen.getByRole('button', { name: 'Add a part to start' })).toBeTruthy();
    expect(screen.queryByText('Checks fail')).toBeNull();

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
    expect(screen.getByText('Closed mesh')).toBeTruthy();
    expect(screen.getByText(/^Texture: 256×256/)).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    expect(screen.getByText(/starting point, not a finished upload.*Accessory Fitting Tool → Generate MeshPart Accessory.*ID verification.*80 Robux, or 500 Robux/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download GLB' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download .gltf' })).toBeTruthy();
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

  it('starts from a hair preset with the neutral style chips and recolours the hair', async () => {
    render(<App />);
    await go('#/create');
    fireEvent.click(await screen.findByRole('button', { name: /3D Accessory/ }, { timeout: 5000 }));
    const dialog = await screen.findByRole('dialog', { name: 'New 3D Accessory' }, { timeout: 5000 });
    fireEvent.change(within(dialog).getByLabelText('Project name'), { target: { value: 'Hair test' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/accessory\/[0-9a-f-]+$/), { timeout: 5000 });
    const id = window.location.hash.split('/')[2]!;

    const start = await screen.findByRole('dialog', { name: 'Start from a preset' }, { timeout: 5000 });
    fireEvent.click(within(start).getByRole('button', { name: 'Hair' }));
    for (const chip of ['Long', 'Medium', 'Short', 'Updos', 'Textured', 'Anime', 'Women’s picks', 'Men’s picks']) expect(within(start).getByRole('button', { name: chip })).toBeTruthy();
    expect(within(start).getByText(/every hairstyle works on any avatar/)).toBeTruthy();
    fireEvent.click(within(start).getByRole('button', { name: 'Men’s picks' }));
    expect(within(start).queryByRole('button', { name: /^Beach waves/ })).toBeNull();
    fireEvent.click(within(start).getByRole('button', { name: 'Women’s picks' }));
    fireEvent.click(within(start).getByRole('button', { name: /^Beach waves/ }));
    expect(screen.getByText(/Hair/, { selector: '.acc-title span' })).toBeTruthy();

    const row = screen.getByRole('group', { name: 'Hair colour' });
    fireEvent.click(within(row).getByRole('button', { name: 'Pink' }));
    await waitFor(async () => expect((await getProject(id))?.accessory?.hairColor).toEqual({ root: '#f472b6', tip: null, highlight: null }), { timeout: 4000 });
    fireEvent.click(within(row).getByLabelText('Two-tone tips'));
    expect(within(row).getByLabelText('Tip colour')).toBeTruthy();

    // A hair part shows its style sliders.
    fireEvent.click(screen.getAllByRole('button', { name: /^Long wavy/ })[0]!);
    expect(screen.getByRole('heading', { name: /Long wavy style/ })).toBeTruthy();
    expect(screen.getByRole('slider', { name: /^Waves/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Checks' }));
    expect(screen.getByText(/Limit for a Hair/)).toBeTruthy();
  }, 30_000);

  it('starts from an aura preset, recolours the glow and explains what Roblox allows', async () => {
    render(<App />);
    await go('#/create');
    fireEvent.click(await screen.findByRole('button', { name: /3D Accessory/ }, { timeout: 5000 }));
    const dialog = await screen.findByRole('dialog', { name: 'New 3D Accessory' }, { timeout: 5000 });
    fireEvent.change(within(dialog).getByLabelText('Project name'), { target: { value: 'Aura test' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/accessory\/[0-9a-f-]+$/), { timeout: 5000 });
    const id = window.location.hash.split('/')[2]!;

    const start = await screen.findByRole('dialog', { name: 'Start from a preset' }, { timeout: 5000 });
    fireEvent.click(within(start).getByRole('button', { name: 'Aura' }));
    expect(within(start).getAllByText(/Glows: 500 Robux/)).toHaveLength(12);
    fireEvent.click(within(start).getByRole('button', { name: /^Inferno/ }));
    expect(screen.getByText(/Waist back/, { selector: '.acc-title span' })).toBeTruthy();

    expect(screen.getByText(/Particles and animation can’t be sold on Roblox avatar items; this is the 3D shape version/)).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Add aura' })).toBeTruthy();
    const row = screen.getByRole('group', { name: 'Glow colour' });
    fireEvent.click(within(row).getByRole('button', { name: 'Ice' }));
    await waitFor(async () => expect((await getProject(id))?.accessory?.glowColor).toEqual({ core: '#f0fbff', edge: '#38bdf8' }), { timeout: 4000 });
    fireEvent.click(within(row).getByLabelText('Two-tone edge'));
    expect(within(row).queryByLabelText('Edge glow colour')).toBeNull();

    // Add a second aura kind from the grid, then edit its shape sliders.
    fireEvent.click(screen.getByRole('button', { name: /Floating crystals/ }));
    fireEvent.click(screen.getByRole('tab', { name: 'Edit' }));
    expect(screen.getByRole('heading', { name: /Floating crystals shape/ })).toBeTruthy();
    expect(screen.getByRole('slider', { name: /^Crystals/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Checks' }));
    expect(screen.getByText(/AvatarForge estimate/)).toBeTruthy();
    expect(screen.getAllByText(/500 Robux/).length).toBeGreaterThan(0);
  }, 30_000);
});
