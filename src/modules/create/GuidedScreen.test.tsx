import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { PALETTE_PRESETS } from '../core/palette';
import { getProject } from '../core/projects';

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

describe('Guided creation', () => {
  it('goes type → style → colours → starter and opens the recoloured design in the Guided editor', async () => {
    render(<App />);
    await go('#/create');
    fireEvent.click(await screen.findByRole('link', { name: /Guided: make one step by step/ }, { timeout: 10000 }));
    await waitFor(() => expect(window.location.hash).toBe('#/guided'));

    fireEvent.click(await screen.findByRole('button', { name: /^Shirt/ }, { timeout: 10000 }));
    expect(screen.getByText('Step 2 of 4')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Streetwear' }));
    fireEvent.click(screen.getByRole('button', { name: /Forest/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Next: pick a design' }));
    // Only Streetwear shirts are offered.
    expect(screen.queryByRole('button', { name: 'Start with Star Baby' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Start with Midnight Flames' }));

    await waitFor(() => expect(window.location.hash).toMatch(/^#\/edit\/[^?]+\?mode=guided&step=colors$/), { timeout: 10000 });
    const id = window.location.hash.split('/')[2]!.split('?')[0]!;
    const doc = await getProject(id);
    const forest = PALETTE_PRESETS.find((p) => p.id === 'forest')!.colors;
    expect(doc?.clothingType).toBe('shirt');
    expect(doc?.layers[0]).toMatchObject({ color: forest.primary });
    expect(await screen.findByRole('dialog', { name: 'Colours' }, { timeout: 10000 })).toBeTruthy();
    expect(screen.getByText(/Your colours are on/)).toBeTruthy();
  }, 30_000);

  it('Back from the first step returns to Create', async () => {
    render(<App />);
    await go('#/guided');
    fireEvent.click(await screen.findByRole('button', { name: 'Back' }, { timeout: 10000 }));
    await waitFor(() => expect(window.location.hash).toBe('#/create'));
  });
});
