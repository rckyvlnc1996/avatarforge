import { useEffect, useRef } from 'react';
import type { Layer, ProjectDocument } from '../core/schema';
import { usesClassicTemplate } from '../templates/geometry';
import type { AssetCache } from './assets';
import { hitTest, isTransformable, makeShape, resizeFromHandle, rotationFromHandle, toWorld, type Point } from './layers';
import { dragBox, paintSegment, type PaintTool } from './paint';
import { checkerPattern, createCanvas, drawTemplateGuide, renderDesign, type SourceLookup } from './render';
import type { ToolId } from './tools';
import { clampScale, fitView, pinchView, toCanvas, toScreen, zoomAt, type View } from './view';

/** Handle hit radius and rotate-handle distance, in screen (CSS) pixels — sized for fingers. */
const HANDLE_RADIUS = 24;
const ROTATE_OFFSET = 36;
const LONG_PRESS_MS = 500;
const TAP_SLOP = 8;

export interface PaintTarget {
  /** Existing paint layer being edited, or null to create a new drawing layer. */
  layerId: string | null;
  /** Where a new drawing layer goes (above this layer id, or on top). */
  aboveId: string | null;
}

export interface EditorCanvasProps {
  doc: ProjectDocument;
  assets: AssetCache;
  /** Increments when an asset finishes loading, so the design is redrawn. */
  assetsVersion: number;
  tool: ToolId;
  color: string;
  size: number;
  selectedId: string | null;
  showGuide: boolean;
  preview: boolean;
  /** Increment to reset zoom to fit. */
  fitSignal: number;
  onSelect: (id: string | null) => void;
  /** Records an undo step for the current art (call before a live gesture changes it). */
  onBeginGesture: () => void;
  /** Applies an edit without recording an undo step (used during drags after onBeginGesture). */
  onLive: (change: (layers: Layer[]) => Layer[]) => void;
  /** Adds a finished shape as a new layer (records an undo step). */
  onAddLayer: (layer: Layer) => void;
  onPaintCommit: (target: PaintTarget, pixels: HTMLCanvasElement) => Promise<void>;
  onFillTap: (point: Point) => void;
  onPickColor: (point: Point, design: HTMLCanvasElement) => void;
  onTextTap: (point: Point) => void;
  onLongPress: (layerId: string) => void;
  onMessage: (message: string) => void;
  /** Gives the parent access to the flattened design (same pixels an export would contain). */
  designRef: React.MutableRefObject<HTMLCanvasElement | null>;
}

type Action =
  | { kind: 'none' }
  | { kind: 'pan'; start: Point; view: View }
  | { kind: 'pinch'; view: View; mid: Point; dist: number }
  | { kind: 'move'; start: Point; orig: Layer; begun: boolean }
  | { kind: 'resize'; orig: Layer; begun: boolean }
  | { kind: 'rotate'; orig: Layer; begun: boolean }
  | { kind: 'paint'; tool: PaintTool; last: Point; pixels: HTMLCanvasElement; target: PaintTarget }
  | { kind: 'shape'; shape: 'rect' | 'ellipse' | 'line'; start: Point; draft: Layer | null }
  | { kind: 'tap'; tool: ToolId; start: Point; startScreen: Point }
  /** After a pinch: ignore the remaining finger until all are lifted (prevents accidental strokes). */
  | { kind: 'ignore' };

function isPaintTool(t: ToolId): t is PaintTool {
  return t === 'brush' || t === 'pencil' || t === 'eraser';
}

