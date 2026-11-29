import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createProject, filterProjects, getProject, saveProject } from '../core/projects';
import { markExported, setStatusByUser } from '../core/publishing';
import { ToastProvider } from '../shared/ui';
import { PublishingScreen } from './PublishingScreen';
import { ROBLOX_FACTS } from './robloxFacts';

const fill = { id: 'f', type: 'fill' as const, name: 'Base', visible: true, locked: false, opacity: 1, x: 0, y: 0, width: 585, height: 559, rotation: 0, color: '#112233', regionId: null };

function renderScreen(id: string) {
  return render(
    <ToastProvider>
      <PublishingScreen id={id} />
    </ToastProvider>,
  );
}

const saved = (id: string) => getProject(id).then((d) => d!);

describe('PublishingScreen', () => {
  it('explains Roblox’s role honestly and links to the official pages', async () => {
    const p = await createProject('shirt', 'Night Shirt');
    renderScreen(p.id);
    expect(await screen.findByText(/You upload it yourself on Roblox/)).toBeTruthy();
    expect(screen.getByText(/never asks for your\s+Roblox password/)).toBeTruthy();
    expect(screen.getByText(new RegExp(`Currently ${ROBLOX_FACTS.uploadFee}`))).toBeTruthy();
    expect(screen.getByRole('link', { name: /Open Roblox Creator Dashboard/ }).getAttribute('href')).toBe(ROBLOX_FACTS.creatorDashboardUrl);
    expect(screen.getByRole('link', { name: 'Check the current fee' }).getAttribute('href')).toBe(ROBLOX_FACTS.feesUrl);
    // Not exported yet: the next step is exporting, and it can't be marked ready.
    expect(screen.getByRole('button', { name: 'Export a PNG' })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Mark as ready for submission' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('saves listing text and checklist ticks, warns about risky text, and marks ready when prepared', async () => {
    const p = await saveProject(markExported({ ...(await createProject('shirt', 'Night Shirt')), layers: [fill] }));
    renderScreen(p.id);
    fireEvent.click(await screen.findByRole('button', { name: 'Use the project’s name and description' }));
    const name = screen.getByLabelText('Name') as HTMLInputElement;
    expect(name.value).toBe('Night Shirt');
    fireEvent.change(screen.getByLabelText('Description'), { target: { value: 'Cosy shirt. Free robux inside!' } });
    expect(screen.getByText(/treats as scams/)).toBeTruthy();
    fireEvent.click(screen.getByRole('checkbox', { name: /Export a checked PNG/ }));
    const ready = screen.getByRole('button', { name: 'Mark as ready for submission' }) as HTMLButtonElement;
    expect(ready.disabled).toBe(false);
    fireEvent.click(ready);

    await waitFor(
      async () => {
        const doc = await saved(p.id);
        expect(doc.publishing.listing.description).toBe('Cosy shirt. Free robux inside!');
        expect(doc.publishing.checklist.export).toBe(true);
        expect(doc.metadata.publishStatus).toBe('ready-for-submission');
        expect(doc.publishing.history.at(-1)).toMatchObject({ status: 'ready-for-submission', source: 'user' });
      },
      { timeout: 5000 },
    );
  }, 15_000);

  it('records Roblox-side statuses as user updates with a note, newest first', async () => {
    const p = await saveProject(setStatusByUser(markExported({ ...(await createProject('pants', 'Cargo')), layers: [fill] }), 'submitted'));
    renderScreen(p.id);
    fireEvent.change(await screen.findByLabelText('Update the status'), { target: { value: 'rejected' } });
    fireEvent.change(screen.getByLabelText(/^Note/), { target: { value: 'Logo too close to a brand' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save status' }));

    const history = await screen.findByRole('list', { name: 'Status history' });
    await waitFor(() => expect(within(history).getAllByRole('listitem')[0]?.textContent).toMatch(/Rejected.*You updated this.*Logo too close to a brand/));
    expect(within(history).getByText('Set by AvatarForge')).toBeTruthy(); // the earlier export
    await waitFor(async () => expect((await saved(p.id)).metadata.publishStatus).toBe('rejected'), { timeout: 5000 });
  });

  it('warns when the design changed after export', async () => {
    const exported = markExported({ ...(await createProject('shirt', 'Night Shirt')), layers: [fill] });
    // Simulate an edit made elsewhere after the export (status left as is to check the warning itself).
    const p = await saveProject({ ...exported, metadata: { ...exported.metadata, publishStatus: 'submitted' }, layers: [{ ...fill, color: '#ff0000' }] });
    renderScreen(p.id);
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', expect.stringMatching(/changed after your last export/));
    expect(screen.getByRole('button', { name: 'Export again' })).toBeTruthy();
  });

  it('shows a clear message for a missing project', async () => {
    renderScreen('missing');
    expect(await screen.findByText('Project not found')).toBeTruthy();
  });
});

describe('filterProjects by publishing status', () => {
  it('keeps only projects with the chosen status', async () => {
    const a = await createProject('shirt', 'A');
    const b = setStatusByUser(await createProject('shirt', 'B'), 'approved');
    expect(filterProjects([a, b], '', 'all', 'approved').map((p) => p.name)).toEqual(['B']);
    expect(filterProjects([a, b], '', 'all').map((p) => p.name)).toEqual(['A', 'B']);
  });
});
