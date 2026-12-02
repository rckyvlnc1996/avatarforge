import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { PALETTE_PRESETS, ROLE_LABELS } from '../core/palette';
import {
  ACCESSORY_MATERIALS,
  AURA_RANGES,
  COLOR_ROLES,
  DEFAULT_PART_PATTERN,
  PATTERN_RANGES,
  SURFACE_PATTERN_KINDS,
  HAIR_RANGES,
  isAuraKind,
  isHairKind,
  MAX_ACCESSORY_PARTS,
  PART_RANGES,
  newId,
  type AccessoryDesign,
  type AccessoryMaterial,
  type AccessoryPart,
  type AccessoryPartKind,
  type AuraShape,
  type GlowColor,
  type HairColor,
  type HairShape,
  type ProjectDocument,
  type Vec3Tuple,
} from '../core/schema';
import { putAsset } from '../core/storage';
import { downloadFile, shareFile } from '../export/share';
import { ProjectActionsSheet } from '../projects/ProjectActions';
import { SaveIndicator } from '../shared/ProjectCard';
import { href, navigate, useRoute } from '../shared/router';
import { Button, Card, ConfirmDialog, Dialog, EmptyState, Spinner, useToast } from '../shared/ui';
import { useProjectSession, type ProjectSessionApi } from '../shared/useProjects';
import { ATTACHMENT_LIST, ATTACHMENTS } from './attachments';
import { EMISSIVE_STRENGTH_RANGE, EXPORT_NOTE, HANDLE, exportAccessoryGlb, exportAccessoryGltf, glbFileName, gltfFileName } from './exportGlb';
import { UndoStack } from './history';
import { overallStatus, runChecks, type CheckResult, type CheckStatus } from './limits';
import { auraDefaultsFor, AURA_KIND_LIST, clampCount, createPart, HAIR_KIND_LIST, hairDefaultsFor, PART_KIND_GROUPS, PART_KINDS, SUGGESTED_ATTACHMENT } from './parts';
import { blankSide, brushRgb, decodePaint, encodePaint, strokeLine, type PaintPixels } from './paint';
import { PATTERN_LABEL } from './pattern';
import { glowNote, PresetSheet } from './PresetPicker';
import { applyPreset, GLOW_COLORS, HAIR_COLORS, type AccessoryPreset, type PresetMode } from './presets';
import type { AccessoryView, PaintHit } from './view';
import { Viewport, type Gesture, type GestureMode } from './Viewport';
import './accessories.css';

type Tab = 'parts' | 'edit' | 'checks' | 'export';
const TABS: { id: Tab; label: string }[] = [
  { id: 'parts', label: 'Parts' },
  { id: 'edit', label: 'Edit' },
  { id: 'checks', label: 'Checks' },
  { id: 'export', label: 'Export' },
];
const MODES: { id: GestureMode; label: string }[] = [
  { id: 'view', label: 'Turn view' },
  { id: 'move', label: 'Move' },
  { id: 'turn', label: 'Rotate' },
  { id: 'size', label: 'Resize' },
  { id: 'paint', label: 'Paint' },
];

/** Freehand paint brush (studio state, not saved in the project). */
export interface Brush {
  color: string;
  /** Radius in paint pixels (0 = one pixel). */
  size: number;
  eraser: boolean;
}
const BRUSH_SIZES: { size: number; label: string }[] = [
  { size: 0, label: 'Fine' },
  { size: 1, label: 'Small' },
  { size: 3, label: 'Medium' },
  { size: 6, label: 'Large' },
];
const paintable = (p: AccessoryPart | null) => p !== null && !isHairKind(p.kind) && !isAuraKind(p.kind);
const MATERIAL_LABEL: Record<AccessoryMaterial, string> = { matte: 'Matte', gloss: 'Gloss', metal: 'Metal', emissive: 'Glow', sheen: 'Soft sheen' };
/** Materials offered for hair parts (the others make little sense on hair). */
const HAIR_MATERIALS: AccessoryMaterial[] = ['matte', 'sheen', 'gloss'];
const STATUS_LABEL: Record<CheckStatus, string> = { pass: 'Pass', warn: 'Check', fail: 'Fix' };
const POLICY_URL = 'https://create.roblox.com/docs/marketplace/marketplace-policy';
const SPEC_URL = 'https://create.roblox.com/docs/art/accessories/specifications';
const THUMB_DELAY_MS = 2500;
const THUMB_MAX_SIDE = 320;

/** `#/accessory/<id>` — the 3D Accessory Studio. */
export function AccessoryStudio({ id }: { id: string }) {
  const session = useProjectSession(id, { pruneOnClose: true });
  if (session.status === 'loading') return <Spinner label="Opening accessory" />;
  if (session.status === 'error') {
    return (
      <main className="af-screen">
        <EmptyState icon="⚠️" title="Couldn’t open this accessory" action={<a className="af-btn af-btn--primary" href={href('/projects')}>Go to Library</a>}>
          {session.message}
        </EmptyState>
      </main>
    );
  }
  const { doc } = session.data;
  if (doc.projectType !== 'accessory' || !doc.accessory) {
    return (
      <main className="af-screen">
        <EmptyState icon="👕" title="This is a clothing design" action={<a className="af-btn af-btn--primary" href={href(`/edit/${doc.id}`)}>Open in the editor</a>}>
          The 3D Accessory Studio only opens 3D accessories.
        </EmptyState>
      </main>
    );
  }
  return <Studio session={session.data} />;
}

async function downscale(blob: Blob): Promise<{ blob: Blob; width: number; height: number }> {
  if (typeof createImageBitmap !== 'function') return { blob, width: 0, height: 0 };
  const img = await createImageBitmap(blob);
  const s = Math.min(1, THUMB_MAX_SIDE / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * s));
  c.height = Math.max(1, Math.round(img.height * s));
  c.getContext('2d')?.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  const out = await new Promise<Blob | null>((r) => c.toBlob(r, 'image/png'));
  const size = { width: c.width, height: c.height };
  c.width = 0;
  c.height = 0;
  return out ? { blob: out, ...size } : { blob, width: 0, height: 0 };
}

