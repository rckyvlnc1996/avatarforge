import { useId, useState, type ReactNode } from 'react';
import { NO_ADJUST, NO_CROP, PATTERN_KINDS, type FitMode, type ImageCrop, type ImageLayer, type Layer, type PatternKind, type ProjectDocument } from '../core/schema';
import { BottomSheet, Button, Dialog } from '../shared/ui';
import type { PlacementTarget } from '../templates/geometry';
import { cropPatch, FONT_CHOICES } from './layers';
import { normalizeHex, PALETTE } from './tools';

const PATTERN_ICONS: Record<PatternKind, string> = { stripes: '〰️', checks: '🏁', dots: '⚪', stars: '⭐', zigzag: '🔥', hearts: '💗', grid: '#️⃣', noise: '🌫️', twill: '👖', rib: '🧶', weave: '🧺', grain: '👞' };

// ---------- colour ----------

export function ColorField({ label, value, onChange, allowNone }: { label: string; value: string | null; onChange: (v: string | null) => void; allowNone?: boolean }) {
  const id = useId();
  const [hex, setHex] = useState(value ?? '');
  // Keep the typed text in step when the colour changes elsewhere (adjusting state during render, not in an effect).
  const [shown, setShown] = useState(value);
  if (shown !== value) {
    setShown(value);
    setHex(value ?? '');
  }
  return (
    <div className="af-field">
      <label htmlFor={id}>{label}</label>
      <div className="row">
        <input id={id} type="color" className="af-color-input" value={value ?? '#ffffff'} onChange={(e) => onChange(e.target.value)} />
        <input
          className="af-input af-hex-input"
          aria-label={`${label} hex code`}
          value={hex}
          placeholder={allowNone ? 'none' : '#rrggbb'}
          maxLength={7}
          autoCapitalize="off"
          spellCheck={false}
          onChange={(e) => {
            setHex(e.target.value);
            const n = normalizeHex(e.target.value);
            if (n) onChange(n);
          }}
        />
        {allowNone && (
          <Button variant="secondary" aria-pressed={value === null} onClick={() => onChange(null)}>
            None
          </Button>
        )}
      </div>
    </div>
  );
}

export function Swatches({ value, onPick, recent }: { value: string; onPick: (c: string) => void; recent: string[] }) {
  const swatch = (c: string) => (
    <button
      key={c}
      type="button"
      className="af-swatch"
      style={{ background: c }}
      aria-label={`Colour ${c}`}
      aria-pressed={c.toLowerCase() === value.toLowerCase()}
      onClick={() => onPick(c)}
    />
  );
  return (
    <>
      {recent.length > 0 && (
        <>
          <p className="muted small" style={{ margin: 0 }}>
            Recent
          </p>
          <div className="af-swatches">{recent.map(swatch)}</div>
        </>
      )}
      <div className="af-swatches">{PALETTE.map(swatch)}</div>
    </>
  );
}

export function ColorSheet(props: {
  open: boolean;
  onClose: () => void;
  color: string;
  color2: string;
  recent: string[];
  onColor: (c: string) => void;
  onColor2: (c: string) => void;
}) {
  const [which, setWhich] = useState<'main' | 'second'>('main');
  const value = which === 'main' ? props.color : props.color2;
  const set = which === 'main' ? props.onColor : props.onColor2;
  return (
    <BottomSheet open={props.open} onClose={props.onClose} title="Colours">
      <div className="af-chips" role="group" aria-label="Which colour">
        <button type="button" className="af-chip" aria-pressed={which === 'main'} onClick={() => setWhich('main')}>
          <span className="af-dot" style={{ background: props.color }} /> Main colour
        </button>
        <button type="button" className="af-chip" aria-pressed={which === 'second'} onClick={() => setWhich('second')}>
          <span className="af-dot" style={{ background: props.color2 }} /> Second colour
        </button>
      </div>
      <p className="muted small">The second colour is used behind patterns and as the end of gradients.</p>
      <Swatches value={value} onPick={set} recent={props.recent} />
      <ColorField label="Custom colour" value={value} onChange={(c) => c && set(c)} />
      <Button block onClick={props.onClose}>
        Done
      </Button>
    </BottomSheet>
  );
}

