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

describe('Create screen', () => {
  it('offers Shirt, Pants and Set first, and the T-shirt only as a clearly labelled chest graphic', async () => {
    render(<App />);
    await go('#/create');
    const shirt = await screen.findByRole('button', { name: /^Shirt A top with sleeves/ }, { timeout: 10000 });
    const pants = screen.getByRole('button', { name: /^Pants / });
    const set = screen.getByRole('button', { name: /^Set \(Shirt \+ Pants\)/ });
    const tee = screen.getByRole('button', { name: /^T-shirt graphic A square picture shown on the chest/ });
    // Document order: the three main choices come before the T-shirt.
    for (const main of [shirt, pants, set]) expect(main.compareDocumentPosition(tee) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('a Set creates a linked shirt + pants and opens the shirt, which can switch to the pants', async () => {
    render(<App />);
    await go('#/create');
    fireEvent.click(await screen.findByRole('button', { name: /^Set \(Shirt \+ Pants\)/ }, { timeout: 10000 }));
    const dialog = await screen.findByRole('dialog', { name: 'New set: Shirt + Pants' });
    fireEvent.change(within(dialog).getByLabelText('Outfit name'), { target: { value: 'Night Out' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }));

    await waitFor(() => expect(window.location.hash).toMatch(/^#\/edit\//), { timeout: 10000 });
    expect(await screen.findByText('Set created: shirt + pants')).toBeTruthy();
    const all = await listProjects();
    const shirt = all.find((p) => p.name === 'Night Out shirt');
    const pants = all.find((p) => p.name === 'Night Out pants');
    expect(shirt?.clothingType).toBe('shirt');
    expect(pants?.clothingType).toBe('pants');
    expect(shirt?.product.outfitId).toBeTruthy();
    expect(pants?.product.outfitId).toBe(shirt?.product.outfitId);
    expect(window.location.hash).toBe(`#/edit/${shirt!.id}`);

    fireEvent.click(await screen.findByRole('button', { name: /Switch to pants/ }, { timeout: 10000 }));
    await waitFor(() => expect(window.location.hash).toBe(`#/edit/${pants!.id}`), { timeout: 10000 });
    expect(await screen.findByRole('button', { name: /Switch to shirt/ }, { timeout: 10000 })).toBeTruthy();
    expect((await getProject(pants!.id))?.clothingType).toBe('pants');
  }, 30_000);

  it('the editor tool rail holds only tools: no lock or other floating control covers them', async () => {
    render(<App />);
    await go('#/create');
    fireEvent.click(await screen.findByRole('button', { name: /^Pants / }, { timeout: 10000 }));
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Create' }));
    const rail = await screen.findByRole('navigation', { name: 'Tools' }, { timeout: 10000 });
    const labels = within(rail).getAllByRole('button').map((b) => b.textContent ?? '');
    expect(labels[0]).toMatch(/Move/);
    expect(labels.some((l) => /🔒|🔓|lock/i.test(l))).toBe(false);
    expect(rail.querySelectorAll('[style*="position"]')).toHaveLength(0);
  }, 20_000);
});
