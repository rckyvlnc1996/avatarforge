import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { App } from '../../App';
import { getProject } from '../core/projects';
import { listVersions } from '../core/storage';

const getBody = async (id: string) => (await getProject(id))?.body ?? null;

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

describe('Body Morph Studio', () => {
  it('creates a character from Create, shapes it, saves it and offers an honest GLB export', async () => {
    render(<App />);
    await go('#/create');
    fireEvent.click(await screen.findByRole('link', { name: /Game character \(Body Morph Studio\)/ }, { timeout: 5000 }));
    await waitFor(() => expect(window.location.hash).toBe('#/body'));
    expect(await screen.findByRole('heading', { level: 1, name: 'Body Morph Studio' }, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByText(/Game characters, not Marketplace bodies/)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'New character' }));
    const dialog = await screen.findByRole('dialog', { name: 'New character' });
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Big Tank' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /Tank/ }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Create' }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/body\/[0-9a-f-]+$/), { timeout: 5000 });
    const id = window.location.hash.split('/')[2]!;

    expect(await screen.findByLabelText('Character name', {}, { timeout: 5000 })).toHaveProperty('value', 'Big Tank');
    expect(screen.getByText(/no 3D support/)).toBeTruthy();
    // Symmetry on: one pair of arm sliders moves both arms.
    fireEvent.change(screen.getByRole('slider', { name: /^arm length/ }), { target: { value: '3' } });
    await waitFor(async () => expect((await getBody(id))?.shape.leftArm.length).toBe(3), { timeout: 3000 });
    // Symmetry off: separate left/right sliders.
    fireEvent.click(screen.getByRole('checkbox', { name: /Symmetry/ }));
    expect(screen.getByRole('slider', { name: /Left arm length/ })).toBeTruthy();
    fireEvent.change(screen.getByRole('slider', { name: /Left leg thickness/ }), { target: { value: '0.5' } });
    await waitFor(async () => {
      const saved = await getBody(id);
      expect(saved?.shape.leftLeg.thickness).toBe(0.5);
      expect(saved?.shape.rightLeg.thickness).toBe(1.4);
    }, { timeout: 3000 });

    // A real project: in the Library under “Game characters”, with a first version in its history.
    const project = await getProject(id);
    expect(project).toMatchObject({ projectType: 'body', name: 'Big Tank' });
    expect((await listVersions(id)).some((v) => v.reason === 'created')).toBe(true);
    expect(screen.getByRole('heading', { level: 1 })).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Export' }));
    expect(screen.getByText(/Not a Marketplace body: publishing avatar bodies needs rigging, cages/)).toBeTruthy();
    expect(screen.getByRole('table')).toBeTruthy();
    expect(screen.getByText('✓ LeftUpperArm')).toBeTruthy();
    expect(screen.getByText(/RootAttachment/)).toBeTruthy();
    const created = vi.fn(() => 'blob:x');
    const revoke = vi.fn();
    Object.assign(URL, { createObjectURL: created, revokeObjectURL: revoke });
    fireEvent.click(screen.getByRole('button', { name: 'Download GLB' }));
    await waitFor(() => expect(created).toHaveBeenCalled());
  }, 20_000);
});