// ---------- add content ----------

export type AddKind = 'block' | PatternKind | 'gradient' | 'image' | 'camera' | 'text' | 'part-image';

const ADD_ITEMS: { kind: AddKind; icon: string; label: string }[] = [
  { kind: 'part-image', icon: '🧩', label: 'Image in a part' },
  { kind: 'image', icon: '🖼️', label: 'Photo or image' },
  { kind: 'camera', icon: '📷', label: 'Take a photo' },
  { kind: 'text', icon: '🔤', label: 'Text' },
  { kind: 'block', icon: '🟪', label: 'Colour block' },
  { kind: 'gradient', icon: '🌈', label: 'Gradient' },
  ...PATTERN_KINDS.map((p) => ({ kind: p as AddKind, icon: PATTERN_ICONS[p], label: p[0]!.toUpperCase() + p.slice(1) })),
];

export function AddSheet(props: {
  open: boolean;
  onClose: () => void;
  targets: PlacementTarget[];
  targetId: string;
  onTarget: (id: string) => void;
  onAdd: (kind: AddKind) => void;
}) {
  const selectId = useId();
  return (
    <BottomSheet open={props.open} onClose={props.onClose} title="Add to your design">
      {props.targets.length > 1 && (
        <div className="af-field">
          <label htmlFor={selectId}>Put it on</label>
          <select id={selectId} className="af-input" value={props.targetId} onChange={(e) => props.onTarget(e.target.value)}>
            {props.targets.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </div>
      )}
      <div className="af-add-grid">
        {ADD_ITEMS.map((item) => (
          <button key={item.kind} type="button" className="af-add-item" onClick={() => props.onAdd(item.kind)}>
            <span aria-hidden="true">{item.icon}</span>
            {item.label}
          </button>
        ))}
      </div>
    </BottomSheet>
  );
}

// ---------- text ----------

interface TextDialogProps {
  open: boolean;
  initial: string;
  onClose: () => void;
  onSubmit: (text: string) => void;
}

/** Mounted fresh each time it opens, so it always starts from `initial`. */
export function TextDialog(props: TextDialogProps) {
  return props.open ? <TextDialogBody {...props} /> : null;
}

function TextDialogBody({ initial, onClose, onSubmit }: TextDialogProps) {
  const [text, setText] = useState(initial);
  const id = useId();
  return (
    <Dialog open onClose={onClose} title={initial ? 'Edit text' : 'Add text'}>
      <div className="af-field">
        <label htmlFor={id}>Text</label>
        <textarea id={id} className="af-textarea" value={text} maxLength={200} rows={3} onChange={(e) => setText(e.target.value)} />
      </div>
      <div className="af-dialog-actions">
        <Button variant="secondary" onClick={onClose}>
          Cancel
        </Button>
        <Button disabled={!text.trim()} onClick={() => onSubmit(text.trim())}>
          {initial ? 'Save' : 'Add'}
        </Button>
      </div>
    </Dialog>
  );
}

// ---------- layers ----------

const TYPE_ICON: Record<Layer['type'], string> = {
  fill: '🟪',
  pattern: '🏁',
  gradient: '🌈',
  image: '🖼️',
  paint: '🖌️',
  text: '🔤',
  shape: '⬛',
};

export function LayersSheet(props: {
  open: boolean;
  onClose: () => void;
  doc: ProjectDocument;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onToggle: (id: string, key: 'visible' | 'locked') => void;
  onMove: (id: string, dir: 1 | -1) => void;
  onBackground: (c: string | null) => void;
  onEdit: (id: string) => void;
}) {
  const { doc } = props;
  const top = doc.layers.length - 1;
  return (
    <BottomSheet open={props.open} onClose={props.onClose} title="Layers">
      {doc.layers.length === 0 && <p className="muted">No layers yet. Draw, fill or add something to start.</p>}
      <ul className="af-layer-list">
        {[...doc.layers].reverse().map((l) => {
          const idx = doc.layers.indexOf(l);
          return (
            <li key={l.id} className="af-layer-row" aria-current={l.id === props.selectedId ? 'true' : undefined}>
              <button type="button" className="af-layer-name" onClick={() => props.onSelect(l.id)}>
                <span aria-hidden="true">{TYPE_ICON[l.type]}</span> {l.name}
                {l.opacity < 1 && <span className="muted small"> · {Math.round(l.opacity * 100)}%</span>}
              </button>
              <button type="button" className="af-icon-btn af-btn af-btn--ghost" aria-label={l.visible ? `Hide ${l.name}` : `Show ${l.name}`} aria-pressed={!l.visible} onClick={() => props.onToggle(l.id, 'visible')}>
                {l.visible ? '👁️' : '🚫'}
              </button>
              <button type="button" className="af-icon-btn af-btn af-btn--ghost" aria-label={l.locked ? `Unlock ${l.name}` : `Lock ${l.name}`} aria-pressed={l.locked} onClick={() => props.onToggle(l.id, 'locked')}>
                {l.locked ? '🔒' : '🔓'}
              </button>
              <button type="button" className="af-icon-btn af-btn af-btn--ghost" aria-label={`Move ${l.name} up`} disabled={idx === top} onClick={() => props.onMove(l.id, 1)}>
                ▲
              </button>
              <button type="button" className="af-icon-btn af-btn af-btn--ghost" aria-label={`Move ${l.name} down`} disabled={idx === 0} onClick={() => props.onMove(l.id, -1)}>
                ▼
              </button>
              <button type="button" className="af-icon-btn af-btn af-btn--ghost" aria-label={`Edit ${l.name}`} onClick={() => props.onEdit(l.id)}>
                ⚙️
              </button>
            </li>
          );
        })}
      </ul>
      <ColorField label="Background" value={doc.canvas.background} onChange={props.onBackground} allowNone />
    </BottomSheet>
  );
}

// ---------- layer properties ----------

function Slider({ label, value, min, max, step = 1, unit = '', onChange }: { label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className="af-field">
      <label htmlFor={id}>
        {label}: {Math.round(value * 10) / 10}
        {unit}
      </label>
      <input id={id} type="range" className="af-range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

function NumberField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const id = useId();
  return (
    <div className="af-field af-num">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="af-input"
        type="number"
        inputMode="decimal"
        value={Math.round(value * 10) / 10}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (Number.isFinite(n)) onChange(n);
        }}
      />
    </div>
  );
}

