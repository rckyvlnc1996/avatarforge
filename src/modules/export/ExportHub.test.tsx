import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createProject, listProjects } from '../core/projects';
import { ToastProvider } from '../shared/ui';
import { createBackup } from './backup';
import { ExportHub } from './ExportHub';

describe('ExportHub', () => {
  it('lists projects to export and restores a backup as a new project', async () => {
    const p = await createProject('pants', 'Cargo');
    const text = await (await createBackup(p)).text();
    render(
      <ToastProvider>
        <ExportHub />
      </ToastProvider>,
    );
    const link = await screen.findByRole('link', { name: /Cargo/ });
    expect(link.getAttribute('href')).toContain(`/export/${p.id}`);

    const file = new File([text], 'cargo.avatarforge.json', { type: 'application/json' });
    fireEvent.change(screen.getByLabelText('Backup file'), { target: { files: [file] } });
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/projects\/[0-9a-f-]+$/));
    const names = (await listProjects()).map((d) => d.name).sort();
    expect(names).toEqual(['Cargo', 'Cargo (restored)']);
  });

  it('explains a file that isn’t a backup', async () => {
    render(
      <ToastProvider>
        <ExportHub />
      </ToastProvider>,
    );
    fireEvent.change(screen.getByLabelText('Backup file'), { target: { files: [new File(['{"hello":1}'], 'x.json')] } });
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'This file isn’t an AvatarForge backup.');
  });
});
