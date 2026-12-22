/** Notazione, semplificazione e inversione delle sequenze, mescolamento. */
import type { Axis, Move } from './cube';

const POS = ['R', 'U', 'F'], NEG = ['L', 'D', 'B'], MID = ['M', 'E', 'S'];

/**
 * Notazione usuale: R, U', F2; 2R = secondo strato da destra; M, E, S = strato centrale (N dispari).
 * Le lettere indicano il giro orario visto dalla faccia corrispondente; M segue L, E segue D, S segue F.
 */
export function notation(n: number, m: Move): string {
  const mid = n % 2 === 1 && m.layer === (n - 1) / 2, positive = m.layer >= n / 2;
  const depth = positive ? n - m.layer : m.layer + 1;
  const name = mid ? MID[m.axis] : (depth > 1 ? String(depth) : '') + (positive ? POS : NEG)[m.axis];
  const clockwiseIsNegative = mid ? m.axis === 2 : positive;
  const t = ((m.turns % 4) + 4) % 4, cw = clockwiseIsNegative ? (4 - t) % 4 : t;
  return name + (cw === 2 ? '2' : cw === 3 ? "'" : '');
}

export function parse(n: number, text: string): Move {
  const k = /^(\d?)([RUFLDBMES])(2|')?$/.exec(text.trim());
  if (!k) throw new Error(`Mossa non riconosciuta: ${text}`);
  const depth = k[1] ? Number(k[1]) : 1, L = k[2], cw = k[3] === '2' ? 2 : k[3] === "'" ? 3 : 1;
  if (depth < 1 || depth > n) throw new Error(`Strato inesistente: ${text}`);
  if (MID.includes(L)) {
    if (n % 2 === 0) throw new Error('Un cubo pari non ha lo strato centrale');
    const axis = MID.indexOf(L) as Axis;
    return { axis, layer: (n - 1) / 2, turns: axis === 2 ? (4 - cw) % 4 : cw };
  }
  const pos = POS.includes(L), axis = (pos ? POS : NEG).indexOf(L) as Axis;
  return { axis, layer: pos ? n - depth : depth - 1, turns: pos ? (4 - cw) % 4 : cw };
}
export const parseAll = (n: number, t: string): Move[] => t.split(/\s+/).filter(Boolean).map((x) => parse(n, x));

export const invert = (m: Move): Move => ({ ...m, turns: (4 - (m.turns % 4)) % 4 });
export const invertAll = (ms: readonly Move[]): Move[] => [...ms].reverse().map(invert);

/** Fonde le mosse vicine sullo stesso asse (commutano fra loro) ed elimina quelle che si annullano. */
export function simplify(ms: readonly Move[]): Move[] {
  const out: Move[] = [];
  for (const m of ms) {
    const t = ((m.turns % 4) + 4) % 4;
    if (!t) continue;
    let k = out.length - 1;
    while (k >= 0 && out[k].axis === m.axis && out[k].layer !== m.layer) k--;
    if (k >= 0 && out[k].axis === m.axis) {
      const s = (out[k].turns + t) % 4;
      if (s) out[k] = { ...out[k], turns: s, ...(out[k].phase === undefined && m.phase !== undefined ? { phase: m.phase } : {}) }; else out.splice(k, 1);
    } else out.push(m.phase === undefined ? { axis: m.axis, layer: m.layer, turns: t } : { axis: m.axis, layer: m.layer, turns: t, phase: m.phase });
  }
  return out;
}

export const SCRAMBLE_LENGTH: Record<number, number> = { 3: 25, 4: 40, 5: 60 };

/** Mescola a caso senza mai ripetere lo strato appena mosso. Lo strato centrale resta fermo: muoverlo equivale a girare il cubo. */
export function scramble(n: number, rnd: () => number = Math.random, length = SCRAMBLE_LENGTH[n]): Move[] {
  const out: Move[] = [];
  while (out.length < length) {
    const axis = Math.floor(rnd() * 3) as Axis, layer = Math.floor(rnd() * n);
    if (n % 2 === 1 && layer === (n - 1) / 2) continue;
    let clash = false;
    for (let k = out.length - 1; k >= 0 && out[k].axis === axis; k--) if (out[k].layer === layer) clash = true;
    if (!clash) out.push({ axis, layer, turns: 1 + Math.floor(rnd() * 3) });
  }
  return out;
}

/** Mosse che portano dal cubo risolto alla posizione della foto da cui nasce il progetto (verificata nei test). */
export const PHOTO_SCRAMBLE = "U' L' R B D F' U' R D' U F R'";