function Studio({ session }: { session: ProjectSessionApi }) {
  const { doc, update } = session;
  const design = doc.accessory!;
  const toast = useToast();
  const route = useRoute();
  const [tab, setTab] = useState<Tab>(route.query.get('tab') === 'export' ? 'export' : 'parts');
  const [selectedId, setSelectedId] = useState<string | null>(design.parts[0]?.id ?? null);
  const [mode, setMode] = useState<GestureMode>('view');
  const [showLimit, setShowLimit] = useState(true);
  const [sheet, setSheet] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<AccessoryPart | null>(null);
  // A new (empty) accessory opens with the preset sheet; "Add preset" in Parts opens it later.
  const [presetSheet, setPresetSheet] = useState<'start' | 'add' | null>(() => (design.parts.length === 0 ? 'start' : null));
  const [presetChoice, setPresetChoice] = useState<AccessoryPreset | null>(null);
  const [history] = useState(() => new UndoStack<AccessoryDesign>());
  const [hist, setHist] = useState({ canUndo: false, canRedo: false });
  const syncHist = useCallback(() => setHist({ canUndo: history.canUndo, canRedo: history.canRedo }), [history]);

  const selected = design.parts.find((p) => p.id === selectedId) ?? null;
  const [brush, setBrush] = useState<Brush>({ color: '#ff3366', size: 1, eraser: false });
  const [confirmClear, setConfirmClear] = useState(false);
  // Paint only applies to solid parts; with hair or an aura selected the view just turns.
  const activeMode: GestureMode = mode === 'paint' && !paintable(selected) ? 'view' : mode;

  /** Applies a change. `key` merges rapid repeats (one slider drag) into one undo step; `record: false` skips undo. */
  const change = useCallback(
    (fn: (d: AccessoryDesign) => AccessoryDesign, key: string | null = null, record = true) => {
      update((doc: ProjectDocument) => {
        if (!doc.accessory) return doc;
        const next = fn(doc.accessory);
        if (next === doc.accessory) return doc;
        if (record) history.record(doc.accessory, key);
        return { ...doc, accessory: next };
      });
      if (record) syncHist();
    },
    [update, history, syncHist],
  );

  const changePart = useCallback(
    (id: string, patch: Partial<AccessoryPart>, key: string | null = null, record = true) =>
      change((d) => ({ ...d, parts: d.parts.map((p) => (p.id === id ? { ...p, ...patch } : p)) }), key, record),
    [change],
  );

  const undo = () => {
    update((d) => {
      const prev = d.accessory ? history.undo(d.accessory) : null;
      return prev ? { ...d, accessory: prev } : d;
    });
    syncHist();
  };
  const redo = () => {
    update((d) => {
      const next = d.accessory ? history.redo(d.accessory) : null;
      return next ? { ...d, accessory: next } : d;
    });
    syncHist();
  };

  const addPart = (kind: AccessoryPartKind) => {
    if (design.parts.length >= MAX_ACCESSORY_PARTS) {
      toast.show(`An accessory can have up to ${MAX_ACCESSORY_PARTS} parts.`);
      return;
    }
    const part = createPart(kind, design.parts);
    const moveTo = design.parts.length === 0 ? SUGGESTED_ATTACHMENT[kind] : null;
    change((d) => ({ ...d, attachment: moveTo ?? d.attachment, parts: [...d.parts, part] }));
    setSelectedId(part.id);
    if (moveTo && moveTo !== design.attachment) toast.show(`Attached to ${ATTACHMENTS[moveTo].label} (${moveTo}). You can change it below.`);
  };

  const duplicatePart = (p: AccessoryPart) => {
    if (design.parts.length >= MAX_ACCESSORY_PARTS) {
      toast.show(`An accessory can have up to ${MAX_ACCESSORY_PARTS} parts.`);
      return;
    }
    const copy: AccessoryPart = { ...p, id: newId(), name: `${p.name} copy`.slice(0, 40), position: [p.position[0] + 0.2, p.position[1], p.position[2]] };
    change((d) => {
      const i = d.parts.findIndex((x) => x.id === p.id);
      const parts = [...d.parts];
      parts.splice(i + 1, 0, copy);
      return { ...d, parts };
    });
    setSelectedId(copy.id);
  };

  const deletePart = (p: AccessoryPart) => {
    change((d) => ({ ...d, parts: d.parts.filter((x) => x.id !== p.id) }));
    if (selectedId === p.id) setSelectedId(null);
    toast.show('Part deleted. Undo brings it back.');
  };

  const applyChosenPreset = (p: AccessoryPreset, mode: PresetMode) => {
    const { design: next, dropped } = applyPreset(design, p, mode);
    change(() => next);
    setSelectedId(next.parts[next.parts.length - p.design.parts.length + dropped]?.id ?? next.parts[0]?.id ?? null);
    setPresetSheet(null);
    setPresetChoice(null);
    setTab('parts');
    const glow = glowNote(p) ? ' It has glowing parts: Roblox charges 500 Robux to upload items with an emissive mask.' : '';
    const cut = dropped ? ` ${dropped} preset ${dropped === 1 ? 'part was' : 'parts were'} left out (max ${MAX_ACCESSORY_PARTS} parts).` : '';
    toast.show(`${mode === 'merge' && design.parts.length ? 'Added' : 'Started from'} “${p.name}”. Undo takes it back.${cut}${glow}`);
  };
  const pickPreset = (p: AccessoryPreset) => {
    if (design.parts.length === 0) applyChosenPreset(p, 'replace');
    else setPresetChoice(p);
  };

  // ---------- touch gestures on the 3D view ----------
  const gestureBase = useRef<AccessoryPart | null>(null);
  /** The stroke in progress: decoded sides of the part being painted and the last touched pixel. */
  const stroke = useRef<{ partId: string; sides: (PaintPixels | null)[]; last: PaintHit | null } | null>(null);
  const onGestureStart = useCallback(() => {
    gestureBase.current = selected;
    stroke.current = selected ? { partId: selected.id, sides: decodePaint(selected.paint), last: null } : null;
    if (selected) {
      history.record(design, null);
      syncHist();
    }
  }, [selected, design, history, syncHist]);
  const onGesture = useCallback(
    (g: Gesture) => {
      const base = gestureBase.current;
      if (!base) return;
      const R = PART_RANGES;
      const clamp = (v: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, v));
      const round = (v: number, step: number) => Math.round(v / step) * step;
      let patch: Partial<AccessoryPart>;
      if (g.mode === 'move') {
        patch = { position: base.position.map((v, i) => round(clamp(v + g.world[i]!, R.position), 0.01)) as Vec3Tuple };
      } else if (g.mode === 'turn') {
        const wrap = (deg: number) => ((((deg + 180) % 360) + 360) % 360) - 180;
        patch = { rotation: [wrap(Math.round(base.rotation[0] + g.dy * 0.6)), wrap(Math.round(base.rotation[1] + g.dx * 0.6)), base.rotation[2]] };
      } else {
        patch = { scale: round(clamp(base.scale * Math.exp(-g.dy / 200), R.scale), 0.01) };
      }
      changePart(base.id, patch, null, false);
    },
    [changePart],
  );

  const onPaint = useCallback(
    (hit: PaintHit) => {
      const st = stroke.current;
      if (!st) return;
      const layer = (st.sides[hit.side] ??= blankSide());
      const from = st.last && st.last.side === hit.side ? st.last : hit;
      strokeLine(layer, from.x, from.y, hit.x, hit.y, brush.size, brush.eraser ? null : brushRgb(brush.color));
      st.last = hit;
      changePart(st.partId, { paint: encodePaint(st.sides) }, null, false);
    },
    [brush, changePart],
  );

  // ---------- saved picture for cards (the avatar wearing the accessory) ----------
  const viewRef = useRef<AccessoryView | null>(null);
  const designKey = useMemo(() => JSON.stringify(design), [design]);
  const pictured = useRef<string | null>(doc.thumbnailAssetId ? designKey : null);
  useEffect(() => {
    if (pictured.current === designKey) return;
    const timer = setTimeout(() => {
      const view = viewRef.current;
      if (!view || document.visibilityState === 'hidden') return;
      pictured.current = designKey;
      view
        .picture()
        .then(downscale)
        .then(async ({ blob, width, height }) => {
          const id = newId();
          await putAsset({ id, projectId: doc.id, ownerId: null, blob, format: 'png', width, height, size: blob.size, assetType: 'thumbnail', createdAt: new Date().toISOString() });
          update((d) => ({ ...d, thumbnailAssetId: id }));
        })
        .catch(() => {
          // Only the card picture is affected; try again after the next change.
          pictured.current = null;
        });
    }, THUMB_DELAY_MS);
    return () => clearTimeout(timer);
  }, [designKey, doc.id, update]);

  const checks = useMemo(() => runChecks(design), [design]);
  const hasHair = design.parts.some((p) => isHairKind(p.kind));
  const hasAura = design.parts.some((p) => isAuraKind(p.kind));
  const overall = overallStatus(checks);

  return (
    <main className="acc-studio">
      <header className="acc-header">
        <Button variant="ghost" icon aria-label="Back to Library" onClick={() => void session.flush().catch(() => undefined).then(() => navigate('/projects'))}>
          ←
        </Button>
        <div className="acc-title">
          <h1>{doc.name}</h1>
          <span className="muted small">3D Accessory · {ATTACHMENTS[design.attachment].label}</span>
        </div>
        <SaveIndicator state={session.saveState} error={session.saveError} />
        <Button variant="ghost" icon aria-label="Undo" disabled={!hist.canUndo} onClick={undo}>
          ↶
        </Button>
        <Button variant="ghost" icon aria-label="Redo" disabled={!hist.canRedo} onClick={redo}>
          ↷
        </Button>
        <Button variant="ghost" icon aria-label="Project options" onClick={() => setSheet(true)}>
          ⋯
        </Button>
      </header>

      <div className="acc-stage">
        <Viewport
          design={design}
          name={doc.name}
          selectedId={selectedId}
          showLimit={showLimit}
          mode={activeMode}
          onGestureStart={onGestureStart}
          onGesture={onGesture}
          onPaint={onPaint}
          onReady={(v) => (viewRef.current = v)}
        />
        <div className="acc-modes af-segmented" role="group" aria-label="What dragging on the 3D view does">
          {MODES.map((m) => (
            <button key={m.id} type="button" aria-pressed={mode === m.id} disabled={m.id !== 'view' && (m.id === 'paint' ? !paintable(selected) : !selected)} onClick={() => setMode(m.id)}>
              {m.label}
            </button>
          ))}
        </div>
        {design.parts.length === 0 ? (
          <button type="button" className="acc-overall acc-status--none" onClick={() => setTab('parts')}>
            Add a part to start
          </button>
        ) : (
          <button type="button" className={`acc-overall acc-status--${overall}`} onClick={() => setTab('checks')}>
            {overall === 'pass' ? 'Checks pass' : overall === 'warn' ? 'Check warnings' : 'Checks fail'}
          </button>
        )}
      </div>
      {activeMode === 'paint' && selected && (
        <div className="acc-hint acc-paint-bar small">
          <span>Touch “{selected.name}” to {brush.eraser ? 'erase' : 'paint'}. Turn view to orbit.</span>
          <label className="af-chip acc-pattern-color">
            <input type="color" value={brush.color} aria-label="Brush colour" onChange={(e) => setBrush({ ...brush, color: e.target.value, eraser: false })} />
            Colour
          </label>
          <button type="button" className="af-chip" aria-pressed={brush.eraser} onClick={() => setBrush({ ...brush, eraser: !brush.eraser })}>
            Eraser
          </button>
        </div>
      )}
      {activeMode !== 'view' && activeMode !== 'paint' && selected && <p className="acc-hint small">Drag on the 3D view to {activeMode === 'move' ? 'move' : activeMode === 'turn' ? 'rotate' : 'resize'} “{selected.name}”.</p>}
      {hasHair && <HairColorRow color={design.hairColor} onChange={(c, key) => change((d) => ({ ...d, hairColor: c }), key)} />}
      {hasAura && <GlowColorRow color={design.glowColor} onChange={(c, key) => change((d) => ({ ...d, glowColor: c }), key)} />}

      <div className="acc-tabs af-segmented" role="tablist" aria-label="Studio panels">
        {TABS.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </div>

      <section className="acc-panel" role="tabpanel" aria-label={TABS.find((t) => t.id === tab)?.label}>
        {tab === 'parts' && (
          <PartsPanel
            design={design}
            selectedId={selectedId}
            showLimit={showLimit}
            onShowLimit={setShowLimit}
            onSelect={(id) => {
              setSelectedId(id);
              setTab('edit');
            }}
            onAdd={addPart}
            onAddPreset={() => setPresetSheet('add')}
            onToggle={(p) => changePart(p.id, { visible: !p.visible })}
            onDuplicate={duplicatePart}
            onDelete={setConfirmDelete}
            onAttachment={(a) => change((d) => ({ ...d, attachment: a }))}
            onPalette={(role, color, key) => change((d) => ({ ...d, palette: { ...d.palette, [role]: color } }), key)}
            onPreset={(colors) => change((d) => ({ ...d, palette: { ...colors } }))}
          />
        )}
        {tab === 'edit' &&
          (selected ? (
            <EditPanel
              part={selected}
              design={design}
              onChange={(patch, key) => changePart(selected.id, patch, key)}
              paint={{ brush, setBrush, painting: activeMode === 'paint', setPainting: (on) => setMode(on ? 'paint' : 'view'), onClear: () => setConfirmClear(true) }}
            />
          ) : (
            <EmptyState icon="👆" title="No part selected" action={<Button onClick={() => setTab('parts')}>Choose or add a part</Button>}>
              Pick a part in Parts to change its shape, place and colour.
            </EmptyState>
          ))}
        {tab === 'checks' && <ChecksPanel checks={checks} />}
        {tab === 'export' && <ExportPanel design={design} name={doc.name} overall={overall} onChecks={() => setTab('checks')} />}
      </section>

      <ConfirmDialog
        open={confirmClear && selected !== null}
        title={`Clear the paint on “${selected?.name ?? ''}”?`}
        message="This removes everything painted on this part (its colour and pattern stay). You can undo it while the studio is open."
        confirmLabel="Clear paint"
        danger
        onCancel={() => setConfirmClear(false)}
        onConfirm={() => {
          if (selected) changePart(selected.id, { paint: undefined });
          setConfirmClear(false);
        }}
      />
      <ConfirmDialog
        open={confirmDelete !== null}
        title={`Delete “${confirmDelete?.name ?? ''}”?`}
        message="This removes the part from the accessory. You can undo it while the studio is open."
        confirmLabel="Delete"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => {
          if (confirmDelete) deletePart(confirmDelete);
          setConfirmDelete(null);
        }}
      />
      <PresetSheet
        open={presetSheet !== null}
        title={presetSheet === 'start' ? 'Start from a preset' : 'Add a preset'}
        intro={
          presetSheet === 'start'
            ? 'Pick a ready-made accessory to change, or start empty. Every preset passes the Roblox checks here and is your own copy.'
            : 'Add a ready-made accessory’s parts to this one, or replace it. You’ll be asked which.'
        }
        closeLabel={presetSheet === 'start' ? 'Start empty' : 'Close'}
        onClose={() => setPresetSheet(null)}
        onPick={pickPreset}
      />
      <PresetChoiceDialog preset={presetChoice} design={design} onCancel={() => setPresetChoice(null)} onChoose={(mode) => presetChoice && applyChosenPreset(presetChoice, mode)} />
      {sheet && (
        <ProjectActionsSheet
          doc={doc}
          onClose={() => setSheet(false)}
          afterDelete={() => navigate('/projects')}
          onRenamed={(name) => update((d) => ({ ...d, name: name.slice(0, 80) || d.name }))}
          onToggle={(key, value) => update((d) => ({ ...d, metadata: { ...d.metadata, [key]: value } }))}
          flush={session.flush}
        />
      )}
    </main>
  );
}

