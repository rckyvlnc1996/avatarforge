import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Vector3 } from 'three';
import { hasWebGL } from '../avatar-preview/flatten';
import type { AccessoryDesign, Vec3Tuple } from '../core/schema';
import type { AccessoryView, PaintHit } from './view';

export type GestureMode = 'view' | 'move' | 'turn' | 'size' | 'paint';

export interface Gesture {
  mode: Exclude<GestureMode, 'view' | 'paint'>;
  /** Total drag since the finger went down, in pixels. */
  dx: number;
  dy: number;
  /** For 'move': the drag converted to studs in the camera's screen plane. */
  world: Vec3Tuple;
}

/**
 * The live 3D view. Pauses while scrolled off screen or the app is hidden, renders only on change and frees the
 * WebGL context on unmount. In move/turn/size mode one-finger drags edit the selected part instead of orbiting.
 */
/** What the 3D view shows, for screen readers: the accessory name and how many parts are visible. */
export function viewLabel(name: string, design: AccessoryDesign): string {
  const n = design.parts.filter((p) => p.visible).length;
  return `3D view of the avatar wearing “${name}” (${n} visible part${n === 1 ? '' : 's'}). Drag to turn the view, pinch to zoom.`;
}

export function Viewport({
  design,
  selectedId,
  showLimit,
  mode,
  onGestureStart,
  onGesture,
  onReady,
  onPaint,
  name = 'Accessory',
}: {
  /** Paint mode: called with each touched paint pixel of the selected part (`first` = the finger just went down). */
  onPaint?: (hit: PaintHit, first: boolean) => void;
  design: AccessoryDesign;
  /** The accessory (project) name, for the 3D view’s accessible label. */
  name?: string;
  selectedId: string | null;
  showLimit: boolean;
  mode: GestureMode;
  onGestureStart: () => void;
  onGesture: (g: Gesture) => void;
  onReady?: (view: AccessoryView | null) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<AccessoryView | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'unsupported' | 'error'>(() => (hasWebGL() ? 'loading' : 'unsupported'));
  const latest = useRef({ design, selectedId, showLimit, onReady });
  useEffect(() => {
    latest.current = { design, selectedId, showLimit, onReady };
  });

  useEffect(() => {
    if (status === 'unsupported') return;
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    let alive = true;
    let resize: ResizeObserver | null = null;
    let visible: IntersectionObserver | null = null;
    import('./view')
      .then(({ AccessoryView }) => {
        if (!alive) return;
        const view = new AccessoryView(canvas);
        viewRef.current = view;
        const fit = () => view.scene.resize(wrap.clientWidth, wrap.clientHeight);
        fit();
        if (typeof ResizeObserver !== 'undefined') {
          resize = new ResizeObserver(fit);
          resize.observe(wrap);
        }
        if (typeof IntersectionObserver !== 'undefined') {
          visible = new IntersectionObserver((entries) => view.scene.setPaused(!entries.some((e) => e.isIntersecting)));
          visible.observe(wrap);
        }
        const { design: d, selectedId: s, showLimit: l, onReady: r } = latest.current;
        view.setDesign(d, s, l);
        r?.(view);
        setStatus('ready');
      })
      .catch(() => alive && setStatus('error'));
    return () => {
      alive = false;
      resize?.disconnect();
      visible?.disconnect();
      latest.current.onReady?.(null);
      viewRef.current?.dispose();
      viewRef.current = null;
    };
  }, [status === 'unsupported']); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    viewRef.current?.setDesign(design, selectedId, showLimit);
  }, [design, selectedId, showLimit, status]);

  useEffect(() => {
    viewRef.current?.scene.setOrbitEnabled(mode === 'view');
  }, [mode, status]);

  const drag = useRef<{ x: number; y: number; pointer: number } | null>(null);
  const editing = mode !== 'view' && selectedId !== null;

  const down = (e: ReactPointerEvent) => {
    if (!editing || drag.current) return;
    drag.current = { x: e.clientX, y: e.clientY, pointer: e.pointerId };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    onGestureStart();
    if (mode === 'paint') paintAt(e, true);
  };
  const paintAt = (e: ReactPointerEvent, first: boolean) => {
    const view = viewRef.current;
    const canvas = canvasRef.current;
    if (!view || !canvas || !selectedId) return;
    const r = canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const hit = view.paintHit(selectedId, ((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    if (hit) onPaint?.(hit, first);
  };
  const move = (e: ReactPointerEvent) => {
    const d = drag.current;
    const view = viewRef.current;
    if (!d || d.pointer !== e.pointerId || mode === 'view') return;
    if (mode === 'paint') {
      paintAt(e, false);
      return;
    }
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    let world: Vec3Tuple = [0, 0, 0];
    if (view && mode === 'move') {
      const cam = view.scene.viewCamera;
      const h = wrapRef.current?.clientHeight || 1;
      const dist = cam.position.length();
      const perPx = (2 * dist * Math.tan(((cam.fov / 2) * Math.PI) / 180)) / h;
      const right = new Vector3().setFromMatrixColumn(cam.matrixWorld, 0);
      const up = new Vector3().setFromMatrixColumn(cam.matrixWorld, 1);
      const w = right.multiplyScalar(dx * perPx).addScaledVector(up, -dy * perPx);
      world = [w.x, w.y, w.z];
    }
    onGesture({ mode, dx, dy, world });
  };
  const up = (e: ReactPointerEvent) => {
    if (drag.current?.pointer === e.pointerId) drag.current = null;
  };

  return (
    <div
      ref={wrapRef}
      className={`acc-viewport${editing ? ' acc-viewport--editing' : ''}`}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {status !== 'unsupported' && <canvas ref={canvasRef} className="acc-canvas" role="img" aria-label={viewLabel(name, design)} />}
      {status === 'loading' && <p className="acc-viewport-msg">Loading 3D…</p>}
      {status === 'unsupported' && (
        <p className="acc-viewport-msg">This browser has no 3D support (WebGL), so the preview can’t be shown. You can still build parts, run the checks and export the file.</p>
      )}
      {status === 'error' && <p className="acc-viewport-msg">The 3D view couldn’t start. Close other apps and reopen this screen.</p>}
    </div>
  );
}
