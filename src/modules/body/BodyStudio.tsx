import { useEffect, useMemo, useRef, useState } from 'react';
import type { Outfit } from '../avatar-preview/compose';
import { hasWebGL, renderProjectFlat } from '../avatar-preview/flatten';
import { getProject } from '../core/projects';
import type { ProjectDocument } from '../core/schema';
import { href } from '../shared/router';
import { Button, buttonClass, EmptyState, Spinner, useToast } from '../shared/ui';
import { useProjectList } from '../shared/useProjects';
import { NOT_IN_FILE, R15_ATTACHMENT_CHECKLIST, sizeChecks } from './checklist';
import {
  applyPreset,
  BODY_ADDONS,
  BODY_PRESETS,
  LIMB_RANGES,
  mirrorRightToLeft,
  setLimb,
  SHAPE_LABELS,
  SHAPE_RANGES,
  SKINS,
  type BodyAddon,
  type BodyDesign,
  type BodyShape,
  type BodyWear,
  type LimbShape,
  type Range,
  type ShapeKey,
} from './design';
import { BODY_EXPORT_NOTE, bodyFileName, writeBodyGlb } from './glb';
import { GameCharacterNotice } from './BodyListScreen';
import { getBody, putBody } from './store';
import type { BodyView } from './view';
import './body.css';

type Tab = 'shape' | 'wear' | 'export';

const ADDON_LABELS: Record<BodyAddon, string> = { 'cat-ears': 'Ears', horns: 'Horns', tail: 'Tail' };
const WEAR_SLOTS: { key: keyof BodyWear; type: ProjectDocument['clothingType']; label: string }[] = [
  { key: 'shirtId', type: 'shirt', label: 'Shirt' },
  { key: 'pantsId', type: 'pants', label: 'Pants' },
  { key: 'tshirtId', type: 'tshirt', label: 'T-shirt' },
];

