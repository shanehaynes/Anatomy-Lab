import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import CameraControls from 'camera-controls';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { EffectComposer, RenderPass, EffectPass, OutlineEffect, SMAAEffect, VignetteEffect, BlendFunction, KernelSize } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import type { Atlas, Structure, SystemKey } from '../data/atlas';
import { lookFor, type ColorMode, type Look } from './palette';

CameraControls.install({ THREE });
(THREE.BufferGeometry.prototype as any).computeBoundsTree = computeBoundsTree;
(THREE.BufferGeometry.prototype as any).disposeBoundsTree = disposeBoundsTree;

const _sphere = new THREE.Sphere();
// Lazily build a BVH only for meshes a ray actually reaches.
THREE.Mesh.prototype.raycast = function (this: THREE.Mesh, raycaster: THREE.Raycaster, hits: THREE.Intersection[]) {
  const g = this.geometry as any;
  if (!g.boundsTree) {
    if (!g.boundingSphere) g.computeBoundingSphere();
    _sphere.copy(g.boundingSphere).applyMatrix4(this.matrixWorld);
    if (!raycaster.ray.intersectsSphere(_sphere)) return;
    g.computeBoundsTree();
  }
  acceleratedRaycast.call(this, raycaster, hits);
};

export const SYSTEM_FILES: SystemKey[] = ['skeletal', 'muscular', 'joints', 'regions', 'cardiovascular', 'nervous', 'visceral', 'lymphoid', 'insertions'];

export interface Entry {
  s: Structure;
  root: THREE.Object3D;
  basePos: THREE.Vector3;
  meshes: THREE.Mesh[];
  mats: AnatomyMaterial[];
  looks: Look[];
  center: THREE.Vector3;
  radius: number;
  state: 'hidden' | 'normal' | 'ghost';
}

export type AnatomyMaterial = THREE.MeshPhysicalMaterial & { userData: { cut: THREE.Color; baseOpacity: number } };

export interface Appearance {
  state: 'hidden' | 'normal' | 'ghost';
  opacity: number; // system opacity multiplier
  highlight: 0 | 1 | 2 | 3; // 0 none, 1 hover, 2 selected, 3 quiz/flash
}

const ACCENT = new THREE.Color('#62b6ff');
const HOVER = new THREE.Color('#ffffff');
const FLASH_OK = new THREE.Color('#3ddc84');

