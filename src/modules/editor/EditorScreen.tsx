import { emitAppEvent } from '../core/events';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CLOTHING_TYPES } from '../core/clothing';
import { applyPalette, usedRoles, type Palette } from '../core/palette';
import { SAVE_FAILED_MESSAGE } from '../core/autosave';
import { duplicateProject } from '../core/projects';
import { NO_CROP, type FitMode, type ImageLayer, type Layer, type PatternKind, type ProjectDocument } from '../core/schema';
import { SaveIndicator } from '../shared/ProjectCard';
import { navigate, useRoute } from '../shared/router';
import { ForgeAiComingSoonSheet } from '../ai/ComingSoon';
import { BottomSheet, Button, ConfirmDialog, EmptyState, Spinner, useToast } from '../shared/ui';
import { useProjectList, useProjectSession, type ProjectSessionApi } from '../shared/useProjects';
import { outfitMembers } from '../core/product';
import { CANVAS_REGION_ID, clipTargets, pantsAllowedRect, placementTargets, regionAt, regionLabel, usesClassicTemplate } from '../templates/geometry';
import { AssetCache, saveCanvasAsset } from './assets';
import { EditorCanvas, type PaintTarget } from './EditorCanvas';
import { commitPaint } from './paintCommit';

// The 3D preview pulls in Three.js, so it only loads when opened.
const AvatarPreview = lazy(() => import('../avatar-preview/AvatarPreview').then((m) => ({ default: m.AvatarPreview })));
import { applyArt, artOf, History, type ArtState } from './history';
import { fitImageToRect, placeInRect } from './imageImport';
import {
  duplicateLayer,
  insertLayer,
  layerCenter,
  makeFill,
  makeGradient,
  makeImage,
  makePaint,
  makePattern,
  toggleGroup,
  ungroupLayer,
  makeText,
  measureText,
  moveLayer,
  removeLayer,
  updateLayer,
  visibleFraction,
  type Point,
} from './layers';
import { faceLimit, floodFillInto, importImageFile, sampleColor, saveThumbnail } from './operations';
import { AddSheet, ColorSheet, LayerSheet, LayersSheet, TextDialog, type AddKind } from './panels';
import { EDITOR_MODES, isEditorMode, modeFeatures, readEditorMode, toolsForMode, writeEditorMode, type EditorMode } from './modes';
import { PaletteSheet } from './PaletteSheet';
import { PartImageSheet } from './PartImageSheet';
import { clipRect } from './render';
import { currentTip, dismissTip, readDismissedTips } from './tips';
import { toolInfo, type ToolId } from './tools';
import './editor.css';

type FillMode = 'part' | 'area' | 'all';
type Sheet = 'ai' | 'add' | 'layers' | 'color' | 'menu' | 'palette' | 'part-image' | null;
/** What the next picked image file is for. */
type ImageTask = { kind: 'new' } | { kind: 'part' } | { kind: 'replace'; layerId: string };
type TextTask = { mode: 'add'; at: Point } | { mode: 'edit'; id: string } | null;

const SIZE_TOOLS: ToolId[] = ['brush', 'pencil', 'eraser', 'line'];
const errMsg = (e: unknown, fallback: string) => (e instanceof Error && e.message ? e.message : fallback);
const saveErrMsg = (e: unknown) => errMsg(e, SAVE_FAILED_MESSAGE);
/** Accessible name of the set switch (header chip and ⋯ menu); the chip shows a shorter "Pants"/"Shirt" on phones. */
const partnerSwitchLabel = (type: string) => (type === 'pants' ? 'Switch to pants' : 'Switch to shirt');

