/** Vista 3D (Three.js). Disegna lo stato della partita e traduce i trascinamenti in giri di strato. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { faceOf, geometry, type Axis } from '../engine/cube';
import type { Game } from '../game/game';
import { ACCENT, COLORS } from './palette';

const AX = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1)];
const HOME = { yaw: Math.PI / 4, pitch: 0.56 };
interface Piece { mesh: THREE.Mesh; base: THREE.Matrix4; cell: number[] }
interface Hit { point: THREE.Vector3; axis: Axis; sign: 1 | -1; cell: [number, number, number]; sticker: number }

function roundedSquare(size: number, r: number, hole = 0): THREE.Shape {
  const draw = (p: THREE.Path, h: number, q: number) => {
    p.moveTo(-h + q, -h); p.lineTo(h - q, -h); p.quadraticCurveTo(h, -h, h, -h + q); p.lineTo(h, h - q); p.quadraticCurveTo(h, h, h - q, h);
    p.lineTo(-h + q, h); p.quadraticCurveTo(-h, h, -h, h - q); p.lineTo(-h, -h + q); p.quadraticCurveTo(-h, -h, -h + q, -h);
  };
  const s = new THREE.Shape(); draw(s, size / 2, r);
  if (hole) { const p = new THREE.Path(); draw(p, hole / 2, r * 0.8); s.holes.push(p); }
  return s;
}

export class Cube3D {
  dirty = true;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(19, 1, 0.1, 50);
  private group = new THREE.Group();
  private n = 0;
  private bodies: Piece[] = [];
  private stickers: Piece[] = [];
  private chevrons: THREE.Mesh[] = [];
  private outline!: THREE.Mesh;
  private rings: THREE.Mesh[] = [];
  private ringShapes: THREE.ShapeGeometry[] = [];
  private light = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  private yaw = HOME.yaw;
  private pitch = HOME.pitch;
  private back: { yaw: number; pitch: number; t0: number; toYaw: number; toPitch: number } | null = null;
  private empty = new THREE.MeshLambertMaterial({ color: '#dedbd3' });
  private mats = COLORS.map((c) => new THREE.MeshLambertMaterial({ color: c }));
  private body = new THREE.MeshLambertMaterial({ color: '#a9acb5' });
  private bodyOn = new THREE.MeshLambertMaterial({ color: ACCENT, emissive: ACCENT, emissiveIntensity: 0.25 });
  private dark = new THREE.MeshBasicMaterial({ color: '#15161a' });
  private drag: { id: number; x: number; y: number; px: number; py: number; hit: Hit | null; mode: 'wait' | 'turn' | 'orbit'; sx: number; sy: number; speed: number; t: number; q: number } | null = null;
  private off: (() => void)[] = [];

  constructor(private canvas: HTMLCanvasElement, private game: Game, private onGesture: () => void) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setClearColor(0, 0);
    this.scene.add(this.group, new THREE.HemisphereLight('#ffffff', '#e9e4da', 2.35));
    const sun = new THREE.DirectionalLight('#ffffff', 1.0); sun.position.set(0.35, 1, 0.6);
    this.camera.add(sun); this.scene.add(this.camera);
    const on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void) => { canvas.addEventListener(k, f); this.off.push(() => canvas.removeEventListener(k, f)); };
    on('pointerdown', this.down); on('pointermove', this.move); on('pointerup', this.up); on('pointercancel', this.up); on('lostpointercapture', this.up);
    on('pointerleave', () => { if (!this.drag) this.setHover(null); });
    on('dblclick', (e) => { if (!this.pick(e.clientX, e.clientY)) this.resetView(); });
  }

  dispose(): void { this.off.forEach((f) => f()); this.renderer.dispose(); }
  resetView(): void { this.look(HOME.yaw, HOME.pitch); }
  private look(toYaw: number, toPitch: number): void {
    const turn = Math.atan2(Math.sin(this.yaw - toYaw), Math.cos(this.yaw - toYaw)); // strada piu' corta
    this.yaw = toYaw + turn; this.back = { yaw: this.yaw, pitch: this.pitch, t0: performance.now(), toYaw, toPitch }; this.dirty = true;
  }
  /** Gira la vista se la faccia (U R F D L B) non si vede: U R F dalla vista iniziale, D L B da quella opposta. */
  showFace(f: number): void {
    const { axis, sign } = geometry(this.game.n).stickers[f * this.game.n ** 2], yaw = this.back?.toYaw ?? this.yaw, pitch = this.back?.toPitch ?? this.pitch;
    const toward = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)][axis] * sign;
    if (toward > 0.3) return;
    if (f < 3) this.resetView(); else this.look(HOME.yaw + Math.PI, -HOME.pitch);
  }
  orbit(dx: number, dy: number): void { this.back = null; this.yaw -= dx; this.pitch = Math.max(-1.45, Math.min(1.45, this.pitch + dy)); this.dirty = true; }

  resize(w: number, h: number): void {
    if (w < 2 || h < 2) return;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2.5));
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix(); this.dirty = true;
  }

  private build(n: number): void {
    this.group.clear(); this.n = n; this.bodies = []; this.stickers = []; this.chevrons = [];
    const cell = 2 / n, g = geometry(n), pos = (v: number) => (2 * v - (n - 1)) / n;
    const box = new RoundedBoxGeometry(cell * 0.985, cell * 0.985, cell * 0.985, 3, cell * 0.055);
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, base: THREE.Matrix4, cellOf: number[]): Piece => {
      const mesh = new THREE.Mesh(geo, mat); mesh.matrixAutoUpdate = false; mesh.matrix.copy(base); this.group.add(mesh);
      return { mesh, base, cell: cellOf };
    };
    for (let x = 0; x < n; x++) for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) {
      if ([x, y, z].every((v) => v > 0 && v < n - 1)) continue;
      this.bodies.push(add(box, this.body, new THREE.Matrix4().makeTranslation(pos(x), pos(y), pos(z)), [x, y, z]));
    }
    const plate = new THREE.ShapeGeometry(roundedSquare(cell * 0.81, cell * 0.15), 6);
    g.stickers.forEach((s) => this.stickers.push(add(plate, this.mats[s.face], this.place(s.cell, s.axis, s.sign, 0.003), s.cell)));
    const ring = new THREE.ShapeGeometry(roundedSquare(cell * 0.86, cell * 0.17, cell * 0.7), 6);
    this.outline = new THREE.Mesh(ring, this.dark); this.outline.matrixAutoUpdate = false; this.outline.visible = false; this.group.add(this.outline);
    // triangolo centrato sul proprio baricentro: ingrandito, fa da bordo bianco uniforme
    this.rings = []; this.ringShapes = [[0.84, 0.62], [0.8, 0.66]].map(([o, i]) => new THREE.ShapeGeometry(roundedSquare(cell * o, cell * 0.16, cell * i), 6));
    const a = cell * 0.2, tri = new THREE.Shape();
    tri.moveTo(0, a); tri.lineTo(-a * 0.87, -a * 0.5); tri.lineTo(a * 0.87, -a * 0.5); tri.closePath();
    const arrow = new THREE.ShapeGeometry(tri), paint = new THREE.MeshBasicMaterial({ color: '#15161a' });
    const halo = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    for (let k = 0; k < 4 * n; k++) for (const m of [halo, paint]) {
      const mesh = new THREE.Mesh(arrow, m); mesh.matrixAutoUpdate = false; mesh.visible = false; this.group.add(mesh); this.chevrons.push(mesh);
    }
  }

  /** Matrice che appoggia una figura piana su una casella; `up` orienta il verso "in alto" della figura. */
  private place(cell: readonly number[], axis: Axis, sign: number, lift: number, up?: THREE.Vector3, scale = 1): THREE.Matrix4 {
    const n = this.n, z = AX[axis].clone().multiplyScalar(sign), y = up ?? AX[axis === 1 ? 2 : 1].clone(), x = new THREE.Vector3().crossVectors(y, z);
    const p = new THREE.Vector3(...(cell.map((v) => (2 * v - (n - 1)) / n) as [number, number, number]));
    p.setComponent(axis, sign * (1 + lift));
    return new THREE.Matrix4().makeBasis(x.multiplyScalar(scale), y.clone().multiplyScalar(scale), z).setPosition(p);
  }

  render(now: number): void {
    const { game } = this;
    if (game.n !== this.n) this.build(game.n);
    if (this.back) {
      const t = Math.min(1, (now - this.back.t0) / 350), e = 1 - (1 - t) ** 3;
      this.yaw = this.back.yaw + (this.back.toYaw - this.back.yaw) * e; this.pitch = this.back.pitch + (this.back.toPitch - this.back.pitch) * e;
      if (t >= 1) this.back = null;
    }
    this.dirty = this.back !== null;
    const n = this.n, turn = game.turn, next = game.nextMove;
    const lit = turn ?? next ?? game.hover;
    const rot = new THREE.Matrix4();
    if (turn) rot.makeRotationAxis(AX[turn.axis], turn.quarters * Math.PI / 2);
    const showLit = lit && !(game.scrambling);
    for (const b of this.bodies) {
      b.mesh.material = showLit && b.cell[lit.axis] === lit.layer ? this.bodyOn : this.body;
      if (turn && b.cell[turn.axis] === turn.layer) b.mesh.matrix.multiplyMatrices(rot, b.base); else b.mesh.matrix.copy(b.base);
    }
    this.stickers.forEach((s, i) => {
      s.mesh.material = this.mats[game.colorOf(i)] ?? this.empty;
      if (turn && s.cell[turn.axis] === turn.layer) s.mesh.matrix.multiplyMatrices(rot, s.base); else s.mesh.matrix.copy(s.base);
    });
    const g = geometry(n), hs = !turn && !next ? game.hoverSticker : null;
    this.outline.visible = hs !== null;
    if (hs !== null) { const s = g.stickers[hs]; this.outline.matrix.copy(this.place(s.cell, s.axis, s.sign, 0.006)); }
    // pezzi da seguire: anello scuro bordato di bianco, che si muove con lo strato
    const marks = game.marks();
    while (this.rings.length < marks.length * 2) { const k = this.rings.length % 2, m = new THREE.Mesh(this.ringShapes[k], k ? this.dark : this.light); m.matrixAutoUpdate = false; this.group.add(m); this.rings.push(m); }
    this.rings.forEach((m, k) => {
      const i = marks[k >> 1]; m.visible = i !== undefined;
      if (i === undefined) return;
      const s = g.stickers[i], at = this.place(s.cell, s.axis, s.sign, 0.0045 + (k % 2) * 0.0025);
      if (turn && s.cell[turn.axis] === turn.layer) m.matrix.multiplyMatrices(rot, at); else m.matrix.copy(at);
    });
    this.chevrons.forEach((c) => { c.visible = false; });
    if (next) {
      const sign = next.turns === 3 ? -1 : 1;
      g.ring[next.axis][next.layer].forEach((i, k) => {
        const s = g.stickers[i], up = new THREE.Vector3().crossVectors(AX[next.axis], AX[s.axis]).multiplyScalar(sign * s.sign);
        [1.5, 1].forEach((scale, j) => { const c = this.chevrons[2 * k + j]; c.visible = true; c.matrix.copy(this.place(s.cell, s.axis, s.sign, 0.009 + j * 0.003, up, scale)); });
      });
    }
    const tight = Math.min(1, this.camera.aspect), dist = 1.78 / Math.sin((this.camera.fov * Math.PI) / 360) / tight;
    this.camera.position.set(Math.sin(this.yaw) * Math.cos(this.pitch), Math.sin(this.pitch), Math.cos(this.yaw) * Math.cos(this.pitch)).multiplyScalar(dist);
    this.camera.lookAt(0, 0, 0);
    this.renderer.render(this.scene, this.camera);
  }

  // ---- puntamento ------------------------------------------------------------------------------------------------
  /** Intersezione del raggio con il cubo [-1, 1]^3: basta un calcolo diretto, senza provare i singoli pezzi. */
  pick(clientX: number, clientY: number): Hit | null {
    if (!this.n) return null;
    const r = this.canvas.getBoundingClientRect(), ray = new THREE.Raycaster();
    this.camera.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, 1 - ((clientY - r.top) / r.height) * 2), this.camera);
    const p = ray.ray.intersectBox(new THREE.Box3(new THREE.Vector3(-1, -1, -1), new THREE.Vector3(1, 1, 1)), new THREE.Vector3());
    if (!p) return null;
    const v = p.toArray(), axis = v.reduce((b, x, i) => (Math.abs(x) > Math.abs(v[b]) ? i : b), 0) as Axis, sign = v[axis] > 0 ? 1 : -1, n = this.n;
    const cell = v.map((x) => Math.max(0, Math.min(n - 1, Math.floor(((x + 1) / 2) * n)))) as [number, number, number];
    cell[axis] = sign > 0 ? n - 1 : 0;
    return { point: p, axis, sign, cell, sticker: geometry(n).index(faceOf(axis, sign), cell) };
  }
  private toScreen(p: THREE.Vector3): [number, number] {
    const q = p.clone().project(this.camera), r = this.canvas.getBoundingClientRect();
    return [((q.x + 1) / 2) * r.width, ((1 - q.y) / 2) * r.height];
  }
  private setHover(i: number | null): void { if (this.game.hoverSticker !== i || this.game.hover) { this.game.hoverSticker = i; this.game.hover = null; this.game.dirty = true; } }

  private down = (e: PointerEvent): void => {
    if (this.drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    this.onGesture(); this.canvas.setPointerCapture(e.pointerId);
    const hit = this.game.canGrab() || this.game.mode === 'colora' ? this.pick(e.clientX, e.clientY) : null;
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, px: e.clientX, py: e.clientY, hit, mode: hit ? 'wait' : 'orbit', sx: 0, sy: 0, speed: 0, t: e.timeStamp, q: 0 };
  };
  private move = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d) { if (e.pointerType === 'mouse' && this.game.canHover()) { const h = this.pick(e.clientX, e.clientY); this.setHover(h ? h.sticker : null); this.canvas.style.cursor = !h || (!this.game.canGrab() && this.game.mode !== 'colora') ? 'move' : this.game.mode === 'colora' ? 'pointer' : 'grab'; } return; }
    if (e.pointerId !== d.id) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (d.mode === 'orbit') { this.orbit((e.clientX - d.px) * 0.009, (e.clientY - d.py) * 0.009); d.px = e.clientX; d.py = e.clientY; return; }
    if (d.mode === 'wait') {
      if (Math.hypot(dx, dy) < 7 || !d.hit) return;
      if (!this.game.canGrab()) { d.mode = 'orbit'; d.px = e.clientX; d.py = e.clientY; return; }
      const normal = AX[d.hit.axis].clone().multiplyScalar(d.hit.sign), p0 = this.toScreen(d.hit.point);
      let score = -1, axis: Axis = 0;
      for (const a of [0, 1, 2] as Axis[]) {
        if (a === d.hit.axis) continue;
        const step = new THREE.Vector3().crossVectors(AX[a], normal), p1 = this.toScreen(d.hit.point.clone().addScaledVector(step, 0.05));
        const sx = (p1[0] - p0[0]) / 0.05, sy = (p1[1] - p0[1]) / 0.05, len = Math.hypot(sx, sy) || 1, s = Math.abs(dx * sx + dy * sy) / len;
        if (s > score) { score = s; axis = a; const l = Math.max(len, 60); d.sx = (sx / len) * l; d.sy = (sy / len) * l; }
      }
      d.mode = 'turn'; this.canvas.style.cursor = 'grabbing';
      this.game.grab(axis, d.hit.cell[axis]);
    }
    const q = (dx * d.sx + dy * d.sy) / (d.sx * d.sx + d.sy * d.sy) / (Math.PI / 2), dt = Math.max(1, e.timeStamp - d.t);
    d.speed = 0.6 * ((q - d.q) / dt) * 1000 + 0.4 * d.speed; d.q = q; d.t = e.timeStamp;
    this.game.drag(q);
  };
  private up = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null; this.canvas.style.cursor = '';
    if (d.mode === 'wait' && d.hit && e.type === 'pointerup' && this.game.mode === 'colora') this.game.dab(d.hit.sticker, true);
    if (d.mode === 'turn') { this.game.release(e.type === 'pointerup' && e.timeStamp - d.t < 80 ? d.speed : 0); this.game.hover = null; this.game.hoverSticker = null; }
  };
}