export class Viewer {
  renderer: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera: THREE.PerspectiveCamera;
  controls: CameraControls;
  composer: EffectComposer;
  outline: OutlineEffect;
  ao: any;
  entries = new Map<string, Entry>();
  pickables: THREE.Mesh[] = [];
  meshToId = new Map<THREE.Object3D, string>();
  bodyBox = new THREE.Box3(new THREE.Vector3(-0.32, 0, -0.16), new THREE.Vector3(0.32, 1.76, 0.12));
  clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1);
  private sectionHelper: THREE.Mesh;
  private needsRender = true;
  private clock = new THREE.Clock();
  private listeners = new Set<() => void>();
  private moveListeners = new Set<(moving: boolean) => void>();
  loadedListeners = new Set<(sys: string) => void>();
  private moving = false;
  private restTimer = 0;
  colorMode: ColorMode = 'natural';
  container: HTMLElement;
  private raycaster = new THREE.Raycaster();
  private flashUntil = 0;

  constructor(container: HTMLElement) {
    this.container = container;
    const r = (this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance', stencil: false, depth: true }));
    r.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    r.setSize(container.clientWidth, container.clientHeight);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.05;
    container.appendChild(r.domElement);
    r.domElement.className = 'viewport-canvas';

    this.scene.background = new THREE.Color('#14161b');
    const pmrem = new THREE.PMREMGenerator(r);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.55;

    const cam = (this.camera = new THREE.PerspectiveCamera(28, container.clientWidth / container.clientHeight, 0.005, 30));
    this.scene.add(cam);
    // "headlight" rig travels with the camera so every view is lit like a dissection lamp
    const key = new THREE.DirectionalLight('#fff4e8', 2.1);
    key.position.set(-1.2, 1.6, 1.4);
    const fill = new THREE.DirectionalLight('#dfe8ff', 0.7);
    fill.position.set(1.6, 0.2, 0.9);
    const rim = new THREE.DirectionalLight('#ffffff', 0.9);
    rim.position.set(0.3, 1.2, -2);
    for (const l of [key, fill, rim]) {
      cam.add(l);
      l.target.position.set(0, 0, -1);
      cam.add(l.target);
    }
    this.scene.add(new THREE.HemisphereLight('#f2f0ec', '#2a2420', 0.35));

    const c = (this.controls = new CameraControls(cam, r.domElement));
    c.dollyToCursor = true;
    c.minDistance = 0.03;
    c.maxDistance = 8;
    c.smoothTime = 0.18;
    c.draggingSmoothTime = 0.06;
    c.dollySpeed = 0.6;
    c.mouseButtons.right = CameraControls.ACTION.TRUCK;
    c.mouseButtons.middle = CameraControls.ACTION.TRUCK;
    c.mouseButtons.wheel = CameraControls.ACTION.DOLLY;
    c.touches.two = CameraControls.ACTION.TOUCH_DOLLY_TRUCK;
    c.addEventListener('controlstart', () => this.setMoving(true));
    c.addEventListener('rest', () => this.setMoving(false));
    c.addEventListener('sleep', () => this.setMoving(false));

    // post-processing: AO for depth cues, outline for selection (shows through occluders), SMAA, vignette
    const comp = (this.composer = new EffectComposer(r, { frameBufferType: THREE.HalfFloatType }));
    comp.addPass(new RenderPass(this.scene, cam));
    const ao = (this.ao = new N8AOPostPass(this.scene, cam, container.clientWidth, container.clientHeight));
    ao.configuration.aoRadius = 0.06;
    ao.configuration.distanceFalloff = 0.02;
    ao.configuration.intensity = 2.6;
    ao.configuration.halfRes = true;
    ao.configuration.depthAwareUpsampling = true;
    ao.configuration.gammaCorrection = false;
    ao.setQualityMode('Medium');
    comp.addPass(ao);
    this.outline = new OutlineEffect(this.scene, cam, {
      blendFunction: BlendFunction.SCREEN,
      edgeStrength: 4,
      pulseSpeed: 0,
      visibleEdgeColor: 0x62b6ff,
      hiddenEdgeColor: 0x2f6ea8,
      kernelSize: KernelSize.VERY_SMALL,
      blur: false,
      xRay: true,
      multisampling: 0,
      resolutionScale: 1,
    } as any);
    const smaa = new SMAAEffect();
    const vignette = new VignetteEffect({ darkness: 0.42, offset: 0.32 });
    comp.addPass(new EffectPass(cam, this.outline, smaa, vignette));

    // section plane helper
    const helperMat = new THREE.MeshBasicMaterial({ color: 0x62b6ff, transparent: true, opacity: 0.02, side: THREE.DoubleSide, depthWrite: false });
    this.sectionHelper = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), helperMat);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(1, 1)), new THREE.LineBasicMaterial({ color: 0x62b6ff, transparent: true, opacity: 0.4 }));
    this.sectionHelper.add(edge);
    this.sectionHelper.visible = false;
    this.sectionHelper.renderOrder = 10;
    this.scene.add(this.sectionHelper);

    new ResizeObserver(() => this.resize()).observe(container);
    this.home(false);
    this.loop();
  }

  // ------------------------------------------------------------------ loading
  async load(atlas: Atlas, onProgress: (p: number, label: string) => void, order: SystemKey[] = SYSTEM_FILES) {
    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);
    const sizes: Record<string, number> = { skeletal: 2.7, muscular: 8.8, joints: 2, regions: 1.5, cardiovascular: 3.2, nervous: 4.1, visceral: 1.1, lymphoid: 0.7, insertions: 2.2 };
    const total = order.reduce((a, k) => a + (sizes[k] ?? 1), 0);
    let done = 0;
    for (const sys of order) {
      const gltf = await loader.loadAsync(`./models/${sys}.glb`, (e) => {
        if (e.total) onProgress((done + (sizes[sys] ?? 1) * (e.loaded / e.total)) / total, sys);
      });
      this.ingest(atlas, gltf.scene);
      this.loadedListeners.forEach((f) => f(sys));
      done += sizes[sys] ?? 1;
      onProgress(done / total, sys);
      this.invalidate();
    }
    this.prebuildBVH();
  }

  private ingest(atlas: Atlas, root: THREE.Object3D) {
    const kids = [...root.children];
    for (const node of kids) {
      const s = atlas.byId.get(node.name) as Structure | undefined;
      if (!s) continue;
      const meshes: THREE.Mesh[] = [];
      node.traverse((o) => {
        if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
      });
      const looks: Look[] = [];
      const mats: AnatomyMaterial[] = [];
      for (const m of meshes) {
        const srcName = (m.material as THREE.Material).name || s.mat[0] || '';
        (m.material as THREE.Material).dispose();
        const look = lookFor(s, srcName, this.colorMode);
        const mat = makeMaterial(look);
        (mat as any).userData.srcName = srcName;
        m.material = mat;
        looks.push(look);
        mats.push(mat);
        m.frustumCulled = true;
        this.meshToId.set(m, s.id);
      }
      this.scene.add(node);
      node.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(node);
      const center = box.getCenter(new THREE.Vector3());
      const radius = box.getSize(new THREE.Vector3()).length() / 2;
      this.entries.set(s.id, { s, root: node, basePos: node.position.clone(), meshes, mats, looks, center, radius, state: 'normal' });
    }
  }

  private prebuildBVH() {
    const queue = [...this.entries.values()].flatMap((e) => e.meshes);
    const step = (deadline?: IdleDeadline) => {
      const until = performance.now() + 8;
      while (queue.length && (deadline ? deadline.timeRemaining() > 2 : performance.now() < until)) {
        const g = queue.pop()!.geometry as any;
        if (!g.boundsTree) g.computeBoundsTree();
      }
      if (queue.length) ('requestIdleCallback' in window ? requestIdleCallback(step) : setTimeout(step, 16));
    };
    'requestIdleCallback' in window ? requestIdleCallback(step) : setTimeout(step, 100);
  }

  // ------------------------------------------------------------------ appearance
  setColorMode(mode: ColorMode) {
    if (mode === this.colorMode) return;
    this.colorMode = mode;
    for (const e of this.entries.values()) {
      e.mats.forEach((mat, i) => {
        const look = lookFor(e.s, (mat as any).userData.srcName, mode);
        e.looks[i] = look;
        applyLook(mat, look);
      });
    }
    this.invalidate();
  }

  /** Apply visibility, ghosting, opacity and highlight to every structure. */
  applyAppearance(get: (e: Entry) => Appearance) {
    this.pickables = [];
    const outlined: THREE.Object3D[] = [];
    for (const e of this.entries.values()) {
      const a = get(e);
      e.state = a.state;
      const vis = a.state !== 'hidden';
      e.root.visible = vis;
      if (!vis) continue;
      const ghost = a.state === 'ghost';
      e.mats.forEach((mat, i) => {
        const base = e.looks[i].opacity ?? 1;
        const op = ghost ? Math.min(0.12, base) : base * a.opacity;
        const transparent = op < 0.999;
        if (mat.transparent !== transparent) {
          mat.transparent = transparent;
          mat.needsUpdate = true;
        }
        mat.opacity = op;
        mat.depthWrite = !transparent || op > 0.6;
        const em = a.highlight === 2 ? ACCENT : a.highlight === 1 ? HOVER : a.highlight === 3 ? FLASH_OK : null;
        mat.emissive.copy(em ?? BLACK);
        mat.emissiveIntensity = a.highlight === 2 ? 0.22 : a.highlight === 1 ? 0.1 : a.highlight === 3 ? 0.5 : 0;
      });
      e.meshes.forEach((m) => (m.renderOrder = ghost ? 2 : a.opacity < 1 ? 1 : 0));
      if (!ghost && a.opacity > 0.25) this.pickables.push(...e.meshes);
      if (a.highlight === 2 || a.highlight === 3) outlined.push(...e.meshes);
    }
    this.outline.selection.set(outlined);
    this.invalidate();
  }

  flash(ms = 600) {
    this.flashUntil = performance.now() + ms;
  }

  // ------------------------------------------------------------------ picking
  pick(clientX: number, clientY: number): { id: string; point: THREE.Vector3; normal?: THREE.Vector3 } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.camera);
    (this.raycaster as any).firstHitOnly = !this.sectionActive;
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    for (const h of hits) {
      if (this.sectionActive && this.clipPlane.distanceToPoint(h.point) < 0) continue;
      const id = this.meshToId.get(h.object);
      if (id) return { id, point: h.point.clone(), normal: h.face?.normal.clone().transformDirection(h.object.matrixWorld) };
    }
    return null;
  }

  // ------------------------------------------------------------------ visibility (GPU id buffer)
  private idRT?: THREE.WebGLRenderTarget;
  private idMats: THREE.MeshBasicMaterial[] = [];
  private idMat(i: number) {
    let m = this.idMats[i];
    if (!m) {
      m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
      m.color.setRGB((i & 255) / 255, ((i >> 8) & 255) / 255, ((i >> 16) & 255) / 255, THREE.LinearSRGBColorSpace);
      this.idMats[i] = m;
    }
    return m;
  }

  /**
   * Render every pickable structure in a unique flat colour at low resolution and count pixels.
   * Returns, per structure, its unoccluded on-screen area (CSS px²) and an interior pixel (CSS px)
   * that is a good place to pin a label.
   */
  visibilityScan(maxW = 384): Map<string, { area: number; x: number; y: number }> {
    const W = this.container.clientWidth, H = this.container.clientHeight;
    const out = new Map<string, { area: number; x: number; y: number }>();
    if (!W || !H) return out;
    const sc = Math.min(1, maxW / W);
    const w = Math.max(1, Math.round(W * sc)), h = Math.max(1, Math.round(H * sc));
    if (!this.idRT) this.idRT = new THREE.WebGLRenderTarget(w, h);
    else if (this.idRT.width !== w || this.idRT.height !== h) this.idRT.setSize(w, h);

    const pick = new Set(this.pickables);
    const own = new Set<THREE.Object3D>();
    const saved: [THREE.Mesh, THREE.Material | THREE.Material[], boolean][] = [];
    const ids: string[] = [''];
    for (const e of this.entries.values()) {
      let idx = -1;
      for (const m of e.meshes) {
        own.add(m);
        saved.push([m, m.material, m.visible]);
        if (!pick.has(m)) { m.visible = false; continue; }
        if (idx < 0) { idx = ids.length; ids.push(e.s.id); }
        m.material = this.idMat(idx);
      }
    }
    const others: THREE.Object3D[] = [];
    this.scene.traverse((o) => { if ((o as any).isMesh || (o as any).isLine) if (!own.has(o) && o.visible) { others.push(o); o.visible = false; } });
    const bg = this.scene.background, env = this.scene.environment;
    this.scene.background = null; this.scene.environment = null;
    const cc = this.renderer.getClearColor(new THREE.Color()), ca = this.renderer.getClearAlpha();
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setRenderTarget(this.idRT);
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    this.renderer.setClearColor(cc, ca);
    this.scene.background = bg; this.scene.environment = env;
    for (const o of others) o.visible = true;
    for (const [m, mat, v] of saved) { m.material = mat; m.visible = v; }

    const buf = new Uint8Array(w * h * 4);
    this.renderer.readRenderTargetPixels(this.idRT, 0, 0, w, h, buf);
    const n = ids.length;
    const cnt = new Uint32Array(n), sx = new Float64Array(n), sy = new Float64Array(n);
    const pix = new Uint32Array(w * h);
    for (let i = 0, p = 0; i < pix.length; i++, p += 4) {
      const k = buf[p] | (buf[p + 1] << 8) | (buf[p + 2] << 16);
      if (!k || k >= n) continue;
      pix[i] = k; cnt[k]++; sx[k] += i % w; sy[k] += (i / w) | 0;
    }
    // interior pixel closest to the centroid (neighbours 2px away share the id when possible)
    const best = new Float64Array(n).fill(Infinity), bi = new Int32Array(n).fill(-1);
    const same = (x: number, y: number, k: number) => x >= 0 && y >= 0 && x < w && y < h && pix[y * w + x] === k;
    for (let i = 0; i < pix.length; i++) {
      const k = pix[i];
      if (!k) continue;
      const x = i % w, y = (i / w) | 0;
      const cx = sx[k] / cnt[k], cy = sy[k] / cnt[k];
      let d = (x - cx) ** 2 + (y - cy) ** 2;
      if (!(same(x - 2, y, k) && same(x + 2, y, k) && same(x, y - 2, k) && same(x, y + 2, k))) d += 1e6;
      if (d < best[k]) { best[k] = d; bi[k] = i; }
    }
    for (let k = 1; k < n; k++) {
      if (!cnt[k]) continue;
      const i = bi[k];
      out.set(ids[k], { area: cnt[k] / (sc * sc), x: ((i % w) + 0.5) / sc, y: (h - ((i / w) | 0) - 0.5) / sc });
    }
    return out;
  }

  /** Visible structures lying between the camera and any part of the given ones. */
  occluders(ids: string[]): string[] {
    const own = new Set(ids), out = new Set<string>();
    const cam = this.camera.position;
    for (const id of ids) {
      const e = this.entries.get(id);
      if (!e) continue;
      const pts = [e.center.clone().add(e.root.position).sub(e.basePos)];
      for (const m of e.meshes) {
        const pos = m.geometry.getAttribute('position');
        for (let i = 0; i < pos.count; i += Math.max(1, Math.floor(pos.count / 40))) pts.push(new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld));
      }
      for (const p of pts) {
        const dir = p.sub(cam), d = dir.length();
        this.raycaster.set(cam, dir.normalize());
        this.raycaster.far = d - 0.002;
        (this.raycaster as any).firstHitOnly = !this.sectionActive;
        for (const h of this.raycaster.intersectObjects(this.pickables, false)) {
          if (this.sectionActive && this.clipPlane.distanceToPoint(h.point) < 0) continue;
          const hid = this.meshToId.get(h.object);
          if (hid && !own.has(hid)) out.add(hid);
        }
      }
    }
    this.raycaster.far = Infinity;
    return [...out];
  }

  /** First visible surface point of a structure under a viewport pixel (CSS px). */
  pointAt(x: number, y: number, id?: string): THREE.Vector3 | null {
    const W = this.container.clientWidth, H = this.container.clientHeight;
    this.raycaster.setFromCamera(new THREE.Vector2((x / W) * 2 - 1, -(y / H) * 2 + 1), this.camera);
    (this.raycaster as any).firstHitOnly = false;
    const hits = this.raycaster.intersectObjects(id ? this.entries.get(id)?.meshes ?? [] : this.pickables, false);
    for (const h of hits) {
      if (this.sectionActive && this.clipPlane.distanceToPoint(h.point) < 0) continue;
      return h.point.clone();
    }
    return null;
  }

  /** Is world point p visible from the camera (not occluded by another visible structure)? */
  /** Where a point given in rest coordinates now lies, once the structure it sits on has been exploded. */
  placed(p: THREE.Vector3, ownerId: string): THREE.Vector3 {
    const e = this.entries.get(ownerId);
    return e ? p.clone().add(e.root.position).sub(e.basePos) : p.clone();
  }

  isPointVisible(p: THREE.Vector3, ownerId?: string, tol = 0.004): boolean {
    if (this.sectionActive && this.clipPlane.distanceToPoint(p) < 0) return false; // cut away
    const camPos = this.camera.position;
    const dir = p.clone().sub(camPos);
    const dist = dir.length();
    dir.normalize();
    this.raycaster.set(camPos, dir);
    this.raycaster.near = 0;
    this.raycaster.far = dist + tol;
    (this.raycaster as any).firstHitOnly = !this.sectionActive;
    const hits = this.raycaster.intersectObjects(this.pickables, false);
    this.raycaster.far = Infinity;
    for (const h of hits) {
      if (this.sectionActive && this.clipPlane.distanceToPoint(h.point) < 0) continue;
      // the owner can hide its own far-side points too; allow a little more slack for points lying on it
      if (ownerId && this.meshToId.get(h.object) === ownerId) return h.distance >= dist - Math.max(tol, 0.006);
      return h.distance >= dist - tol;
    }
    return true;
  }

  // ------------------------------------------------------------------ camera
  boxOf(ids: string[]): THREE.Box3 | null {
    const box = new THREE.Box3();
    let any = false;
    for (const id of ids) {
      const e = this.entries.get(id);
      if (!e) continue;
      const off = e.root.position.clone().sub(e.basePos);
      const bb = e.s.bbox;
      const b = bb
        ? new THREE.Box3(new THREE.Vector3(...bb[0]), new THREE.Vector3(...bb[1])).translate(off)
        : new THREE.Box3().setFromCenterAndSize(e.center.clone().add(off), new THREE.Vector3(1, 1, 1).multiplyScalar(e.radius * 1.6));
      box.union(b);
      any = true;
    }
    return any ? box : null;
  }

  /**
   * Fit structures into the area between the panels, keeping the current viewing direction.
   * The box is measured along the camera's own axes, so a long bone seen side-on fills the height
   * instead of being treated as a sphere; labelRoom (px) is kept free on both sides for labels.
   */
  frame(ids: string[], animate = true, labelRoom = 0, from?: THREE.Vector3) {
    const box = this.boxOf(ids);
    if (!box) return;
    const c = box.getCenter(new THREE.Vector3());
    const H = this.container.clientHeight || 1;
    // wide enough: label room on both sides; narrow: one label column on the left, structure pushed right
    const twoSided = this.freeArea.w - 2 * labelRoom >= 220;
    const fw = Math.max(110, this.freeArea.w - (twoSided ? 2 : 1) * labelRoom), fh = Math.max(120, this.freeArea.h);
    const q = from ? new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(from, new THREE.Vector3(), new THREE.Vector3(0, 1, 0))) : this.camera.quaternion;
    const ax = [new THREE.Vector3(1, 0, 0).applyQuaternion(q), new THREE.Vector3(0, 1, 0).applyQuaternion(q), new THREE.Vector3(0, 0, 1).applyQuaternion(q)];
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(c);
      for (let k = 0; k < 3; k++) { const d = p.dot(ax[k]); lo[k] = Math.min(lo[k], d); hi[k] = Math.max(hi[k], d); }
    }
    const t = Math.tan((this.camera.fov * Math.PI) / 360);
    const pad = 1.12;
    const ex = Math.max(hi[0] - lo[0], 0.03) * pad, ey = Math.max(hi[1] - lo[1], 0.03) * pad;
    const d = Math.max(ey / 2 / (t * fh / H), ex / 2 / (t * fw / H)) + (hi[2] - lo[2]) / 2;
    const dir = ax[2];
    if (labelRoom && !twoSided) c.addScaledVector(ax[0], -(labelRoom / 2) * (2 * d * t) / H);
    this.controls.setLookAt(c.x + dir.x * d, c.y + dir.y * d, c.z + dir.z * d, c.x, c.y, c.z, animate);
    this.invalidate();
  }

  /**
   * The direction to look from so that structures are least buried, or undefined to keep the current one.
   * Surface points are scored by how deep they lie under other visible anatomy; the current view wins unless
   * another is clearly better, so the camera does not swing round without reason.
   */
  clearestDirection(ids: string[]): THREE.Vector3 | undefined {
    const pts: THREE.Vector3[] = [];
    const per = Math.max(6, Math.floor(48 / Math.max(1, ids.length)));
    for (const id of ids.slice(0, 12)) {
      const e = this.entries.get(id);
      const pos = e?.meshes[0]?.geometry.getAttribute('position');
      if (!e || !pos) continue;
      for (let i = 0; i < per; i++) pts.push(new THREE.Vector3().fromBufferAttribute(pos, Math.floor((i * pos.count) / per)).applyMatrix4(e.meshes[0].matrixWorld));
    }
    if (!pts.length) return undefined;
    const REACH = 1.2;
    const score = (d: THREE.Vector3) => {
      const inward = d.clone().negate();
      let sum = 0;
      for (const p of pts) {
        this.raycaster.set(p.clone().addScaledVector(d, REACH), inward);
        this.raycaster.far = REACH;
        (this.raycaster as any).firstHitOnly = true;
        const hit = this.raycaster.intersectObjects(this.pickables, false)[0];
        sum += Math.exp(-(hit ? REACH - hit.distance : 0) / 0.015);
      }
      this.raycaster.far = Infinity;
      return sum / pts.length;
    };
    const cur = new THREE.Vector3(0, 0, 1).applyQuaternion(this.camera.quaternion);
    const now = score(cur);
    let best = now, dir: THREE.Vector3 | undefined;
    for (const [x, y, z] of [[0, 0, 1], [0, 0, -1], [0.7, 0, 0.7], [-0.7, 0, 0.7], [0.7, 0, -0.7], [-0.7, 0, -0.7], [1, 0, 0], [-1, 0, 0], [0, -0.7, 0.7]]) {
      const d = new THREE.Vector3(x, y, z).normalize();
      const s = score(d);
      if (s > best) { best = s; dir = d; }
    }
    return best > now * 1.5 ? dir : undefined;
  }

  private freeArea = { w: 1, h: 1 };
  /** Called when a command, rather than a drag, picks a new view. */
  onViewSet: (() => void) | null = null;
  home(animate = true) {
    this.onViewSet?.();
    // fit the whole figure (≈1.86 m tall, ≈0.9 m arm span at rest) into the area between panels
    const W = this.container.clientWidth || 1, H = this.container.clientHeight || 1;
    const fw = Math.max(200, this.freeArea.w), fh = Math.max(200, this.freeArea.h);
    const t = Math.tan((this.camera.fov * Math.PI) / 360);
    const dh = (0.93 / t) * (H / fh);
    const dw = (0.38 / (t * (W / H))) * (W / fw);
    const d = Math.max(dh, dw) + 0.15;
    this.controls.setLookAt(0, 0.87, d, 0, 0.87, 0, animate);
    this.invalidate();
  }

  view(dir: 'anterior' | 'posterior' | 'left' | 'right' | 'superior' | 'inferior', animate = true) {
    this.onViewSet?.();
    const t = new THREE.Vector3();
    this.controls.getTarget(t);
    const d = Math.max(this.controls.distance, 0.25);
    // figure faces +Z; figure's left is +X
    const v: Record<string, [number, number, number]> = {
      anterior: [0, 0, 1], posterior: [0, 0, -1], left: [1, 0, 0], right: [-1, 0, 0], superior: [0, 1, 0.0001], inferior: [0, -1, 0.0001],
    };
    const [x, y, z] = v[dir];
    this.controls.setLookAt(t.x + x * d, t.y + y * d, t.z + z * d, t.x, t.y, t.z, animate);
    this.invalidate();
  }

  // ------------------------------------------------------------------ section & explode
  sectionActive = false;
  setSection(axis: 'none' | 'axial' | 'sagittal' | 'coronal', pos: number, flip: boolean) {
    this.sectionActive = axis !== 'none';
    if (!this.sectionActive) {
      this.renderer.clippingPlanes = [];
      this.sectionHelper.visible = false;
      this.invalidate();
      return;
    }
    const b = this.bodyBox;
    // the half kept by default leaves the cut face pointing the way radiology shows it: axial from the feet,
    // coronal from the front, sagittal from the patient's left
    const n = axis === 'axial' ? new THREE.Vector3(0, 1, 0) : axis === 'sagittal' ? new THREE.Vector3(-1, 0, 0) : new THREE.Vector3(0, 0, -1);
    if (flip) n.negate();
    const lo = axis === 'axial' ? b.min.y : axis === 'sagittal' ? b.min.x : b.min.z;
    const hi = axis === 'axial' ? b.max.y : axis === 'sagittal' ? b.max.x : b.max.z;
    const v = lo + (hi - lo) * pos;
    const p = new THREE.Vector3(0, 0, 0);
    if (axis === 'axial') p.y = v; else if (axis === 'sagittal') p.x = v; else p.z = v;
    this.clipPlane.setFromNormalAndCoplanarPoint(n, p);
    this.renderer.clippingPlanes = [this.clipPlane];
    const h = this.sectionHelper;
    h.visible = true;
    h.position.copy(p);
    if (axis === 'axial') { h.position.x = 0; h.position.z = -0.02; h.rotation.set(-Math.PI / 2, 0, 0); h.scale.set(0.7, 0.36, 1); }
    if (axis === 'sagittal') { h.position.y = 0.88; h.position.z = -0.02; h.rotation.set(0, Math.PI / 2, 0); h.scale.set(0.36, 1.8, 1); }
    if (axis === 'coronal') { h.position.y = 0.88; h.position.x = 0; h.rotation.set(0, 0, 0); h.scale.set(0.7, 1.8, 1); }
    // nudge the helper onto the kept side: coplanar with the clip plane it would be half-clipped into stripes
    h.position.addScaledVector(n, 0.0015);
    this.invalidate();
  }

  isCutAway(p: THREE.Vector3): boolean { return this.sectionActive && this.clipPlane.distanceToPoint(p) < 0; }
  /** Has the section removed all of this structure? */
  isWhollyCutAway(id: string): boolean {
    const box = this.boxOf([id]);
    if (!box) return false;
    const n = this.clipPlane.normal; // the corner furthest into the kept side
    return this.isCutAway(new THREE.Vector3(n.x > 0 ? box.max.x : box.min.x, n.y > 0 ? box.max.y : box.min.y, n.z > 0 ? box.max.z : box.min.z));
  }

  /** Look at the cut surface: obliquely, or square-on as an imaging slice is displayed. */
  viewCut(squareOn = false) {
    if (!this.sectionActive) return;
    this.onViewSet?.();
    const n = this.clipPlane.normal.clone().negate();
    const t = new THREE.Vector3();
    this.controls.getTarget(t);
    const heading = this.camera.position.clone().sub(t).projectOnPlane(n);
    if (heading.lengthSq() < 1e-4) heading.set(0.35, 0.25, 0);
    if (squareOn) {
      const c = this.clipPlane.projectPoint(new THREE.Vector3(0, axisIsVertical(n) ? 0 : 0.87, -0.02), new THREE.Vector3());
      const H = this.container.clientHeight || 1, W = this.container.clientWidth || 1;
      const t2 = Math.tan((this.camera.fov * Math.PI) / 360);
      const [hw, hh] = axisIsVertical(n) ? [0.36, 0.2] : Math.abs(n.x) > 0.5 ? [0.2, 0.93] : [0.36, 0.93];
      const dist = Math.max((hh / t2) * (H / Math.max(120, this.freeArea.h)), (hw / t2) * (H / Math.max(120, Math.min(W, this.freeArea.w))));
      // a hair off vertical keeps "anterior up" defined when looking along the body axis
      this.controls.setLookAt(c.x + n.x * dist, c.y + n.y * dist, c.z + n.z * dist + (axisIsVertical(n) ? 1e-4 : 0), c.x, c.y, c.z, true);
      this.invalidate();
      return;
    }
    const dir = n.clone().multiplyScalar(0.8).add(heading.normalize().multiplyScalar(0.6)).normalize();
    const p = this.clipPlane.projectPoint(t, new THREE.Vector3());
    const d = THREE.MathUtils.clamp(this.controls.distance, 1.2, 2.6);
    this.controls.setLookAt(p.x + dir.x * d, p.y + dir.y * d, p.z + dir.z * d, p.x, p.y, p.z, true);
  }

  /** Anatomical directions at the four edges of the screen, as printed on imaging. */
  screenDirections(): { left: string; right: string; top: string; bottom: string } {
    const name = (v: THREE.Vector3) => {
      const a = [Math.abs(v.x), Math.abs(v.y), Math.abs(v.z)];
      const k = a.indexOf(Math.max(...a));
      return k === 0 ? (v.x > 0 ? 'L' : 'R') : k === 1 ? (v.y > 0 ? 'S' : 'I') : v.z > 0 ? 'A' : 'P';
    };
    const x = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion), y = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);
    return { right: name(x), left: name(x.negate()), top: name(y), bottom: name(y.negate()) };
  }

  setExplode(f: number, ids: string[] | null) {
    const list = ids?.length ? ids.map((i) => this.entries.get(i)!).filter(Boolean) : [...this.entries.values()].filter((e) => e.state !== 'hidden');
    // reset everything first
    for (const e of this.entries.values()) e.root.position.copy(e.basePos);
    if (f > 0 && list.length) {
      const c = new THREE.Vector3();
      let w = 0;
      for (const e of list) { c.addScaledVector(e.center, e.radius); w += e.radius; }
      c.multiplyScalar(1 / w);
      for (const e of list) {
        const d = e.center.clone().sub(c);
        e.root.position.copy(e.basePos).addScaledVector(d, f * 1.6);
      }
    }
    for (const e of this.entries.values()) e.root.updateMatrixWorld(true);
    this.invalidate();
  }

  // ------------------------------------------------------------------ loop
  onRender(cb: () => void) { this.listeners.add(cb); return () => this.listeners.delete(cb); }
  onMoving(cb: (moving: boolean) => void) { this.moveListeners.add(cb); return () => this.moveListeners.delete(cb); }
  private setMoving(m: boolean) {
    clearTimeout(this.restTimer);
    if (m) {
      if (!this.moving) { this.moving = true; this.moveListeners.forEach((f) => f(true)); }
    } else {
      this.restTimer = window.setTimeout(() => { this.moving = false; this.moveListeners.forEach((f) => f(false)); }, 120);
    }
  }
  get isMoving() { return this.moving; }
  /** Has the camera reached where it was sent? isMoving only covers moves made by hand. */
  get hasArrived() {
    const c = this.controls, a = new THREE.Vector3(), b = new THREE.Vector3();
    return c.getPosition(a, false).distanceTo(c.getPosition(b, true)) < 0.01 && c.getTarget(a, false).distanceTo(c.getTarget(b, true)) < 0.01;
  }

  invalidate() { this.needsRender = true; }

  private resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.freeArea = { w: w - this.lastInsets.left - this.lastInsets.right, h: h - this.lastInsets.top - this.lastInsets.bottom };
    this.applyOffset();
  }

  /** Shift the optical centre to the middle of the area not covered by panels. */
  private offTarget = { x: 0, y: 0 };
  private off = { x: 0, y: 0 };
  private lastInsets = { left: 0, right: 0, top: 0, bottom: 0 };
  setInsets(ins: { left: number; right: number; top: number; bottom: number }) {
    this.lastInsets = ins;
    this.offTarget = { x: (ins.left - ins.right) / 2, y: (ins.top - ins.bottom) / 2 };
    this.freeArea = { w: this.container.clientWidth - ins.left - ins.right, h: this.container.clientHeight - ins.top - ins.bottom };
    if (!this.offInit) { this.offInit = true; this.off = { ...this.offTarget }; this.applyOffset(); this.home(false); }
    this.invalidate();
  }
  private offInit = false;
  private stepOffset(dt: number) {
    const dx = this.offTarget.x - this.off.x, dy = this.offTarget.y - this.off.y;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) {
      if (dx || dy) { this.off = { ...this.offTarget }; this.applyOffset(); this.setMoving(false); return true; }
      return false;
    }
    if (!this.moving) this.setMoving(true);
    const k = 1 - Math.exp(-dt * 12);
    this.off.x += dx * k; this.off.y += dy * k;
    this.applyOffset();
    return true;
  }
  private applyOffset() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    this.camera.setViewOffset(w, h, -this.off.x, -this.off.y, w, h);
    this.camera.updateProjectionMatrix();
    this.invalidate();
  }

  private loop = () => {
    requestAnimationFrame(this.loop);
    const dt = this.clock.getDelta();
    const shifted = this.stepOffset(dt);
    const moved = this.controls.update(dt) || shifted;
    const flashing = this.flashUntil > performance.now();
    if (moved || this.needsRender || flashing) {
      this.needsRender = false;
      this.composer.render(dt);
      this.listeners.forEach((f) => f());
    }
  };

  project(p: THREE.Vector3): { x: number; y: number; behind: boolean } {
    const v = p.clone().project(this.camera);
    const w = this.container.clientWidth, h = this.container.clientHeight;
    return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, behind: v.z > 1 };
  }
}

