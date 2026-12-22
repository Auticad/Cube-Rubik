/**
 * Risolutore di 4x4 e 5x5 con il metodo di riduzione.
 *  1. Centri: si raccolgono i colori sulle facce giuste, in tre passaggi guidati da tabelle di distanza.
 *  2. Spigoli: si uniscono i pezzi di spigolo con manovre che lasciano intatti i centri.
 *  3. Finale: il cubo si comporta come un 3x3 e lo chiude il risolutore a due fasi.
 * Le parita' si evitano invece di correggerle: la prima fissando in partenza se i quarti di giro interni devono essere
 * pari o dispari, la seconda (solo 4x4) scegliendo un abbinamento degli spigoli compatibile con gli angoli.
 */
import { applyMove, geometry, type Axis, type Move } from './cube';
import { simplify } from './moves';
import { solveColors, toCubie } from './solver3';

/** Tappe della soluzione: i centri si fanno in tre passaggi. */
export const PHASES = ['Centri 1 di 3', 'Centri 2 di 3', 'Centri 3 di 3', 'Spigoli', 'Finale'] as const;
export const PAIRING = 3, LAST = 4;

type Colors = Uint8Array;
interface Kind { bytes: Int32Array[]; at: number[] }
interface Kit {
  n: number; moves: Move[]; inner: boolean[]; quarter: boolean[];
  kinds: Kind[]; d1: Int8Array[]; d2: Int8Array[]; d3: Int8Array[]; s2: number[]; s3: number[];
  es: number[]; probe: number[][]; perm: Uint8Array[]; short: Macro[]; long: Macro[]; outer: number[];
}
interface Macro { ids: number[]; src: Uint8Array }

// Ordine delle facce per coppie opposte: U D, F B, R L
const FACE_ORDER = [0, 3, 2, 5, 1, 4];

// ---- indici compatti per insiemi di posizioni ---------------------------------------------------------------------
const POP = Uint8Array.from({ length: 4096 }, (_, v) => { let c = 0; for (let q = v; q; q &= q - 1) c++; return c; });
const LO = new Int32Array(4096), HI = new Int32Array(4096).fill(-1), R8 = new Int16Array(256).fill(-1);
let SIZE24 = 0;
{
  const seen = Array(13).fill(0) as number[];
  for (let v = 0; v < 4096; v++) LO[v] = seen[POP[v]]++;
  for (let v = 0; v < 4096; v++) if (POP[v] <= 8) { HI[v] = SIZE24; SIZE24 += seen[8 - POP[v]]; }
  let k = 0; for (let v = 0; v < 256; v++) if (POP[v] === 4) R8[v] = k++;
}
const rank24 = (m: number) => HI[m >>> 12] + LO[m & 4095];
const index2 = (m: number, parity: number) => (m >>> 8) | (parity << 16);
const index3 = (m: number) => R8[m & 255] * 4900 + R8[(m >>> 8) & 255] * 70 + R8[m >>> 16];
const GOAL1 = 0x0000ff, GOAL2 = 0x00ff00, GOAL3 = 0x0f0f0f;
const send = (b: Int32Array, m: number) => b[m & 255] | b[256 + ((m >>> 8) & 255)] | b[512 + (m >>> 16)];

function flood(size: number, start: number, parity: boolean, kind: Kind, moves: number[], quarterInner: boolean[], index: (m: number, p: number) => number): Int8Array {
  const d = new Int8Array(size).fill(-1);
  let front = [start]; d[index(start, 0)] = 0;
  for (let depth = 1; front.length; depth++) {
    const next: number[] = [];
    for (const v of front) {
      const m = v % 16777216, p = v >= 16777216 ? 1 : 0;
      for (const k of moves) {
        const q = send(kind.bytes[k], m), r = parity && quarterInner[k] ? 1 - p : p, i = index(q, r);
        if (d[i] < 0) { d[i] = depth; next.push(q + r * 16777216); }
      }
    }
    front = next;
  }
  return d;
}

