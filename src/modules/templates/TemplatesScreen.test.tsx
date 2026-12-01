import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { getProject } from '../core/projects';

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

describe('Templates screen', () => {
  it('filters by type and creates an editable project from a template', async () => {
    render(<App />);
    await go('#/templates');
    expect(await screen.findByRole('heading', { name: 'Templates' }, { timeout: 10000 })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Pants' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: /Midnight Flames/ })).toBeNull());
    fireEvent.click(await screen.findByRole('button', { name: /Track Stripes/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Track Stripes' });
    expect(within(sheet).getByText(/Free to use and modify/)).toBeTruthy();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Use this template' }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/edit\//), { timeout: 10000 });
    const id = window.location.hash.split('/')[2]!;
    const doc = await getProject(id);
    expect(doc?.clothingType).toBe('pants');
    expect(doc?.layers.some((l) => l.name === 'Right side stripe')).toBe(true);
  }, 30_000);

  it('has Shirts, Pants, Sets and T-shirt graphics tabs; a set creates linked shirt + pants and opens the shirt', async () => {
    render(<App />);
    await go('#/templates');
    const tabs = await screen.findByRole('group', { name: 'Clothing type' }, { timeout: 10000 });
    expect(within(tabs).getAllByRole('button').map((b) => b.textContent)).toEqual(['Shirts', 'Pants', 'Sets', 'T-shirt graphics']);
    // Shirts is the default tab.
    expect(await screen.findByRole('button', { name: /Midnight Flames/ })).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Track Stripes/ })).toBeNull();
    fireEvent.click(within(tabs).getByRole('button', { name: 'Sets' }));
    fireEvent.click(await screen.findByRole('button', { name: /Midnight Flames set: Midnight Flames shirt \+ Cargo Street pants/ }));
    const sheet = await screen.findByRole('dialog', { name: 'Midnight Flames set' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Use this set' }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/edit\//), { timeout: 10000 });
    expect(await screen.findByText('Set created: shirt + pants')).toBeTruthy();
    const doc = await getProject(window.location.hash.split('/')[2]!);
    expect(doc?.clothingType).toBe('shirt');
    expect(doc?.product.outfitId).toBeTruthy();
  }, 30_000);

  // WCAG 2.5.3 Label in Name (axe label-content-name-mismatch, found by e2e Journey L): no aria-label overrides the card
  // text, so the accessible name starts with what the card shows.
  it('names every template and set card starting with its visible text', async () => {
    render(<App />);
    await go('#/templates');
    const tabs = await screen.findByRole('group', { name: 'Clothing type' }, { timeout: 10000 });
    for (const tab of ['Shirts', 'Pants', 'Sets', 'T-shirt graphics']) {
      fireEvent.click(within(tabs).getByRole('button', { name: tab }));
      const cards = await waitFor(() => {
        const found = Array.from(document.querySelectorAll<HTMLButtonElement>('.af-template-card'));
        expect(found.length).toBeGreaterThan(0);
        return found;
      });
      for (const card of cards) {
        expect(card.hasAttribute('aria-label'), tab).toBe(false);
        const visible = [card.querySelector('.af-template-name'), card.querySelector('.af-template-meta')].map((el) => el?.textContent?.trim() ?? '');
        const name = screen.getByRole('button', { name: (n) => n.startsWith(visible[0]!) && n.includes(visible[1]!) });
        expect(name).toBeTruthy();
      }
    }
  }, 30_000);
});
