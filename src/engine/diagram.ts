/**
 * Geometria del diagramma a cerchi.
 *
 * Tre famiglie di N cerchi concentrici, una per asse, con i centri ai vertici di un triangolo equilatero di lato 1.
 * Ogni strato del cubo e' un cerchio; ogni adesivo e' il punto d'incontro di due cerchi, cioe' dei due strati che
 * possono spostarlo lungo un anello. Due cerchi si tagliano in due punti: quello interno sta sulla faccia positiva
 * del terzo asse (U, R, F, le tre facce visibili), quello esterno sulla faccia opposta.
 */
import { geometry, type Axis } from './cube';

export type Pt = [number, number];
const H = Math.sqrt(3) / 2;
/** Centri: x in basso a destra, y in alto, z in basso a sinistra (asse verticale dello schermo verso il basso). */
export const CENTERS: Pt[] = [[0.5, H / 3], [0, (-2 * H) / 3], [-0.5, H / 3]];

/** Distanza fra due cerchi vicini della stessa famiglia. */
export const GAP: Record<number, number> = { 3: 0.22, 4: 0.165, 5: 0.135 };

/** Scostamento dello strato dal centro del cubo, in strati. */
export const offset = (n: number, layer: number): number => layer - (n - 1) / 2;
/** Lo strato piu' vicino alle facce visibili e' il cerchio piu' piccolo. */
export const radius = (n: number, off: number): number => 1 - off * GAP[n];

/** Punto del diagramma per un punto qualunque di una faccia; a e b sono gli scostamenti lungo gli altri due assi. */
export function facePoint(n: number, axis: Axis, sign: number, off: readonly number[]): Pt {
  const u = ((axis + 1) % 3) as Axis, v = ((axis + 2) % 3) as Axis;
  const A = CENTERS[u], B = CENTERS[v], ra = radius(n, off[u]), rb = radius(n, off[v]);
  const dx = B[0] - A[0], dy = B[1] - A[1], along = (ra * ra - rb * rb + 1) / 2;
  const h = Math.sqrt(Math.max(0, ra * ra - along * along));
  const px = A[0] + along * dx, py = A[1] + along * dy, C = CENTERS[axis];
  const p1: Pt = [px - h * dy, py + h * dx], p2: Pt = [px + h * dy, py - h * dx];
  const d = (p: Pt) => Math.hypot(p[0] - C[0], p[1] - C[1]);
  return (d(p1) < d(p2)) === sign > 0 ? p1 : p2;
}

export interface Ring { center: Pt; r: number; /** angoli crescenti o decrescenti senza salti, uno per casella dell'anello, piu' la chiusura */ angles: number[]; dir: 1 | -1 }
export interface Diagram { n: number; points: Pt[]; rings: Ring[][]; dot: number; bounds: { x: number; y: number; w: number; h: number } }

const TAU = Math.PI * 2;
const cache = new Map<number, Diagram>();

export function diagram(n: number): Diagram {
  const hit = cache.get(n);
  if (hit) return hit;
  const g = geometry(n);
  const points = g.stickers.map((s) => facePoint(n, s.axis, s.sign, s.cell.map((v) => offset(n, v))));
  const rings = g.ring.map((layers, axis) => layers.map((ids, layer) => {
    const center = CENTERS[axis], raw = ids.map((i) => Math.atan2(points[i][1] - center[1], points[i][0] - center[0]));
    // il verso si ricava dalla strada piu' corta fra caselle vicine
    const near = (a: number) => a - TAU * Math.round(a / TAU);
    const dir = (raw.reduce((s, a, k) => s + near(raw[(k + 1) % raw.length] - a), 0) > 0 ? 1 : -1) as 1 | -1;
    const angles = [raw[0]];
    for (let k = 1; k <= raw.length; k++) {
      let step = (raw[k % raw.length] - raw[k - 1]) * dir;
      step = ((step % TAU) + TAU) % TAU;
      angles.push(angles[k - 1] + dir * step);
    }
    return { center, r: radius(n, offset(n, layer)), angles, dir };
  }));
  let min = Infinity;
  for (let i = 0; i < points.length; i++) for (let j = 0; j < i; j++) min = Math.min(min, Math.hypot(points[i][0] - points[j][0], points[i][1] - points[j][1]));
  const R = radius(n, offset(n, 0)), x = -0.5 - R, w = 1 + 2 * R, y = CENTERS[1][1] - R, h = CENTERS[0][1] + R - y;
  const d = { n, points, rings, dot: Math.min(0.095, min * 0.46), bounds: { x, y, w, h } };
  cache.set(n, d);
  return d;
}

/** Angolo sul cerchio per una posizione k (anche frazionaria) lungo l'anello. */
export function ringAngle(r: Ring, k: number): number {
  const len = r.angles.length - 1, turns = Math.floor(k / len), q = k - turns * len, i = Math.floor(q);
  return r.angles[i] + (r.angles[i + 1] - r.angles[i]) * (q - i) + turns * TAU * r.dir;
}
/** Inversa di ringAngle: posizione lungo l'anello (0..4N) di un angolo qualunque. */
export function ringPosition(r: Ring, angle: number): number {
  const t = ((((angle - r.angles[0]) * r.dir) % TAU) + TAU) % TAU;
  for (let i = 0; i < r.angles.length - 1; i++) {
    const a = (r.angles[i] - r.angles[0]) * r.dir, b = (r.angles[i + 1] - r.angles[0]) * r.dir;
    if (t <= b) return i + (b > a ? (t - a) / (b - a) : 0);
  }
  return 0;
}

/** Posizione di una casella mentre lo strato ruota di `quarters` quarti di giro (valore frazionario). */
export function movingPoint(n: number, i: number, axis: Axis, layer: number, quarters: number): Pt {
  const g = geometry(n), d = diagram(n), s = g.stickers[i];
  if (s.cell[axis] !== layer || !quarters) return d.points[i];
  if (s.axis !== axis) {
    const r = d.rings[axis][layer], a = ringAngle(r, g.ring[axis][layer].indexOf(i) + quarters * n);
    return [r.center[0] + r.r * Math.cos(a), r.center[1] + r.r * Math.sin(a)];
  }
  // adesivi della faccia che gira su se stessa: rotazione vera sulla faccia, poi proiezione sul diagramma
  const off = s.cell.map((v) => offset(n, v)), u = (axis + 1) % 3, v = (axis + 2) % 3, t = quarters * Math.PI / 2;
  const a = off[u], b = off[v];
  off[u] = a * Math.cos(t) - b * Math.sin(t); off[v] = a * Math.sin(t) + b * Math.cos(t);
  return facePoint(n, axis, s.sign, off);
}