function Slider({ label, value, range, onChange }: { label: string; value: number; range: Range; onChange: (v: number) => void }) {
  return (
    <label className="body-slider">
      <span className="body-slider-head">
        <span>{label}</span>
        <span className="small muted">{value.toFixed(2)} studs</span>
      </span>
      <input type="range" min={range.min} max={range.max} step={range.step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** `#/body/<id>`: shape an original blocky game character, dress it in clothing projects, export a GLB. */
export function BodyStudio({ id }: { id: string }) {
  const toast = useToast();
  const [doc, setDoc] = useState<BodyDesign | null | 'missing'>(null);
  const [tab, setTab] = useState<Tab>('shape');
  const [saving, setSaving] = useState<'saved' | 'saving' | 'error'>('saved');
  const [view3d, setView3d] = useState<'loading' | 'ready' | 'nogl' | 'error'>(() => (hasWebGL() ? 'loading' : 'nogl'));
  const [outfit, setOutfit] = useState<{ key: string; outfit: Outfit }>({ key: '', outfit: {} });
  const [exporting, setExporting] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<BodyView | null>(null);
  const flatCache = useRef(new Map<string, HTMLCanvasElement>());
  const projects = useProjectList();
  const loaded = doc !== null && doc !== 'missing';

  useEffect(() => {
    let alive = true;
    getBody(id)
      .then((d) => alive && setDoc(d ?? 'missing'))
      .catch(() => alive && setDoc('missing'));
    return () => {
      alive = false;
    };
  }, [id]);

  // Autosave half a second after the last change.
  const firstSave = useRef(true);
  useEffect(() => {
    if (!loaded) return;
    if (firstSave.current) {
      firstSave.current = false;
      return;
    }
    setSaving('saving');
    const t = setTimeout(() => {
      putBody(doc)
        .then(() => setSaving('saved'))
        .catch(() => setSaving('error'));
    }, 500);
    return () => clearTimeout(t);
  }, [doc, loaded]);

  // One 3D scene for the whole screen, created once the character is loaded.
  useEffect(() => {
    if (!loaded || view3d === 'nogl' || !canvasRef.current) return;
    let alive = true;
    const canvas = canvasRef.current;
    let observer: ResizeObserver | null = null;
    import('./view')
      .then(({ BodyView }) => {
        if (!alive) return;
        const v = new BodyView(canvas);
        viewRef.current = v;
        const fit = () => {
          const box = stageRef.current?.getBoundingClientRect();
          if (box) v.scene.resize(box.width, box.height);
        };
        fit();
        if (typeof ResizeObserver === 'function' && stageRef.current) {
          observer = new ResizeObserver(fit);
          observer.observe(stageRef.current);
        }
        setView3d('ready');
      })
      .catch(() => alive && setView3d('error'));
    return () => {
      alive = false;
      observer?.disconnect();
      viewRef.current?.dispose();
      viewRef.current = null;
    };
    // Created once per screen; later changes go through setBody below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  // Flatten the worn clothing projects (cached per project for this visit).
  const wear = loaded ? doc.wear : null;
  const wearKey = wear ? `${wear.shirtId}|${wear.pantsId}|${wear.tshirtId}` : '';
  useEffect(() => {
    if (!wear) return;
    let alive = true;
    const run = async () => {
      const out: Outfit = {};
      for (const slot of WEAR_SLOTS) {
        const pid = wear[slot.key];
        if (!pid) continue;
        let flat = flatCache.current.get(pid) ?? null;
        if (!flat) {
          const p = await getProject(pid);
          flat = p && p.projectType !== 'accessory' && p.clothingType === slot.type ? await renderProjectFlat(p) : null;
          if (flat) flatCache.current.set(pid, flat);
        }
        if (flat) out[slot.type] = flat;
        else if (alive) toast.show(`Couldn’t load that ${slot.label.toLowerCase()} project.`);
      }
      if (alive) setOutfit({ key: wearKey, outfit: out });
    };
    run().catch(() => alive && toast.show('Couldn’t load the clothing.'));
    return () => {
      alive = false;
    };
    // wearKey captures the ids.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wearKey, toast]);

  useEffect(() => {
    if (view3d === 'ready' && loaded) viewRef.current?.setBody(doc, outfit.outfit, outfit.key);
  }, [view3d, doc, loaded, outfit]);

  const checks = useMemo(() => (loaded ? sizeChecks(doc) : []), [doc, loaded]);

  if (doc === null) return <Spinner label="Opening character" />;
  if (doc === 'missing') {
    return (
      <main className="af-screen">
        <EmptyState
          icon="🧭"
          title="Character not found"
          action={
            <a className={buttonClass({ variant: 'primary' })} href={href('/body')}>
              Go to Body Morph Studio
            </a>
          }
        >
          This character isn’t on this device. It may have been deleted.
        </EmptyState>
      </main>
    );
  }

  const update = (fn: (d: BodyDesign) => BodyDesign) => setDoc((d) => (d && d !== 'missing' ? fn(d) : d));
  const setShape = (k: ShapeKey, v: number) => update((d) => ({ ...d, shape: { ...d.shape, [k]: v } }));
  const setLimbValue = (part: 'Arm' | 'Leg', side: 'right' | 'left', key: keyof LimbShape, v: number) =>
    update((d) => ({ ...d, shape: setLimb(d.shape, part, side, key, v, d.symmetry) }));
  const toggleAddon = (a: BodyAddon) => update((d) => ({ ...d, addons: d.addons.includes(a) ? d.addons.filter((x) => x !== a) : [...d.addons, a] }));

  const limbSliders = (part: 'Arm' | 'Leg') => {
    const sides: ('right' | 'left')[] = doc.symmetry ? ['right'] : ['right', 'left'];
    return sides.map((side) => {
      const limb = doc.shape[`${side}${part}` as keyof BodyShape] as LimbShape;
      const prefix = doc.symmetry ? '' : side === 'right' ? 'Right ' : 'Left ';
      return (
        <div key={side} className="body-group-inner">
          <Slider label={`${prefix}${part.toLowerCase()} length`} value={limb.length} range={LIMB_RANGES.length} onChange={(v) => setLimbValue(part, side, 'length', v)} />
          <Slider label={`${prefix}${part.toLowerCase()} thickness`} value={limb.thickness} range={LIMB_RANGES.thickness} onChange={(v) => setLimbValue(part, side, 'thickness', v)} />
        </div>
      );
    });
  };
  const shapeSliders = (keys: ShapeKey[]) => keys.map((k) => <Slider key={k} label={SHAPE_LABELS[k]} value={doc.shape[k]} range={SHAPE_RANGES[k]} onChange={(v) => setShape(k, v)} />);

  const exportGlb = async () => {
    setExporting(true);
    try {
      const textures = viewRef.current ? await viewRef.current.textures() : {};
      download(new Blob([writeBodyGlb(doc, textures)], { type: 'model/gltf-binary' }), bodyFileName(doc.name));
      toast.show('GLB saved to your downloads.');
    } catch {
      toast.show('Couldn’t make the GLB on this device.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const clothing = (type: ProjectDocument['clothingType']) =>
    projects.status === 'ready' ? projects.data.filter((p) => p.projectType !== 'accessory' && p.clothingType === type && !p.metadata.archived) : [];

  return (
    <main className="body-studio af-fullscreen">
      <header className="body-header">
        <a className={buttonClass({ variant: 'ghost', icon: true })} href={href('/body')} aria-label="Back to characters">
          ←
        </a>
        <div className="body-title">
          <input className="body-name" aria-label="Character name" value={doc.name} maxLength={80} onChange={(e) => update((d) => ({ ...d, name: e.target.value }))} />
          <span className="small muted" role="status">
            {saving === 'saving' ? 'Saving…' : saving === 'error' ? 'Couldn’t save on this device' : 'Saved on this device'}
          </span>
        </div>
      </header>

      <div className="body-stage" ref={stageRef}>
        {view3d !== 'nogl' && <canvas ref={canvasRef} className="body-canvas" aria-label={`3D view of ${doc.name}. Drag to turn, pinch to zoom.`} />}
        {view3d === 'loading' && <p className="body-stage-msg">Loading 3D…</p>}
        {view3d === 'nogl' && <p className="body-stage-msg">This browser has no 3D support (WebGL). You can still shape the character and export the GLB.</p>}
        {view3d === 'error' && <p className="body-stage-msg">The 3D view couldn’t start. Close other apps and reopen this screen.</p>}
      </div>

      <div className="af-chips body-tabs" role="tablist" aria-label="Body Morph Studio">
        {(['shape', 'wear', 'export'] as Tab[]).map((t) => (
          <button key={t} type="button" role="tab" className="af-chip" aria-selected={tab === t} aria-pressed={tab === t} onClick={() => setTab(t)}>
            {t === 'shape' ? 'Shape' : t === 'wear' ? 'Wear' : 'Export'}
          </button>
        ))}
      </div>

      <div className="body-panel" role="tabpanel">
        {tab === 'shape' && (
          <>
            <div className="af-chips" role="group" aria-label="Presets">
              {BODY_PRESETS.map((p) => (
                <button key={p.id} type="button" className="af-chip" title={p.note} onClick={() => update((d) => applyPreset(d, p))}>
                  <span aria-hidden="true">{p.icon}</span> {p.label}
                </button>
              ))}
            </div>
            <label className="body-check">
              <input type="checkbox" checked={doc.symmetry} onChange={(e) => update((d) => ({ ...d, symmetry: e.target.checked, shape: e.target.checked ? mirrorRightToLeft(d.shape) : d.shape }))} />
              <span>Symmetry (left and right move together; turning it on copies the right side)</span>
            </label>
            <div className="body-row">
              <span className="small muted">Skin</span>
              <div className="body-swatches" role="group" aria-label="Skin colour">
                {SKINS.map((c) => (
                  <button key={c} type="button" className="body-swatch-btn" style={{ background: c }} aria-label={`Skin ${c}`} aria-pressed={doc.skin === c} onClick={() => update((d) => ({ ...d, skin: c }))} />
                ))}
              </div>
            </div>
            <fieldset className="body-group">
              <legend>Head</legend>
              {shapeSliders(['headWidth', 'headHeight', 'headDepth'])}
            </fieldset>
            <fieldset className="body-group">
              <legend>Torso</legend>
              {shapeSliders(['torsoWidth', 'torsoHeight', 'torsoDepth'])}
            </fieldset>
            <fieldset className="body-group">
              <legend>Arms</legend>
              {limbSliders('Arm')}
            </fieldset>
            <fieldset className="body-group">
              <legend>Legs</legend>
              {limbSliders('Leg')}
            </fieldset>
            <fieldset className="body-group">
              <legend>Stance and edges</legend>
              {shapeSliders(['shoulders', 'hips', 'bevel'])}
            </fieldset>
            <fieldset className="body-group">
              <legend>Add-ons</legend>
              <div className="af-chips" role="group" aria-label="Add-ons">
                {BODY_ADDONS.map((a) => (
                  <button key={a} type="button" className="af-chip" aria-pressed={doc.addons.includes(a)} onClick={() => toggleAddon(a)}>
                    {ADDON_LABELS[a]}
                  </button>
                ))}
              </div>
              <p className="small muted">Made from 3D Accessory Studio parts and shown here only; Roblox bodies can’t include accessories, so they aren’t in the body export.</p>
            </fieldset>
          </>
        )}

        {tab === 'wear' && (
          <>
            <p className="small muted">Your classic clothing on this character. Each body part keeps its piece of the template, stretched to the part’s new size.</p>
            {WEAR_SLOTS.map((slot) => {
              const options = clothing(slot.type);
              return (
                <label key={slot.key} className="body-row">
                  <span className="small muted">{slot.label}</span>
                  <select className="af-input" value={doc.wear[slot.key] ?? ''} onChange={(e) => update((d) => ({ ...d, wear: { ...d.wear, [slot.key]: e.target.value || null } }))}>
                    <option value="">None</option>
                    {options.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
              );
            })}
            {projects.status === 'ready' && WEAR_SLOTS.every((s) => clothing(s.type).length === 0) && (
              <p className="small">
                No clothing projects yet. <a href={href('/create')}>Make a shirt or pants</a> first.
              </p>
            )}
          </>
        )}

        {tab === 'export' && (
          <>
            <GameCharacterNotice />
            <p className="small">{BODY_EXPORT_NOTE}</p>
            <Button block disabled={exporting} onClick={() => void exportGlb()}>
              {exporting ? 'Making GLB…' : 'Download GLB'}
            </Button>
            <h3 className="body-h3">Size compared with Roblox’s avatar body box</h3>
            <ul className="body-checks">
              {checks.map((c) => (
                <li key={c.label} className={c.ok ? 'ok' : 'warn'}>
                  {c.ok ? '✓' : '!'} {c.label} {c.value.toFixed(2)} studs (Roblox body box {c.range[0]}–{c.range[1]})
                </li>
              ))}
            </ul>
            <p className="small muted">Informational: a game character can be any size, but avatar bodies must fit this box.</p>
            <h3 className="body-h3">R15 parts and attachments checklist</h3>
            <p className="small muted">
              The file has the 15 parts below, named like Roblox’s R15 parts, each at its place on the body. Add the attachments in Studio (from
              Roblox’s character body specifications).
            </p>
            <table className="body-table">
              <thead>
                <tr>
                  <th scope="col">Part (in file ✓)</th>
                  <th scope="col">Attachments to add</th>
                </tr>
              </thead>
              <tbody>
                {R15_ATTACHMENT_CHECKLIST.map((r) => (
                  <tr key={r.part}>
                    <td>✓ {r.part}</td>
                    <td>{r.attachments.length ? r.attachments.join(', ') : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h3 className="body-h3">Not in this file</h3>
            <ul className="small body-not">
              {NOT_IN_FILE.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          </>
        )}
      </div>
    </main>
  );
}
