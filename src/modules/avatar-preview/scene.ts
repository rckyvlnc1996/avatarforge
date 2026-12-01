import {
  AmbientLight,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  LinearFilter,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Light,
  type Object3D,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { buildRig, DEFAULT_DIMS, HEAD_TEXTURE_SIZE, type RigDims, type RigType, type TextureSlot } from './rig';
import { buildBevelBox } from './uv';
import { TEX_H, TEX_W } from './compose';

export type LightingPreset = 'soft' | 'studio' | 'dark';
export type ViewPreset = 'front' | 'back' | 'left' | 'right' | 'hero';

export interface AvatarSceneOptions {
  /** Transparent background (for pictures placed on cards). */
  transparent?: boolean;
  /** Fixed output scale (e.g. 1 for thumbnails). Defaults to {@link previewPixelRatio}. */
  pixelRatio?: number;
}

/** What the device reports about itself; all optional because most browsers hide some of it. */
export interface DeviceHints {
  devicePixelRatio?: number;
  deviceMemory?: number;
  hardwareConcurrency?: number;
}

/**
 * Pixel ratio for the interactive preview: never above 1.5 (2× costs ~78% more fill for little visible gain on a
 * phone), and 1 on low-end phones (≤ 4 GB RAM or ≤ 4 cores).
 */
export function previewPixelRatio(hints: DeviceHints = readDeviceHints()): number {
  const dpr = hints.devicePixelRatio && hints.devicePixelRatio > 0 ? hints.devicePixelRatio : 1;
  const lowEnd = (hints.deviceMemory !== undefined && hints.deviceMemory <= 4) || (hints.hardwareConcurrency !== undefined && hints.hardwareConcurrency <= 4);
  return lowEnd ? 1 : Math.min(dpr, 1.5);
}

/** MSAA only pays off at low ratios; at ≥ 1.5 the extra pixels already smooth the edges. */
export const wantsAntialias = (ratio: number) => ratio < 1.5;

function readDeviceHints(): DeviceHints {
  if (typeof navigator === 'undefined') return { devicePixelRatio: typeof window === 'undefined' ? 1 : window.devicePixelRatio };
  const nav = navigator as Navigator & { deviceMemory?: number };
  return { devicePixelRatio: window.devicePixelRatio, deviceMemory: nav.deviceMemory, hardwareConcurrency: nav.hardwareConcurrency || undefined };
}

/** Centre of the avatar the camera orbits around (feet at 0, head top ≈ 5.2). */
const TARGET = new Vector3(0, 2.65, 0);
const DEFAULT_DISTANCE = 11;

function makeTexture(canvas: HTMLCanvasElement): CanvasTexture {
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  // No mipmaps: they'd blend neighbouring template regions at a distance. Linear filtering looks like Roblox.
  t.generateMipmaps = false;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  return t;
}

/**
 * The Three.js side of the preview: renderer, camera, orbit controls, lights and the blocky avatar.
 * Renders on demand: a frame is requested only when something changed (invalidate, orbit gestures, damping,
 * resize), so an idle preview schedules no animation frames at all. Pauses while hidden and releases all GPU
 * memory in `dispose()`.
 */
export class AvatarScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(32, 1, 0.1, 100);
  private readonly controls: OrbitControls;
  private readonly body = new Group();
  private readonly lights = new Group();
  private readonly textures: Record<TextureSlot, CanvasTexture>;
  private readonly textured: Record<TextureSlot, MeshLambertMaterial>;
  private readonly skinMaterial = new MeshLambertMaterial({ color: 0xffffff });
  private frame = 0;
  private dirty = true;
  private paused = false;
  /** A finger is on the canvas (between the controls' 'start' and 'end' events). */
  private interacting = false;
  private disposed = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    sources: Record<TextureSlot, HTMLCanvasElement>,
    options: AvatarSceneOptions = {},
  ) {
    const ratio = options.pixelRatio ?? previewPixelRatio();
    this.renderer = new WebGLRenderer({ canvas, antialias: wantsAntialias(ratio), alpha: Boolean(options.transparent), powerPreference: 'low-power' });
    if (options.transparent) this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(ratio);
    this.textures = { upper: makeTexture(sources.upper), legs: makeTexture(sources.legs), head: makeTexture(sources.head) };
    this.textured = {
      upper: new MeshLambertMaterial({ map: this.textures.upper }),
      legs: new MeshLambertMaterial({ map: this.textures.legs }),
      head: new MeshLambertMaterial({ map: this.textures.head }),
    };
    this.scene.add(this.body, this.lights);
    this.camera.position.set(0, TARGET.y + 1.2, DEFAULT_DISTANCE);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.copy(TARGET);
    this.controls.enablePan = false;
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.minDistance = 4;
    this.controls.maxDistance = 22;
    this.controls.addEventListener('change', this.invalidate);
    this.controls.addEventListener('start', this.onStart);
    this.controls.addEventListener('end', this.onEnd);
    this.controls.update();
    this.setRig('R6');
    this.setLighting('soft');
    document.addEventListener('visibilitychange', this.onVisibility);
    this.requestFrame();
  }

  private readonly invalidate = () => {
    this.dirty = true;
    this.requestFrame();
  };

  private readonly onStart = () => {
    this.interacting = true;
    this.requestFrame();
  };

  private readonly onEnd = () => {
    this.interacting = false;
    // Damping keeps the camera gliding for a moment: tick() keeps going while update() reports movement.
    this.requestFrame();
  };

  /** Schedules one frame unless one is already pending, the scene is paused or disposed. */
  private requestFrame() {
    if (this.frame || this.paused || this.disposed) return;
    this.frame = requestAnimationFrame(this.tick);
  }

  private readonly onVisibility = () => {
    this.setPaused(document.visibilityState === 'hidden');
  };

  private readonly tick = () => {
    this.frame = 0;
    if (this.disposed || this.paused) return;
    // update() returns true while damping is still moving the camera.
    const moving = this.controls.update();
    if (moving) this.dirty = true;
    if (this.dirty) {
      this.dirty = false;
      this.renderer.render(this.scene, this.camera);
    }
    // Keep ticking only while the camera moves or a gesture is in progress; otherwise go idle until invalidated.
    if (moving || this.interacting) this.requestFrame();
  };

  /** True while an animation frame is scheduled (for tests and debugging). */
  get isLooping(): boolean {
    return this.frame !== 0;
  }

  /** Stops rendering (tab hidden, preview scrolled away). */
  setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      cancelAnimationFrame(this.frame);
      this.frame = 0;
    } else {
      this.invalidate();
    }
  }

  /** Exact output scale (e.g. 1 for a fixed-size product thumbnail). Call before resize(). */
  setPixelRatio(ratio: number) {
    this.renderer.setPixelRatio(ratio);
    this.invalidate();
  }

  resize(width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  /**
   * Rebuilds the body: rig type, part sizes (body scales / Body Morph Studio) and an optional edge bevel in studs.
   * Only geometry is replaced; textures and materials are reused.
   */
  setRig(rig: RigType, dims: RigDims = DEFAULT_DIMS, bevel = 0) {
    for (const child of [...this.body.children]) {
      this.body.remove(child);
      (child as Mesh).geometry.dispose();
    }
    for (const p of buildRig(rig, dims)) {
      const size = p.slot === 'head' ? HEAD_TEXTURE_SIZE : null;
      const data = buildBevelBox(p.size, p.faces, size ? { texW: size, texH: size } : { texW: TEX_W, texH: TEX_H, inset: 0.5 }, bevel);
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(data.positions, 3));
      geo.setAttribute('normal', new Float32BufferAttribute(data.normals, 3));
      geo.setAttribute('uv', new Float32BufferAttribute(data.uvs, 2));
      geo.setIndex(data.indices);
      for (const g of data.groups) geo.addGroup(g.start, g.count, g.materialIndex);
      const mesh = new Mesh(geo, [this.textured[p.slot], this.skinMaterial]);
      mesh.name = p.name;
      mesh.position.set(...p.position);
      this.body.add(mesh);
    }
    this.invalidate();
  }

  /** Call after redrawing the source canvases. */
  updateTextures() {
    for (const t of Object.values(this.textures)) t.needsUpdate = true;
    this.invalidate();
  }

  setSkin(color: string) {
    this.skinMaterial.color = new Color(color);
    this.invalidate();
  }

  /** Solid background colour, or null for transparent (needs the `transparent` option). */
  setBackground(color: string | null) {
    this.scene.background = color ? new Color(color) : null;
    this.invalidate();
  }

  setLighting(preset: LightingPreset) {
    for (const l of [...this.lights.children]) {
      this.lights.remove(l);
      (l as Light).dispose();
    }
    const add = (l: Light, pos?: [number, number, number]) => {
      if (pos) l.position.set(...pos);
      this.lights.add(l);
    };
    if (preset === 'soft') {
      add(new HemisphereLight(0xffffff, 0x8a8aa0, 2.2));
      add(new DirectionalLight(0xffffff, 1.1), [4, 8, 10]);
      add(new DirectionalLight(0xffffff, 0.5), [-4, 4, -10]);
    } else if (preset === 'studio') {
      add(new AmbientLight(0xffffff, 0.9));
      add(new DirectionalLight(0xffffff, 2.2), [6, 9, 8]);
      add(new DirectionalLight(0xbfd4ff, 1.1), [-8, 5, -6]);
      add(new DirectionalLight(0xffffff, 0.6), [0, -4, 6]);
    } else {
      add(new AmbientLight(0xffffff, 0.35));
      add(new DirectionalLight(0xfff1d6, 2.4), [8, 6, 4]);
    }
    this.invalidate();
  }

  /** Moves the camera to look at the avatar's front/back/left/right, keeping the zoom. */
  view(preset: ViewPreset) {
    const d = this.camera.position.distanceTo(TARGET);
    const h = TARGET.y + 1.2;
    const at: Record<ViewPreset, [number, number, number]> = {
      front: [0, h, d],
      back: [0, h, -d],
      // The avatar's left side is at +X.
      left: [d, h, 0],
      right: [-d, h, 0],
      // A slight three-quarter angle from the front for cards and showcase pictures.
      hero: [d * 0.42, h, d * 0.91],
    };
    this.camera.position.set(...at[preset]);
    this.controls.update();
    this.invalidate();
  }

  resetView() {
    this.camera.position.set(0, TARGET.y + 1.2, DEFAULT_DISTANCE);
    this.controls.target.copy(TARGET);
    this.controls.update();
    this.invalidate();
  }

  // ---------- extras for other modules (the 3D Accessory Studio) ----------

  /** Shows an extra object with the avatar (e.g. an accessory). The caller owns it and disposes its GPU data. */
  addObject(object: Object3D) {
    this.scene.add(object);
    this.invalidate();
  }

  removeObject(object: Object3D) {
    this.scene.remove(object);
    this.invalidate();
  }

  /** Call after changing an added object. */
  requestRender() {
    this.invalidate();
  }

  /** Turns finger-orbiting off while another gesture (e.g. moving an accessory part) uses the canvas. */
  setOrbitEnabled(enabled: boolean) {
    this.controls.enabled = enabled;
  }

  /** The camera, for turning screen drags into world movement. Don't move it directly. */
  get viewCamera(): PerspectiveCamera {
    return this.camera;
  }

  /** Orbits around a point at this height (e.g. the head for a hat), keeping the view direction. */
  focusHeight(y: number, distance = DEFAULT_DISTANCE) {
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.controls.target.set(0, y, 0);
    this.camera.position.copy(this.controls.target).addScaledVector(dir, distance);
    this.controls.update();
    this.invalidate();
  }

  /** PNG of the current view. Renders first so the drawing buffer holds the latest frame. */
  screenshot(): Promise<Blob> {
    this.renderer.render(this.scene, this.camera);
    return new Promise((resolve, reject) => {
      this.canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Couldn’t capture the preview.'))), 'image/png');
    });
  }

  /**
   * Frees every GPU resource and the WebGL context itself (renderer.dispose() alone leaves the context alive until
   * GC, and browsers cap live contexts). Safe to call twice.
   */
  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    cancelAnimationFrame(this.frame);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.controls.removeEventListener('change', this.invalidate);
    this.controls.removeEventListener('start', this.onStart);
    this.controls.removeEventListener('end', this.onEnd);
    this.controls.dispose();
    for (const child of this.body.children) (child as Mesh).geometry.dispose();
    for (const l of this.lights.children) (l as Light).dispose();
    for (const m of Object.values(this.textured)) m.dispose();
    for (const t of Object.values(this.textures)) t.dispose();
    this.skinMaterial.dispose();
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
