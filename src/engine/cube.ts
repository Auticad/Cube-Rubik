/**
 * Motore del cubo N x N x N (N = 3, 4, 5). Codice puro: nessun DOM, nessuna grafica.
 *
 * Assi: x verso destra, y verso l'alto, z verso chi guarda.
 * Uno strato e' indicato dall'asse e da un indice 0..N-1 (N-1 = lato positivo: R, U, F).
 * Lo stato e' un vettore di 6*N*N caselle: state[posizione] = adesivo di partenza che ora si trova li'.
 */
export type Axis = 0 | 1 | 2;
export interface Move { axis: Axis; layer: number; /** quarti di giro antiorari visti dal lato positivo dell'asse: 1, 2 o 3 */ turns: number; /** tappa della soluzione a cui appartiene (vedi PHASES) */ phase?: number }
export type State = Uint8Array;
export interface Sticker { face: number; axis: Axis; sign: 1 | -1; cell: [number, number, number] }

export const SIZES = [3, 4, 5] as const;
export type Size = (typeof SIZES)[number];

/** Facce nell'ordine U R F D L B, con asse e verso della normale. */
export const FACES = ['U', 'R', 'F', 'D', 'L', 'B'] as const;
const NORMAL: [Axis, 1 | -1][] = [[1, 1], [0, 1], [2, 1], [1, -1], [0, -1], [2, -1]];

export const faceOf = (axis: Axis, sign: number): number => NORMAL.findIndex(([a, s]) => a === axis && s === sign);

function cellOf(n: number, f: number, r: number, c: number): [number, number, number] {
  const m = n - 1;
  switch (f) {
    case 0: return [c, m, r];
    case 1: return [m, m - r, m - c];
    case 2: return [c, m - r, m];
    case 3: return [c, 0, m - r];
    case 4: return [0, m - r, c];
    default: return [m - c, m - r, 0];
  }
}

export interface Geometry {
  n: number;
  stickers: Sticker[];
  /** indice della casella a partire da faccia e cella */
  index(face: number, cell: readonly number[]): number;
  /** quarter[asse][strato][casella] = casella di arrivo dopo un quarto di giro positivo */
  quarter: Uint8Array[][];
  /** ring[asse][strato] = le 4N caselle dell'anello, nell'ordine del giro positivo */
  ring: number[][][];
}

const cache = new Map<number, Geometry>();

/** Ruota di un quarto positivo un vettore centrato nell'origine. */
export function rot90(axis: Axis, [x, y, z]: readonly number[]): [number, number, number] {
  return axis === 0 ? [x, -z, y] : axis === 1 ? [z, y, -x] : [-y, x, z];
}

export function geometry(n: number): Geometry {
  const hit = cache.get(n);
  if (hit) return hit;
  const stickers: Sticker[] = [], lookup = new Map<string, number>();
  const key = (f: number, c: readonly number[]) => `${f}:${c[0]},${c[1]},${c[2]}`;
  for (let f = 0; f < 6; f++) for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const cell = cellOf(n, f, r, c), [axis, sign] = NORMAL[f];
    lookup.set(key(f, cell), stickers.length);
    stickers.push({ face: f, axis, sign, cell });
  }
  const index = (f: number, c: readonly number[]) => lookup.get(key(f, c)) as number;
  const quarter: Uint8Array[][] = [], ring: number[][][] = [];
  for (const axis of [0, 1, 2] as Axis[]) {
    quarter.push([]); ring.push([]);
    for (let layer = 0; layer < n; layer++) {
      const p = Uint8Array.from(stickers, (_, i) => i), around: [number, number][] = [];
      stickers.forEach((s, i) => {
        if (s.cell[axis] !== layer) return;
        const q = rot90(axis, s.cell.map((v) => 2 * v - (n - 1)));
        const nv = [0, 0, 0]; nv[s.axis] = s.sign;
        const m = rot90(axis, nv), a = m.findIndex((v) => v !== 0) as Axis;
        p[i] = index(faceOf(a, m[a]), q.map((v) => (v + n - 1) / 2));
        if (s.axis !== axis) {
          const pt = s.cell.map((v, k) => (k === s.axis ? s.sign * n : 2 * v - (n - 1)));
          const [u, v] = [[1, 2], [2, 0], [0, 1]][axis];
          around.push([Math.atan2(pt[v], pt[u]), i]);
        }
      });
      quarter[axis].push(p);
      ring[axis].push(around.sort((a, b) => a[0] - b[0]).map((e) => e[1]));
    }
  }
  const g = { n, stickers, index, quarter, ring };
  cache.set(n, g);
  return g;
}

export const solved = (n: number): State => Uint8Array.from({ length: 6 * n * n }, (_, i) => i);

export function applyMove(n: number, state: State, m: Move): State {
  const p = geometry(n).quarter[m.axis][m.layer];
  let s = state;
  for (let k = 0; k < ((m.turns % 4) + 4) % 4; k++) {
    const t = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) t[p[i]] = s[i];
    s = t;
  }
  return s;
}
export const applyMoves = (n: number, s: State, ms: readonly Move[]): State => ms.reduce((a, m) => applyMove(n, a, m), s);

/** Colore (= faccia di partenza) dell'adesivo che si trova in una casella. */
export const colorAt = (n: number, state: State, i: number): number => Math.floor(state[i] / (n * n));

/** Risolto = ogni faccia di un solo colore, qualunque sia l'orientamento del cubo nello spazio. */
export function isSolved(n: number, state: State): boolean {
  for (let f = 0; f < 6; f++) {
    const c = colorAt(n, state, f * n * n);
    for (let k = 1; k < n * n; k++) if (colorAt(n, state, f * n * n + k) !== c) return false;
  }
  return true;
}

/** Controlla uno stato letto dalla memoria del browser. */
export const isValidState = (n: number, v: readonly number[]): boolean =>
  v.length === 6 * n * n && new Set(v).size === v.length && v.every((x) => Number.isInteger(x) && x >= 0 && x < v.length);
