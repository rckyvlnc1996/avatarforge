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
 * Renders only when something changed, pauses while hidden, and releases all GPU memory in `dispose()`.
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
  private disposed = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    sources: Record<TextureSlot, HTMLCanvasElement>,
    options: AvatarSceneOptions = {},
  ) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: Boolean(options.transparent), powerPreference: 'low-power' });
    if (options.transparent) this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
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
    this.controls.update();
    this.setRig('R6');
    this.setLighting('soft');
    document.addEventListener('visibilitychange', this.onVisibility);
    this.loop();
  }

  private readonly invalidate = () => {
    this.dirty = true;
  };

  private readonly onVisibility = () => {
    this.setPaused(document.visibilityState === 'hidden');
  };

  private loop = () => {
    if (this.disposed) return;
    this.frame = requestAnimationFrame(this.loop);
    if (this.paused) return;
    // update() returns true while damping is still moving the camera.
    if (this.controls.update()) this.dirty = true;
    if (!this.dirty) return;
    this.dirty = false;
    this.renderer.render(this.scene, this.camera);
  };

  /** Stops rendering (tab hidden, preview scrolled away). */
  setPaused(paused: boolean) {
    this.paused = paused;
    if (!paused) this.dirty = true;
  }

  /** Exact output scale (e.g. 1 for a fixed-size product thumbnail). Call before resize(). */
  setPixelRatio(ratio: number) {
    this.renderer.setPixelRatio(ratio);
    this.dirty = true;
  }

  resize(width: number, height: number) {
    if (width <= 0 || height <= 0) return;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.dirty = true;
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
    this.dirty = true;
  }

  /** Call after redrawing the source canvases. */
  updateTextures() {
    for (const t of Object.values(this.textures)) t.needsUpdate = true;
    this.dirty = true;
  }

  setSkin(color: string) {
    this.skinMaterial.color = new Color(color);
    this.dirty = true;
  }

  /** Solid background colour, or null for transparent (needs the `transparent` option). */
  setBackground(color: string | null) {
    this.scene.background = color ? new Color(color) : null;
    this.dirty = true;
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
    this.dirty = true;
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
    this.dirty = true;
  }

  resetView() {
    this.camera.position.set(0, TARGET.y + 1.2, DEFAULT_DISTANCE);
    this.controls.target.copy(TARGET);
    this.controls.update();
    this.dirty = true;
  }

  // ---------- extras for other modules (the 3D Accessory Studio) ----------

  /** Shows an extra object with the avatar (e.g. an accessory). The caller owns it and disposes its GPU data. */
  addObject(object: Object3D) {
    this.scene.add(object);
    this.dirty = true;
  }

  removeObject(object: Object3D) {
    this.scene.remove(object);
    this.dirty = true;
  }

  /** Call after changing an added object. */
  requestRender() {
    this.dirty = true;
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
    this.dirty = true;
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
