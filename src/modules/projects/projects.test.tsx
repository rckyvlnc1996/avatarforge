import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { createProject, getProject, listProjects } from '../core/projects';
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
    fireEvent.click(await screen.findByRole('button', { name: /classic t-shirt/i }));
    const dialog = await screen.findByRole('dialog', { name: /new classic t-shirt/i });
    const nameInput = within(dialog).getByLabelText('Project name');
    fireEvent.change(nameInput, { target: { value: 'Purple Flames' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }));

    // Lands on the project screen.
    expect(await screen.findByRole('heading', { level: 1, name: 'Purple Flames' })).toBeTruthy();
    expect(window.location.hash).toMatch(/^#\/projects\/[0-9a-f-]+$/);
    const id = window.location.hash.split('/')[2]!;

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
  });

  it('Shirt and Pants explain they are not available yet instead of opening a fake editor', async () => {
    render(<App />);
    await go('#/create');
    fireEvent.click(await screen.findByRole('button', { name: /classic shirt/i }));
    expect(await screen.findByText(/shirt editor is being built/i)).toBeTruthy();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await listProjects()).toEqual([]);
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

  it('Home shows Continue editing for the latest project', async () => {
    await createProject('tshirt', 'Latest One');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Continue editing' })).toBeTruthy();
    expect(screen.getByText('Latest One')).toBeTruthy();
  });
});
