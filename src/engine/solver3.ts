/**
 * Risolutore del cubo 3x3 a due fasi (metodo di Kociemba).
 * Fase 1: si porta il cubo nel sottogruppo <U, D, R2, L2, F2, B2>. Fase 2: lo si risolve restandoci dentro.
 * Le tabelle si calcolano una volta sola (circa un secondo) e la ricerca migliora la soluzione finche' ha tempo.
 * La soluzione e' corta (di norma 19-22 mosse) ma non garantita come minima.
 */
import { applyMove, colorAt, solved, type Axis, type Move, type State } from './cube';

interface Cubie { cp: number[]; co: number[]; ep: number[]; eo: number[] }

// Caselle: faccia (U R F D L B) * 9 + posizione 0..8
export const CORNERS = [[8, 9, 20], [6, 18, 38], [0, 36, 47], [2, 45, 11], [29, 26, 15], [27, 44, 24], [33, 53, 42], [35, 17, 51]];
export const EDGES = [[5, 10], [7, 19], [3, 37], [1, 46], [32, 16], [28, 25], [30, 43], [34, 52], [23, 12], [21, 41], [50, 39], [48, 14]];
const face = (i: number) => Math.floor(i / 9);

/** Facce U R F D L B in senso orario, come mosse del motore. */
const FACE_MOVE: Move[] = [
  { axis: 1, layer: 2, turns: 3 }, { axis: 0, layer: 2, turns: 3 }, { axis: 2, layer: 2, turns: 3 },
  { axis: 1, layer: 0, turns: 1 }, { axis: 0, layer: 0, turns: 1 }, { axis: 2, layer: 0, turns: 1 }
];
export const toMove = (m: number): Move => {
  const f = FACE_MOVE[Math.floor(m / 3)];
  return { axis: f.axis as Axis, layer: f.layer, turns: (f.turns * ((m % 3) + 1)) % 4 };
};

/** Dai colori ai pezzi; restituisce null se la configurazione non e' raggiungibile. */
export function toCubie(colors: readonly number[]): Cubie | null {
  const cp: number[] = [], co: number[] = [], ep: number[] = [], eo: number[] = [];
  for (const pos of CORNERS) {
    const c = pos.map((i) => colors[i]), ori = c.findIndex((x) => x === 0 || x === 3);
    const k = CORNERS.findIndex((q) => q.every((i, j) => ori >= 0 && face(i) === c[(ori + j) % 3]));
    if (k < 0) return null;
    cp.push(k); co.push(ori);
  }
  for (const pos of EDGES) {
    const [a, b] = pos.map((i) => colors[i]);
    let k = EDGES.findIndex((q) => face(q[0]) === a && face(q[1]) === b), o = 0;
    if (k < 0) { k = EDGES.findIndex((q) => face(q[0]) === b && face(q[1]) === a); o = 1; }
    if (k < 0) return null;
    ep.push(k); eo.push(o);
  }
  const odd = (p: number[]) => p.reduce((s, x, i) => s + p.slice(i + 1).filter((y) => y < x).length, 0) % 2;
  const sum = (v: number[]) => v.reduce((a, b) => a + b, 0);
  if (new Set(cp).size !== 8 || new Set(ep).size !== 12 || sum(co) % 3 || sum(eo) % 2 || odd(cp) !== odd(ep)) return null;
  return { cp, co, ep, eo };
}

const mul = (a: Cubie, b: Cubie): Cubie => ({
  cp: b.cp.map((k) => a.cp[k]), co: b.cp.map((k, i) => (a.co[k] + b.co[i]) % 3),
  ep: b.ep.map((k) => a.ep[k]), eo: b.ep.map((k, i) => (a.eo[k] + b.eo[i]) % 2)
});

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];
function rank(p: ArrayLike<number>): number {
  let r = 0;
  for (let i = 0; i < p.length; i++) { let c = 0; for (let j = i + 1; j < p.length; j++) if (p[j] < p[i]) c++; r += c * FACT[p.length - 1 - i]; }
  return r;
}
function unrank(r: number, n: number): number[] {
  const pool = Array.from({ length: n }, (_, i) => i), out: number[] = [];
  for (let i = n - 1; i >= 0; i--) { out.push(pool.splice(Math.floor(r / FACT[i]), 1)[0]); r %= FACT[i]; }
  return out;
}
const twistOf = (co: ArrayLike<number>) => { let t = 0; for (let i = 0; i < 7; i++) t = t * 3 + co[i]; return t; };
const flipOf = (eo: ArrayLike<number>) => { let t = 0; for (let i = 0; i < 11; i++) t = t * 2 + eo[i]; return t; };
const digits = (t: number, base: number, n: number) => { const d = Array(n).fill(0); let s = 0; for (let i = n - 2; i >= 0; i--) { d[i] = t % base; s += d[i]; t = Math.floor(t / base); } d[n - 1] = (base - (s % base)) % base; return d as number[]; };

