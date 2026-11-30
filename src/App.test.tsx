import { act, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';
import { createAccessoryProject, createProject } from './modules/core/projects';

beforeEach(() => {
  window.location.hash = '#/';
});
afterEach(() => {
  window.location.hash = '';
});

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

describe('App shell', () => {
  it('shows Home with the primary create action and five-tab bottom navigation', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: 'AvatarForge' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /create new design/i }).getAttribute('href')).toBe('#/create');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const labels = Array.from(nav.querySelectorAll('a')).map((a) => a.textContent);
    expect(labels).toEqual(['Home', 'Library', 'Create', 'Publish', 'Profile']);
    expect(nav.querySelector('.af-nav-create')?.getAttribute('href')).toBe('#/create');
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe('Home');
  });

  it('navigates between tabs via the hash', async () => {
    render(<App />);
    await go('#/profile');
    // Lazy routes can take a while on a loaded phone: wait generously.
    expect(await screen.findByRole('heading', { level: 1, name: 'Profile' }, { timeout: 10000 })).toBeTruthy();
    await waitFor(() => expect(screen.getByRole('navigation', { name: 'Main' }).querySelector('[aria-current="page"]')?.textContent).toBe('Profile'), { timeout: 10000 });
  }, 30_000);

  it('shows a not-found page for unknown routes', async () => {
    render(<App />);
    await go('#/nope');
    expect(await screen.findByText('Page not found')).toBeTruthy();
  });

  it('Profile explains local mode honestly when accounts are not configured', async () => {
    render(<App />);
    await go('#/profile');
    expect(await screen.findByText(/accounts aren’t set up for this copy/i)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /sign in/i })).toBeNull();
  });

  it('marks Publish active on the export and publishing screens', async () => {
    render(<App />);
    await go('#/export');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe('Publish');
    await go('#/projects');
    expect(nav.querySelector('[aria-current="page"]')?.textContent).toBe('Library');
  });
  it('sends an old editor link of a 3D accessory to the Accessory Studio', async () => {
    const doc = await createAccessoryProject('Old link hat');
    render(<App />);
    await go(`#/edit/${doc.id}`);
    await waitFor(() => expect(window.location.hash).toBe(`#/accessory/${doc.id}`));
  });

  it('sends a studio link of a clothing design to the editor', async () => {
    const doc = await createProject('tshirt', 'Old link tee');
    render(<App />);
    await go(`#/accessory/${doc.id}`);
    await waitFor(() => expect(window.location.hash).toBe(`#/edit/${doc.id}`));
  });

  it('keeps an editor link of a clothing design in the editor', async () => {
    const doc = await createProject('shirt', 'Stays put');
    render(<App />);
    await go(`#/edit/${doc.id}`);
    expect(await screen.findByRole('button', { name: 'Close editor' }, { timeout: 10000 })).toBeTruthy();
    expect(window.location.hash).toBe(`#/edit/${doc.id}`);
  });
});