const kits = new Map<number, Kit>();
export function prepareBig(n: number): Kit {
  const hit = kits.get(n);
  if (hit) return hit;
  const g = geometry(n), moves: Move[] = [], id = Uint8Array.from(g.stickers, (_, i) => i);
  for (const layer of [n - 1, 0, n - 2, 1]) for (const axis of [1, 2, 0] as Axis[]) for (const turns of [1, 2, 3]) moves.push({ axis, layer, turns });
  const src = moves.map((m) => applyMove(n, id, m)), inner = moves.map((m) => m.layer > 0 && m.layer < n - 1), quarter = moves.map((m) => m.turns !== 2);

  // centri: per il 4x4 un solo tipo, per il 5x5 quelli d'angolo e quelli a croce
  const pick = (f: number, want: (r: number, c: number) => boolean) => { const out: number[] = []; for (let r = 1; r < n - 1; r++) for (let c = 1; c < n - 1; c++) if (want(r, c)) out.push(f * n * n + r * n + c); return out; };
  const tests: ((r: number, c: number) => boolean)[] = n === 4 ? [() => true] : [(r, c) => r !== 2 && c !== 2, (r, c) => (r === 2) !== (c === 2)];
  const kinds = tests.map((want): Kind => {
    const at = FACE_ORDER.flatMap((f) => pick(f, want)), where = new Map(at.map((s, i) => [s, i]));
    const bytes = src.map((p) => {
      const to = Array(24).fill(0) as number[]; at.forEach((s, i) => { to[where.get(p[s]) as number] = i; });
      const b = new Int32Array(768);
      for (let part = 0; part < 3; part++) for (let v = 0; v < 256; v++) for (let q = 0; q < 8; q++) if ((v >> q) & 1) b[part * 256 + v] |= 1 << to[part * 8 + q];
      return b;
    });
    return { at, bytes };
  });
  const every = moves.map((_, i) => i), s2 = every.filter((i) => !inner[i] || moves[i].axis === 1 || moves[i].turns === 2), s3 = every.filter((i) => !inner[i] || moves[i].turns === 2);
  const flips = moves.map((_, i) => inner[i] && quarter[i]);
  const d1 = kinds.map((k) => flood(SIZE24, GOAL1, false, k, every, flips, rank24));
  const d2 = kinds.map((k) => flood(131072, GOAL2, true, k, s2, flips, index2));
  const d3 = kinds.map((k) => flood(343000, GOAL3, false, k, s3, flips, index3));

  // spigoli: adesivi di bordo esclusi gli angoli
  const es: number[] = [], partner = new Map<number, number>(), byCell = new Map<string, number[]>();
  g.stickers.forEach((s, i) => { if (s.cell.filter((v) => v === 0 || v === n - 1).length === 2) { es.push(i); const k = s.cell.join(); byCell.set(k, [...(byCell.get(k) ?? []), i]); } });
  byCell.forEach(([a, b]) => { partner.set(a, b); partner.set(b, a); });
  const small = new Map(es.map((s, i) => [s, i])), slots = new Map<string, number[]>();
  es.forEach((i) => { const s = g.stickers[i], f = g.stickers[partner.get(i) as number].face; if (s.face < f) { const k = `${s.face}-${f}`; slots.set(k, [...(slots.get(k) ?? []), i]); } });
  const free = (i: number) => g.stickers[i].cell.find((v) => v > 0 && v < n - 1) as number;
  // per ogni spigolo: gli adesivi di una faccia, con quello centrale (5x5) in testa
  const probe = [...slots.values()].map((v) => v.sort((a, b) => free(a) - free(b)).map((i) => small.get(i) as number)).map((v) => (n === 5 ? [v[1], v[0], v[2]] : v));
  const perm = src.map((p) => Uint8Array.from(es, (s) => small.get(p[s]) as number));

  const at = (axis: number, layer: number, turns: number) => moves.findIndex((m) => m.axis === axis && m.layer === layer && m.turns === ((turns % 4) + 4) % 4);
  const macro = (ids: number[]): Macro => { let v = Uint8Array.from(es, (_, i) => i); for (const k of ids) v = Uint8Array.from(perm[k], (q) => v[q]); return { ids, src: v }; };
  const short: Macro[] = [], long: Macro[] = [], ends = [0, n - 1];
  for (let axis = 0; axis < 3; axis++) {
    const sides = [0, 1, 2].filter((a) => a !== axis).flatMap((a) => ends.map((l) => [a, l]));
    for (const layer of [1, n - 2]) for (const s of [1, 2, 3]) {
      const open = at(axis, layer, s), close = at(axis, layer, -s);
      for (const [xa, xl] of sides) for (const yl of ends) for (const y of [1, 2, 3]) {
        for (const x of [1, 2, 3]) short.push(macro([open, at(xa, xl, x), at(axis, yl, y), at(xa, xl, -x), close]));
        for (const [za, zl] of sides) if (za !== xa) for (const x of [1, 3]) for (const z of [1, 3])
          long.push(macro([open, at(xa, xl, x), at(axis, yl, y), at(xa, xl, -x), at(za, zl, z), at(xa, xl, -x), at(za, zl, -z), at(xa, xl, x), close]));
      }
    }
  }
  const kit: Kit = { n, moves, inner, quarter, kinds, d1, d2, d3, s2, s3, es, probe, perm, short, long, outer: every.filter((i) => !inner[i]) };
  kits.set(n, kit);
  return kit;
}

