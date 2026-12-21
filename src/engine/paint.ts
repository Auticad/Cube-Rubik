/**
 * Inserimento manuale di un cubo 3x3 reale: controllo dei colori e passaggio ai pezzi.
 * I centri sono fissi (blu sopra, bianco a destra, arancione davanti): bastano gli altri 48 adesivi.
 */
import type { State } from './cube';
import { CORNERS, EDGES, toCubie } from './solver3';

export const EMPTY = -1;
export const isCenter = (i: number): boolean => i % 9 === 4;
export const blank = (): number[] => Array.from({ length: 54 }, (_, i) => (isCenter(i) ? Math.floor(i / 9) : EMPTY));

export interface Report {
  /** adesivi ancora da colorare */
  missing: number;
  /** quanti adesivi per colore, nell'ordine U R F D L B */
  count: number[];
  /** caselle da ricontrollare */
  bad: number[];
  problem: string | null;
  /** posizione completa, se il cubo e' legale */
  state: State | null;
}

const face = (i: number) => Math.floor(i / 9);
const homes = [...CORNERS, ...EDGES].map((p) => p.map(face));
/** Quale pezzo ha questi colori, letti in senso orario a partire da uno qualunque. */
const pieceOf = (c: number[]): number => homes.findIndex((h) => h.length === c.length && h.some((_, k) => h.every((v, j) => v === c[(j + k) % c.length])));

export function inspect(colors: readonly number[], names: readonly string[]): Report {
  const count = Array(6).fill(0) as number[];
  colors.forEach((c) => { if (c >= 0) count[c]++; });
  const r: Report = { missing: colors.filter((c) => c < 0).length, count, bad: [], problem: null, state: null };
  const over = count.findIndex((v) => v > 9);
  const tooMany = over < 0 ? null : `Il ${names[over]} compare ${count[over]} volte: ne servono 9.`; // il conto ha la precedenza, ma il pezzo sospetto si evidenzia comunque

  // pezzo per pezzo, anche a cubo incompleto: l'errore si vede appena compare
  const found = new Map<number, number[]>();
  for (const pos of [...CORNERS, ...EDGES]) {
    const c = pos.map((i) => colors[i]);
    if (c.some((v) => v < 0)) continue;
    const kind = pos.length === 3 ? 'angolo' : 'spigolo', p = pieceOf(c), list = c.map((v) => names[v]).join(', ');
    if (p < 0) {
      const mirrored = pieceOf([...c].reverse()) >= 0;
      return { ...r, bad: pos, problem: tooMany ?? (mirrored ? `L'angolo ${list} ha i colori giusti ma in ordine inverso.` : `Nel cubo non esiste un ${kind} ${list}.`) };
    }
    const twin = found.get(p);
    if (twin) return { ...r, bad: [...twin, ...pos], problem: tooMany ?? `Lo stesso ${kind} compare due volte: ${list}.` };
    found.set(p, pos);
  }
  if (tooMany || r.missing) return { ...r, problem: tooMany };

  const cubie = toCubie(colors);
  if (!cubie) {
    // i pezzi ci sono tutti una volta: l'errore e' nell'orientamento o in uno scambio
    const twist = CORNERS.reduce((s, pos) => s + pos.findIndex((i) => colors[i] === 0 || colors[i] === 3), 0) % 3;
    const flip = EDGES.reduce((s, pos) => { const c = pos.map((i) => colors[i]); return s + (homes.some((h) => h.length === 2 && h[0] === c[0] && h[1] === c[1]) ? 0 : 1); }, 0) % 2;
    const what = twist ? 'un angolo risulta ruotato sul posto' : flip ? 'uno spigolo risulta ribaltato sul posto' : 'due pezzi risultano scambiati';
    return { ...r, problem: `Posizione impossibile: ${what}. Ricontrolla i colori; se sono giusti, il cubo è stato rimontato male.` };
  }
  const state = Uint8Array.from({ length: 54 }, (_, i) => i);
  CORNERS.forEach((pos, k) => pos.forEach((_, j) => { state[pos[(cubie.co[k] + j) % 3]] = CORNERS[cubie.cp[k]][j]; }));
  EDGES.forEach((pos, k) => pos.forEach((_, j) => { state[pos[(cubie.eo[k] + j) % 2]] = EDGES[cubie.ep[k]][j]; }));
  return { ...r, state };
}
