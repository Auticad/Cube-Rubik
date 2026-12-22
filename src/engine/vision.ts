/** Dai fotogrammi ai colori del cubo. Calcolo puro: l'accesso alla fotocamera sta in ui/Camera.tsx. */
import { isCenter } from './paint';

export type RGB = [number, number, number];
type Lab = RGB;

/** Colori tipici degli adesivi reali, piu' vivi di quelli dell'app, nell'ordine U R F D L B. */
export const TYPICAL: RGB[] = [[20, 80, 190], [235, 235, 235], [250, 120, 30], [20, 155, 75], [245, 210, 30], [195, 25, 40]];

const linear = (v: number) => { const x = v / 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; };
function lab([r, g, b]: RGB): Lab { // canali gia' lineari
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b), z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** La luminosita' varia da faccia a faccia molto piu' della tinta: pesa meno. */
const far = (p: Lab, q: Lab) => 0.18 * (p[0] - q[0]) ** 2 + (p[1] - q[1]) ** 2 + (p[2] - q[2]) ** 2;
const mean = (v: RGB[]): RGB => [0, 1, 2].map((k) => v.reduce((s, p) => s + p[k], 0) / Math.max(1, v.length)) as RGB;

/** Colore mediano della parte centrale di ogni casella; `box` e' il riquadro quadrato in pixel. */
export function sample(data: Uint8ClampedArray, width: number, box: { x: number; y: number; size: number }, n: number): RGB[] {
  const out: RGB[] = [], cell = box.size / n, half = cell * 0.2, step = Math.max(1, Math.floor(half / 5));
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const cx = box.x + (c + 0.5) * cell, cy = box.y + (r + 0.5) * cell, ch: number[][] = [[], [], []];
    for (let y = Math.round(cy - half); y <= cy + half; y += step) for (let x = Math.round(cx - half); x <= cx + half; x += step) for (let k = 0; k < 3; k++) ch[k].push(data[(y * width + x) * 4 + k]);
    out.push(ch.map((v) => v.sort((a, b) => a - b)[v.length >> 1] ?? 0) as RGB);
  }
  return out;
}

/** Lettura provvisoria di una faccia sola, per l'anteprima dal vivo. */
export function guess(face: RGB[]): number[] {
  const refs = TYPICAL.map((c) => lab(c.map(linear) as RGB));
  return face.map((p) => { const q = lab(p.map(linear) as RGB); return refs.reduce((b, ref, i) => (far(q, ref) < far(q, refs[b]) ? i : b), 0); });
}

/**
 * Lettura definitiva, con tutte e sei le facce.
 *  - Bilanciamento: ogni colore compare lo stesso numero di volte, quindi la media dei 6N^2 adesivi e' nota. Lo scarto fra
 *    media attesa e misurata e' la dominante della luce, che si toglie.
 *  - Assegnazione: esattamente N^2 adesivi per colore, al costo totale minimo; poi i colori di riferimento si ricalcolano
 *    sulle letture e si ripete finche' nulla cambia.
 */
export function classify(faces: RGB[][], n: number): number[] {
  const raw = faces.flat().map((p) => p.map(linear) as RGB), want = mean(TYPICAL.map((c) => c.map(linear) as RGB)), got = mean(raw);
  const gain = got.map((v, k) => want[k] / Math.max(v, 1e-4)), points = raw.map((p) => lab(p.map((v, k) => v * gain[k]) as RGB));
  const pinned = points.map((_, i) => (isCenter(n, i) ? Math.floor(i / (n * n)) : -1));
  let refs = TYPICAL.map((c, f) => { const t = lab(c.map(linear) as RGB); const i = pinned.indexOf(f); return i < 0 ? t : (t.map((v, k) => 0.35 * v + 0.65 * points[i][k]) as Lab); });
  let out: number[] = [];
  for (let round = 0; round < 12; round++) {
    const next = balanced(points.map((p, i) => refs.map((q, c) => (pinned[i] >= 0 ? (pinned[i] === c ? 0 : 1e9) : far(p, q)))), n * n);
    if (out.length && next.every((v, i) => v === out[i])) break;
    out = next;
    refs = refs.map((_, c) => mean(points.filter((__, i) => out[i] === c)));
  }
  return out;
}

/** Assegna a ogni riga un colore, `size` righe per colore, con costo totale minimo (cammini aumentanti sul grafo dei colori). */
export function balanced(cost: number[][], size: number): number[] {
  const at = cost.map((c) => c.indexOf(Math.min(...c))), load = Array(6).fill(0) as number[];
  at.forEach((c) => load[c]++);
  for (;;) {
    const from = load.findIndex((v) => v > size);
    if (from < 0) return at;
    const edge = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => ({ w: Infinity, i: -1 })));
    cost.forEach((c, i) => { for (let k = 0; k < 6; k++) { const w = c[k] - c[at[i]]; if (k !== at[i] && w < edge[at[i]][k].w) edge[at[i]][k] = { w, i }; } });
    const dist = Array(6).fill(Infinity) as number[], prev = Array(6).fill(-1) as number[]; dist[from] = 0;
    for (let r = 0; r < 6; r++) for (let a = 0; a < 6; a++) for (let b = 0; b < 6; b++) if (dist[a] + edge[a][b].w < dist[b] - 1e-9) { dist[b] = dist[a] + edge[a][b].w; prev[b] = a; }
    let to = -1; for (let k = 0; k < 6; k++) if (load[k] < size && (to < 0 || dist[k] < dist[to])) to = k;
    load[from]--; load[to]++;
    for (let k = to; k !== from; k = prev[k]) at[edge[prev[k]][k].i] = k;
  }
}