function Editor({ session, initialMode, startStep }: { session: ProjectSessionApi; initialMode: EditorMode | null; startStep: string | null }) {
  const { doc, update } = session;
  const toast = useToast();
  const classic = usesClassicTemplate(doc.clothingType);

  const [assetsVersion, setAssetsVersion] = useState(0);
  const [assets] = useState(() => new AssetCache(() => setAssetsVersion((v) => v + 1), 24));
  const [history] = useState(() => new History());
  const [, setHistoryTick] = useState(0);
  const bump = () => setHistoryTick((t) => t + 1);

  const [tool, setTool] = useState<ToolId>(classic ? 'fill' : 'brush');
  const [color, setColorState] = useState('#8b5cf6');
  const [color2, setColor2] = useState('#ffffff');
  const [recent, setRecent] = useState<string[]>([]);
  const [size, setSize] = useState(8);
  const [fillMode, setFillMode] = useState<FillMode>(classic ? 'part' : 'area');
  /** Pants: Whole part fills only the waist & belt area of torso faces unless this is on. */
  const [fillWholeFace, setFillWholeFace] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showGuide, setShowGuide] = useState(true);
  const [preview, setPreview] = useState(false);
  const [mode, setModeState] = useState<EditorMode>(() => initialMode ?? readEditorMode());
  const advanced = mode === 'advanced';
  const features = modeFeatures(mode);
  const [dismissedTips, setDismissedTips] = useState(readDismissedTips);
  /** The colours sheet records one undo step per opening, on its first change. */
  const paletteEditBegunRef = useRef(false);
  const [fitSignal, setFitSignal] = useState(0);
  /** Open 3D preview, with the live design canvas captured when the button was tapped. */
  const [show3d, setShow3d] = useState<{ design: HTMLCanvasElement | null } | null>(null);
  const [sheet, setSheet] = useState<Sheet>(startStep === 'colors' ? 'palette' : null);
  useEffect(() => {
    emitAppEvent({ type: 'editor-opened', clothingType: session.doc.clothingType });
    // Only on open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (sheet === 'layers') emitAppEvent({ type: 'layers-opened' });
  }, [sheet]);
  const [layerSheetId, setLayerSheetId] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [textTask, setTextTask] = useState<TextTask>(null);
  const [busy, setBusy] = useState(false);

  const targets = useMemo(() => placementTargets(doc.clothingType, doc.canvas), [doc.clothingType, doc.canvas]);
  const [targetId, setTargetId] = useState(classic ? 'torso-F' : 'canvas');
  const [partImage, setPartImage] = useState<{ regionId: string; fitMode: FitMode }>({ regionId: classic ? 'torso-F' : CANVAS_REGION_ID, fitMode: 'fill' });
  const imageTaskRef = useRef<ImageTask>({ kind: 'new' });
  const partLabels = useMemo(() => new Map(clipTargets(doc.clothingType, doc.canvas).map((t) => [t.id, t.label])), [doc.clothingType, doc.canvas]);

  const docRef = useRef<ProjectDocument>(doc);
  const designRef = useRef<HTMLCanvasElement | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  /** The layer-properties sheet records one undo step on its first change. */
  const sheetEditBegunRef = useRef(false);
  const openedArtRef = useRef<ArtState>(artOf(doc));

  useEffect(() => {
    docRef.current = doc;
  });

  const selected = doc.layers.find((l) => l.id === selectedId) ?? null;
  const sheetLayer = doc.layers.find((l) => l.id === layerSheetId) ?? null;

  // ---------- edits ----------

  /** Every artwork change goes through here so it can be undone. */
  const commitArt = useCallback(
    (change: (art: ArtState) => ArtState) => {
      update((d) => {
        history.push(artOf(d));
        const next = applyArt(d, change(artOf(d)));
        // Forge Academy: "add something" steps finish when a layer really appears.
        if (next.layers.length > d.layers.length) queueMicrotask(() => emitAppEvent({ type: 'layer-added' }));
        return next;
      });
      bump();
    },
    [update, history],
  );
  const commitLayers = useCallback((change: (layers: Layer[]) => Layer[]) => commitArt((a) => ({ ...a, layers: change(a.layers) })), [commitArt]);

  const beginGesture = useCallback(() => {
    history.push(artOf(docRef.current));
    bump();
  }, [history]);

  const live = useCallback((change: (layers: Layer[]) => Layer[]) => update((d) => ({ ...d, layers: change(d.layers) })), [update]);

  const undo = () => {
    emitAppEvent({ type: 'undo' });
    update((d) => {
      const prev = history.undo(artOf(d));
      return prev ? applyArt(d, prev) : d;
    });
    bump();
  };
  const redo = () => {
    update((d) => {
      const next = history.redo(artOf(d));
      return next ? applyArt(d, next) : d;
    });
    bump();
  };

  const setColor = (c: string) => {
    setColorState(c);
    setRecent((r) => [c, ...r.filter((x) => x !== c)].slice(0, 8));
  };

  const addLayer = (layer: Layer, aboveId: string | null = null, switchToSelect = true) => {
    commitLayers((layers) => insertLayer(layers, layer, aboveId));
    setSelectedId(layer.id);
    if (switchToSelect) setTool('select');
  };

  const nextName = (prefix: string) => `${prefix} ${docRef.current.layers.filter((l) => l.name.startsWith(prefix)).length + 1}`;

  // ---------- canvas callbacks ----------

  /** The drawing goes into the design immediately; its pixels are stored in the background (see commitPaint). */
  const onPaintCommit = (target: PaintTarget, pixels: HTMLCanvasElement): Promise<void> => {
    const projectId = docRef.current.id;
    const { layer } = commitPaint(target, pixels, {
      assets,
      commitLayers,
      live,
      hold: session.hold,
      store: (assetId, px) => saveCanvasAsset(projectId, px, 'paint', 'png', assetId),
      makeLayer: (assetId) => makePaint(assetId, docRef.current.canvas, nextName('Drawing')),
      onError: (e) => toast.show(`${errMsg(e, 'Couldn’t save the drawing on this device.')} The last stroke was removed; your phone may be out of space.`, 'error'),
    });
    if (layer) setSelectedId(layer.id);
    return Promise.resolve();
  };

  const onFillTap = (p: Point) => {
    const d = docRef.current;
    if (fillMode === 'all') {
      commitArt((a) => ({ ...a, background: color }));
      toast.show('Background colour changed.');
      return;
    }
    if (fillMode === 'part' && classic) {
      const region = regionAt(p.x, p.y);
      if (!region) {
        toast.show('Tap inside one of the outlined parts (front, back, sleeves…).');
        return;
      }
      const area = d.clothingType === 'pants' && !fillWholeFace ? pantsAllowedRect(region) : region;
      if (!area) {
        toast.show('That’s the top of the shoulders: on pants your shirt covers it. Turn on “Whole face” to fill it anyway.');
        return;
      }
      const existing = d.layers.find((l) => l.type === 'fill' && l.regionId === region.id);
      if (existing) {
        commitLayers((layers) => updateLayer(layers, existing.id, { color, visible: true } as Partial<Layer>));
        setSelectedId(existing.id);
      } else {
        // Part colours sit at the bottom so drawings, text and images stay on top of them.
        const layer = makeFill(color, { x: area.x, y: area.y, width: area.w, height: area.h }, regionLabel(region, d.clothingType), region.id);
        commitLayers((layers) => [layer, ...layers]);
        setSelectedId(layer.id);
      }
      return;
    }
    const design = designRef.current;
    if (!design) return;
    const sel = d.layers.find((l) => l.id === selectedId);
    const into = sel && sel.type === 'paint' && sel.visible && !sel.locked ? sel : null;
    const base = into ? assets.get(into.assetId) : null;
    if (into && !base) {
      toast.show('Still loading this drawing — try again in a moment.');
      return;
    }
    const out = floodFillInto(design, base, p, color, faceLimit(d, p));
    if (!out) {
      toast.show('Nothing to fill there.');
      return;
    }
    void onPaintCommit(into ? { layerId: into.id, aboveId: null } : { layerId: null, aboveId: null }, out);
  };

  const onPickColor = (p: Point, design: HTMLCanvasElement) => {
    const c = sampleColor(design, p);
    if (!c) {
      toast.show('That spot is see-through.');
      return;
    }
    setColor(c);
    toast.show(`Picked ${c}`);
  };

  // ---------- text ----------

  const measureCtx = () => designRef.current?.getContext('2d') ?? null;

  const submitText = (text: string) => {
    const task = textTask;
    setTextTask(null);
    if (!task) return;
    if (task.mode === 'add') {
      const fontSize = doc.clothingType === 'tshirt' ? 56 : 24;
      addLayer(makeText(text, task.at, color, fontSize, measureCtx()));
    } else {
      const l = docRef.current.layers.find((x) => x.id === task.id);
      if (!l || l.type !== 'text') return;
      const sizeNow = measureText(text, l, measureCtx());
      const c = layerCenter(l);
      commitLayers((layers) =>
        updateLayer(layers, l.id, { text, name: text.split('\n')[0]!.slice(0, 24), x: c.x - sizeNow.width / 2, y: c.y - sizeNow.height / 2, ...sizeNow } as Partial<Layer>),
      );
    }
  };

  // ---------- add sheet ----------

  const targetRect = () => (targets.find((t) => t.id === targetId) ?? targets[0]!).rect;

  const onAdd = (kind: AddKind) => {
    setSheet(null);
    const r = targetRect();
    const box = { x: r.x, y: r.y, width: r.w, height: r.h };
    if (kind === 'part-image') return setSheet('part-image');
    imageTaskRef.current = { kind: 'new' };
    if (kind === 'image') return fileRef.current?.click();
    if (kind === 'camera') return cameraRef.current?.click();
    if (kind === 'text') return setTextTask({ mode: 'add', at: { x: r.x + r.w / 2, y: r.y + r.h / 2 } });
    if (kind === 'block') return addLayer(makeFill(color, box, nextName('Colour block'), targetId.includes('-') && !targetId.startsWith('part-') ? targetId : null));
    if (kind === 'gradient') return addLayer(makeGradient(box, color, color2));
    addLayer(makePattern(kind as PatternKind, box, color, color2));
  };

  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBusy(true);
    try {
      const { asset, pixels } = await importImageFile(docRef.current.id, file);
      assets.set(asset.id, pixels);
      const name = file.name.replace(/\.[^.]+$/, '').slice(0, 30) || 'Image';
      const task = imageTaskRef.current;
      imageTaskRef.current = { kind: 'new' };
      if (task.kind === 'part') {
        const rect = (clipTargets(doc.clothingType, doc.canvas).find((t) => t.id === partImage.regionId) ?? clipTargets(doc.clothingType, doc.canvas)[0]!).rect;
        const box = fitImageToRect(pixels.width, pixels.height, rect, partImage.fitMode);
        addLayer({ ...makeImage(asset.id, box, name), clipRegionId: partImage.regionId, fitMode: partImage.fitMode });
      } else if (task.kind === 'replace') {
        replaceWithImage(task.layerId, asset.id, pixels.width, pixels.height, name);
      } else {
        const placed = placeInRect(pixels.width, pixels.height, targetRect());
        addLayer(makeImage(asset.id, placed, name));
      }
    } catch (err) {
      toast.show(errMsg(err, 'Couldn’t add that image.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  // ---------- images in parts ----------

  /** Swaps a layer's picture, or turns a shape into a photo, keeping its place, part clip and fit mode. */
  const replaceWithImage = (layerId: string, assetId: string, w: number, h: number, name: string) => {
    const d = docRef.current;
    const old = d.layers.find((l) => l.id === layerId);
    if (!old) return;
    const clip = clipRect(old, d.canvas);
    const mode: FitMode = old.fitMode ?? (clip ? 'fill' : 'fit');
    const target = clip && old.fitMode ? clip : { x: old.x, y: old.y, w: old.width, h: old.height };
    const box = fitImageToRect(w, h, target, clip && old.fitMode ? mode : 'fit');
    if (old.type === 'image') {
      commitLayers((layers) => updateLayer(layers, layerId, { assetId, crop: NO_CROP, ...box } as Partial<Layer>));
      toast.show('Image replaced.');
      return;
    }
    const img: ImageLayer = {
      ...makeImage(assetId, box, name),
      opacity: old.opacity,
      rotation: old.rotation,
      ...(old.clipRegionId ? { clipRegionId: old.clipRegionId, fitMode: mode } : {}),
    };
    commitLayers((layers) => layers.map((l) => (l.id === layerId ? img : l)));
    setSelectedId(img.id);
    toast.show('Graphic replaced with your photo. Undo brings it back.');
  };

  const refitImage = (layerId: string, mode: FitMode) => {
    const d = docRef.current;
    const l = d.layers.find((x) => x.id === layerId);
    if (!l || l.type !== 'image') return;
    const clip = clipRect(l, d.canvas);
    const src = assets.get(l.assetId) as (CanvasImageSource & { width: number; height: number }) | null | undefined;
    if (!clip || !src || !src.width || !src.height) {
      toast.show('Still loading this image — try again in a moment.');
      return;
    }
    const { fx, fy } = visibleFraction(l.crop);
    const box = fitImageToRect(src.width * fx, src.height * fy, clip, mode);
    commitLayers((layers) => updateLayer(layers, layerId, { ...box, rotation: 0, fitMode: mode } as Partial<Layer>));
  };

  const startReplace = (layerId: string) => {
    imageTaskRef.current = { kind: 'replace', layerId };
    setLayerSheetId(null);
    fileRef.current?.click();
  };

  // ---------- selected layer actions ----------

  const duplicateSelected = (id: string) => {
    let copyId: string | null = null;
    commitLayers((layers) => {
      const r = duplicateLayer(layers, id);
      copyId = r.copy?.id ?? null;
      return r.layers;
    });
    if (copyId) setSelectedId(copyId);
  };

  const deleteLayer = (id: string) => {
    setConfirmDelete(null);
    setLayerSheetId(null);
    commitLayers((layers) => removeLayer(layers, id));
    setSelectedId(null);
    toast.show('Layer deleted. Undo brings it back.');
  };

  const editSheetLayer = (patch: Partial<Layer>) => {
    if (!layerSheetId) return;
    if (!sheetEditBegunRef.current) {
      sheetEditBegunRef.current = true;
      beginGesture();
    }
    live((layers) => updateLayer(layers, layerSheetId, patch));
  };

  const openLayerSheet = (id: string) => {
    sheetEditBegunRef.current = false;
    setSelectedId(id);
    setSheet(null);
    setLayerSheetId(id);
  };

  // ---------- thumbnails & cleanup ----------

  useEffect(() => {
    const opened = openedArtRef.current;
    // Nothing changed since opening and a preview already exists: keep it. (Read via ref so saving the thumbnail
    // itself doesn't re-trigger this effect.)
    if (docRef.current.thumbnailAssetId && doc.layers === opened.layers && doc.canvas.background === opened.background) return;
    const timer = setTimeout(() => {
      const d = docRef.current;
      const ready = d.layers.every((l) => (l.type !== 'image' && l.type !== 'paint') || assets.isReady(l.assetId) || assets.isMissing(l.assetId));
      const design = designRef.current;
      if (!ready || !design) return;
      saveThumbnail(d.id, design)
        .then((rec) => update((x) => ({ ...x, thumbnailAssetId: rec.id })))
        .catch(() => undefined); // a missing thumbnail only affects the project list
    }, 2000);
    return () => clearTimeout(timer);
  }, [doc.layers, doc.canvas.background, assetsVersion, assets, update]);

  // Drawings replaced during editing and old thumbnails are pruned by the session after its final save on close
  // (useProjectSession pruneOnClose), never before: pruning earlier could delete the newest drawing.
  useEffect(() => () => assets.dispose(), [assets]);

  const setMode = (m: EditorMode) => {
    setModeState(m);
    writeEditorMode(m);
    const tools = toolsForMode(m);
    if (!tools.some((t) => t.id === tool)) setTool(tools[0]!.id);
  };

  const openPalette = () => {
    paletteEditBegunRef.current = false;
    setSheet('palette');
  };
  const changePalette = (palette: Partial<Palette>) => {
    if (!paletteEditBegunRef.current) {
      paletteEditBegunRef.current = true;
      beginGesture();
    }
    live((layers) => applyPalette(layers, palette));
  };

  const duplicateDesign = async () => {
    setSheet(null);
    try {
      await session.flush().catch((e: unknown) => {
        throw new Error(`${saveErrMsg(e)} The copy wasn’t made.`);
      });
      const copy = await duplicateProject(doc.id);
      toast.show('Copy made. You’re now editing the copy.');
      navigate(`/edit/${copy.id}`);
    } catch (e) {
      toast.show(errMsg(e, 'Couldn’t copy this design.'), 'error');
    }
  };

  const projects = useProjectList();
  // The other half of a Shirt + Pants set, so the header can jump straight to it.
  const partner =
    projects.status === 'ready'
      ? outfitMembers(doc, projects.data).find((p) => p.projectType === 'classic-clothing' && p.clothingType !== doc.clothingType && p.clothingType !== 'tshirt')
      : undefined;
  const switchToPartner = () => {
    if (!partner) return;
    void session.flush().then(
      () => navigate(`/edit/${partner.id}`),
      (e: unknown) => toast.show(`${saveErrMsg(e)} Stay here until it’s saved.`, 'error'),
    );
  };

  const visibleTools = toolsForMode(mode);
  const info = toolInfo(tool);
  const hasColorSets = usedRoles(doc.layers).length > 0;
  const tip = features.tips
    ? currentTip({ mode, tool, classic, hasColorSets, layerCount: doc.layers.length, hasSelection: selected !== null }, dismissedTips)
    : null;

  return (
    <div className="af-editor">
      {/* Narrow phones: the title keeps a minimum width (ellipsis), the set switch shrinks to "👖 Pants", and below
          ~380 px the switch and mode chips move into ⋯ (editor.css). */}
      <header className={`af-editor-header${partner ? ' af-editor-header--set' : ''}`}>
        <Button variant="ghost" icon aria-label="Close editor" onClick={() => navigate('/projects')}>
          ←
        </Button>
        <div className="af-editor-title">
          <h1 className="af-editor-name" title={doc.name}>{doc.name}</h1>
          <SaveIndicator state={session.saveState} error={session.saveError} />
        </div>
        {partner && (
          <button type="button" className="af-mode-chip af-switch-chip" aria-label={partnerSwitchLabel(partner.clothingType)} onClick={switchToPartner}>
            <span aria-hidden="true">{partner.clothingType === 'pants' ? '👖' : '🧥'}</span>
            <span className="af-switch-long">{partnerSwitchLabel(partner.clothingType)}</span>
            <span className="af-switch-short">{partner.clothingType === 'pants' ? 'Pants' : 'Shirt'}</span>
          </button>
        )}
        <button type="button" className="af-mode-chip af-editor-mode-chip" aria-label={`Editor mode: ${EDITOR_MODES.find((m) => m.id === mode)?.label}. Change mode`} onClick={() => setSheet('menu')}>
          {EDITOR_MODES.find((m) => m.id === mode)?.label}
        </button>
        <Button variant="ghost" icon aria-label="View on 3D avatar" data-tour="editor-3d" onClick={() => setShow3d({ design: designRef.current })}>
          3D
        </Button>
        <Button variant="ghost" icon aria-label="Editor options" data-tour="editor-menu" onClick={() => setSheet('menu')}>
          ⋯
        </Button>
        <Button
          className="af-editor-save"
          disabled={session.saveState === 'saving'}
          onClick={() =>
            void session
              .flush()
              .then(() => toast.show('Saved on this phone'))
              .catch((e: unknown) => toast.show(`${saveErrMsg(e)} We’ll keep trying.`, 'error'))
          }
        >
          Save
        </Button>
      </header>
      {session.saveState === 'error' && (
        <p className="af-form-error af-editor-alert" role="alert">
          {session.saveError} We’ll keep trying; don’t close the app yet.
        </p>
      )}

      <div className="af-editor-stage">
        <nav className="af-tools" aria-label="Tools">
          {visibleTools.map((t) => (
            <button key={t.id} type="button" className="af-tool" data-tour={`tool-${t.id}`} aria-pressed={tool === t.id} onClick={() => (setTool(t.id), setPreview(false))}>
              <span aria-hidden="true">{t.icon}</span>
              {t.label}
            </button>
          ))}
          <button type="button" className="af-tool" aria-pressed={preview} onClick={() => setPreview((v) => !v)}>
            <span aria-hidden="true">👀</span>
            Preview
          </button>
        </nav>
        <div className="af-editor-canvas-wrap">
      <EditorCanvas
        doc={doc}
        assets={assets}
        assetsVersion={assetsVersion}
        tool={tool}
        color={color}
        size={size}
        selectedId={selected?.id ?? null}
        showGuide={showGuide}
        preview={preview}
        fitSignal={fitSignal}
        onSelect={setSelectedId}
        onBeginGesture={beginGesture}
        onLive={live}
        onAddLayer={(l) => addLayer(l, null, false)}
        onPaintCommit={onPaintCommit}
        onFillTap={onFillTap}
        onPickColor={onPickColor}
        onTextTap={(at) => setTextTask({ mode: 'add', at })}
        onLongPress={openLayerSheet}
        onMessage={(m) => toast.show(m)}
        designRef={designRef}
      />
          <div className="af-undo-bar" role="group" aria-label="History">
            <Button variant="ghost" icon aria-label="Undo" data-tour="editor-undo" disabled={!history.canUndo} onClick={undo}>
              ↶
            </Button>
            <Button variant="ghost" icon aria-label="Redo" disabled={!history.canRedo} onClick={redo}>
              ↷
            </Button>
          </div>
        </div>
      </div>
      {show3d && (
        <Suspense fallback={<Spinner label="Loading 3D preview" />}>
          <AvatarPreview doc={doc} liveDesign={show3d.design} onClose={() => setShow3d(null)} />
        </Suspense>
      )}
      {busy && (
        <div className="af-editor-busy">
          <Spinner label="Adding image" />
        </div>
      )}

      <div className="af-editor-bottom">
        {tip && !preview && (
          <div className="af-tip" role="note">
            <span aria-hidden="true">💡</span>
            <p>{tip.text}</p>
            <Button variant="ghost" icon aria-label="Hide this tip" onClick={() => setDismissedTips((d) => dismissTip(tip.id, d))}>
              ✕
            </Button>
          </div>
        )}
        {selected && !preview ? (
          <div className="af-editor-bar" role="toolbar" aria-label="Selected layer">
            <span className="af-editor-sel">{selected.name}</span>
            <Button variant="secondary" onClick={() => openLayerSheet(selected.id)}>
              Edit
            </Button>
            <Button variant="secondary" onClick={() => duplicateSelected(selected.id)}>
              Copy
            </Button>
            <Button variant="danger" onClick={() => setConfirmDelete(selected.id)}>
              Delete
            </Button>
            <Button variant="ghost" icon aria-label="Deselect" onClick={() => setSelectedId(null)}>
              ✕
            </Button>
          </div>
        ) : (
          <p className="af-editor-hint">{preview ? 'Preview: this is how the exported image will look.' : info.hint}</p>
        )}

        {!preview && (
          <div className="af-editor-bar" role="toolbar" aria-label="Tool options">
            {tool !== 'select' && tool !== 'eraser' && (
              <button type="button" className="af-color-btn" aria-label={`Colour ${color}. Change colour`} onClick={() => setSheet('color')}>
                <span style={{ background: color }} />
              </button>
            )}
            {SIZE_TOOLS.includes(tool) && (
              <label className="af-size">
                <span className="small muted">Size {size}</span>
                <input type="range" className="af-range" min={1} max={64} value={size} onChange={(e) => setSize(Number(e.target.value))} aria-label="Size" />
              </label>
            )}
            {tool === 'fill' && (
              <div className="af-chips" role="group" aria-label="Fill mode">
                {classic && (
                  <button type="button" className="af-chip" aria-pressed={fillMode === 'part'} onClick={() => setFillMode('part')}>
                    Whole part
                  </button>
                )}
                {classic && doc.clothingType === 'pants' && fillMode === 'part' && (
                  <button type="button" className="af-chip" aria-pressed={fillWholeFace} onClick={() => setFillWholeFace((v) => !v)} title="Off: torso faces fill only up to the waistline">
                    Whole face
                  </button>
                )}
                <button type="button" className="af-chip" aria-pressed={fillMode === 'area'} onClick={() => setFillMode('area')}>
                  Area
                </button>
                <button type="button" className="af-chip" aria-pressed={fillMode === 'all'} onClick={() => setFillMode('all')}>
                  Background
                </button>
              </div>
            )}
          </div>
        )}

        {!preview && (
          <div className="af-editor-tabs" role="toolbar" aria-label="Design panels">
            {hasColorSets && (
              <button type="button" className="af-editor-tab" onClick={openPalette}>
                🎨 Colours
              </button>
            )}
            {features.layers && (
              <button type="button" className="af-editor-tab" data-tour="editor-layers" onClick={() => setSheet('layers')}>
                Layers
              </button>
            )}
            <button type="button" className="af-editor-tab af-editor-tab--primary" data-tour="editor-add" onClick={() => setSheet('add')}>
              + Add
            </button>
          </div>
        )}
      </div>

      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => void onFile(e)} />
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void onFile(e)} />

      <PartImageSheet
        open={sheet === 'part-image'}
        onClose={() => setSheet(null)}
        clothing={doc.clothingType}
        canvas={doc.canvas}
        partId={partImage.regionId}
        onPart={(id) => setPartImage((p) => ({ ...p, regionId: id }))}
        fitMode={partImage.fitMode}
        onFitMode={(m) => setPartImage((p) => ({ ...p, fitMode: m }))}
        onPick={(src) => {
          imageTaskRef.current = { kind: 'part' };
          setSheet(null);
          (src === 'camera' ? cameraRef : fileRef).current?.click();
        }}
      />
      <PaletteSheet
        open={sheet === 'palette'}
        onClose={() => setSheet(null)}
        layers={doc.layers}
        onChange={changePalette}
        intro={startStep === 'colors' ? 'Your colours are on. Try another set, or fine-tune each colour.' : undefined}
      />
      <ColorSheet open={sheet === 'color'} onClose={() => setSheet(null)} color={color} color2={color2} recent={recent} onColor={setColor} onColor2={setColor2} />
      <AddSheet open={sheet === 'add'} onClose={() => setSheet(null)} targets={targets} targetId={targetId} onTarget={setTargetId} onAdd={onAdd} />
      <LayersSheet
        open={sheet === 'layers'}
        onClose={() => setSheet(null)}
        doc={doc}
        selectedId={selected?.id ?? null}
        onSelect={(id) => {
          setSelectedId(id);
          setSheet(null);
        }}
        onToggle={(id, key) => {
          const l = doc.layers.find((x) => x.id === id);
          if (!l) return;
          commitLayers((layers) => updateLayer(layers, id, { [key]: !l[key] }));
          if (key === 'visible' && l.visible) emitAppEvent({ type: 'layer-hidden' });
        }}
        onMove={(id, dir) => {
          commitLayers((layers) => moveLayer(layers, id, dir));
          emitAppEvent({ type: 'layer-moved' });
        }}
        onBackground={(c) => commitArt((a) => ({ ...a, background: c }))}
        onEdit={openLayerSheet}
        onToggleGroup={(groupId, key) => commitLayers((layers) => toggleGroup(layers, groupId, key))}
      />
      <LayerSheet
        layer={sheetLayer}
        advanced={advanced}
        onClose={() => setLayerSheetId(null)}
        onChange={editSheetLayer}
        onDuplicate={() => {
          if (sheetLayer) duplicateSelected(sheetLayer.id);
          setLayerSheetId(null);
        }}
        onDelete={() => sheetLayer && setConfirmDelete(sheetLayer.id)}
        onMove={(dir) => sheetLayer && commitLayers((layers) => moveLayer(layers, sheetLayer.id, dir))}
        clipLabel={sheetLayer?.clipRegionId ? (partLabels.get(sheetLayer.clipRegionId) ?? 'a part') : null}
        onUnclip={() => sheetLayer && commitLayers((layers) => updateLayer(layers, sheetLayer.id, { clipRegionId: null } as Partial<Layer>))}
        onReplaceWithImage={() => sheetLayer && startReplace(sheetLayer.id)}
        onRefit={(m) => sheetLayer && refitImage(sheetLayer.id, m)}
        onUngroup={() => sheetLayer && commitLayers((layers) => ungroupLayer(layers, sheetLayer.id))}
        onEditText={() => {
          if (!sheetLayer) return;
          setLayerSheetId(null);
          setTextTask({ mode: 'edit', id: sheetLayer.id });
        }}
      />
      <TextDialog
        open={textTask !== null}
        initial={textTask?.mode === 'edit' ? ((doc.layers.find((l) => l.id === textTask.id) as { text?: string } | undefined)?.text ?? '') : ''}
        onClose={() => setTextTask(null)}
        onSubmit={submitText}
      />
      <ConfirmDialog
        open={confirmDelete !== null}
        title="Delete this layer?"
        message="It will be removed from your design. You can bring it back with Undo."
        confirmLabel="Delete"
        danger
        onCancel={() => setConfirmDelete(null)}
        onConfirm={() => confirmDelete && deleteLayer(confirmDelete)}
      />
      <ForgeAiComingSoonSheet open={sheet === 'ai'} onClose={() => setSheet(null)} />
      <BottomSheet open={sheet === 'menu'} onClose={() => setSheet(null)} title="Editor options">
        <div className="af-sheet-list">
          <button type="button" className="af-sheet-item" aria-pressed={showGuide} onClick={() => setShowGuide((v) => !v)}>
            {showGuide ? '✅' : '⬜'} Show template guide{classic ? ' (parts and labels)' : ' (edge)'}
          </button>
          <div className="af-field" role="radiogroup" aria-label="Editor mode">
            {EDITOR_MODES.map((m) => (
              <button key={m.id} type="button" role="radio" className="af-sheet-item" aria-checked={mode === m.id} onClick={() => setMode(m.id)}>
                {mode === m.id ? '🔘' : '⚪'} <strong>{m.label}</strong>
                <span className="muted small" style={{ display: 'block' }}>
                  {m.description}
                </span>
              </button>
            ))}
          </div>
          {partner && (
            <button type="button" className="af-sheet-item af-editor-menu-switch" onClick={() => (setSheet(null), switchToPartner())}>
              {partner.clothingType === 'pants' ? '👖' : '🧥'} {partnerSwitchLabel(partner.clothingType)}
            </button>
          )}
          {!features.layers && (
            <button type="button" className="af-sheet-item" data-tour="editor-layers" onClick={() => setSheet('layers')}>
              📚 Layers
            </button>
          )}
          <button type="button" className="af-sheet-item" data-tour="editor-export" onClick={() =>
              void session.flush().then(
                () => navigate(`/export/${doc.id}`),
                (e: unknown) => {
                  setSheet(null);
                  toast.show(`${saveErrMsg(e)} Export needs your latest changes saved first.`, 'error');
                },
              )
            }
          >
            📤 Export PNG
          </button>
          <button type="button" className="af-sheet-item" onClick={() => setSheet('ai')}>
            ✨ Forge AI <span className="af-badge">Coming soon</span>
          </button>
          <button type="button" className="af-sheet-item" onClick={() => void duplicateDesign()}>
            📄 Duplicate design
          </button>
          <button
            type="button"
            className="af-sheet-item"
            onClick={() => {
              setFitSignal((n) => n + 1);
              setSheet(null);
            }}
          >
            🔍 Fit design to screen
          </button>
          <button type="button" className="af-sheet-item" onClick={() => navigate(`/projects/${doc.id}`)}>
            🗂️ Project details and version history
          </button>
        </div>
        <p className="muted small">
          {CLOTHING_TYPES[doc.clothingType].label} · {doc.canvas.width} × {doc.canvas.height} px
          {classic && ' · Template layout verified against Roblox’s official files.'}
        </p>
      </BottomSheet>
    </div>
  );
}

/** `#/edit/<id>`: the drawing editor for one project. */
export function EditorScreen({ id }: { id: string }) {
  // The editor replaces drawing pixels with new assets; the old ones are pruned after the final save on close.
  const session = useProjectSession(id, { pruneOnClose: true });
  const route = useRoute();
  const [entry] = useState(() => {
    const m = route.query.get('mode');
    return { mode: isEditorMode(m) ? m : null, step: route.query.get('step') };
  });
  if (session.status === 'loading') return <Spinner label="Opening editor" />;
  if (session.status === 'error') {
    return (
      <main className="af-screen">
        <EmptyState
          icon="🗂️"
          title="Project not found"
          headingLevel={1}
          action={
            <Button variant="primary" onClick={() => navigate('/projects')}>
              Back to projects
            </Button>
          }
        >
          {session.message}
        </EmptyState>
      </main>
    );
  }
  return <Editor session={session.data} initialMode={entry.mode} startStep={entry.step} />;
}
