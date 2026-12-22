/**
 * Spiegazione del metodo di riduzione, ricavata dalla posizione e non da testi preparati: si simula la strada in avanti
 * e si osserva quando i centri vanno a posto e quali spigoli si uniscono.
 */
import { applyMove, geometry, type Move, type State } from './cube';
import { LAST, PAIRING } from './reduce';

const cache = new Map<number, { centers: number[]; edges: { at: [number, number][] }[] }>();
/** Centri mobili (il centro fisso dei cubi dispari e' escluso) e, per ogni spigolo, le coppie di adesivi dei suoi pezzi. */
export function parts(n: number) {
  const hit = cache.get(n);
  if (hit) return hit;
  const g = geometry(n), mid = (n - 1) / 2, free = (i: number) => g.stickers[i].cell.filter((v) => v > 0 && v < n - 1);
  const centers = g.stickers.flatMap((_, i) => (free(i).length === 2 && !free(i).every((v) => v === mid) ? [i] : []));
  const slots = new Map<string, [number, number][]>(), byCell = new Map<string, number[]>();
  g.stickers.forEach((s, i) => { if (free(i).length === 1) { const k = s.cell.join(); byCell.set(k, [...(byCell.get(k) ?? []), i]); } });
  byCell.forEach((v) => { const [a, b] = v.sort((p, q) => g.stickers[p].face - g.stickers[q].face), k = `${g.stickers[a].face}-${g.stickers[b].face}`; slots.set(k, [...(slots.get(k) ?? []), [a, b]]); });
  const v = { centers, edges: [...slots.values()].map((at) => ({ at })) };
  cache.set(n, v);
  return v;
}

export const paletteOf = (n: number, s: State): number[] => Array.from(s, (v) => Math.floor(v / (n * n)));
const pair = (a: number, b: number) => (a < b ? a * 6 + b : b * 6 + a);
/** Gli spigoli uniti: tutti i pezzi con gli stessi due colori, girati allo stesso modo. */
export const joined = (n: number, c: readonly number[]): Set<number> => new Set(parts(n).edges.flatMap(({ at }) => { const [a, b] = at[0]; return at.every(([p, q]) => c[p] === c[a] && c[q] === c[b]) ? [pair(c[a], c[b])] : []; }));
export const centersDone = (n: number, c: readonly number[]): boolean => { const e = n * n, first = Array(6).fill(-1) as number[]; for (let f = 0; f < 6 && n % 2; f++) first[f] = c[f * e + (e - 1) / 2]; return parts(n).centers.every((i) => { const f = Math.floor(i / e); if (first[f] < 0) first[f] = c[i]; return c[i] === first[f]; }); };

export interface Advice { title: string; text: string; /** avanzamento della tappa */ done: number; total: number; /** caselle da seguire con gli occhi */ marks: number[]; /** lezione collegata */ lesson: string | null }

const list = (v: string[]) => (v.length < 2 ? v.join('') : `${v.slice(0, -1).join(', ')} e ${v[v.length - 1]}`);
const count = (k: number, one: string, many: string) => `${k} ${k === 1 ? one : many}`;