export function EditorCanvas(props: EditorCanvasProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const propsRef = useRef(props);
  const viewRef = useRef<View>({ scale: 1, tx: 0, ty: 0 });
  const fitScaleRef = useRef(1);
  const sizeRef = useRef({ width: 1, height: 1 });
  const actionRef = useRef<Action>({ kind: 'none' });
  const pointersRef = useRef(new Map<number, Point>());
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frameRef = useRef(0);
  const composeDirtyRef = useRef(true);
  /**
   * Drawing being committed: keeps showing its pixels until the document passed in already contains it (no
   * flicker). `doc` is the document at commit time; once the commit settled and a newer one arrives, it's dropped.
   */
  const committingRef = useRef<{ target: PaintTarget; pixels: HTMLCanvasElement; doc: ProjectDocument; settled: boolean } | null>(null);

  useEffect(() => {
    propsRef.current = props;
  });

  // ---------- drawing ----------

  const scheduleDraw = (compose = false) => {
    if (compose) composeDirtyRef.current = true;
    if (frameRef.current) return;
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = 0;
      draw();
    });
  };

  const compose = () => {
    const p = propsRef.current;
    const { width, height } = p.doc.canvas;
    let design = p.designRef.current;
    if (!design || design.width !== width || design.height !== height) {
      design = createCanvas(width, height);
      p.designRef.current = design;
    }
    const ctx = design.getContext('2d');
    if (!ctx) return;
    const lookup: SourceLookup = (l) => p.assets.get(l.assetId);
    const action = actionRef.current;
    const c = committingRef.current;
    if (c && c.settled && c.doc !== p.doc) committingRef.current = null;
    const live = action.kind === 'paint' ? { target: action.target, pixels: action.pixels } : committingRef.current;
    const overrides = new Map<string, CanvasImageSource>();
    let pending: { aboveId: string | null; source: CanvasImageSource } | null = null;
    if (live) {
      if (live.target.layerId) overrides.set(live.target.layerId, live.pixels);
      else pending = { aboveId: live.target.aboveId, source: live.pixels };
    }
    const doc = action.kind === 'shape' && action.draft ? { ...p.doc, layers: [...p.doc.layers, action.draft] } : p.doc;
    renderDesign(ctx, doc, lookup, { overrides, pending });
  };

  const draw = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const p = propsRef.current;
    if (!canvas || !ctx) return;
    if (composeDirtyRef.current) {
      compose();
      composeDirtyRef.current = false;
    }
    const design = p.designRef.current;
    const dpr = window.devicePixelRatio || 1;
    const v = viewRef.current;
    const { width, height } = p.doc.canvas;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // Transparency checkerboard behind the design area (screen-space so it doesn't scale).
    const tl = toScreen(v, { x: 0, y: 0 });
    const checker = checkerPattern(ctx);
    if (checker) {
      ctx.fillStyle = checker;
      ctx.fillRect(tl.x, tl.y, width * v.scale, height * v.scale);
    }
    ctx.setTransform(dpr * v.scale, 0, 0, dpr * v.scale, dpr * v.tx, dpr * v.ty);
    // Zoomed in: show real pixels (crisp) so details can be placed exactly.
    ctx.imageSmoothingEnabled = v.scale < 2;
    if (design) ctx.drawImage(design, 0, 0);
    if (!p.preview) {
      if (p.showGuide) drawTemplateGuide(ctx, p.doc.clothingType, p.doc.canvas, v.scale);
      else if (!usesClassicTemplate(p.doc.clothingType)) {
        // Always show the edge of a T-shirt canvas, even without the guide.
        ctx.strokeStyle = 'rgba(139, 92, 246, 0.6)';
        ctx.lineWidth = 1 / v.scale;
        ctx.strokeRect(0, 0, width, height);
      }
      drawSelection(ctx, v);
    }
  };

  const selectedLayer = (): Layer | null => {
    const p = propsRef.current;
    return p.doc.layers.find((l) => l.id === p.selectedId) ?? null;
  };

  /** Handle positions in canvas units for the selected layer. */
  const handles = (l: Layer, v: View) => {
    if (l.type === 'shape' && l.shape === 'line') {
      return { resize: { x: l.x + l.width, y: l.y + l.height }, rotate: null as Point | null };
    }
    return {
      resize: toWorld(l, { x: l.width, y: l.height }),
      rotate: toWorld(l, { x: l.width / 2, y: -ROTATE_OFFSET / v.scale }),
    };
  };

  const drawSelection = (ctx: CanvasRenderingContext2D, v: View) => {
    const l = selectedLayer();
    if (!l || !l.visible) return;
    const px = 1 / v.scale;
    ctx.save();
    ctx.lineWidth = 2 * px;
    ctx.strokeStyle = l.locked ? 'rgba(251, 191, 36, 0.95)' : 'rgba(56, 189, 248, 0.95)';
    ctx.setLineDash(l.locked ? [6 * px, 4 * px] : []);
    if (l.type === 'shape' && l.shape === 'line') {
      ctx.beginPath();
      ctx.moveTo(l.x, l.y);
      ctx.lineTo(l.x + l.width, l.y + l.height);
      ctx.stroke();
    } else {
      const corners = [
        toWorld(l, { x: 0, y: 0 }),
        toWorld(l, { x: l.width, y: 0 }),
        toWorld(l, { x: l.width, y: l.height }),
        toWorld(l, { x: 0, y: l.height }),
      ];
      ctx.beginPath();
      corners.forEach((c, i) => (i ? ctx.lineTo(c.x, c.y) : ctx.moveTo(c.x, c.y)));
      ctx.closePath();
      ctx.stroke();
    }
    ctx.setLineDash([]);
    if (!l.locked && isTransformable(l) && propsRef.current.tool === 'select') {
      const h = handles(l, v);
      const dot = (p: Point, fill: string) => {
        ctx.beginPath();
        ctx.arc(p.x, p.y, 9 * px, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.lineWidth = 2 * px;
        ctx.strokeStyle = '#ffffff';
        ctx.stroke();
      };
      if (h.rotate) {
        const top = toWorld(l, { x: l.width / 2, y: 0 });
        ctx.beginPath();
        ctx.moveTo(top.x, top.y);
        ctx.lineTo(h.rotate.x, h.rotate.y);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.95)';
        ctx.stroke();
        dot(h.rotate, '#8b5cf6');
      }
      dot(h.resize, '#38bdf8');
    }
    ctx.restore();
  };

  // ---------- sizing ----------

  const fit = () => {
    const { width, height } = sizeRef.current;
    // T-shirts leave room around the square for the torso silhouette guide (so the square reads as "on the chest").
    const margin = usesClassicTemplate(propsRef.current.doc.clothingType) ? 16 : Math.min(width, height) * 0.2;
    const v = fitView({ width, height }, propsRef.current.doc.canvas, margin);
    fitScaleRef.current = v.scale;
    viewRef.current = v;
    scheduleDraw();
  };

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;
    let first = true;
    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      sizeRef.current = { width: Math.max(1, rect.width), height: Math.max(1, rect.height) };
      canvas.width = Math.round(sizeRef.current.width * dpr);
      canvas.height = Math.round(sizeRef.current.height * dpr);
      canvas.style.width = `${sizeRef.current.width}px`;
      canvas.style.height = `${sizeRef.current.height}px`;
      if (first) {
        first = false;
        fit();
      } else {
        // Keep the zoom, but recompute the fit scale used for zoom limits.
        fitScaleRef.current = fitView(sizeRef.current, propsRef.current.doc.canvas).scale;
        scheduleDraw();
      }
    };
    resize();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- set up once; reads live props via refs
  }, []);

  useEffect(() => {
    if (props.fitSignal) fit();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the signal changes
  }, [props.fitSignal]);

  useEffect(() => {
    scheduleDraw(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- redraw on any visual input change
  }, [props.doc, props.assetsVersion, props.selectedId, props.showGuide, props.preview, props.tool]);

  useEffect(
    () => () => {
      if (frameRef.current) cancelAnimationFrame(frameRef.current);
      if (longPressRef.current) clearTimeout(longPressRef.current);
    },
    [],
  );

  // ---------- input ----------

  const local = (e: { clientX: number; clientY: number }): Point => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const cancelLongPress = () => {
    if (longPressRef.current) clearTimeout(longPressRef.current);
    longPressRef.current = null;
  };

  /** Ends whatever one-finger action was running when a second finger lands. */
  const abortSingle = () => {
    cancelLongPress();
    const a = actionRef.current;
    if (a.kind === 'paint' || a.kind === 'shape') scheduleDraw(true); // discard the unfinished stroke/shape
    if ((a.kind === 'move' || a.kind === 'resize' || a.kind === 'rotate') && a.begun) {
      // The drag already changed the layer live: put it back where it was before the pinch takes over.
      const { orig } = a;
      propsRef.current.onLive((layers) => layers.map((l) => (l.id === orig.id ? orig : l)));
    }
  };

  const startPinch = () => {
    const pts = [...pointersRef.current.values()];
    const [a, b] = [pts[0]!, pts[1]!];
    actionRef.current = {
      kind: 'pinch',
      view: viewRef.current,
      mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      dist: Math.hypot(a.x - b.x, a.y - b.y),
    };
  };

  const startSingle = (screen: Point) => {
    const p = propsRef.current;
    const v = viewRef.current;
    const pt = toCanvas(v, screen);
    const tool = p.tool;

    if (tool === 'select') {
      const sel = selectedLayer();
      if (sel && !sel.locked && sel.visible && isTransformable(sel)) {
        const h = handles(sel, v);
        const near = (q: Point | null) => q !== null && Math.hypot(toScreen(v, q).x - screen.x, toScreen(v, q).y - screen.y) <= HANDLE_RADIUS;
        if (near(h.rotate)) {
          actionRef.current = { kind: 'rotate', orig: sel, begun: false };
          return;
        }
        if (near(h.resize)) {
          actionRef.current = { kind: 'resize', orig: sel, begun: false };
          return;
        }
      }
      const hit = hitTest(p.doc.layers, pt, 6 / v.scale);
      if (hit) {
        if (hit.id !== p.selectedId) p.onSelect(hit.id);
        actionRef.current = isTransformable(hit) ? { kind: 'move', start: pt, orig: hit, begun: false } : { kind: 'pan', start: screen, view: v };
        longPressRef.current = setTimeout(() => {
          longPressRef.current = null;
          actionRef.current = { kind: 'ignore' };
          propsRef.current.onLongPress(hit.id);
        }, LONG_PRESS_MS);
      } else {
        if (p.selectedId) p.onSelect(null);
        actionRef.current = { kind: 'pan', start: screen, view: v };
      }
      return;
    }

    if (isPaintTool(tool)) {
      const sel = selectedLayer();
      const editing = sel && sel.type === 'paint' && sel.visible && !sel.locked ? sel : null;
      if (tool === 'eraser' && !editing) {
        p.onMessage('Select a drawing layer to erase. Shapes, text and images are removed by deleting their layer.');
        actionRef.current = { kind: 'ignore' };
        return;
      }
      const { width, height } = p.doc.canvas;
      const pixels = createCanvas(width, height);
      const ctx = pixels.getContext('2d');
      if (!ctx) return;
      if (editing) {
        const src = p.assets.get(editing.assetId);
        if (!src) {
          p.onMessage(p.assets.isMissing(editing.assetId) ? 'This drawing’s pixels are missing on this device.' : 'Still loading this drawing — try again in a moment.');
          actionRef.current = { kind: 'ignore' };
          return;
        }
        ctx.drawImage(src, 0, 0, width, height);
      }
      const target: PaintTarget = editing ? { layerId: editing.id, aboveId: null } : { layerId: null, aboveId: p.selectedId };
      paintSegment(ctx, { tool, color: p.color, size: p.size }, pt, pt);
      actionRef.current = { kind: 'paint', tool, last: pt, pixels, target };
      scheduleDraw(true);
      return;
    }

    if (tool === 'rect' || tool === 'ellipse' || tool === 'line') {
      actionRef.current = { kind: 'shape', shape: tool, start: pt, draft: null };
      return;
    }

    // fill, eyedropper, text: act on tap (finger up without moving).
    actionRef.current = { kind: 'tap', tool, start: pt, startScreen: screen };
  };

  const moveSingle = (screen: Point) => {
    const p = propsRef.current;
    const v = viewRef.current;
    const pt = toCanvas(v, screen);
    const a = actionRef.current;
    switch (a.kind) {
      case 'pan':
        if (Math.hypot(screen.x - a.start.x, screen.y - a.start.y) > TAP_SLOP) cancelLongPress();
        viewRef.current = { ...a.view, tx: a.view.tx + screen.x - a.start.x, ty: a.view.ty + screen.y - a.start.y };
        scheduleDraw();
        break;
      case 'move': {
        const dx = pt.x - a.start.x;
        const dy = pt.y - a.start.y;
        if (!a.begun && Math.hypot(dx, dy) * v.scale <= TAP_SLOP) return;
        cancelLongPress();
        if (!a.begun) {
          a.begun = true;
          p.onBeginGesture();
        }
        const { orig } = a;
        p.onLive((layers) => layers.map((l) => (l.id === orig.id ? ({ ...l, x: orig.x + dx, y: orig.y + dy } as Layer) : l)));
        break;
      }
      case 'resize':
      case 'rotate': {
        if (!a.begun) {
          a.begun = true;
          p.onBeginGesture();
        }
        const { orig } = a;
        const patch = a.kind === 'resize' ? resizeFromHandle(orig, pt) : { rotation: rotationFromHandle(orig, pt) };
        p.onLive((layers) => layers.map((l) => (l.id === orig.id ? ({ ...l, ...patch } as Layer) : l)));
        break;
      }
      case 'paint': {
        const ctx = a.pixels.getContext('2d');
        if (ctx) paintSegment(ctx, { tool: a.tool, color: p.color, size: p.size }, a.last, pt);
        a.last = pt;
        scheduleDraw(true);
        break;
      }
      case 'shape': {
        const strokeW = Math.max(1, p.size);
        if (a.shape === 'line') {
          const draft = makeShape('line', { x: a.start.x, y: a.start.y, width: pt.x - a.start.x, height: pt.y - a.start.y }, p.color, strokeW);
          a.draft = draft;
        } else {
          a.draft = makeShape(a.shape, dragBox(a.start, pt), p.color, strokeW);
        }
        scheduleDraw(true);
        break;
      }
      default:
        break;
    }
  };

  const endSingle = (screen: Point) => {
    cancelLongPress();
    const p = propsRef.current;
    const v = viewRef.current;
    const pt = toCanvas(v, screen);
    const a = actionRef.current;
    actionRef.current = { kind: 'none' };
    switch (a.kind) {
      case 'paint': {
        const committing = { target: a.target, pixels: a.pixels, doc: p.doc, settled: false };
        committingRef.current = committing;
        scheduleDraw(true);
        void p.onPaintCommit(a.target, a.pixels).finally(() => {
          committing.settled = true;
          scheduleDraw(true);
        });
        break;
      }
      case 'shape': {
        let layer = a.draft;
        if (!layer || (Math.abs(layer.width) < 3 && Math.abs(layer.height) < 3)) {
          // A tap: drop a default-sized shape centred on the finger.
          const s = 64;
          layer =
            a.shape === 'line'
              ? makeShape('line', { x: pt.x - s / 2, y: pt.y, width: s, height: 0 }, p.color, Math.max(1, p.size))
              : makeShape(a.shape, { x: pt.x - s / 2, y: pt.y - s / 2, width: s, height: s }, p.color, Math.max(1, p.size));
        }
        p.onAddLayer(layer);
        scheduleDraw(true);
        break;
      }
      case 'tap': {
        if (Math.hypot(screen.x - a.startScreen.x, screen.y - a.startScreen.y) > TAP_SLOP * 2) return;
        if (a.tool === 'fill') p.onFillTap(a.start);
        else if (a.tool === 'text') p.onTextTap(a.start);
        else if (a.tool === 'eyedropper') {
          if (composeDirtyRef.current) compose();
          if (p.designRef.current) p.onPickColor(a.start, p.designRef.current);
        }
        break;
      }
      default:
        break;
    }
  };

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const pts = pointersRef.current;
    pts.set(e.pointerId, local(e));
    if (pts.size === 2) {
      abortSingle();
      startPinch();
    } else if (pts.size === 1) {
      startSingle(local(e));
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pts = pointersRef.current;
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, local(e));
    const a = actionRef.current;
    if (a.kind === 'pinch' && pts.size >= 2) {
      const [p1, p2] = [...pts.values()];
      const mid = { x: (p1!.x + p2!.x) / 2, y: (p1!.y + p2!.y) / 2 };
      viewRef.current = pinchView(a.view, a.mid, a.dist, mid, Math.hypot(p1!.x - p2!.x, p1!.y - p2!.y), fitScaleRef.current);
      scheduleDraw();
    } else if (pts.size === 1) {
      moveSingle(local(e));
    }
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pts = pointersRef.current;
    if (!pts.has(e.pointerId)) return;
    const at = local(e);
    pts.delete(e.pointerId);
    const a = actionRef.current;
    if (a.kind === 'pinch') {
      actionRef.current = pts.size === 0 ? { kind: 'none' } : { kind: 'ignore' };
      return;
    }
    if (a.kind === 'ignore') {
      if (pts.size === 0) actionRef.current = { kind: 'none' };
      return;
    }
    if (pts.size === 0) {
      if (e.type === 'pointercancel') {
        cancelLongPress();
        actionRef.current = { kind: 'none' };
        scheduleDraw(true);
      } else endSingle(at);
    }
  };

  const onWheel = (e: React.WheelEvent<HTMLCanvasElement>) => {
    viewRef.current = zoomAt(viewRef.current, local(e), e.deltaY < 0 ? 1.1 : 1 / 1.1, fitScaleRef.current);
    viewRef.current = { ...viewRef.current, scale: clampScale(viewRef.current.scale, fitScaleRef.current) };
    scheduleDraw();
  };

  return (
    <div ref={wrapRef} className="af-editor-canvas">
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={`${props.doc.name} design canvas. Use the tools below to draw; two fingers zoom and move the view.`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={onWheel}
        onContextMenu={(e) => e.preventDefault()}
      />
    </div>
  );
}