// ---- centri ------------------------------------------------------------------------------------------------------------
/** Ricerca a fascio: a ogni passo si tengono le posizioni piu' vicine all'arrivo secondo le tabelle. */
function descend(kit: Kit, start: number[], parity: number, moves: number[], dist: (k: number, m: number, p: number) => number, width: number): number[] | null {
  const two = start.length === 2, flips = kit.moves.map((_, i) => (kit.inner[i] && kit.quarter[i] ? 1 : 0));
  interface Node { a: number; b: number; p: number; up: Node | null; move: number }
  const score = (a: number, b: number, p: number) => dist(0, a, p) + (two ? dist(1, b, p) : 0);
  let beam: Node[] = [{ a: start[0], b: two ? start[1] : 0, p: parity, up: null, move: -1 }];
  if (score(beam[0].a, beam[0].b, parity) === 0) return [];
  const seen = new Set<number>();
  for (let depth = 0; depth < 30 && beam.length; depth++) {
    const heap: Node[][] = [];
    for (const v of beam) for (const m of moves) {
      if (v.move >= 0 && kit.moves[m].axis === kit.moves[v.move].axis && kit.moves[m].layer === kit.moves[v.move].layer) continue;
      const a = send(kit.kinds[0].bytes[m], v.a), b = two ? send(kit.kinds[1].bytes[m], v.b) : 0, p = v.p ^ flips[m], h = score(a, b, p);
      const key = a + b * 16777216 + p * 281474976710656;
      if (seen.has(key)) continue;
      seen.add(key);
      const node = { a, b, p, up: v, move: m };
      if (h === 0) { const out: number[] = []; for (let q: Node | null = node; q && q.move >= 0; q = q.up) out.unshift(q.move); return out; }
      (heap[h] ??= []).push(node);
    }
    beam = [];
    for (const row of heap) if (row) for (const v of row) { if (beam.length >= width) break; beam.push(v); }
  }
  return null;
}

/** Parita' della disposizione dei 24 pezzi laterali di spigolo rispetto a una con gli spigoli uniti. */
function wingParity(n: number, colors: Colors): number {
  const w = wings(n), home = new Map(w.map(([a, b], i) => [Math.floor(a / (n * n)) * 6 + Math.floor(b / (n * n)), i]));
  const p = w.map(([a, b]) => home.get(colors[a] * 6 + colors[b]) as number), seen = new Set<number>();
  let odd = 0;
  for (let i = 0; i < 24; i++) { let k = i, len = 0; while (!seen.has(k)) { seen.add(k); k = p[k]; len++; } if (len && len % 2 === 0) odd ^= 1; }
  return odd;
}
const wingCache = new Map<number, [number, number][]>();
/**
 * I pezzi laterali di spigolo, ognuno con i due adesivi in un ordine che ogni rotazione conserva
 * (la terna normale-normale-spostamento e' sempre destrorsa): la coppia ordinata di colori identifica il pezzo.
 */
