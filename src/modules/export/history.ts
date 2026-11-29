import { newId } from '../core/schema';
import { listExports, putExport, type ExportRecord } from '../core/storage';

export type { ExportRecord };

const listeners = new Set<() => void>();

/** Called after an export is recorded on this device (cloud sync backs the record up soon after). */
export function onExportRecorded(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Records a generated export in the project's export history (metadata only: the file itself is never kept). */
export async function recordExport(entry: Omit<ExportRecord, 'id' | 'createdAt' | 'synced'>, now = new Date()): Promise<ExportRecord> {
  const record: ExportRecord = { ...entry, id: newId(), createdAt: now.toISOString() };
  await putExport(record);
  listeners.forEach((l) => l());
  return record;
}

export { listExports };