/** Mosse ammesse nella fase 2: U U2 U' R2 F2 D D2 D' L2 B2. */
const PH2 = [0, 1, 2, 4, 7, 9, 10, 11, 13, 16];

interface Tables {
  moves: Cubie[]; sliceIndex: Int16Array;
  twist: Uint16Array; flip: Uint16Array; slice: Uint16Array; corner: Uint16Array; edge: Uint16Array; mid: Uint8Array;
  pTwist: Int8Array; pFlip: Int8Array; pCorner: Int8Array; pEdge: Int8Array; slice0: number;
}
let T: Tables | null = null;

function bfs(size: number, start: number, moves: number, next: (i: number, m: number) => number): Int8Array {
  const d = new Int8Array(size).fill(-1);
  let front = [start]; d[start] = 0;
  for (let depth = 1; front.length; depth++) {
    const nf: number[] = [];
    for (const i of front) for (let m = 0; m < moves; m++) { const j = next(i, m); if (d[j] < 0) { d[j] = depth; nf.push(j); } }
    front = nf;
  }
  return d;
}

export function prepare(): Tables {
  if (T) return T;
  const id = solved(3), moves: Cubie[] = [];
  for (let m = 0; m < 18; m++) moves.push(toCubie(Array.from(applyMove(3, id, toMove(m)), face)) as Cubie);
  const table = <A extends Uint16Array | Uint8Array>(out: A, n: number, count: number, f: (i: number) => (m: number) => number): A => {
    for (let i = 0; i < n; i++) { const g = f(i); for (let m = 0; m < count; m++) out[i * count + m] = g(m); }
    return out;
  };
  const twist = table(new Uint16Array(2187 * 18), 2187, 18, (i) => { const co = digits(i, 3, 8); return (m) => twistOf(moves[m].cp.map((k, q) => (co[k] + moves[m].co[q]) % 3)); });
  const flip = table(new Uint16Array(2048 * 18), 2048, 18, (i) => { const eo = digits(i, 2, 12); return (m) => flipOf(moves[m].ep.map((k, q) => (eo[k] + moves[m].eo[q]) % 2)); });
  // posizione dei quattro spigoli dello strato centrale: maschera di 12 bit -> 0..494
  const sliceIndex = new Int16Array(4096).fill(-1), masks: number[] = [];
  for (let b = 0; b < 4096; b++) { let c = 0; for (let q = b; q; q &= q - 1) c++; if (c === 4) { sliceIndex[b] = masks.length; masks.push(b); } }
  const slice = table(new Uint16Array(495 * 18), 495, 18, (i) => (m) => { let b = 0; moves[m].ep.forEach((k, q) => { if (masks[i] >> k & 1) b |= 1 << q; }); return sliceIndex[b]; });
  const corner = table(new Uint16Array(40320 * 10), 40320, 10, (i) => { const p = unrank(i, 8); return (m) => rank(moves[PH2[m]].cp.map((k) => p[k])); });
  const edge = table(new Uint16Array(40320 * 10), 40320, 10, (i) => { const p = unrank(i, 8); return (m) => rank(moves[PH2[m]].ep.slice(0, 8).map((k) => p[k])); });
  const mid = table(new Uint8Array(24 * 10), 24, 10, (i) => { const p = unrank(i, 4); return (m) => rank(moves[PH2[m]].ep.slice(8).map((k) => p[k - 8])); });
  const slice0 = sliceIndex[0xf00];
  const pair = (a: Uint16Array, b: Uint16Array | Uint8Array, nb: number, k: number) => (i: number, m: number) => a[Math.floor(i / nb) * k + m] * nb + b[(i % nb) * k + m];
  const pTwist = bfs(2187 * 495, slice0, 18, pair(twist, slice, 495, 18));
  const pFlip = bfs(2048 * 495, slice0, 18, pair(flip, slice, 495, 18));
  const pCorner = bfs(40320 * 24, 0, 10, pair(corner, mid, 24, 10));
  const pEdge = bfs(40320 * 24, 0, 10, pair(edge, mid, 24, 10));
  T = { moves, sliceIndex, twist, flip, slice, corner, edge, mid, pTwist, pFlip, pCorner, pEdge, slice0 };
  return T;
}

