import { newId } from '../core/schema';
import { listExports, putExport, type ExportRecord } from '../core/storage';

export type { ExportRecord };

/** Records a generated export in the project's export history. */
export async function recordExport(entry: Omit<ExportRecord, 'id' | 'createdAt'>, now = new Date()): Promise<ExportRecord> {
  const record: ExportRecord = { ...entry, id: newId(), createdAt: now.toISOString() };
  await putExport(record);
  return record;
}

export { listExports };
