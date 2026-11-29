import { act, fireEvent, render, screen } from '@testing-library/react';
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
  it('shows Home with the primary create action and four-tab bottom navigation', () => {
    render(<App />);
    expect(screen.getByRole('heading', { level: 1, name: 'AvatarForge' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /create new design/i }).getAttribute('href')).toBe('#/create');
    const nav = screen.getByRole('navigation', { name: 'Main' });
    const labels = Array.from(nav.querySelectorAll('a')).map((a) => a.textContent);
    expect(labels).toEqual(['Home', 'Create', 'Projects', 'Profile']);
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

  it('switches theme from Profile', async () => {
    render(<App />);
    await go('#/profile');
    fireEvent.click(await screen.findByRole('button', { name: 'Light' }));
    expect(document.documentElement.dataset.theme).toBe('light');
    fireEvent.click(screen.getByRole('button', { name: 'Dark' }));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});
