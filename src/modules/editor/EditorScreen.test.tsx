import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { createProject, getProject } from '../core/projects';
import { closeDatabase } from '../core/storage';

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

// jsdom has no 2D canvas, so pixels aren't drawn here; these tests cover the editor's project editing and saving.
describe('Editor screen', () => {
  it('adds a pattern layer, autosaves it, undoes and redoes, and restores it after a restart', async () => {
    const doc = await createProject('shirt', 'Stripe Shirt');
    const first = render(<App />);
    await go(`#/edit/${doc.id}`);

    fireEvent.click(await screen.findByRole('button', { name: '+ Add' }, { timeout: 10000 }));
    const sheet = await screen.findByRole('dialog', { name: 'Add to your design' });
    // Shirts offer the template parts as placement targets.
    expect(within(sheet).getByLabelText('Put it on')).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: /stripes/i }));

    await waitFor(async () => expect((await getProject(doc.id))?.layers.map((l) => l.type)).toEqual(['pattern']), { timeout: 4000 });

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => expect((await getProject(doc.id))?.layers).toHaveLength(0), { timeout: 4000 });
    fireEvent.click(screen.getByRole('button', { name: 'Redo' }));
    await waitFor(async () => expect((await getProject(doc.id))?.layers).toHaveLength(1), { timeout: 4000 });

    first.unmount();
    await closeDatabase();

    window.location.hash = `#/edit/${doc.id}?mode=quick`;
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Layers' }, { timeout: 10000 }));
    const layers = await screen.findByRole('dialog', { name: /layers/i });
    expect(within(layers).getByText(/stripes/i)).toBeTruthy();
    // Three debounced autosaves plus a restart: slow phones under parallel test load need more than the 5 s default.
  }, 20_000);

  it('shows a clear message for a project that does not exist', async () => {
    render(<App />);
    await go('#/edit/does-not-exist');
    expect(await screen.findByRole('heading', { level: 1, name: 'Project not found' })).toBeTruthy();
  });

  it('titles the editor with the project name as its h1', async () => {
    const doc = await createProject('shirt', 'Heading Shirt');
    render(<App />);
    await go(`#/edit/${doc.id}`);
    expect(await screen.findByRole('heading', { level: 1, name: 'Heading Shirt' }, { timeout: 10000 })).toBeTruthy();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  }, 20_000);
});
