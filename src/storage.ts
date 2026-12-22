/** Partite in corso, record e preferenze nel browser. Se la memoria non e' disponibile si gioca lo stesso. */
import { isCenter } from './engine/paint';
import { SIZES, geometry, isValidState, type Axis, type Move, type Size } from './engine/cube';

export interface Slot { state: number[]; trail: Move[]; moves: number; ms: number; playing: boolean; assisted: boolean }
export interface Best { ms: number; moves: number }
export interface Saved { size: Size; muted: boolean; timer: boolean; slots: Partial<Record<Size, Slot>>; best: Partial<Record<Size, Best>>; /** lezioni completate, come «4:centri» */ learned: string[]; /** bozze dei cubi reali inseriti */ paints: Partial<Record<Size, number[]>> }

const KEY = 'cube-rubik-v1';
const defaults = (): Saved => ({ size: 3, muted: false, timer: true, slots: {}, best: {}, learned: [], paints: {} });
const validPaint = (n: Size, p: unknown): p is number[] => Array.isArray(p) && p.length === 6 * n * n && p.every((c, i) => Number.isInteger(c) && c >= -1 && c < 6 && (!isCenter(n, i) || c === Math.floor(i / (n * n))));
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0;

function readSlot(n: Size, v: Slot | undefined): Slot | null {
  if (!v || !Array.isArray(v.state) || !isValidState(n, v.state) || !Array.isArray(v.trail) || !num(v.moves) || !num(v.ms)) return null;
  const ok = v.trail.every((m) => [0, 1, 2].includes(m.axis) && Number.isInteger(m.layer) && m.layer >= 0 && m.layer < n && [1, 2, 3].includes(m.turns));
  if (!ok || v.state.length !== geometry(n).stickers.length) return null;
  return { state: v.state, trail: v.trail.map((m) => ({ axis: m.axis as Axis, layer: m.layer, turns: m.turns })), moves: v.moves, ms: v.ms, playing: v.playing === true, assisted: v.assisted === true };
}

export function load(): Saved {
  const d = defaults();
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Saved> | null;
    if (!v) return d;
    if (SIZES.includes(v.size as Size)) d.size = v.size as Size;
    d.muted = v.muted === true; d.timer = v.timer !== false; if (Array.isArray(v.learned)) d.learned = v.learned.filter((x) => typeof x === 'string' && /^[45]:[a-z0-9]+$/.test(x));
const old = (v as { paint?: number[] }).paint; // la versione 1.1 salvava solo il 3x3
    for (const n of SIZES) { const p = v.paints?.[n] ?? (n === 3 ? old : undefined); if (validPaint(n, p)) d.paints[n] = p; }
    for (const n of SIZES) {
      const s = readSlot(n, v.slots?.[n]), b = v.best?.[n];
      if (s) d.slots[n] = s;
      if (b && num(b.ms) && num(b.moves)) d.best[n] = { ms: b.ms, moves: b.moves };
    }
  } catch { /* memoria assente o illeggibile: si parte da zero */ }
  return d;
}
export function save(v: Saved): void {
  try { localStorage.setItem(KEY, JSON.stringify(v)); } catch { /* memoria non disponibile */ }
}
