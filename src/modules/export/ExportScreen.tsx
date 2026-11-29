import { emitAppEvent } from '../core/events';
import { useEffect, useMemo, useRef, useState } from 'react';
import { renderProjectFlat } from '../avatar-preview/flatten';
import { CLOTHING_TYPES } from '../core/clothing';
import { markExported } from '../core/publishing';
import type { ProjectDocument } from '../core/schema';
import { navigate } from '../shared/router';
import { Button, Card, EmptyState, Spinner, useToast } from '../shared/ui';
import { useProjectSession, type ProjectSessionApi } from '../shared/useProjects';
import { usesClassicTemplate } from '../templates/geometry';
import { createBackup } from './backup';
import { ExportHistory } from './ExportHistory';
import { recordExport } from './history';
import { exportFileName, generateClothingPng, inspectDesign, type ClothingExport } from './png';
import { canShareFile, downloadFile, shareFile, toFile } from './share';
import { formatBytes, validateDesign, type CheckItem } from './validate';
import './export.css';

const ICON: Record<CheckItem['level'], string> = { pass: '✓', warn: '!', fail: '✕' };

const errMsg = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);

/** Save and Share buttons for one generated file. */
function FileActions({ blob, fileName, title }: { blob: Blob; fileName: string; title: string }) {
  const toast = useToast();
  const shareable = useMemo(() => canShareFile(toFile(blob, fileName)), [blob, fileName]);
  const share = async () => {
    try {
      const outcome = await shareFile(blob, fileName, title);
      if (outcome === 'shared') emitAppEvent({ type: 'export-saved' });
      if (outcome === 'unsupported') toast.show('Sharing files isn’t supported here. Use “Save to phone” instead.');
    } catch (err) {
      toast.show(errMsg(err, 'Couldn’t open the share menu.'), 'error');
    }
  };
  return (
    <div className="row">
      <Button
        data-tour="export-save"
        onClick={() => {
          downloadFile(blob, fileName);
          toast.show(`Saving ${fileName} to your Downloads.`);
          emitAppEvent({ type: 'export-saved' });
        }}
      >
        ⬇️ Save to phone
      </Button>
      {shareable && (
        <Button variant="secondary" onClick={() => void share()}>
          📤 Share
        </Button>
      )}
    </div>
  );
}

function ChecksList({ items }: { items: CheckItem[] }) {
  return (
    <ul className="af-checks" aria-label="Export checks">
      {items.map((i) => (
        <li key={i.id} className={`af-check af-check--${i.level}`}>
          <span className="af-check-icon" aria-label={i.level === 'pass' ? 'Passed' : i.level === 'warn' ? 'Warning' : 'Problem'}>
            {ICON[i.level]}
          </span>
          <span>
            <strong>{i.title}</strong>
            <span className="muted small" style={{ display: 'block' }}>
              {i.detail}
            </span>
          </span>
        </li>
      ))}
    </ul>
  );
}

interface Thumb {
  blob: Blob;
  url: string;
  fileName: string;
}