/**
 * Everything about one layer. Changes are applied live; `onBeginEdit` records one undo step when the sheet opens
 * so a whole editing session undoes in one go.
 */
/** Non-destructive crop and colour adjustment for an imported image (the stored pixels never change). */
function ImageControls({ layer, onChange }: { layer: ImageLayer; onChange: (patch: Partial<Layer>) => void }) {
  const pct = (v: number) => Math.round(v * 100);
  const setCrop = (edge: keyof ImageCrop, value: number) => onChange(cropPatch(layer, { ...layer.crop, [edge]: value / 100 }) as Partial<Layer>);
  const cropped = layer.crop.left + layer.crop.top + layer.crop.right + layer.crop.bottom > 0;
  const { adjust } = layer;
  const adjusted = adjust.brightness !== 100 || adjust.contrast !== 100 || adjust.saturation !== 100;
  return (
    <>
      <details className="af-details" open={cropped}>
        <summary>Crop</summary>
        <Slider label="Trim left" value={pct(layer.crop.left)} min={0} max={90} unit="%" onChange={(v) => setCrop('left', v)} />
        <Slider label="Trim right" value={pct(layer.crop.right)} min={0} max={90} unit="%" onChange={(v) => setCrop('right', v)} />
        <Slider label="Trim top" value={pct(layer.crop.top)} min={0} max={90} unit="%" onChange={(v) => setCrop('top', v)} />
        <Slider label="Trim bottom" value={pct(layer.crop.bottom)} min={0} max={90} unit="%" onChange={(v) => setCrop('bottom', v)} />
        {cropped && (
          <Button variant="secondary" onClick={() => onChange(cropPatch(layer, NO_CROP) as Partial<Layer>)}>
            Undo crop
          </Button>
        )}
      </details>
      <details className="af-details" open={adjusted}>
        <summary>Adjust colours</summary>
        <Slider label="Brightness" value={adjust.brightness} min={0} max={200} step={5} unit="%" onChange={(v) => onChange({ adjust: { ...adjust, brightness: v } } as Partial<Layer>)} />
        <Slider label="Contrast" value={adjust.contrast} min={0} max={200} step={5} unit="%" onChange={(v) => onChange({ adjust: { ...adjust, contrast: v } } as Partial<Layer>)} />
        <Slider label="Colour strength" value={adjust.saturation} min={0} max={200} step={5} unit="%" onChange={(v) => onChange({ adjust: { ...adjust, saturation: v } } as Partial<Layer>)} />
        {adjusted && (
          <Button variant="secondary" onClick={() => onChange({ adjust: { ...NO_ADJUST } } as Partial<Layer>)}>
            Reset colours
          </Button>
        )}
      </details>
    </>
  );
}

