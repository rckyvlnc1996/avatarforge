import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { App } from './App';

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
    expect(await screen.findByRole('heading', { level: 1, name: 'Profile' })).toBeTruthy();
    expect(screen.getByRole('navigation', { name: 'Main' }).querySelector('[aria-current="page"]')?.textContent).toBe('Profile');
  });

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
});