export function wings(n: number): [number, number][] {
  const hit = wingCache.get(n);
  if (hit) return hit;
  const g = geometry(n), cells = new Map<string, number[]>(), out: [number, number][] = [];
  g.stickers.forEach((s, i) => { const free = s.cell.filter((v) => v > 0 && v < n - 1); if (free.length === 1 && free[0] !== (n - 1) / 2) { const k = s.cell.join(); cells.set(k, [...(cells.get(k) ?? []), i]); } });
  cells.forEach(([a, b]) => {
    const s = g.stickers[a], t = g.stickers[b], along = [0, 1, 2].find((x) => x !== s.axis && x !== t.axis) as number;
    const cross = ((t.axis - s.axis + 3) % 3 === 1 ? 1 : -1) * s.sign * t.sign, side = s.cell[along] > (n - 1) / 2 ? 1 : -1;
    out.push(cross * side > 0 ? [a, b] : [b, a]);
  });
  wingCache.set(n, out);
  return out;
}

const run = (n: number, c: Colors, ms: readonly Move[]): Colors => ms.reduce((a, m) => applyMove(n, a, m), c);
const mask = (kit: Kit, c: Colors, want: (color: number) => boolean) => kit.kinds.map((k) => k.at.reduce((m, s, i) => (want(c[s]) ? m | (1 << i) : m), 0));

function solveCenters(kit: Kit, start: Colors, width: number): Move[] | null {
  const { n } = kit, out: Move[] = [];
  let c = start, parity = wingParity(n, c);
  let pass = 0;
  const go = (ids: number[] | null) => { if (!ids) return false; const phase = pass++, ms = ids.map((i) => ({ ...kit.moves[i], phase })); ids.forEach((i) => { if (kit.inner[i] && kit.quarter[i]) parity ^= 1; }); c = run(n, c, ms); out.push(...ms); return true; };
  const all = kit.moves.map((_, i) => i);
  return go(descend(kit, mask(kit, c, (v) => v === 0 || v === 3), 0, all, (k, m) => kit.d1[k][rank24(m)], width))
    && go(descend(kit, mask(kit, c, (v) => v === 2 || v === 5), parity, kit.s2, (k, m, p) => kit.d2[k][index2(m, p)], width))
    && go(descend(kit, mask(kit, c, (v) => v < 3), 0, kit.s3, (k, m) => kit.d3[k][index3(m)], width)) ? out : null;
}

// ---- spigoli -----------------------------------------------------------------------------------------------------------
/** Il cubo ridotto letto come un 3x3: angoli, un pezzo per spigolo, centro. */
export function asThree(n: number, c: ArrayLike<number>, edge = 1): number[] {
  const at = [0, edge, n - 1];
  return Array.from({ length: 54 }, (_, i) => (i % 9 === 4 ? Math.floor(i / 9) : c[Math.floor(i / 9) * n * n + at[Math.floor((i % 9) / 3)] * n + at[i % 3]]));
}

interface Pairing { code: Uint8Array; ids: number[]; left: number }
const PLL_PARITY: [number, number, number][] = [[0, 1, 2], [1, 0, 2], [0, 1, 2], [1, 0, 2], [1, 1, 2], [0, 1, 2], [1, 1, 2]]; // 2R2 U2 2R2 U2 2U2 2R2 2U2: asse, profondita', giri

