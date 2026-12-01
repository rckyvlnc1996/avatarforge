import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { createProject, getProject } from '../core/projects';
import { createBlankSet } from '../core/product';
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

  // Found by e2e Journey E: on a 412 px phone the set switch squeezed the title to zero width. The title keeps a minimum
  // width with ellipsis (editor.css); the switch shows '👖 Pants' on phones but keeps the full accessible name.
  it('in a set, shows the title with the save status and a short switch chip named "Switch to pants"', async () => {
    const { shirt } = await createBlankSet('Header Set');
    render(<App />);
    await go(`#/edit/${shirt.id}`);
    const title = await screen.findByRole('heading', { level: 1, name: shirt.name }, { timeout: 10000 });
    expect(title.className).toBe('af-editor-name');
    expect(title.getAttribute('title')).toBe(shirt.name);
    expect(within(title.parentElement!).getByRole('status')).toBeTruthy();
    const header = title.closest('header')!;
    expect(header.classList.contains('af-editor-header--set')).toBe(true);
    const chip = await within(header).findByRole('button', { name: 'Switch to pants' });
    expect(chip.querySelector('.af-switch-short')?.textContent).toBe('Pants');
    expect(chip.querySelector('.af-switch-long')?.textContent).toBe('Switch to pants');
    // Below 380 px the chip is hidden; the ⋯ menu offers the same switch.
    fireEvent.click(within(header).getByRole('button', { name: 'Editor options' }));
    const menu = await screen.findByRole('dialog', { name: 'Editor options' });
    expect(within(menu).getByRole('button', { name: /Switch to pants/ })).toBeTruthy();
  }, 20_000);
});
