import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { parseHash } from './router';
import { applyTheme, THEME_COLOR } from './theme';
import { ConfirmDialog } from './ui';

describe('parseHash', () => {
  it('parses root, segments and query', () => {
    expect(parseHash('').path).toBe('/');
    expect(parseHash('#/').segments).toEqual([]);
    const r = parseHash('#/projects/abc%20d?view=list');
    expect(r.segments).toEqual(['projects', 'abc d']);
    expect(r.query.get('view')).toBe('list');
  });
  it('tolerates a missing leading slash', () => {
    expect(parseHash('#profile').segments).toEqual(['profile']);
  });
});

describe('applyTheme', () => {
  it('uses the single dark theme and clears the old preference', () => {
    const meta = document.createElement('meta');
    meta.name = 'theme-color';
    document.head.appendChild(meta);
    localStorage.setItem('af-theme', 'light');
    applyTheme();
    expect(document.documentElement.dataset.theme).toBe('dark');
    expect(meta.getAttribute('content')).toBe(THEME_COLOR);
    expect(localStorage.getItem('af-theme')).toBeNull();
    meta.remove();
  });
});

describe('ConfirmDialog', () => {
  it('confirms, cancels, and closes on Escape', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { rerender } = render(
      <ConfirmDialog open title="Delete project?" message="This can’t be undone." confirmLabel="Delete" danger onConfirm={onConfirm} onCancel={onCancel} />,
    );
    expect(screen.getByRole('dialog', { name: 'Delete project?' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    rerender(<ConfirmDialog open={false} title="Delete project?" message="" confirmLabel="Delete" onConfirm={onConfirm} onCancel={onCancel} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
