import { describe, expect, it } from 'vitest';
import { createProject, deleteProject } from '../core/projects';
import { listExports, recordExport } from './history';

const entry = (projectId: string) => ({
  projectId,
  exportType: 'clothing' as const,
  format: 'png' as const,
  fileName: 'x-shirt.png',
  width: 585,
  height: 559,
  size: 1234,
  validation: { passed: 6, warnings: 1, failures: 0 },
});

describe('export history', () => {
  it('lists a project’s exports newest first and removes them with the project', async () => {
    const p = await createProject('shirt', 'H');
    const other = await createProject('pants', 'O');
    await recordExport(entry(p.id), new Date('2026-01-01T00:00:00Z'));
    await recordExport({ ...entry(p.id), exportType: 'backup', format: 'json', fileName: 'x.avatarforge.json' }, new Date('2026-02-01T00:00:00Z'));
    await recordExport(entry(other.id));
    const list = await listExports(p.id);
    expect(list.map((e) => e.exportType)).toEqual(['backup', 'clothing']);
    await deleteProject(p.id);
    expect(await listExports(p.id)).toEqual([]);
    expect(await listExports(other.id)).toHaveLength(1);
  });
});
