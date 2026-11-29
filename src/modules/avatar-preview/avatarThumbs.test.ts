import { describe, expect, it, vi } from 'vitest';
import { createProject, deleteProject } from '../core/projects';
import type { Layer, ProjectDocument } from '../core/schema';
import { getAvatarThumb } from '../core/storage';
import { avatarThumbKey, getAvatarThumbBlob, type AvatarRenderer } from './avatarThumbs';

const fill = (color: string) =>
  ({ id: 'fill-1', type: 'fill', name: 'Base', visible: true, locked: false, opacity: 1, x: 0, y: 0, width: 585, height: 559, rotation: 0, color }) as unknown as Layer;

const pngRenderer = (): AvatarRenderer & ReturnType<typeof vi.fn> =>
  vi.fn(async (doc: ProjectDocument) => new Blob([`avatar:${doc.id}`], { type: 'image/png' })) as unknown as AvatarRenderer & ReturnType<typeof vi.fn>;

describe('avatar thumbnail cache', () => {
  it('renders once, then serves the cached picture from IndexedDB', async () => {
    const p = await createProject('shirt', 'Cached');
    const render = pngRenderer();
    const first = await getAvatarThumbBlob(p, render);
    expect(first).not.toBeNull();
    expect(render).toHaveBeenCalledTimes(1);
    expect((await getAvatarThumb(p.id))?.sourceKey).toBe(avatarThumbKey(p));
    const again = await getAvatarThumbBlob(p, render);
    expect(again).not.toBeNull();
    expect(render).toHaveBeenCalledTimes(1);
  });

  it('re-renders only when the design changes, not when the name does', async () => {
    const p = await createProject('shirt', 'Changing');
    const render = pngRenderer();
    await getAvatarThumbBlob(p, render);
    await getAvatarThumbBlob({ ...p, name: 'Renamed', updatedAt: new Date(Date.now() + 1000).toISOString() }, render);
    expect(render).toHaveBeenCalledTimes(1);
    await getAvatarThumbBlob({ ...p, layers: [fill('#7c3aed')] }, render);
    expect(render).toHaveBeenCalledTimes(2);
  });

  it('shares one render between simultaneous requests and caches nothing when 3D is unavailable', async () => {
    const p = await createProject('pants', 'Twice');
    const render = pngRenderer();
    const [a, b] = await Promise.all([getAvatarThumbBlob(p, render), getAvatarThumbBlob(p, render)]);
    expect(a).not.toBeNull();
    expect(b).not.toBeNull();
    expect(render).toHaveBeenCalledTimes(1);

    const q = await createProject('tshirt', 'No WebGL');
    const none = vi.fn(async () => null);
    expect(await getAvatarThumbBlob(q, none)).toBeNull();
    expect(await getAvatarThumb(q.id)).toBeNull();
  });

  it('keeps going after a failed render', async () => {
    const p = await createProject('shirt', 'Fails');
    const boom = vi.fn(async () => {
      throw new Error('GPU lost');
    });
    expect(await getAvatarThumbBlob(p, boom)).toBeNull();
    const render = pngRenderer();
    expect(await getAvatarThumbBlob(p, render)).not.toBeNull();
  });

  it('is removed together with its project', async () => {
    const p = await createProject('shirt', 'Gone');
    await getAvatarThumbBlob(p, pngRenderer());
    expect(await getAvatarThumb(p.id)).not.toBeNull();
    await deleteProject(p.id);
    expect(await getAvatarThumb(p.id)).toBeNull();
  });
});
