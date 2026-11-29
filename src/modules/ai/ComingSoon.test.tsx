import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ForgeAiCard } from './ComingSoon';

describe('Forge AI coming soon', () => {
  it('explains the feature without offering a prompt box', () => {
    render(<ForgeAiCard />);
    fireEvent.click(screen.getByRole('button', { name: /Forge AI/ }));
    expect(screen.getByRole('dialog', { name: /coming soon/i })).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
  });
});
