/**
 * Inserimento di un cubo reale 3x3, 4x4 o 5x5: controllo dei colori e passaggio alla posizione del motore.
 * Nei cubi dispari i centri sono fissi (blu sopra, bianco a destra, arancione davanti). Il 4x4 non ha un centro fisso:
 * si puo' inserire in qualunque verso, purche' lo stesso per tutte le facce.
 */
import { geometry, type State } from './cube';
import { asThree, wings } from './reduce';
import { CORNERS, EDGES, toCubie } from './solver3';

export const EMPTY = -1;
export const isCenter = (n: number, i: number): boolean => n % 2 === 1 && i % (n * n) === (n * n - 1) / 2;
export const blank = (n: number): number[] => Array.from({ length: 6 * n * n }, (_, i) => (isCenter(n, i) ? Math.floor(i / (n * n)) : EMPTY));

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

interface Piece { kind: 'angolo' | 'spigolo'; at: number[]; key(c: number[]): string }
const cyclic = (c: number[]) => [0, 1, 2].map((k) => `${c[k]}${c[(k + 1) % 3]}${c[(k + 2) % 3]}`).sort()[0];
const cache = new Map<number, { pieces: Piece[]; home: Map<string, number> }>();

function layout(n: number) {
  const hit = cache.get(n);
  if (hit) return hit;
  const at = [0, (n - 1) / 2, n - 1], lift = (i: number) => Math.floor(i / 9) * n * n + at[Math.floor((i % 9) / 3)] * n + at[i % 3];
  const pieces: Piece[] = [
    ...CORNERS.map((p): Piece => ({ kind: 'angolo', at: p.map(lift), key: cyclic })),
    ...(n % 2 ? EDGES.map((p): Piece => ({ kind: 'spigolo', at: p.map(lift), key: (c) => `m${[...c].sort().join('')}` })) : []),
    ...wings(n).map((p): Piece => ({ kind: 'spigolo', at: p, key: (c) => `w${c.join('')}` }))
  ];
  const home = new Map(pieces.map((p, i) => [p.key(p.at.map((s) => Math.floor(s / (n * n)))), i]));
  const v = { pieces, home };
  cache.set(n, v);
  return v;
}

export function inspect(n: number, colors: readonly number[], names: readonly string[]): Report {
  const each = n * n, count = Array(6).fill(0) as number[];
  colors.forEach((c) => { if (c >= 0) count[c]++; });
  const r: Report = { missing: colors.filter((c) => c < 0).length, count, bad: [], problem: null, state: null };
  const over = count.findIndex((v) => v > each);
  const tooMany = over < 0 ? null : `Il ${names[over]} compare ${count[over]} volte: ne servono ${each}.`; // il conto ha la precedenza, ma il pezzo sospetto si evidenzia comunque

  // pezzo per pezzo, anche a cubo incompleto: l'errore si vede appena compare
  const { pieces, home } = layout(n), found = new Map<number, number>();
  for (let k = 0; k < pieces.length; k++) {
    const { kind, at, key } = pieces[k], c = at.map((i) => colors[i]);
    if (c.some((v) => v < 0)) continue;
    const p = home.get(key(c)), list = c.map((v) => names[v]).join(', '), one = kind === 'angolo' ? 'un angolo' : 'uno spigolo';
    if (p === undefined) {
      const mirrored = kind === 'angolo' && home.has(key([...c].reverse()));
      return { ...r, bad: at, problem: tooMany ?? (mirrored ? `L'angolo ${list} ha i colori giusti ma in ordine inverso.` : `Nel cubo non esiste ${one} ${list}.`) };
    }
    const twin = found.get(p);
    if (twin !== undefined) return { ...r, bad: [...pieces[twin].at, ...at], problem: tooMany ?? `Lo stesso pezzo compare due volte: ${kind} ${list}.` };
    found.set(p, k);
  }
  if (tooMany || r.missing) return { ...r, problem: tooMany };

  const wrong = impossible(n, colors, names);
  if (wrong) return { ...r, problem: wrong };
  // ogni pezzo riconosciuto porta con se' i propri adesivi; i centri dello stesso colore sono intercambiabili
  const state = new Uint8Array(6 * each), taken = new Uint8Array(6 * each);
  found.forEach((k, p) => pieces[k].at.forEach((s) => { const from = pieces[p].at.find((q) => Math.floor(q / each) === colors[s]) as number; state[s] = from; taken[from] = 1; }));
  const isCenterPiece = (i: number) => geometry(n).stickers[i].cell.filter((v) => v === 0 || v === n - 1).length === 1;
  const kind = (i: number) => { const a = Math.abs(Math.floor((i % each) / n) - (n - 1) / 2), b = Math.abs((i % n) - (n - 1) / 2); return Math.min(a, b) * 10 + Math.max(a, b); };
  for (let i = 0; i < 6 * each; i++) if (isCenterPiece(i)) {
    let q = colors[i] * each;
    while (taken[q] || !isCenterPiece(q) || kind(q) !== kind(i)) q++;
    state[i] = q; taken[q] = 1;
  }
  return { ...r, state };
}

/** I pezzi ci sono tutti una volta: resta da vedere se le mosse possono produrre questa disposizione. */
function impossible(n: number, colors: readonly number[], names: readonly string[]): string | null {
  const each = n * n;
  if (n === 5) {
    const cross = [7, 11, 13, 17]; // i quattro centri a croce di ogni faccia
    for (let c = 0; c < 6; c++) {
      let t = 0; for (let f = 0; f < 6; f++) for (const k of cross) if (colors[f * each + k] === c) t++;
      if (t !== 4) return `I centri di colore ${names[c]} non tornano: ne servono 4 a croce e 4 negli angoli, a croce ce ne sono ${t}.`;
    }
  }
  const three = asThree(n, colors, Math.floor(n / 2)), twist = CORNERS.reduce((s, pos) => s + pos.findIndex((i) => three[i] === 0 || three[i] === 3), 0) % 3;
  let what = twist ? 'un angolo risulta ruotato sul posto' : null;
  if (!what && n % 2 && !toCubie(three)) {
    const homes = EDGES.map((p) => p.map((i) => Math.floor(i / 9)).join('')), flip = EDGES.filter((p) => !homes.includes(p.map((i) => three[i]).join(''))).length % 2;
    what = flip ? 'uno spigolo risulta ribaltato sul posto' : 'due pezzi risultano scambiati';
  }
  return what && `Posizione impossibile: ${what}. Ricontrolla i colori; se sono giusti, il cubo è stato rimontato male.`;
}
