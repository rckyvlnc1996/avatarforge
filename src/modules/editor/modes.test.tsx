import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { App } from '../../App';
import { PALETTE_PRESETS } from '../core/palette';
import { addNewProject, getProject } from '../core/projects';
import { getTemplate, instantiateTemplate } from '../templates/library';
import { modeShowsTool, readEditorMode, toolsForMode, writeEditorMode } from './modes';
import { currentTip, dismissTip, readDismissedTips } from './tips';

async function go(hash: string) {
  await act(async () => {
    window.location.hash = hash;
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });
}

describe('editor modes', () => {
  it('shows more tools as modes get more advanced, never fewer', () => {
    const g = toolsForMode('guided').map((t) => t.id);
    const q = toolsForMode('quick').map((t) => t.id);
    const a = toolsForMode('advanced').map((t) => t.id);
    expect(g).toEqual(['select', 'brush', 'fill', 'text']);
    for (const id of g) expect(q).toContain(id);
    for (const id of q) expect(a).toContain(id);
    expect(q).toContain('rect');
    expect(q).not.toContain('pencil');
    expect(a).toContain('eyedropper');
    expect(modeShowsTool('guided', 'advanced')).toBe(false);
  });

  it('defaults new users to Guided, remembers the choice and honours the old preference', () => {
    expect(readEditorMode()).toBe('guided');
    writeEditorMode('quick');
    expect(readEditorMode()).toBe('quick');
    localStorage.clear();
    localStorage.setItem('af-editor-advanced', '1');
    expect(readEditorMode()).toBe('advanced');
  });

  it('shows one tip at a time, none in Advanced, and remembers dismissals', () => {
    const ctx = { mode: 'guided' as const, tool: 'fill' as const, classic: true, hasColorSets: true, layerCount: 3, hasSelection: false };
    const first = currentTip(ctx, readDismissedTips());
    expect(first?.id).toBe('colours');
    const dismissed = dismissTip('colours', readDismissedTips());
    expect(currentTip(ctx, dismissed)?.id).toBe('fill-part');
    expect(readDismissedTips().has('colours')).toBe(true);
    expect(currentTip({ ...ctx, mode: 'advanced' }, new Set())).toBeNull();
  });
});

describe('Guided editing of a template', () => {
  it('recolours by colour set, undoes it, and switches modes without changing the project', async () => {
    const tpl = getTemplate('shirt-midnight-flames')!;
    const doc = await addNewProject(instantiateTemplate(tpl));
    render(<App />);
    await go(`#/edit/${doc.id}?mode=guided&step=colors`);

    const sheet = await screen.findByRole('dialog', { name: 'Colours' }, { timeout: 10000 });
    const ocean = PALETTE_PRESETS.find((p) => p.id === 'ocean')!.colors;
    fireEvent.click(within(sheet).getByRole('button', { name: /Ocean/ }));
    await waitFor(async () => expect((await getProject(doc.id))?.layers[0]).toMatchObject({ color: ocean.primary }), { timeout: 4000 });
    const after = (await getProject(doc.id))!;
    expect(after.layers.find((l) => l.name === 'Flame hem')).toMatchObject({ color: ocean.accent });
    expect(after.layers).toHaveLength(doc.layers.length);

    fireEvent.keyDown(sheet, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Colours' })).toBeNull());
    // Guided hides shape tools and the Layers button.
    expect(screen.queryByRole('button', { name: /Box/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Layers' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(async () => expect((await getProject(doc.id))?.layers[0]).toMatchObject({ color: tpl.palette.primary }), { timeout: 4000 });

    fireEvent.click(screen.getByRole('button', { name: /Editor mode: Guided/ }));
    fireEvent.click(await screen.findByRole('radio', { name: /Advanced/ }));
    expect(await screen.findByRole('button', { name: /Pick colour/ })).toBeTruthy();
    expect(readEditorMode()).toBe('advanced');
    const final = (await getProject(doc.id))!;
    expect(final.layers.map((l) => l.id)).toEqual(doc.layers.map((l) => l.id));
  }, 30_000);
});