/** Colori visti con i centri come riferimento: vale anche se il cubo e' stato girato con gli strati centrali. */
export function colorsByCenter(state: State): number[] {
  const place = Array(6).fill(0);
  for (let f = 0; f < 6; f++) place[colorAt(3, state, f * 9 + 4)] = f;
  return Array.from(state, (_, i) => place[colorAt(3, state, i)]);
}

export const solve3 = (state: State, budgetMs = 1200): Move[] | null => solveColors(colorsByCenter(state), budgetMs);

/** Risolve a partire dai 54 colori, espressi come faccia d'arrivo; null se la posizione e' impossibile. */
export function solveColors(colors: readonly number[], budgetMs: number): Move[] | null {
  const c0 = toCubie(colors);
  if (!c0) return null;
  const t = prepare(), end = Date.now() + budgetMs;
  let best: number[] | null = null, bound = 32, nodes = 0, stop = false;
  const path: number[] = [];
  const bad = (m: number, last: number) => { const f = Math.floor(m / 3); return f === last || f + 3 === last; };

  const phase2 = (c: number, e: number, s: number, left: number, last: number): boolean => {
    if (!c && !e && !s) return true;
    if (left <= 0 || Math.max(t.pCorner[c * 24 + s], t.pEdge[e * 24 + s]) > left) return false;
    for (let k = 0; k < 10; k++) {
      if (bad(PH2[k], last)) continue;
      path.push(PH2[k]);
      if (phase2(t.corner[c * 10 + k], t.edge[e * 10 + k], t.mid[s * 10 + k], left - 1, Math.floor(PH2[k] / 3))) return true;
      path.pop();
    }
    return false;
  };
  const phase1 = (tw: number, fl: number, sl: number, left: number, last: number): void => {
    if (stop) return;
    if ((++nodes & 1023) === 0 && best && Date.now() > end) { stop = true; return; }
    if (left === 0) {
      if (tw || fl || sl !== t.slice0) return;
      let c = c0; for (const m of path) c = mul(c, t.moves[m]);
      const cr = rank(c.cp), er = rank(c.ep.slice(0, 8)), sr = rank(c.ep.slice(8).map((x) => x - 8)), depth = path.length;
      for (let d = Math.max(t.pCorner[cr * 24 + sr], t.pEdge[er * 24 + sr]); d <= Math.min(best ? 10 : 18, bound - 1 - depth); d++) {
        if (phase2(cr, er, sr, d, last)) { best = [...path]; bound = best.length; path.length = depth; return; }
      }
      return;
    }
    if (Math.max(t.pTwist[tw * 495 + sl], t.pFlip[fl * 495 + sl]) > left) return;
    for (let m = 0; m < 18; m++) {
      if (bad(m, last)) continue;
      path.push(m);
      phase1(t.twist[tw * 18 + m], t.flip[fl * 18 + m], t.slice[sl * 18 + m], left - 1, Math.floor(m / 3));
      path.pop();
      if (stop) return;
    }
  };
  let mask = 0; c0.ep.forEach((k, i) => { if (k >= 8) mask |= 1 << i; });
  for (let d = 0; d < bound && !stop; d++) phase1(twistOf(c0.co), flipOf(c0.eo), t.sliceIndex[mask], d, -1);
  return best ? (best as number[]).map(toMove) : null;
}
