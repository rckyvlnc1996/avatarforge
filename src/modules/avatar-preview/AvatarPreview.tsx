import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { CLOTHING_TYPES } from '../core/clothing';
import { emitAppEvent } from '../core/events';
import { getProject } from '../core/projects';
import type { ProjectDocument } from '../core/schema';
import { useProjectList } from '../shared/useProjects';
import { Button, Spinner, useToast } from '../shared/ui';
import { composeLegs, composeUpper, drawHead, drawOrientationTexture, TEX_H, TEX_W, type Outfit } from './compose';
import { hasWebGL, renderProjectFlat, snapshotCanvas } from './flatten';
import type { WornAccessory } from './accessoryObject';
import { clampScales, DEFAULT_SCALES, dimsForScales, type AvatarScales } from './avatarScales';
import { BodyScalePanel } from './BodyScalePanel';
import { HEAD_TEXTURE_SIZE, type RigType } from './rig';
import type { AvatarScene, LightingPreset, ViewPreset } from './scene';
import './preview.css';

/** Accessories worn at once in the preview (keeps low-end phones smooth). */
const MAX_WORN = 3;

export const PREVIEW_DISCLAIMER = 'Preview only — Roblox may render clothing slightly differently.';

const SKINS = ['#f3d2b3', '#e0ac69', '#c68642', '#8d5524', '#5a3825', '#a3a2a5'];
const BACKGROUNDS = ['#14121f', '#2a2640', '#ffffff', '#cfe6ff', '#c9f2d6'];
const LIGHTS: { id: LightingPreset; label: string }[] = [
  { id: 'soft', label: 'Soft' },
  { id: 'studio', label: 'Studio' },
  { id: 'dark', label: 'Dramatic' },
];
const VIEWS: { id: ViewPreset; label: string }[] = [
  { id: 'front', label: 'Front' },
  { id: 'back', label: 'Back' },
  { id: 'left', label: 'Left' },
  { id: 'right', label: 'Right' },
];

interface Prefs {
  rig: RigType;
  skin: string;
  background: string;
  lighting: LightingPreset;
  /** Roblox body scales (R15 only), clamped to the verified ranges. */
  scales: AvatarScales;
}

const PREFS_KEY = 'af.preview';
const DEFAULT_PREFS: Prefs = { rig: 'R6', skin: SKINS[1]!, background: BACKGROUNDS[0]!, lighting: 'soft', scales: DEFAULT_SCALES };