// ---------- panels ----------

function Slider({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  onChange: (v: number) => void;
}) {
  const id = useId();
  const digits = step >= 1 ? 0 : 2;
  return (
    <div className="acc-slider">
      <label htmlFor={id}>
        <span>{label}</span>
        <output htmlFor={id}>
          {value.toFixed(digits)}
          {unit}
        </output>
      </label>
      <input id={id} className="acc-range" type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

function PartsPanel({
  design,
  selectedId,
  showLimit,
  onShowLimit,
  onSelect,
  onAdd,
  onAddPreset,
  onToggle,
  onDuplicate,
  onDelete,
  onAttachment,
  onPalette,
  onPreset,
}: {
  design: AccessoryDesign;
  selectedId: string | null;
  showLimit: boolean;
  onShowLimit: (v: boolean) => void;
  onSelect: (id: string) => void;
  onAdd: (kind: AccessoryPartKind) => void;
  onAddPreset: () => void;
  onToggle: (p: AccessoryPart) => void;
  onDuplicate: (p: AccessoryPart) => void;
  onDelete: (p: AccessoryPart) => void;
  onAttachment: (a: AccessoryDesign['attachment']) => void;
  onPalette: (role: (typeof COLOR_ROLES)[number], color: string, key: string) => void;
  onPreset: (colors: AccessoryDesign['palette']) => void;
}) {
  const attId = useId();
  const full = design.parts.length >= MAX_ACCESSORY_PARTS;
  return (
    <div className="stack">
      <div className="af-field">
        <label htmlFor={attId}>Attachment point</label>
        <select id={attId} className="af-input" value={design.attachment} onChange={(e) => onAttachment(e.target.value as AccessoryDesign['attachment'])}>
          {ATTACHMENT_LIST.map((a) => (
            <option key={a.id} value={a.id}>
              {a.label} ({a.id})
            </option>
          ))}
        </select>
        <span className="muted small">Roblox’s name for where it attaches. The yellow dot shows it on the avatar.</span>
      </div>
      <label className="acc-check">
        <input type="checkbox" checked={showLimit} onChange={(e) => onShowLimit(e.target.checked)} />
        Show Roblox’s size limit (violet box)
      </label>

      <h2 className="acc-h2">Parts ({design.parts.length}/{MAX_ACCESSORY_PARTS})</h2>
      {design.parts.length === 0 && <p className="muted">No parts yet. Add one below — combine several to make your accessory.</p>}
      <ul className="acc-part-list">
        {design.parts.map((p) => (
          <li key={p.id} className={`acc-part${p.id === selectedId ? ' acc-part--selected' : ''}`}>
            <button type="button" className="acc-part-main" aria-pressed={p.id === selectedId} onClick={() => onSelect(p.id)}>
              <span className="acc-part-icon" aria-hidden="true">
                {PART_KINDS[p.kind].icon}
              </span>
              <span className="acc-part-text">
                <strong>{p.name}</strong>
                <span className="muted small">
                  {PART_KINDS[p.kind].label} · {MATERIAL_LABEL[p.material]}
                  {p.visible ? '' : ' · hidden'}
                </span>
              </span>
              <span
                className="acc-swatch"
                style={{ background: isHairKind(p.kind) ? design.hairColor.root : isAuraKind(p.kind) ? design.glowColor.core : design.palette[p.colorRole] }}
                aria-hidden="true"
              />
            </button>
            <button type="button" className="acc-icon-btn" aria-label={p.visible ? `Hide ${p.name}` : `Show ${p.name}`} aria-pressed={!p.visible} onClick={() => onToggle(p)}>
              {p.visible ? '👁' : '🚫'}
            </button>
            <button type="button" className="acc-icon-btn" aria-label={`Duplicate ${p.name}`} disabled={full} onClick={() => onDuplicate(p)}>
              ⧉
            </button>
            <button type="button" className="acc-icon-btn acc-icon-btn--danger" aria-label={`Delete ${p.name}`} onClick={() => onDelete(p)}>
              🗑
            </button>
          </li>
        ))}
      </ul>

      <h2 className="acc-h2">Add a part</h2>
      {PART_KIND_GROUPS.map((g) => (
        <section key={g.category} aria-label={g.category}>
          <h3 className="acc-h3">{g.category}</h3>
          <div className="acc-kind-grid">
            {g.kinds.map((k) => (
              <button key={k.kind} type="button" className="acc-kind" disabled={full} onClick={() => onAdd(k.kind)}>
                <span aria-hidden="true">{k.icon}</span>
                {k.label}
              </button>
            ))}
          </div>
        </section>
      ))}

      <h2 className="acc-h2">Add hair</h2>
      <p className="muted small" style={{ margin: 0 }}>
        Start with a scalp base, then add style parts (fringes, tails, buns…). Hair sits on HairAttachment.
      </p>
      <div className="acc-kind-grid">
        {HAIR_KIND_LIST.map((k) => (
          <button key={k.kind} type="button" className="acc-kind" disabled={full} onClick={() => onAdd(k.kind)}>
            <span aria-hidden="true">{k.icon}</span>
            {k.label}
          </button>
        ))}
      </div>

      <h2 className="acc-h2">Add aura</h2>
      <p className="muted small" style={{ margin: 0 }}>
        Glowing shapes around the body. Each one attaches to the back or waist and stays inside Roblox’s size box for it.
      </p>
      <div className="acc-kind-grid">
        {AURA_KIND_LIST.map((k) => (
          <button key={k.kind} type="button" className="acc-kind" disabled={full} onClick={() => onAdd(k.kind)}>
            <span aria-hidden="true">{k.icon}</span>
            {k.label}
          </button>
        ))}
      </div>
      <AuraInfoCard />

      <Button variant="secondary" block onClick={onAddPreset}>
        ✨ Add preset (hair, auras and more)
      </Button>

      <h2 className="acc-h2">Colours</h2>
      <div className="acc-palette">
        {COLOR_ROLES.map((role) => (
          <label key={role} className="acc-color">
            <input type="color" value={design.palette[role]} onChange={(e) => onPalette(role, e.target.value, `palette:${role}`)} />
            <span>{ROLE_LABELS[role]}</span>
          </label>
        ))}
      </div>
      <div className="af-chips" role="group" aria-label="Colour sets">
        {PALETTE_PRESETS.map((p) => (
          <button key={p.id} type="button" className="af-chip acc-preset" onClick={() => onPreset(p.colors)}>
            {COLOR_ROLES.map((r) => (
              <span key={r} className="acc-dot" style={{ background: p.colors[r] }} aria-hidden="true" />
            ))}
            {p.name}
          </button>
        ))}
      </div>

      <BodyShapeCard />
    </div>
  );
}

function PresetChoiceDialog({
  preset,
  design,
  onCancel,
  onChoose,
}: {
  preset: AccessoryPreset | null;
  design: AccessoryDesign;
  onCancel: () => void;
  onChoose: (mode: PresetMode) => void;
}) {
  const room = MAX_ACCESSORY_PARTS - design.parts.length;
  const n = preset?.design.parts.length ?? 0;
  const glow = preset ? glowNote(preset) : null;
  const otherPoint = preset && preset.design.attachment !== design.attachment;
  return (
    <Dialog open={preset !== null} onClose={onCancel} title={`Use “${preset?.name ?? ''}”?`}>
      <div className="stack">
        <p className="muted" style={{ margin: 0 }}>
          <strong>Add</strong> puts its {n} {n === 1 ? 'part' : 'parts'} next to your {design.parts.length}, keeping your attachment point and colours
          {room < n ? ` (only ${Math.max(0, room)} fit: an accessory can have up to ${MAX_ACCESSORY_PARTS} parts)` : ''}.{' '}
          <strong>Replace</strong> removes your parts and uses the preset’s parts, colours and attachment point ({preset ? ATTACHMENTS[preset.design.attachment].label : ''}). Undo works for both.
        </p>
        {otherPoint && (
          <p className="muted small" style={{ margin: 0 }}>
            This preset is made for {preset ? ATTACHMENTS[preset.design.attachment].label : ''}; added parts are moved to stay in the same place on the avatar, so check the size limit afterwards.
          </p>
        )}
        {glow && (
          <p className="acc-status-line acc-status--warn small" style={{ margin: 0 }}>
            {glow}
          </p>
        )}
      </div>
      <div className="af-dialog-actions acc-choice-actions">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="secondary" disabled={room <= 0} onClick={() => onChoose('merge')}>
          Add
        </Button>
        <Button variant="danger" onClick={() => onChoose('replace')}>
          Replace
        </Button>
      </div>
    </Dialog>
  );
}

interface PaintControls {
  brush: Brush;
  setBrush: (b: Brush) => void;
  painting: boolean;
  setPainting: (on: boolean) => void;
  onClear: () => void;
}

function EditPanel({ part, design, onChange, paint }: { part: AccessoryPart; design: AccessoryDesign; onChange: (patch: Partial<AccessoryPart>, key: string) => void; paint?: PaintControls }) {
  const info = PART_KINDS[part.kind];
  const nameId = useId();
  const R = PART_RANGES;
  const key = (field: string) => `${part.id}:${field}`;
  const axisLabel = ['Left / right', 'Up / down', 'Front / back'];
  const rotLabel = ['Tilt (X)', 'Turn (Y)', 'Roll (Z)'];
  const setVec = (field: 'position' | 'rotation', i: number, v: number) => {
    const next = [...part[field]] as Vec3Tuple;
    next[i] = v;
    onChange({ [field]: next }, key(`${field}${i}`));
  };
  return (
    <div className="stack">
      <div className="af-field">
        <label htmlFor={nameId}>Part name</label>
        <input id={nameId} className="af-input" value={part.name} maxLength={40} onChange={(e) => onChange({ name: e.target.value }, key('name'))} />
      </div>
      {isHairKind(part.kind) && <HairSliders part={part} onChange={onChange} />}
      {isAuraKind(part.kind) && <AuraSliders part={part} onChange={onChange} />}
      {!isHairKind(part.kind) && !isAuraKind(part.kind) && (
        <Group title={`${info.icon} ${info.label} shape`}>
          {info.sliders.size && <Slider label={info.sliders.size} value={part.size} min={R.size[0]} max={R.size[1]} step={0.05} unit={info.relative ? undefined : ' studs'} onChange={(v) => onChange({ size: v }, key('size'))} />}
          {info.sliders.curve && <Slider label={info.sliders.curve} value={part.curve} min={0} max={1} step={0.01} onChange={(v) => onChange({ curve: v }, key('curve'))} />}
          {info.sliders.count && info.countRange && (
            <Slider label={info.sliders.count} value={clampCount(part.kind, part.count)} min={info.countRange[0]} max={info.countRange[1]} step={1} onChange={(v) => onChange({ count: v }, key('count'))} />
          )}
          {info.sliders.thickness && (
            <Slider label={info.sliders.thickness} value={part.thickness} min={R.thickness[0]} max={R.thickness[1]} step={0.01} unit={info.relative ? undefined : ' studs'} onChange={(v) => onChange({ thickness: v }, key('thickness'))} />
          )}
        </Group>
      )}
      <Group title="Position (from the attachment point)">
        {[0, 1, 2].map((i) => (
          <Slider key={i} label={axisLabel[i]!} value={part.position[i]!} min={-3} max={3} step={0.01} unit=" studs" onChange={(v) => setVec('position', i, v)} />
        ))}
      </Group>
      <Group title="Rotation and scale">
        {[0, 1, 2].map((i) => (
          <Slider key={i} label={rotLabel[i]!} value={part.rotation[i]!} min={R.rotation[0]} max={R.rotation[1]} step={1} unit="°" onChange={(v) => setVec('rotation', i, v)} />
        ))}
        <Slider label="Scale" value={part.scale} min={R.scale[0]} max={R.scale[1]} step={0.01} unit="×" onChange={(v) => onChange({ scale: v }, key('scale'))} />
        <Button variant="secondary" onClick={() => onChange({ position: [...info.defaults.position], rotation: [...info.defaults.rotation], scale: 1 }, key('reset'))}>
          Reset place
        </Button>
      </Group>
      {isHairKind(part.kind) ? (
        <Group title="Colour">
          <p className="muted small" style={{ margin: 0 }}>
            Hair parts share the accessory’s hair colour: use the Hair colour row under the 3D view (swatches, custom, two-tone tips and highlights).
          </p>
        </Group>
      ) : isAuraKind(part.kind) ? (
        <Group title="Colour">
          <p className="muted small" style={{ margin: 0 }}>
            Aura parts share the accessory’s glow colour: use the Glow colour row under the 3D view (core and edge colours, or one colour).
          </p>
        </Group>
      ) : (
        <Group title="Colour">
          <div className="af-chips" role="group" aria-label="Colour role">
            {COLOR_ROLES.map((role) => (
              <button key={role} type="button" className="af-chip" aria-pressed={part.colorRole === role} onClick={() => onChange({ colorRole: role }, key('role'))}>
                <span className="acc-dot" style={{ background: design.palette[role] }} aria-hidden="true" />
                {ROLE_LABELS[role]}
              </button>
            ))}
          </div>
        </Group>
      )}
      {!isHairKind(part.kind) && !isAuraKind(part.kind) && <PatternGroup part={part} onChange={onChange} />}
      {paint && paintable(part) && <PaintGroup part={part} {...paint} />}
      <Group title="Material">
        <div className="af-chips" role="group" aria-label="Material">
          {(isHairKind(part.kind) ? HAIR_MATERIALS : ACCESSORY_MATERIALS.filter((m) => m !== 'sheen')).map((m) => (
            <button key={m} type="button" className="af-chip" aria-pressed={part.material === m} onClick={() => onChange({ material: m }, key('material'))}>
              {MATERIAL_LABEL[m]}
            </button>
          ))}
        </div>
        <span className="muted small">Materials are a preview look. The exported file keeps the colours (as a texture) and, for Glow, an emissive mask.</span>
      </Group>
    </div>
  );
}

function PatternGroup({ part, onChange }: { part: AccessoryPart; onChange: (patch: Partial<AccessoryPart>, key: string) => void }) {
  const p = part.pattern;
  const set = (patch: Partial<NonNullable<AccessoryPart['pattern']>>, field: string) => onChange({ pattern: { ...(p ?? DEFAULT_PART_PATTERN), ...patch } }, `${part.id}:pattern-${field}`);
  return (
    <Group title="Pattern">
      <div className="af-chips" role="group" aria-label="Surface pattern">
        <button type="button" className="af-chip" aria-pressed={!p} onClick={() => onChange({ pattern: undefined }, `${part.id}:pattern-kind`)}>
          Flat
        </button>
        {SURFACE_PATTERN_KINDS.map((k) => (
          <button key={k} type="button" className="af-chip" aria-pressed={p?.kind === k} onClick={() => set({ kind: k }, 'kind')}>
            {PATTERN_LABEL[k]}
          </button>
        ))}
      </div>
      {p && (
        <>
          <label className="af-chip acc-pattern-color">
            <input type="color" value={p.color} aria-label="Second pattern colour" onChange={(e) => set({ color: e.target.value }, 'color')} />
            Second colour
          </label>
          {p.kind !== 'gradient' && <Slider label="Repeats" value={p.scale} min={PATTERN_RANGES.scale[0]} max={PATTERN_RANGES.scale[1]} step={1} onChange={(v) => set({ scale: v }, 'scale')} />}
          <Slider label="Pattern rotation" value={p.rotation} min={PATTERN_RANGES.rotation[0]} max={PATTERN_RANGES.rotation[1]} step={1} unit="°" onChange={(v) => set({ rotation: v }, 'rotation')} />
          <span className="muted small">The first colour is the part’s colour role. The pattern is projected from the part’s sides, so it can jump where two sides meet. It’s baked into the exported texture.</span>
        </>
      )}
    </Group>
  );
}

function PaintGroup({ part, brush, setBrush, painting, setPainting, onClear }: { part: AccessoryPart } & PaintControls) {
  return (
    <Group title="Paint">
      <Button variant={painting ? 'primary' : 'secondary'} aria-pressed={painting} onClick={() => setPainting(!painting)}>
        {painting ? 'Painting: touch the 3D view (tap to stop)' : 'Paint on the 3D view'}
      </Button>
      <div className="af-chips" role="group" aria-label="Brush">
        <label className="af-chip acc-pattern-color">
          <input type="color" value={brush.color} aria-label="Brush colour" onChange={(e) => setBrush({ ...brush, color: e.target.value, eraser: false })} />
          Brush colour
        </label>
        <button type="button" className="af-chip" aria-pressed={brush.eraser} onClick={() => setBrush({ ...brush, eraser: !brush.eraser })}>
          Eraser
        </button>
      </div>
      <div className="af-chips" role="group" aria-label="Brush size">
        {BRUSH_SIZES.map((b) => (
          <button key={b.size} type="button" className="af-chip" aria-pressed={brush.size === b.size} onClick={() => setBrush({ ...brush, size: b.size })}>
            {b.label}
          </button>
        ))}
      </div>
      <Button variant="secondary" disabled={!part.paint} onClick={onClear}>
        Clear paint
      </Button>
      <span className="muted small">
        Paint goes on top of the colour and pattern. While painting, one finger paints; switch to Turn view to orbit. Each of the part’s six box sides has its own 64 × 64 px layer, so a stroke stops where two sides meet (seams). It’s baked into the exported texture.
      </span>
    </Group>
  );
}

const SIDE_HINT: Partial<Record<keyof HairShape, string>> = {
  fringe: '−1 sweeps to the avatar’s right, +1 to its left',
  part: '−1 = avatar’s right, 0 = middle, +1 = left',
  tilt: '−1 back / low, +1 forward / high',
};

function HairSliders({ part, onChange }: { part: AccessoryPart; onChange: (patch: Partial<AccessoryPart>, key: string) => void }) {
  const info = PART_KINDS[part.kind];
  const hair = part.hair ?? (isHairKind(part.kind) ? hairDefaultsFor(part.kind) : null);
  if (!hair) return null;
  const keys = (Object.keys(HAIR_RANGES) as (keyof HairShape)[]).filter((k) => info.hairSliders?.[k]);
  return (
    <Group title={`${info.icon} ${info.label} style`}>
      {keys.map((k) => (
        <div key={k}>
          <Slider label={info.hairSliders![k]!} value={hair[k]} min={HAIR_RANGES[k][0]} max={HAIR_RANGES[k][1]} step={0.01} onChange={(v) => onChange({ hair: { ...hair, [k]: v } }, `${part.id}:hair-${k}`)} />
          {SIDE_HINT[k] && HAIR_RANGES[k][0] < 0 && <span className="muted small">{SIDE_HINT[k]}</span>}
        </div>
      ))}
      {info.sliders.count && info.countRange && (
        <Slider label={info.sliders.count} value={clampCount(part.kind, part.count)} min={info.countRange[0]} max={info.countRange[1]} step={1} onChange={(v) => onChange({ count: v }, `${part.id}:count`)} />
      )}
      <span className="muted small">Detail adapts as you add strands, so each style stays under Roblox’s 4,000-triangle limit and inside the hair size box.</span>
      <Button variant="secondary" onClick={() => isHairKind(part.kind) && onChange({ hair: hairDefaultsFor(part.kind), count: info.defaults.count }, `${part.id}:hair-reset`)}>
        Reset style
      </Button>
    </Group>
  );
}

function AuraSliders({ part, onChange }: { part: AccessoryPart; onChange: (patch: Partial<AccessoryPart>, key: string) => void }) {
  const info = PART_KINDS[part.kind];
  if (!isAuraKind(part.kind)) return null;
  const kind = part.kind;
  const aura = part.aura ?? auraDefaultsFor(kind);
  const R = PART_RANGES;
  const keys = (Object.keys(AURA_RANGES) as (keyof AuraShape)[]).filter((k) => info.auraSliders?.[k]);
  return (
    <Group title={`${info.icon} ${info.label} shape`}>
      {info.sliders.size && <Slider label={info.sliders.size} value={part.size} min={R.size[0]} max={R.size[1]} step={0.05} onChange={(v) => onChange({ size: v }, `${part.id}:size`)} />}
      {info.sliders.count && info.countRange && (
        <Slider label={info.sliders.count} value={clampCount(kind, part.count)} min={info.countRange[0]} max={info.countRange[1]} step={1} onChange={(v) => onChange({ count: v }, `${part.id}:count`)} />
      )}
      {keys.map((k) => (
        <Slider key={k} label={info.auraSliders![k]!} value={aura[k]} min={AURA_RANGES[k][0]} max={AURA_RANGES[k][1]} step={0.01} onChange={(v) => onChange({ aura: { ...aura, [k]: v } }, `${part.id}:aura-${k}`)} />
      ))}
      {info.sliders.thickness && <Slider label={info.sliders.thickness} value={part.thickness} min={R.thickness[0]} max={R.thickness[1]} step={0.01} onChange={(v) => onChange({ thickness: v }, `${part.id}:thickness`)} />}
      <span className="muted small">Detail adapts as you add pieces, so each aura stays under Roblox’s 4,000-triangle limit, and it’s scaled to fit the size box of its attachment.</span>
      <Button variant="secondary" onClick={() => onChange({ aura: auraDefaultsFor(kind), size: info.defaults.size, count: info.defaults.count, thickness: info.defaults.thickness }, `${part.id}:aura-reset`)}>
        Reset shape
      </Button>
    </Group>
  );
}

/** Quick glow colour row under the 3D view for auras: colour sets, custom core and edge colours, or one colour. */
function GlowColorRow({ color, onChange }: { color: GlowColor; onChange: (c: GlowColor, key: string | null) => void }) {
  const same = (a: GlowColor, b: GlowColor) => a.core === b.core && a.edge === b.edge;
  return (
    <div className="acc-hair-row" role="group" aria-label="Glow colour">
      <div className="acc-hair-swatches">
        <span className="acc-hair-label small">Glow colour</span>
        {GLOW_COLORS.map((g) => (
          <button
            key={g.id}
            type="button"
            className="acc-hair-swatch"
            aria-pressed={same(color, g.color)}
            aria-label={g.name}
            title={g.name}
            onClick={() => onChange({ ...g.color }, null)}
            style={{ background: g.color.edge ? `radial-gradient(circle, ${g.color.core} 35%, ${g.color.edge})` : g.color.core }}
          />
        ))}
      </div>
      <div className="acc-hair-options">
        <label className="acc-hair-custom small">
          <input type="color" value={color.core} aria-label="Core glow colour" onChange={(e) => onChange({ ...color, core: e.target.value }, 'glow:core')} />
          Core
        </label>
        <label className="acc-check small">
          <input type="checkbox" checked={color.edge !== null} onChange={(e) => onChange({ ...color, edge: e.target.checked ? lighter(color.core, -0.4) : null }, null)} />
          Two-tone edge
        </label>
        {color.edge !== null && <input type="color" className="acc-hair-picker" aria-label="Edge glow colour" value={color.edge} onChange={(e) => onChange({ ...color, edge: e.target.value }, 'glow:edge')} />}
      </div>
    </div>
  );
}

function AuraInfoCard() {
  return (
    <Card className="stack acc-note" role="note" aria-labelledby="aura-info-title">
      <strong id="aura-info-title">About auras</strong>
      <p className="small" style={{ margin: 0 }}>
        Particles and animation can’t be sold on Roblox avatar items; this is the 3D shape version. In-game particle auras are made inside a game, not as Marketplace items.
      </p>
      <p className="small muted" style={{ margin: 0 }}>
        A glowing item needs an emissive mask set up in Studio (EmissiveStrength 0–40) and costs 500 Robux to upload. Uploading also needs Roblox’s creator requirements, including ID
        verification.
      </p>
    </Card>
  );
}

/** Mixes a hex colour towards white (amount > 0) or black (amount < 0), e.g. for a default two-tone tip. */
function lighter(hex: string, amount = 0.45): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const ch = (shift: number) => {
    const v = (n >> shift) & 255;
    return Math.round(amount >= 0 ? v + (255 - v) * amount : v * (1 + amount));
  };
  return `#${[16, 8, 0].map((sh) => ch(sh).toString(16).padStart(2, '0')).join('')}`;
}

/** Quick hair colour row under the 3D view: natural and fantasy swatches, a custom colour, two-tone tips, highlights. */
function HairColorRow({ color, onChange }: { color: HairColor; onChange: (c: HairColor, key: string | null) => void }) {
  const same = (a: HairColor, b: HairColor) => a.root === b.root && a.tip === b.tip && a.highlight === b.highlight;
  return (
    <div className="acc-hair-row" role="group" aria-label="Hair colour">
      <div className="acc-hair-swatches">
        <span className="acc-hair-label small">Hair colour</span>
        {HAIR_COLORS.map((h) => (
          <button
            key={h.id}
            type="button"
            className="acc-hair-swatch"
            aria-pressed={same(color, h.color)}
            aria-label={h.name}
            title={h.name}
            onClick={() => onChange({ ...h.color }, null)}
            style={{ background: h.color.tip ? `linear-gradient(180deg, ${h.color.root} 40%, ${h.color.tip})` : h.color.root }}
          />
        ))}
        <label className="acc-hair-custom small">
          <input type="color" value={color.root} aria-label="Custom hair colour" onChange={(e) => onChange({ ...color, root: e.target.value }, 'hair:root')} />
          Custom
        </label>
      </div>
      <div className="acc-hair-options">
        <label className="acc-check small">
          <input type="checkbox" checked={color.tip !== null} onChange={(e) => onChange({ ...color, tip: e.target.checked ? lighter(color.root) : null }, null)} />
          Two-tone tips
        </label>
        {color.tip !== null && <input type="color" className="acc-hair-picker" aria-label="Tip colour" value={color.tip} onChange={(e) => onChange({ ...color, tip: e.target.value }, 'hair:tip')} />}
        <label className="acc-check small">
          <input type="checkbox" checked={color.highlight !== null} onChange={(e) => onChange({ ...color, highlight: e.target.checked ? lighter(color.root, 0.6) : null }, null)} />
          Highlights
        </label>
        {color.highlight !== null && (
          <input type="color" className="acc-hair-picker" aria-label="Highlight colour" value={color.highlight} onChange={(e) => onChange({ ...color, highlight: e.target.value }, 'hair:highlight')} />
        )}
      </div>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card className="stack acc-group">
      <h2 className="acc-h2">{title}</h2>
      {children}
    </Card>
  );
}

function ChecksPanel({ checks }: { checks: CheckResult[] }) {
  return (
    <div className="stack">
      <p className="muted small">
        Checked live against Roblox’s rigid accessory rules (as of 30 Nov 2026,{' '}
        <a href={SPEC_URL} target="_blank" rel="noreferrer">
          official specifications
        </a>
        ). Roblox Studio and moderation make the final decision.
      </p>
      <ul className="acc-checks">
        {checks.map((c) => (
          <li key={c.id} className="acc-checkrow">
            <span className={`acc-status acc-status--${c.status}`}>{STATUS_LABEL[c.status]}</span>
            <span>
              <strong>{c.title}</strong>
              <span className="muted small" style={{ display: 'block' }}>
                {c.detail}
              </span>
            </span>
          </li>
        ))}
      </ul>
      <p className="muted small">The avatar here is AvatarForge’s blocky preview; attachment positions on it are approximate.</p>
    </div>
  );
}

function ExportPanel({ design, name, overall, onChecks }: { design: AccessoryDesign; name: string; overall: CheckStatus; onChecks: () => void }) {
  const toast = useToast();
  const [busy, setBusy] = useState<'download' | 'share' | 'gltf' | null>(null);
  const fileName = glbFileName(name);
  const empty = !design.parts.some((p) => p.visible);
  const glows = design.parts.some((p) => p.visible && p.material === 'emissive');

  const run = async (how: 'download' | 'share' | 'gltf') => {
    setBusy(how);
    try {
      if (how === 'gltf') {
        const file = gltfFileName(name);
        downloadFile(await exportAccessoryGltf(design), file);
        toast.show(`${file} downloaded`);
        return;
      }
      const blob = await exportAccessoryGlb(design);
      if (how === 'download') {
        downloadFile(blob, fileName);
        toast.show(`${fileName} downloaded`);
      } else {
        const outcome = await shareFile(blob, fileName, name);
        if (outcome === 'unsupported') toast.show('Sharing files isn’t supported in this browser. Use Download instead.');
        else if (outcome === 'shared') toast.show('Shared');
      }
    } catch (err) {
      toast.show(err instanceof Error ? err.message : 'Couldn’t make the file.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="stack">
      <Card className="stack acc-note" role="note">
        <strong>Before you export</strong>
        <p style={{ margin: 0 }}>{EXPORT_NOTE}</p>
      </Card>
      {overall !== 'pass' && (
        <p className={`acc-status-line acc-status--${overall}`}>
          {overall === 'fail' ? 'Some checks fail. Roblox would reject this as it is. ' : 'Some checks have warnings. '}
          <button type="button" className="acc-link" onClick={onChecks}>
            See checks
          </button>
        </p>
      )}
      <ul className="acc-facts small">
        <li>
          File: <strong>{fileName}</strong> (GLB): one closed mesh named “{HANDLE}” with its colours baked into a texture{glows ? ' and a greyscale emissive mask' : ''}; no vertex colours.
        </li>
        <li>Origin = the {ATTACHMENTS[design.attachment].label} attachment point ({design.attachment}); 1 unit = 1 stud; Y is up and +Z is the avatar’s front. If it faces backwards in Studio, turn it 180° in the importer.</li>
        <li>Roblox’s 3D Importer lists .fbx, .obj and .gltf; the docs mention .glb files but don’t list them. If Studio won’t open the GLB, use the .gltf below (same mesh and textures in one file).</li>
        <li>In Studio, keep the MeshPart’s VertexColor at 1, 1, 1 and Material Plastic.{glows ? ` For the glow, use the mask as EmissiveMaskContent and keep EmissiveStrength between ${EMISSIVE_STRENGTH_RANGE[0]} and ${EMISSIVE_STRENGTH_RANGE[1]}.` : ''}</li>
      </ul>
      <Button size="lg" block disabled={empty || busy !== null} onClick={() => void run('download')}>
        {busy === 'download' ? 'Making file…' : 'Download GLB'}
      </Button>
      <Button variant="secondary" block disabled={empty || busy !== null} onClick={() => void run('share')}>
        {busy === 'share' ? 'Making file…' : 'Share GLB'}
      </Button>
      <Button variant="secondary" block disabled={empty || busy !== null} onClick={() => void run('gltf')}>
        {busy === 'gltf' ? 'Making file…' : 'Download .gltf'}
      </Button>
      {empty && <p className="muted small">Add a visible part first.</p>}
    </div>
  );
}

function BodyShapeCard() {
  return (
    <Card className="stack acc-note" role="note" aria-labelledby="body-shape-title">
      <strong id="body-shape-title">Body-shape items: planned for a later phase</strong>
      <p className="small" style={{ margin: 0 }}>
        Trending “body-changing” items reshape how an avatar looks. AvatarForge doesn’t make them yet, and won’t fake them. What Roblox’s Marketplace
        policy says (checked 30 Nov 2026):
      </p>
      <ul className="small acc-facts">
        <li>A body may only have 2 arms, 2 legs, a torso and a head, with no extra appendages. Tails, wings and extra limbs are sold separately as accessories, which you can build here.</li>
        <li>Items may not hide most of the avatar, make it partly or fully disappear, or block other players or the screen.</li>
        <li>Bodies can’t have invisible parts, or sizes exaggerated so the chest, hips or bottom becomes the focus.</li>
        <li>The policy doesn’t spell out rules for accessories that only change how the body’s shape looks, so AvatarForge doesn’t guess.</li>
        <li>
          For your own games, the <a href="#/body">Body Morph Studio</a> shapes an original blocky character (a game character, not a Marketplace
          body). To see clothing on Roblox’s body scales, use “Shape” in the 3D preview.
        </li>
      </ul>
      <a className="small" href={POLICY_URL} target="_blank" rel="noreferrer">
        Read Roblox’s Marketplace policy
      </a>
    </Card>
  );
}
