import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { getCollection, listCollections } from '../core/product';
import { addNewProject, createProject, getProject, listProjects } from '../core/projects';
import { ToastProvider } from '../shared/ui';
import { getTemplate, instantiateTemplate } from '../templates/library';
import { CollectionsScreen, outfitGroups } from './CollectionsScreen';
import { ProductScreen } from './ProductScreen';

const wrap = (ui: React.ReactElement) => render(<ToastProvider>{ui}</ToastProvider>);

describe('ProductScreen', () => {
  it('edits the shared listing text and category, makes a colour variation and matching pants', async () => {
    const source = await addNewProject(instantiateTemplate(getTemplate('shirt-midnight-flames')!, undefined, 'Flame Fit'));
    wrap(<ProductScreen id={source.id} />);

    fireEvent.change(await screen.findByLabelText('Item name'), { target: { value: 'Flame Fit Hoodie' } });
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'streetwear' } });
    // Listing text is the Publishing Assistant's listing (one source of truth).
    await waitFor(async () => expect((await getProject(source.id))?.publishing.listing.name).toBe('Flame Fit Hoodie'), { timeout: 4000 });
    await waitFor(async () => expect((await getProject(source.id))?.product.category).toBe('streetwear'), { timeout: 4000 });

    fireEvent.click(screen.getByRole('button', { name: '+ Make a colour variation' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Ocean' }));
    await waitFor(async () => expect((await listProjects()).some((p) => p.product.variantOf === source.id)).toBe(true), { timeout: 5000 });
    expect(await screen.findByText('Flame Fit – Ocean')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: '+ Create matching pants' }));
    expect(await screen.findByText('Flame Fit – matching pants', {}, { timeout: 5000 })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Wear together' })).toBeTruthy();
    const pants = (await listProjects()).find((p) => p.clothingType === 'pants')!;
    expect(pants.product.category).toBe('streetwear');
    expect(pants.product.outfitId).toBe((await getProject(source.id))?.product.outfitId);
  }, 20000);

  it('explains why a design without colour groups has no variations, and adds it to a new collection', async () => {
    const plain = await createProject('pants', 'Plain Pants');
    wrap(<ProductScreen id={plain.id} />);
    expect(await screen.findByText(/This design has none/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('New collection name'), { target: { value: 'Basics' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add' }));
    await waitFor(async () => expect((await listCollections()).map((c) => [c.name, c.projectIds])).toEqual([['Basics', [plain.id]]]));
    expect(await screen.findByRole('button', { name: '✓ Basics' })).toBeTruthy();
  });
});

describe('CollectionsScreen', () => {
  it('creates a collection, adds a design and deletes the collection only after confirmation', async () => {
    const tee = await createProject('tshirt', 'Tee One');
    window.location.hash = '#/collections';
    const view = wrap(<CollectionsScreen />);
    fireEvent.click(await screen.findByRole('button', { name: 'Make a collection' }));
    fireEvent.change(screen.getByLabelText('Collection name'), { target: { value: 'Drop 1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/collections\/.+/));
    const id = window.location.hash.split('/')[2]!;
    view.unmount();

    wrap(<CollectionsScreen id={id} />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add designs' }));
    fireEvent.click(await screen.findByRole('button', { name: /Tee One/ }));
    await waitFor(async () => expect((await getCollection(id))?.projectIds).toEqual([tee.id]));

    fireEvent.click(screen.getByRole('button', { name: 'Delete collection' }));
    expect(await getCollection(id)).not.toBeNull(); // nothing happens before confirming
    const buttons = await screen.findAllByRole('button', { name: 'Delete collection' });
    fireEvent.click(buttons[buttons.length - 1]!);
    await waitFor(async () => expect(await getCollection(id)).toBeNull());
    expect(await getProject(tee.id)).not.toBeNull();
  });

  it('groups outfit sets inside a collection', async () => {
    const a = await createProject('shirt', 'A');
    const b = await createProject('pants', 'B');
    const c = await createProject('tshirt', 'C');
    const withSet = (d: typeof a, set: string | null) => ({ ...d, product: { ...d.product, outfitId: set } });
    const groups = outfitGroups([withSet(a, 's1'), withSet(b, 's1'), withSet(c, 's2')]);
    expect(groups.map((g) => g.map((p) => p.name))).toEqual([['A', 'B']]);
  });
});