function loadPrefs(): Prefs {
  try {
    const raw = JSON.parse(localStorage.getItem(PREFS_KEY) ?? 'null') as Partial<Prefs> | null;
    if (!raw) return DEFAULT_PREFS;
    return {
      rig: raw.rig === 'R15' ? 'R15' : 'R6',
      skin: typeof raw.skin === 'string' ? raw.skin : DEFAULT_PREFS.skin,
      background: typeof raw.background === 'string' ? raw.background : DEFAULT_PREFS.background,
      lighting: raw.lighting === 'studio' || raw.lighting === 'dark' ? raw.lighting : 'soft',
      scales: clampScales(raw.scales),
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function makeCanvas(w: number, h: number) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

type Status = { kind: 'loading' } | { kind: 'ready' } | { kind: 'nogl' } | { kind: 'error'; message: string };

export interface AvatarPreviewProps {
  doc: ProjectDocument;
  /** The editor's live design canvas, so unsaved strokes show up too. Otherwise the saved project is rendered. */
  liveDesign?: HTMLCanvasElement | null;
  onClose: () => void;
  /** Another project to wear at the same time (e.g. the matching pants of an outfit set). */
  initialPairId?: string;
  /**
   * Render in place as a full-screen route (`#/preview/<id>`) instead of a modal portalled to <body>: app banners then
   * take their own space above it instead of being hidden (see .af-fullscreen in styles/ui.css).
   */
  inline?: boolean;
}

/** Full-screen 3D preview of a clothing project on a blocky avatar (Three.js loads only when this opens). */
export function AvatarPreview({ doc, liveDesign, onClose, initialPairId, inline = false }: AvatarPreviewProps) {
  const toast = useToast();
  const [status, setStatus] = useState<Status>(() => (hasWebGL() ? { kind: 'loading' } : { kind: 'nogl' }));
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs);
  const [orientation, setOrientation] = useState(false);
  const [pairId, setPairId] = useState(initialPairId ?? '');
  const [design, setDesign] = useState<HTMLCanvasElement | null>(null);
  const [loadedPair, setLoadedPair] = useState<{ id: string; type: ProjectDocument['clothingType']; canvas: HTMLCanvasElement } | null>(null);
  // Only the project currently picked counts (a stale one is ignored while the new one loads).
  const pair = loadedPair && loadedPair.id === pairId ? loadedPair : null;
  const [busy, setBusy] = useState(false);
  const [bodyOpen, setBodyOpen] = useState(false);
  /** Accessory projects worn in the preview (up to MAX_WORN). */
  const [accIds, setAccIds] = useState<string[]>([]);
  const wornRef = useRef(new Map<string, WornAccessory>());
  const dims = useMemo(() => dimsForScales(prefs.rig, prefs.scales), [prefs.rig, prefs.scales]);
  const dimsRef = useRef(dims);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<AvatarScene | null>(null);
  const sourcesRef = useRef<{ upper: HTMLCanvasElement; legs: HTMLCanvasElement; head: HTMLCanvasElement } | null>(null);
  const projects = useProjectList();

  useEffect(() => {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  }, [prefs]);

  // Forge Academy listens for this ("see it in 3D", "wear them together").
  useEffect(() => {
    emitAppEvent({ type: 'preview-opened', paired: pairId !== '' });
  }, [pairId]);

  // Escape closes; the page behind must not scroll.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  // Flatten this project once (the editor's live pixels when available).
  useEffect(() => {
    if (status.kind === 'nogl') return;
    let alive = true;
    const run = async () => {
      const flat = liveDesign ? snapshotCanvas(liveDesign) : await renderProjectFlat(doc);
      if (!alive) return;
      if (!flat) setStatus({ kind: 'error', message: 'This browser can’t draw the design for the preview.' });
      else setDesign(flat);
    };
    run().catch(() => alive && setStatus({ kind: 'error', message: 'Couldn’t load this design’s pictures for the preview.' }));
    return () => {
      alive = false;
    };
    // Snapshot once on open on purpose: the preview shows the design as it was when opened.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Start Three.js once the design is ready.
  useEffect(() => {
    if (!design || !canvasRef.current) return;
    let alive = true;
    let scene: AvatarScene | null = null;
    const sources = { upper: makeCanvas(TEX_W, TEX_H), legs: makeCanvas(TEX_W, TEX_H), head: makeCanvas(HEAD_TEXTURE_SIZE, HEAD_TEXTURE_SIZE) };
    sourcesRef.current = sources;
    const canvas = canvasRef.current;
    import('./scene')
      .then(({ AvatarScene }) => {
        if (!alive) return;
        scene = new AvatarScene(canvas, sources);
        sceneRef.current = scene;
        const box = stageRef.current?.getBoundingClientRect();
        if (box) scene.resize(box.width, box.height);
        setStatus({ kind: 'ready' });
      })
      .catch(() => alive && setStatus({ kind: 'error', message: 'The 3D preview couldn’t start on this device.' }));
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(([e]) => e && sceneRef.current?.resize(e.contentRect.width, e.contentRect.height)) : null;
    if (stageRef.current) observer?.observe(stageRef.current);
    return () => {
      alive = false;
      observer?.disconnect();
      scene?.dispose();
      sceneRef.current = null;
    };
  }, [design]);

  // Load the paired project when one is picked.
  useEffect(() => {
    if (!pairId) return;
    let alive = true;
    getProject(pairId)
      .then(async (p) => {
        const flat = p ? await renderProjectFlat(p) : null;
        if (!alive) return;
        if (!p || !flat) {
          toast.show('Couldn’t load that project.');
          setPairId('');
          return;
        }
        setLoadedPair({ id: p.id, type: p.clothingType, canvas: flat });
      })
      .catch(() => alive && toast.show('Couldn’t load that project.'));
    return () => {
      alive = false;
    };
  }, [pairId, toast]);

  // Redraw the textures whenever clothing, skin or the orientation check changes.
  useEffect(() => {
    const scene = sceneRef.current;
    const src = sourcesRef.current;
    if (status.kind !== 'ready' || !scene || !src || !design) return;
    const upper = src.upper.getContext('2d');
    const legs = src.legs.getContext('2d');
    const head = src.head.getContext('2d');
    if (!upper || !legs || !head) return;
    if (orientation) {
      drawOrientationTexture(upper, 'shirt', prefs.skin);
      drawOrientationTexture(legs, 'pants', prefs.skin);
    } else {
      const outfit: Outfit = {};
      if (pair && pair.type !== doc.clothingType) outfit[pair.type] = pair.canvas;
      outfit[doc.clothingType] = design;
      composeUpper(upper, prefs.skin, outfit);
      composeLegs(legs, prefs.skin, outfit);
    }
    drawHead(head, prefs.skin);
    scene.setSkin(prefs.skin);
    scene.updateTextures();
  }, [status.kind, design, pair, orientation, prefs.skin, doc.clothingType]);

  useEffect(() => {
    dimsRef.current = dims;
    if (status.kind !== 'ready') return;
    sceneRef.current?.setRig(prefs.rig, dims);
    for (const w of wornRef.current.values()) w.fit(dims);
  }, [status.kind, prefs.rig, dims]);

  // Accessories from the 3D Accessory Studio follow their attachment when the body changes shape.
  useEffect(() => {
    const scene = sceneRef.current;
    if (status.kind !== 'ready' || !scene) return;
    const worn = wornRef.current;
    for (const [id, w] of worn) {
      if (accIds.includes(id)) continue;
      scene.removeObject(w.object);
      w.dispose();
      worn.delete(id);
    }
    let alive = true;
    for (const id of accIds) {
      if (worn.has(id)) continue;
      Promise.all([getProject(id), import('./accessoryObject')])
        .then(([p, mod]) => {
          if (!alive || worn.has(id) || !sceneRef.current) return;
          const w = p?.accessory ? mod.wearAccessory(p.accessory) : null;
          if (!w) {
            toast.show('That accessory has no visible parts yet.');
            setAccIds((ids) => ids.filter((x) => x !== id));
            return;
          }
          w.fit(dimsRef.current);
          worn.set(id, w);
          sceneRef.current.addObject(w.object);
        })
        .catch(() => alive && toast.show('Couldn’t load that accessory.'));
    }
    return () => {
      alive = false;
    };
  }, [status.kind, accIds, toast]);

  // The scene is gone after unmount; free the accessories' GPU data too.
  useEffect(() => {
    const worn = wornRef.current;
    return () => {
      for (const w of worn.values()) w.dispose();
      worn.clear();
    };
  }, []);
  useEffect(() => {
    if (status.kind === 'ready') sceneRef.current?.setBackground(prefs.background);
  }, [status.kind, prefs.background]);
  useEffect(() => {
    if (status.kind === 'ready') sceneRef.current?.setLighting(prefs.lighting);
  }, [status.kind, prefs.lighting]);

  const screenshot = async () => {
    const scene = sceneRef.current;
    if (!scene) return;
    setBusy(true);
    try {
      const blob = await scene.screenshot();
      const name = `${doc.name.replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '') || 'avatarforge'}-3d.png`;
      const file = new File([blob], name, { type: 'image/png' });
      if (typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] })) {
        try {
          await navigator.share({ files: [file], title: doc.name });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          // Sharing failed: fall back to a download below.
        }
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      toast.show('Screenshot saved to your downloads.');
    } catch {
      toast.show('Couldn’t take a screenshot on this device.');
    } finally {
      setBusy(false);
    }
  };

  const set = <K extends keyof Prefs>(key: K, value: Prefs[K]) => setPrefs((p) => ({ ...p, [key]: value }));
  const candidates = projects.status === 'ready' ? projects.data.filter((p) => p.projectType === 'classic-clothing' && p.id !== doc.id && p.clothingType !== doc.clothingType && !p.metadata.archived) : [];
  const accessories = projects.status === 'ready' ? projects.data.filter((p) => p.projectType === 'accessory' && !p.metadata.archived) : [];
  const toggleAccessory = (id: string) =>
    setAccIds((ids) => (ids.includes(id) ? ids.filter((x) => x !== id) : ids.length >= MAX_WORN ? ids : [...ids, id]));
  const ready = status.kind === 'ready';

  const view = (
    <div className={inline ? 'af-preview af-fullscreen' : 'af-preview'} role="dialog" aria-modal="true" aria-labelledby="af-preview-title">
      <header className="af-preview-header">
        <Button variant="ghost" icon aria-label="Close 3D preview" onClick={onClose}>
          ←
        </Button>
        <h2 id="af-preview-title" className="af-preview-title">
          3D preview · {doc.name}
        </h2>
      </header>

      <div className="af-preview-stage" ref={stageRef}>
        {status.kind !== 'nogl' && <canvas ref={canvasRef} className="af-preview-canvas" aria-label={`3D avatar wearing ${doc.name}. Drag to turn, pinch to zoom.`} />}
        {status.kind === 'loading' && (
          <div className="af-preview-msg">
            <Spinner label="Loading 3D preview" />
          </div>
        )}
        {status.kind === 'nogl' && (
          <div className="af-preview-msg" role="alert">
            <p>
              <strong>3D preview isn’t available on this device.</strong>
            </p>
            <p className="small muted">
              It needs WebGL, which this browser has turned off or doesn’t support. Try updating Chrome, or turn off “Lite mode” / battery
              saver. Your design and exports are not affected.
            </p>
          </div>
        )}
        {status.kind === 'error' && (
          <div className="af-preview-msg" role="alert">
            <p>{status.message}</p>
          </div>
        )}
      </div>

      <div className="af-preview-panel">
        <p className="small muted af-preview-disclaimer">{PREVIEW_DISCLAIMER}</p>
        {doc.canvas.background && !orientation && (
          <p className="small muted">This design has a solid background, so it covers the whole body part, just like on Roblox. Make it transparent in Layers to show skin.</p>
        )}
        <div className="af-chips" role="group" aria-label="Camera">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" className="af-chip" disabled={!ready} onClick={() => sceneRef.current?.view(v.id)}>
              {v.label}
            </button>
          ))}
          <button type="button" className="af-chip" disabled={!ready} onClick={() => sceneRef.current?.resetView()}>
            Reset
          </button>
        </div>

        <div className="af-preview-row">
          <span className="small muted">Body</span>
          <div className="af-chips" role="group" aria-label="Body type">
            {(['R6', 'R15'] as RigType[]).map((r) => (
              <button key={r} type="button" className="af-chip" aria-pressed={prefs.rig === r} onClick={() => set('rig', r)}>
                {r === 'R6' ? 'Classic (R6)' : 'Jointed (R15)'}
              </button>
            ))}
            <button type="button" className="af-chip" aria-expanded={bodyOpen} aria-controls="af-preview-body" onClick={() => setBodyOpen((o) => !o)}>
              Shape {bodyOpen ? '▾' : '▸'}
            </button>
          </div>
        </div>
        {bodyOpen && (
          <div id="af-preview-body">
            <BodyScalePanel rig={prefs.rig} scales={prefs.scales} onChange={(v) => set('scales', clampScales(v))} onUseR15={() => set('rig', 'R15')} />
          </div>
        )}

        {accessories.length > 0 && (
          <div className="af-preview-row">
            <span className="small muted">Accessories</span>
            <div className="af-chips" role="group" aria-label="Wear accessories">
              {accessories.map((p) => (
                <button key={p.id} type="button" className="af-chip" aria-pressed={accIds.includes(p.id)} disabled={!ready || (!accIds.includes(p.id) && accIds.length >= MAX_WORN)} onClick={() => toggleAccessory(p.id)}>
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="af-preview-row">
          <span className="small muted">Skin</span>
          <div className="af-preview-swatches" role="group" aria-label="Skin colour">
            {SKINS.map((c) => (
              <button key={c} type="button" className="af-preview-swatch" style={{ background: c }} aria-label={`Skin ${c}`} aria-pressed={prefs.skin === c} onClick={() => set('skin', c)} />
            ))}
          </div>
        </div>

        <div className="af-preview-row">
          <span className="small muted">Background</span>
          <div className="af-preview-swatches" role="group" aria-label="Background colour">
            {BACKGROUNDS.map((c) => (
              <button key={c} type="button" className="af-preview-swatch" style={{ background: c }} aria-label={`Background ${c}`} aria-pressed={prefs.background === c} onClick={() => set('background', c)} />
            ))}
          </div>
        </div>

        <div className="af-preview-row">
          <span className="small muted">Light</span>
          <div className="af-chips" role="group" aria-label="Lighting">
            {LIGHTS.map((l) => (
              <button key={l.id} type="button" className="af-chip" aria-pressed={prefs.lighting === l.id} onClick={() => set('lighting', l.id)}>
                {l.label}
              </button>
            ))}
          </div>
        </div>

        <label className="af-preview-row">
          <span className="small muted">Wear with</span>
          <select className="af-preview-select" value={pairId} onChange={(e) => setPairId(e.target.value)} disabled={orientation}>
            <option value="">Nothing else</option>
            {candidates.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({CLOTHING_TYPES[p.clothingType].label})
              </option>
            ))}
          </select>
        </label>
        {candidates.length === 0 && projects.status === 'ready' && (
          <p className="small muted">Make a {doc.clothingType === 'pants' ? 'shirt or T-shirt' : 'pants'} project to try a full outfit.</p>
        )}

        <label className="af-preview-row af-preview-check">
          <input type="checkbox" checked={orientation} onChange={(e) => setOrientation(e.target.checked)} />
          <span className="small">Orientation check (shows each template part’s name on the body)</span>
        </label>

        <Button variant="secondary" block disabled={!ready || busy} onClick={() => void screenshot()}>
          {busy ? 'Saving…' : 'Save screenshot'}
        </Button>
      </div>
    </div>
  );
  return inline ? view : createPortal(view, document.body);
}
