import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { createBodyProject, createProject, getProject, listProjects } from '../core/projects';
import { closeDatabase } from '../core/storage';

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

describe('Journey: create, edit, close, reopen', () => {
  it('creates a T-shirt project, autosaves edits, and restores them after the app restarts', async () => {
    const first = render(<App />);
    await go('#/create');
    fireEvent.click(await screen.findByRole('button', { name: /^T-shirt graphic/ }, { timeout: 5000 }));
    const dialog = await screen.findByRole('dialog', { name: /new t-shirt graphic/i }, { timeout: 5000 });
    const nameInput = within(dialog).getByLabelText('Project name');
    fireEvent.change(nameInput, { target: { value: 'Purple Flames' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }));

    // Lands in the editor; then open the project's details page.
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/edit\/[0-9a-f-]+$/));
    const id = window.location.hash.split('/')[2]!;
    await go(`#/projects/${id}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Purple Flames' }, { timeout: 5000 })).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Description (optional)'), { target: { value: 'Black tee with purple flames' } });
    expect(screen.getByText(/unsaved changes|saving/i)).toBeTruthy();
    await waitFor(async () => expect((await getProject(id))?.description).toBe('Black tee with purple flames'), { timeout: 4000 });

    // "Close the browser": unmount and drop the DB connection.
    first.unmount();
    await closeDatabase();

    render(<App />);
    await go(`#/projects/${id}`);
    const desc = (await screen.findByLabelText('Description (optional)')) as HTMLTextAreaElement;
    expect(desc.value).toBe('Black tee with purple flames');
    expect(screen.getByRole('heading', { level: 1, name: 'Purple Flames' })).toBeTruthy();
    // Generous timeout: this whole-app journey runs slowly when the full suite loads a low-end phone.
  }, 20000);

  it('creates a Shirt on the official 585×559 template', async () => {
    render(<App />);
    await go('#/create');
    fireEvent.click(await screen.findByRole('button', { name: /^Shirt A top with sleeves/ }));
    fireEvent.click(await screen.findByRole('button', { name: 'Create' }));
    await waitFor(async () => expect(await listProjects()).toHaveLength(1));
    const [shirt] = await listProjects();
    expect(shirt).toMatchObject({ clothingType: 'shirt', canvas: { width: 585, height: 559 }, templateVersion: 'roblox-classic-585x559-v1' });
  });
});

describe('Projects list', () => {
  it('shows projects, searches, and deletes only after confirmation', async () => {
    await createProject('tshirt', 'Galaxy Tee');
    await createProject('tshirt', 'Cute Cat');
    render(<App />);
    await go('#/projects');
    expect(await screen.findByText('Galaxy Tee')).toBeTruthy();
    expect(screen.getByText('Cute Cat')).toBeTruthy();

    fireEvent.change(screen.getByLabelText('Search projects'), { target: { value: 'cat' } });
    expect(screen.queryByText('Galaxy Tee')).toBeNull();
    fireEvent.change(screen.getByLabelText('Search projects'), { target: { value: '' } });

    fireEvent.click(screen.getByRole('button', { name: 'Options for Galaxy Tee' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete…' }));
    const confirm = await screen.findByRole('dialog', { name: /delete “galaxy tee”/i });
    fireEvent.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect((await listProjects()).map((p) => p.name).sort()).toEqual(['Cute Cat', 'Galaxy Tee']);

    fireEvent.click(screen.getByRole('button', { name: 'Options for Galaxy Tee' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete…' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: /delete “galaxy tee”/i })).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByText('Galaxy Tee')).toBeNull());
    expect((await listProjects()).map((p) => p.name)).toEqual(['Cute Cat']);
  });

  it('Home shows the latest project first under Your creations, to continue editing', async () => {
    const p = await createProject('tshirt', 'Latest One');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Your creations' })).toBeTruthy();
    const card = await screen.findByRole('link', { name: /Latest One/ });
    expect(card.getAttribute('href')).toBe(`#/edit/${p.id}`);
    expect(card.textContent).toMatch(/Continue/);
  });

  it('lists game characters under their own filter, opens them in the Body Morph Studio and offers the usual actions', async () => {
    await createProject('shirt', 'Hero Shirt');
    const hero = await createBodyProject('Hero Body');
    render(<App />);
    await go('#/projects');
    expect(await screen.findByText('Hero Body', {}, { timeout: 5000 })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Game characters' }));
    expect(screen.queryByText('Hero Shirt')).toBeNull();
    expect(screen.getByRole('link', { name: /Hero Body/ }).getAttribute('href')).toBe(`#/body/${hero.id}`);
    fireEvent.click(screen.getByRole('button', { name: 'Shirts' }));
    expect(screen.queryByText('Hero Body')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Game characters' }));

    fireEvent.click(screen.getByRole('button', { name: 'Options for Hero Body' }));
    expect(await screen.findByRole('button', { name: 'Open in Body Morph Studio' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Product page/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Add to favorites' }));
    await waitFor(async () => expect((await getProject(hero.id))?.metadata.favorite).toBe(true));

    fireEvent.click(await screen.findByRole('button', { name: 'Options for Hero Body' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Duplicate' }));
    await waitFor(async () => expect((await listProjects()).filter((p) => p.projectType === 'body')).toHaveLength(2));
    const copy = (await listProjects()).find((p) => p.name === 'Hero Body (copy)')!;
    expect(copy.body).toEqual(hero.body);

    fireEvent.click(await screen.findByRole('button', { name: 'Options for Hero Body (copy)' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Archive' }));
    await waitFor(async () => expect((await getProject(copy.id))?.metadata.archived).toBe(true));

    fireEvent.click(await screen.findByRole('button', { name: 'Options for Hero Body' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete…' }));
    fireEvent.click(within(await screen.findByRole('dialog', { name: /delete “hero body”/i })).getByRole('button', { name: 'Delete' }));
    await waitFor(async () => expect(await getProject(hero.id)).toBeNull());
  }, 20000);
});
