import { useEffect, useState } from 'react';
import { listExports, type ExportRecord } from './history';
import { formatBytes } from './validate';
import './export.css';

const TYPE_LABEL: Record<ExportRecord['exportType'], string> = {
  clothing: 'Clothing image',
  thumbnail: 'Product picture',
  backup: 'Project backup',
};

/** A project's past exports, newest first. Pass a changing `refresh` value to reload. */
export function ExportHistory({ projectId, refresh = 0, limit = 10 }: { projectId: string; refresh?: number; limit?: number }) {
  const [items, setItems] = useState<ExportRecord[] | null>(null);

  useEffect(() => {
    let alive = true;
    listExports(projectId)
      .then((list) => alive && setItems(list))
      .catch(() => alive && setItems([]));
    return () => {
      alive = false;
    };
  }, [projectId, refresh]);

  if (items === null) return null;
  if (items.length === 0) return <p className="muted small">Nothing exported yet.</p>;
  return (
    <ul className="af-history" aria-label="Export history">
      {items.slice(0, limit).map((e) => (
        <li key={e.id}>
          <strong>{TYPE_LABEL[e.exportType]}</strong>
          <span className="muted small" style={{ display: 'block' }}>
            {new Date(e.createdAt).toLocaleString()} · {e.fileName} · {formatBytes(e.size)}
            {e.width && e.height ? ` · ${e.width} × ${e.height} px` : ''}
            {e.validation && e.validation.warnings > 0 ? ` · ${e.validation.warnings} warning${e.validation.warnings === 1 ? '' : 's'}` : ''}
          </span>
        </li>
      ))}
    </ul>
  );
}