function pairEdges(kit: Kit, start: Colors, width: number): Move[][] {
  const { n, probe, es } = kit, colors = start, where = new Map(es.map((s, i) => [s, i])), g = geometry(n);
  const code = new Uint8Array(es.length), cell = new Map<string, number[]>();
  es.forEach((s) => { const k = g.stickers[s].cell.join(); cell.set(k, [...(cell.get(k) ?? []), s]); });
  cell.forEach(([a, b]) => { code[where.get(a) as number] = colors[a] * 6 + colors[b]; code[where.get(b) as number] = colors[b] * 6 + colors[a]; });
  const flat = probe.flat(), step = n === 5 ? 3 : 2, need = n === 5 ? 24 : 12;
  const leftOf = (c: Uint8Array, src: Uint8Array | null) => {
    let ok = 0;
    for (let i = 0; i < flat.length; i += step) {
      const a = c[src ? src[flat[i]] : flat[i]];
      if (a === c[src ? src[flat[i + 1]] : flat[i + 1]]) ok++;
      if (step === 3 && a === c[src ? src[flat[i + 2]] : flat[i + 2]]) ok++;
    }
    return need - ok;
  };
  const list = (ids: number[]) => simplify(ids.map((i) => kit.moves[i]));
  let beam: Pairing[] = [{ code, ids: [], left: leftOf(code, null) }];
  const done: Move[][] = [];
  const worth = n === 5 ? 2.6 : 3; // mosse stimate per ogni abbinamento mancante
  for (let depth = 0; depth < 40 && beam.length; depth++) {
    for (const b of beam) if (b.left === 0) done.push(list(b.ids));
    if (done.length) break;
    const pool: { from: Uint8Array; base: Pairing; setup: number; m: Macro; left: number; f: number }[] = [];
    let cut = Infinity;
    for (const b of beam) {
      const last = b.ids[b.ids.length - 1];
      for (const s of [-1, ...kit.outer]) {
        const c = s < 0 ? b.code : Uint8Array.from(kit.perm[s], (q) => b.code[q]);
        for (const m of b.left <= (n === 5 ? 6 : 4) ? [...kit.short, ...kit.long] : kit.short) {
          const left = leftOf(c, m.src);
          if (left >= b.left) continue;
          const joined = s < 0 && last !== undefined && kit.moves[last].axis === kit.moves[m.ids[0]].axis && kit.moves[last].layer === kit.moves[m.ids[0]].layer;
          const f = b.ids.length + (s < 0 ? 0 : 1) + m.ids.length - (joined ? 2 : 0) + left * worth;
          if (f > cut) continue;
          pool.push({ from: c, base: b, setup: s, m, left, f });
        }
        if (pool.length > width * 60) { pool.sort((x, y) => x.f - y.f); pool.length = width * 12; cut = pool[pool.length - 1].f; }
      }
    }
    pool.sort((x, y) => x.f - y.f);
    const next: Pairing[] = [], seen = new Set<string>();
    for (const p of pool) {
      const c = Uint8Array.from(p.m.src, (q) => p.from[q]), k = c.join();
      if (seen.has(k)) continue;
      seen.add(k); next.push({ code: c, ids: [...p.base.ids, ...(p.setup < 0 ? [] : [p.setup]), ...p.m.ids], left: p.left });
      if (next.length >= width) break;
    }
    beam = next;
  }
  return done.sort((a, b) => a.length - b.length);
}

// ---- insieme ------------------------------------------------------------------------------------------------------------
/** Le 24 rotazioni del cubo intero, come sequenze di quarti di giro attorno agli assi. */
const ROTATIONS: Axis[][] = [[], [1], [1, 1], [1, 1, 1]].flatMap((y) => [[], [0], [0, 0], [0, 0, 0], [2], [2, 2, 2]].map((x) => [...x, ...y] as Axis[]));
const turnAll = (n: number, c: Colors, axes: Axis[]) => axes.reduce((a, axis) => run(n, a, Array.from({ length: n }, (_, layer) => ({ axis, layer, turns: 1 }))), c);
/** Riporta una mossa trovata sul cubo ruotato a quella equivalente sul cubo com'era. */
function unturn(n: number, m: Move, axes: Axis[]): Move {
  let v = [0, 0, 0]; v[m.axis] = 1;
  for (const a of [...axes].reverse()) { const [x, y, z] = v; v = a === 0 ? [x, z, -y] : a === 1 ? [-z, y, x] : [y, -x, z]; } // un quarto negativo
  const axis = v.findIndex((q) => q !== 0) as Axis;
  return v[axis] > 0 ? { ...m, axis } : { ...m, axis, layer: n - 1 - m.layer, turns: 4 - m.turns };
}