export function advise(n: number, state: State, path: readonly Move[], names: readonly string[]): Advice | null {
  if (!path.length) return null;
  const now = paletteOf(n, state), e = n * n, { centers, edges } = parts(n), at = (i: number) => Math.floor(i / e), axis = (f: number) => f % 3;
  if (path[0].phase === undefined) return { title: 'Correzione', text: 'Hai fatto una mossa fuori dalla strada: questa la annulla e riporta al metodo.', done: 0, total: 0, marks: [], lesson: null };
  const phase = path[0].phase;
  let s = state; const ahead = path.map((m) => { s = applyMove(n, s, m); return s; });
  const end = paletteOf(n, ahead[ahead.length - 1]), target = [0, 1, 2, 3, 4, 5].map((f) => end[f * e]);

  if (phase < PAIRING) {
    const last = path.findIndex((m) => m.phase !== phase), left = last < 0 ? path.length : last, then = paletteOf(n, ahead[left - 1]);
    const pure = (f: number) => centers.every((i) => axis(at(i)) !== axis(f) || then[i] === target[at(i)] || then[i] === target[(at(i) + 3) % 6]);
    const both = (f: number) => list([names[target[f]], names[target[f + 3]]]);
    if (phase === 0) {
      const f = [0, 1, 2].find(pure) ?? 0, colors = [target[f], target[f + 3]], mine = centers.filter((i) => axis(at(i)) === f);
      const ok = mine.filter((i) => colors.includes(now[i])), out = centers.filter((i) => axis(at(i)) !== f && colors.includes(now[i]));
      return { title: 'Centri, passaggio 1 di 3', text: `Si raccolgono i centri ${both(f)} su due facce opposte. Per ora possono restare mescolati fra loro. ${out.length ? `Ne ${out.length === 1 ? 'manca 1, cerchiato' : `mancano ${out.length}, cerchiati`}.` : ''}`, done: ok.length, total: mine.length, marks: out, lesson: 'centri' };
    }
    if (phase === 1) {
      const wrong = centers.filter((i) => now[i] !== target[at(i)] && now[i] !== target[(at(i) + 3) % 6]);
      const cols = [...new Set(wrong.map((i) => now[i] % 3))], axes = [0, 1, 2].filter((f) => cols.includes(target[f] % 3));
      return { title: 'Centri, passaggio 2 di 3', text: `Le altre quattro facce si dividono in due coppie: ${axes.length ? axes.map(both).join(' da una parte, ') : 'sono quasi pronte'}${axes.length > 1 ? " dall'altra" : ''}. Le prime due non si rovinano: gli strati interni che le toccano fanno solo mezzi giri. ${wrong.length ? `Ancora ${count(wrong.length, 'centro', 'centri')} da spostare.` : ''}`, done: centers.length - wrong.length, total: centers.length, marks: wrong, lesson: 'centri' };
    }
    const wrong = centers.filter((i) => now[i] !== target[at(i)]);
    return { title: 'Centri, passaggio 3 di 3', text: `Ogni coppia di facce opposte ha solo i suoi due colori, ancora mescolati. Bastano mezzi giri degli strati interni per separarli. ${wrong.length ? `${count(wrong.length, 'centro è', 'centri sono')} sulla faccia opposta a quella giusta.` : ''}`, done: centers.length - wrong.length, total: centers.length, marks: wrong, lesson: 'centri' };
  }

  if (phase === PAIRING) {
    const here = joined(n, now), open = !centersDone(n, now);
    let k = -1, fresh: number[] = [];
    for (let i = 0; i < ahead.length; i++) {
      const c = paletteOf(n, ahead[i]);
      if (!centersDone(n, c)) continue;
      fresh = [...joined(n, c)].filter((p) => !here.has(p));
      if (fresh.length) { k = i + 1; break; }
      if ((ahead[i + 1] && path[i + 1].phase === LAST) || i === ahead.length - 1) break;
    }
    const label = (p: number) => `${names[Math.floor(p / 6)]}-${names[p % 6]}`;
    const shown = fresh.slice(0, 3); // cerchiarne di piu' confonde
    const marks = edges.flatMap(({ at: v }) => v.flatMap(([a, b]) => (shown.includes(pair(now[a], now[b])) ? [a, b] : [])));
    const goal = k > 0 ? `Fra ${count(k, 'mossa', 'mosse')} ${fresh.length === 1 ? `si unisce lo spigolo ${label(fresh[0])}: i suoi pezzi sono cerchiati.` : fresh.length <= 3 ? `si uniscono gli spigoli ${list(shown.map(label))}: i loro pezzi sono cerchiati.` : `si uniscono ${fresh.length} spigoli. Sono cerchiati i pezzi di ${list(shown.map(label))}.`}` : 'Gli spigoli sono uniti: le ultime mosse li dispongono per il finale.';
    const how = open ? 'Uno strato interno è aperto: i centri si ricompongono quando si richiude.' : '';
    return { title: 'Spigoli', text: `${goal} ${how}`.trim(), done: here.size, total: 12, marks, lesson: 'spigoli' };
  }
  return { title: 'Finale', text: `Centri e spigoli sono completi: il cubo si comporta come un 3×3 e da qui girano solo le facce. ${n === 4 ? 'Le due parità sono già state evitate nelle tappe precedenti.' : 'La parità è già stata evitata durante i centri.'}`, done: 0, total: 0, marks: [], lesson: 'finale' };
}