function Exporter({ session }: { session: ProjectSessionApi }) {
  const { doc } = session;
  const toast = useToast();
  const classic = usesClassicTemplate(doc.clothingType);
  const [flat, setFlat] = useState<HTMLCanvasElement | null | 'error'>(null);
  const [clearOutside, setClearOutside] = useState(true);
  const [result, setResult] = useState<ClothingExport | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'png' | 'thumbs' | 'backup' | null>(null);
  const [withBack, setWithBack] = useState(true);
  const [thumbs, setThumbs] = useState<Thumb[]>([]);
  const [thumbError, setThumbError] = useState<string | null>(null);
  const [backup, setBackup] = useState<{ blob: Blob; fileName: string } | null>(null);
  const [historyTick, setHistoryTick] = useState(0);
  const previewRef = useRef<HTMLCanvasElement>(null);
  // The design is flattened once, from the saved project, when the screen opens.
  const [snapshot] = useState<ProjectDocument>(doc);

  useEffect(() => {
    let alive = true;
    session
      .flush()
      .then(() => renderProjectFlat(snapshot))
      .then((c) => alive && setFlat(c ?? 'error'))
      .catch(() => alive && setFlat('error'));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canvas = flat instanceof HTMLCanvasElement ? flat : null;
  const inspected = useMemo(() => (canvas ? inspectDesign(canvas, snapshot, clearOutside) : null), [canvas, snapshot, clearOutside]);
  const validation = useMemo(() => validateDesign(snapshot, inspected?.analysis ?? null, { clearOutside }), [snapshot, inspected, clearOutside]);
  const shown = result?.validation ?? validation;

  // Draw exactly what will be exported.
  useEffect(() => {
    const ctx = previewRef.current?.getContext('2d');
    if (ctx && inspected) ctx.putImageData(inspected.pixels, 0, 0);
  }, [inspected]);

  // Release picture URLs when leaving.
  const thumbsRef = useRef<Thumb[]>([]);
  useEffect(() => {
    thumbsRef.current = thumbs;
  }, [thumbs]);
  useEffect(() => () => thumbsRef.current.forEach((t) => URL.revokeObjectURL(t.url)), []);

  const exportPng = async () => {
    if (!canvas) return;
    setBusy('png');
    setExportError(null);
    try {
      const out = await generateClothingPng(canvas, snapshot, clearOutside);
      setResult(out);
      await recordExport({
        projectId: snapshot.id,
        exportType: 'clothing',
        format: 'png',
        fileName: out.fileName,
        width: out.width,
        height: out.height,
        size: out.blob.size,
        validation: { passed: out.validation.passed, warnings: out.validation.warnings, failures: out.validation.failures },
      }).catch(() => undefined); // History is a convenience; the file itself is what matters.
      // Remembers what was exported; early statuses move to Exported (later publishing steps are left alone).
      session.update((d) => markExported(d));
      setHistoryTick((n) => n + 1);
      emitAppEvent({ type: 'export-created' });
    } catch (err) {
      setExportError(errMsg(err, 'The export failed. Close other apps and try again.'));
    } finally {
      setBusy(null);
    }
  };

  const makeThumbs = async () => {
    if (!canvas) return;
    setBusy('thumbs');
    setThumbError(null);
    try {
      const { renderProductThumbnails } = await import('../avatar-preview/thumbnail');
      const views = withBack ? (['front', 'back'] as const) : (['front'] as const);
      const blobs = await renderProductThumbnails(canvas, snapshot.clothingType, { views: [...views] });
      thumbs.forEach((t) => URL.revokeObjectURL(t.url));
      const next = blobs.map((blob, i) => ({ blob, url: URL.createObjectURL(blob), fileName: exportFileName(snapshot, `${views[i]}-preview`, 'png') }));
      setThumbs(next);
      for (const t of next) {
        await recordExport({ projectId: snapshot.id, exportType: 'thumbnail', format: 'png', fileName: t.fileName, width: 420, height: 420, size: t.blob.size, validation: null }).catch(() => undefined);
      }
      setHistoryTick((n) => n + 1);
    } catch (err) {
      setThumbError(errMsg(err, 'Couldn’t make the product picture on this phone.'));
    } finally {
      setBusy(null);
    }
  };

  const makeBackup = async () => {
    setBusy('backup');
    try {
      await session.flush();
      const blob = await createBackup(session.doc);
      const fileName = exportFileName(session.doc, 'backup', 'avatarforge.json');
      setBackup({ blob, fileName });
      await recordExport({ projectId: snapshot.id, exportType: 'backup', format: 'json', fileName, width: null, height: null, size: blob.size, validation: null }).catch(() => undefined);
      setHistoryTick((n) => n + 1);
    } catch (err) {
      toast.show(errMsg(err, 'Couldn’t create the backup.'), 'error');
    } finally {
      setBusy(null);
    }
  };

  const info = CLOTHING_TYPES[snapshot.clothingType];
  return (
    <main className="af-screen">
      <header className="af-screen-header">
        <Button variant="ghost" icon aria-label="Back" onClick={() => (history.length > 1 ? history.back() : navigate(`/projects/${snapshot.id}`))}>
          ←
        </Button>
        <h1 style={{ fontSize: 'var(--text-xl)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>Export “{snapshot.name}”</h1>
      </header>

      {flat === null && <Spinner label="Preparing your design" />}
      {flat === 'error' && (
        <EmptyState icon="⚠️" title="Couldn’t prepare the design">
          This phone couldn’t draw the design for export. Close other apps and try again.
        </EmptyState>
      )}

      {canvas && (
        <div className="stack">
          <Card className="stack">
            <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>1. Final image</h2>
            <canvas ref={previewRef} width={snapshot.canvas.width} height={snapshot.canvas.height} className="af-export-preview" aria-label={`Final ${info.label} image`} role="img" />
            <p className="muted small" style={{ margin: 0 }}>
              {info.label} · {snapshot.canvas.width} × {snapshot.canvas.height} px · PNG. This is exactly the file Roblox will get.
            </p>
            {classic && (
              <label className="af-toggle">
                <input
                  type="checkbox"
                  checked={clearOutside}
                  onChange={(e) => {
                    setClearOutside(e.target.checked);
                    setResult(null);
                  }}
                />
                <span>
                  Clear outside the parts
                  <span className="muted small" style={{ display: 'block' }}>
                    Roblox ignores everything outside the template parts.
                  </span>
                </span>
              </label>
            )}
          </Card>

          <Card className="stack">
            <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>2. Checks</h2>
            <ChecksList items={shown.items} />
            {!validation.canExport && (
              <Button variant="secondary" block onClick={() => navigate(`/edit/${snapshot.id}`)}>
                Fix in the editor
              </Button>
            )}
          </Card>

          <Card className="stack">
            <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>3. Export</h2>
            {!result && (
              <Button block size="lg" data-tour="export-create" disabled={!validation.canExport || busy !== null} onClick={() => void exportPng()}>
                {busy === 'png' ? 'Creating PNG…' : 'Create PNG file'}
              </Button>
            )}
            {exportError && (
              <p className="af-form-error" role="alert">
                {exportError}
              </p>
            )}
            {result && (
              <>
                <p className="af-form-ok" role="status" style={{ margin: 0 }}>
                  ✓ Ready: {result.fileName} · {result.width} × {result.height} px · {formatBytes(result.blob.size)}
                </p>
                <FileActions blob={result.blob} fileName={result.fileName} title={snapshot.name} />
                <p className="muted small" style={{ margin: 0 }}>
                  Next: upload it yourself in Roblox’s Creator Dashboard as a {info.label.replace('Classic ', '')}. Roblox currently charges an upload fee and
                  reviews every item.
                </p>
                <Button variant="secondary" block onClick={() => void session.flush().then(() => navigate(`/publish/${snapshot.id}`))}>
                  Publishing checklist →
                </Button>
              </>
            )}
          </Card>

          <Card className="stack">
            <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>Product pictures</h2>
            <p className="muted small" style={{ margin: 0 }}>
              Square 420 × 420 pictures of your design on the 3D avatar, for sharing or listings. Preview only — Roblox may render clothing slightly
              differently.
            </p>
            <label className="af-toggle">
              <input type="checkbox" checked={withBack} onChange={(e) => setWithBack(e.target.checked)} />
              <span>Include the back view</span>
            </label>
            <Button variant="secondary" block disabled={busy !== null} onClick={() => void makeThumbs()}>
              {busy === 'thumbs' ? 'Making pictures…' : thumbs.length ? 'Make again' : 'Make product pictures'}
            </Button>
            {thumbError && (
              <p className="af-form-error" role="alert">
                {thumbError}
              </p>
            )}
            {thumbs.length > 0 && (
              <div className="af-thumbs">
                {thumbs.map((t) => (
                  <div key={t.url} className="stack">
                    <img src={t.url} alt={t.fileName} width={420} height={420} />
                    <FileActions blob={t.blob} fileName={t.fileName} title={snapshot.name} />
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card className="stack">
            <h2 style={{ margin: 0, fontSize: 'var(--text-lg)' }}>Project backup</h2>
            <p className="muted small" style={{ margin: 0 }}>
              One file with the editable design (layers and pictures). Restore it later from Export & publish → Restore a backup.
            </p>
            {!backup ? (
              <Button variant="secondary" block disabled={busy !== null} onClick={() => void makeBackup()}>
                {busy === 'backup' ? 'Creating backup…' : 'Create backup file'}
              </Button>
            ) : (
              <>
                <p className="af-form-ok" role="status" style={{ margin: 0 }}>
                  ✓ Ready: {backup.fileName} · {formatBytes(backup.blob.size)}
                </p>
                <FileActions blob={backup.blob} fileName={backup.fileName} title={`${snapshot.name} backup`} />
              </>
            )}
          </Card>

          <section className="af-section" aria-labelledby="export-history">
            <h2 id="export-history" style={{ fontSize: 'var(--text-lg)' }}>
              Export history
            </h2>
            <ExportHistory projectId={snapshot.id} refresh={historyTick} />
          </section>
        </div>
      )}
    </main>
  );
}

/** `#/export/<id>`: preview, validate and export one project. */
export function ExportScreen({ id }: { id: string }) {
  const session = useProjectSession(id);
  if (session.status === 'loading') return <Spinner label="Opening project" />;
  if (session.status === 'error') {
    return (
      <main className="af-screen">
        <EmptyState
          icon="🗂️"
          title="Project not found"
          action={
            <Button variant="primary" onClick={() => navigate('/export')}>
              Back to Export & publish
            </Button>
          }
        >
          {session.message}
        </EmptyState>
      </main>
    );
  }
  return <Exporter session={session.data} />;
}