const uniform = (n: number, c: Colors) => { for (let i = 0; i < c.length; i++) if (c[i] !== c[i - (i % (n * n))]) return false; return true; };
/** Se il cubo e' a una o due mosse dalla soluzione non ha senso smontarlo: si cerca direttamente. */
function nearby(n: number, c: Colors): Move[] | null {
  if (uniform(n, c)) return [];
  const all = [0, 1, 2].flatMap((axis) => Array.from({ length: 3 * n }, (_, k): Move => ({ axis: axis as Axis, layer: Math.floor(k / 3), turns: 1 + (k % 3), phase: LAST })));
  const one = all.map((m) => applyMove(n, c, m));
  for (let i = 0; i < all.length; i++) if (uniform(n, one[i])) return [all[i]];
  for (let i = 0; i < all.length; i++) for (const m of all) if (uniform(n, applyMove(n, one[i], m))) return simplify([all[i], m]);
  return null;
}

export function solveBig(n: number, input: ArrayLike<number>, budgetMs = 2500): Move[] | null {
  const base = Uint8Array.from(input), near = nearby(n, base);
  if (near) return near;
  const kit = prepareBig(n), end = Date.now() + budgetMs;
  const starts = ROTATIONS.map((axes) => {
    let c = turnAll(n, base, axes);
    if (n % 2) { const place = Array(6).fill(0) as number[], mid = (n * n - 1) / 2; for (let f = 0; f < 6; f++) place[c[f * n * n + mid]] = f; c = c.map((v) => place[v]); }
    return { axes, c, h: mask(kit, c, (v) => v === 0 || v === 3).reduce((s, m, k) => s + kit.d1[k][rank24(m)], 0) };
  }).sort((a, b) => a.h - b.h);
  let best: Move[] | null = null;
  for (const { axes, c } of starts) {
    if (best && Date.now() > end) break;
    // fascio stretto prima, piu' largo solo se non arriva in fondo
    const centers: Move[] | null = n === 4 ? solveCenters(kit, c, 1) : solveCenters(kit, c, 1200) ?? (best ? null : solveCenters(kit, c, 4000) ?? solveCenters(kit, c, 15000));
    if (!centers) continue;
    const c1 = run(n, c, centers);
    let options: Move[][] = [];
    for (const width of n === 4 ? [12, 40] : [6, 18, 50]) { options = pairEdges(kit, c1, width); if (options.length || best) break; }
    let tried = 0;
    for (const edges of options) {
      if (tried++ >= 3) break;
      let c2 = run(n, c1, edges), e = edges;
      if (!toCubie(asThree(n, c2))) { // seconda parita' del 4x4: due spigoli scambiati
        const fix = PLL_PARITY.map(([axis, depth, turns]) => ({ axis: axis as Axis, layer: n - 1 - depth, turns }));
        e = [...edges, ...fix]; c2 = run(n, c2, fix);
      }
      const last = solveColors(asThree(n, c2), 160);
      if (!last) continue;
      const tag = (ms: readonly Move[], phase: number) => ms.map((m) => ({ ...m, phase }));
      const total: Move[] = simplify([...centers, ...tag(e, PAIRING), ...tag(last.map((m) => ({ ...m, layer: m.layer ? n - 1 : 0 })), LAST)]).map((m) => unturn(n, m, axes));
      if (!best || total.length < best.length) best = total;
    }
  }
  return best;
}