const axisIsVertical = (n: THREE.Vector3) => Math.abs(n.y) > 0.5;
const BLACK = new THREE.Color(0, 0, 0);

const CUT_HEADER = /* glsl */ `uniform vec3 cutColor;\n`;
function makeMaterial(look: Look): AnatomyMaterial {
  const mat = new THREE.MeshPhysicalMaterial({ side: THREE.DoubleSide }) as AnatomyMaterial;
  mat.userData = { cut: new THREE.Color(), baseOpacity: 1 } as any;
  applyLook(mat, look);
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.cutColor = { value: mat.userData.cut };
    shader.fragmentShader = CUT_HEADER + shader.fragmentShader.replace(
      '#include <color_fragment>',
      `#include <color_fragment>
      if (!gl_FrontFacing) { diffuseColor.rgb = cutColor; }`,
    );
  };
  mat.customProgramCacheKey = () => 'anatomy-cut';
  return mat;
}

function applyLook(mat: AnatomyMaterial, look: Look) {
  mat.color.set(look.color);
  mat.roughness = look.roughness;
  mat.metalness = look.metalness ?? 0;
  mat.clearcoat = look.clearcoat ?? 0;
  mat.clearcoatRoughness = look.clearcoatRoughness ?? 0.35;
  mat.sheen = look.sheen ?? 0;
  if (look.sheenColor) mat.sheenColor.set(look.sheenColor);
  mat.sheenRoughness = look.sheenRoughness ?? 0.5;
  mat.userData.baseOpacity = look.opacity ?? 1;
  const cut = new THREE.Color(look.cut ?? look.color);
  // cut surfaces read slightly darker and flatter than the outer surface
  mat.userData.cut.copy(cut.multiplyScalar(0.92));
  mat.needsUpdate = true;
}
