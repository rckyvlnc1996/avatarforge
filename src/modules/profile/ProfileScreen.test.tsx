import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '../auth';
import { ToastProvider } from '../shared/ui';
import { ProfileScreen } from './ProfileScreen';

describe('Profile screen', () => {
  it('has one h1 and section headings that never skip a level', () => {
    render(
      <AuthProvider config={null}>
        <ToastProvider>
          <ProfileScreen />
        </ToastProvider>
      </AuthProvider>,
    );
    const headings = screen.getAllByRole('heading');
    const levels = headings.map((h) => Number(h.tagName.slice(1)));
    expect(levels[0]).toBe(1);
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    for (let i = 1; i < levels.length; i++) expect(levels[i]! - levels[i - 1]!).toBeLessThanOrEqual(1);
    for (const name of ['Account', 'Forge Academy', 'Storage on this device', 'About']) {
      expect(screen.getByRole('heading', { level: 2, name })).toBeTruthy();
    }
  });
});