export function LayerSheet(props: {
  layer: Layer | null;
  advanced: boolean;
  onClose: () => void;
  onChange: (patch: Partial<Layer>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (dir: 1 | -1) => void;
  onEditText: () => void;
  /** Human name of the part this layer is clipped to, if any. */
  clipLabel?: string | null;
  onUnclip?: () => void;
  /** Swap the picture (image layers) or turn a template graphic into a photo (shape layers). */
  onReplaceWithImage?: () => void;
  /** Re-fit a clipped image to its part. */
  onRefit?: (mode: FitMode) => void;
}) {
  const l = props.layer;
  const nameId = useId();
  const fontId = useId();
  if (!l) return null;
  const set = props.onChange;
  let specific: ReactNode = null;
  switch (l.type) {
    case 'fill':
      specific = <ColorField label="Colour" value={l.color} onChange={(c) => c && set({ color: c })} />;
      break;
    case 'pattern':
      specific = (
        <>
          <div className="af-chips" role="group" aria-label="Pattern">
            {PATTERN_KINDS.map((k) => (
              <button key={k} type="button" className="af-chip" aria-pressed={l.pattern === k} onClick={() => set({ pattern: k })}>
                {k}
              </button>
            ))}
          </div>
          <ColorField label="Pattern colour" value={l.color} onChange={(c) => c && set({ color: c })} />
          <ColorField label="Behind the pattern" value={l.background} onChange={(c) => set({ background: c })} allowNone />
          <Slider label="Size" value={l.size} min={4} max={128} unit=" px" onChange={(v) => set({ size: v })} />
          <Slider label="Pattern angle" value={l.angle} min={0} max={180} step={5} unit="°" onChange={(v) => set({ angle: v })} />
        </>
      );
      break;
    case 'gradient':
      specific = (
        <>
          <div className="af-chips" role="group" aria-label="Gradient type">
            {(['linear', 'radial'] as const).map((k) => (
              <button key={k} type="button" className="af-chip" aria-pressed={l.kind === k} onClick={() => set({ kind: k })}>
                {k === 'linear' ? 'Straight' : 'Round'}
              </button>
            ))}
          </div>
          <ColorField label="From" value={l.from} onChange={(c) => c && set({ from: c })} />
          <ColorField label="To" value={l.to} onChange={(c) => c && set({ to: c })} />
          {l.kind === 'linear' && <Slider label="Direction" value={l.angle} min={0} max={360} step={15} unit="°" onChange={(v) => set({ angle: v })} />}
        </>
      );
      break;
    case 'text':
      specific = (
        <>
          <Button variant="secondary" block onClick={props.onEditText}>
            Change text: “{l.text.slice(0, 24)}”
          </Button>
          <ColorField label="Text colour" value={l.color} onChange={(c) => c && set({ color: c })} />
          <div className="af-field">
            <label htmlFor={fontId}>Font</label>
            <select id={fontId} className="af-input" value={l.fontFamily} onChange={(e) => set({ fontFamily: e.target.value })}>
              {FONT_CHOICES.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>
          <div className="af-chips" role="group" aria-label="Alignment">
            {(['left', 'center', 'right'] as const).map((a) => (
              <button key={a} type="button" className="af-chip" aria-pressed={l.align === a} onClick={() => set({ align: a })}>
                {a}
              </button>
            ))}
            <button type="button" className="af-chip" aria-pressed={l.fontWeight >= 700} onClick={() => set({ fontWeight: l.fontWeight >= 700 ? 400 : 700 })}>
              Bold
            </button>
          </div>
        </>
      );
      break;
    case 'shape':
      specific = (
        <>
          {l.shape !== 'line' && <ColorField label="Fill" value={l.fill} onChange={(c) => set({ fill: c })} allowNone />}
          <ColorField label={l.shape === 'line' ? 'Line colour' : 'Outline'} value={l.stroke} onChange={(c) => set({ stroke: c })} allowNone={l.shape !== 'line'} />
          <Slider label={l.shape === 'line' ? 'Thickness' : 'Outline width'} value={l.strokeWidth} min={0} max={48} unit=" px" onChange={(v) => set({ strokeWidth: v })} />
        </>
      );
      break;
    case 'image':
      specific = <ImageControls layer={l} onChange={set} />;
      break;
    case 'paint':
      break;
  }

  return (
    <BottomSheet open onClose={props.onClose} title="Layer">
      <div className="af-field">
        <label htmlFor={nameId}>Name</label>
        <input id={nameId} className="af-input" value={l.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} />
      </div>
      <Slider label="Opacity" value={Math.round(l.opacity * 100)} min={0} max={100} unit="%" onChange={(v) => set({ opacity: v / 100 })} />
      {specific}
      {props.onReplaceWithImage && (l.type === 'image' || (l.type === 'shape' && l.shape !== 'line')) && (
        <Button variant="secondary" block onClick={props.onReplaceWithImage}>
          {l.type === 'image' ? '🖼️ Replace image' : '🖼️ Replace graphic with a photo'}
        </Button>
      )}
      {props.clipLabel && (
        <div className="af-field">
          <span className="small">
            Kept inside: <strong>{props.clipLabel}</strong>
          </span>
          <div className="af-chips" role="group" aria-label="Part options">
            {l.type === 'image' && props.onRefit && (
              <>
                <button type="button" className="af-chip" aria-pressed={l.fitMode === 'fit'} onClick={() => props.onRefit?.('fit')}>
                  Fit whole image
                </button>
                <button type="button" className="af-chip" aria-pressed={l.fitMode === 'fill'} onClick={() => props.onRefit?.('fill')}>
                  Fill the part
                </button>
              </>
            )}
            {props.onUnclip && (
              <button type="button" className="af-chip" onClick={props.onUnclip}>
                Unclip (show outside the part)
              </button>
            )}
          </div>
        </div>
      )}
      {props.advanced && l.type !== 'paint' && (
        <div className="af-num-grid">
          <NumberField label="X" value={l.x} onChange={(v) => set({ x: v })} />
          <NumberField label="Y" value={l.y} onChange={(v) => set({ y: v })} />
          <NumberField label="Width" value={l.width} onChange={(v) => set({ width: v })} />
          <NumberField label="Height" value={l.height} onChange={(v) => set({ height: v })} />
          {!(l.type === 'shape' && l.shape === 'line') && <NumberField label="Rotation °" value={l.rotation} onChange={(v) => set({ rotation: v })} />}
        </div>
      )}
      <div className="row">
        <Button variant="secondary" onClick={() => set({ visible: !l.visible })}>
          {l.visible ? 'Hide' : 'Show'}
        </Button>
        <Button variant="secondary" onClick={() => set({ locked: !l.locked })}>
          {l.locked ? 'Unlock' : 'Lock'}
        </Button>
        <Button variant="secondary" onClick={() => props.onMove(1)}>
          Bring forward
        </Button>
        <Button variant="secondary" onClick={() => props.onMove(-1)}>
          Send back
        </Button>
        <Button variant="secondary" onClick={props.onDuplicate}>
          Duplicate
        </Button>
        <Button variant="danger" onClick={props.onDelete}>
          Delete
        </Button>
      </div>
      <Button block onClick={props.onClose}>
        Done
      </Button>
    </BottomSheet>
  );
}
