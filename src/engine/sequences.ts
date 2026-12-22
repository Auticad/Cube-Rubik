/** Sequenze classiche e loro ordine: quante volte vanno ripetute perche' il cubo torni com'era. */
import { applyMoves, geometry, solved, type Move, type Size } from './cube';
import { notation, parse, parseAll } from './moves';

export interface Sequence { name: string; text: string; note: string }

const THREE: Sequence[] = [
  { name: 'Mossa base', text: "R U R' U'", note: 'Il commutatore più usato: due giri, poi i loro inversi nello stesso ordine.' },
  { name: 'Martello', text: "R' F R F'", note: 'Un altro commutatore, spesso alternato alla mossa base.' },
  { name: 'Due facce', text: 'R U', note: 'Solo due mosse, ma servono 105 ripetizioni.' },
  { name: 'Due facce opposte in verso', text: "R U'", note: "Basta invertire un giro e l'ordine passa da 105 a 63." },
  { name: 'Ordine massimo', text: "R U2 D' B D'", note: 'Girando solo le facce, nessuna sequenza sul 3×3 supera 1260.' },
  { name: "Croce dell'ultimo strato", text: "F R U R' U' F'", note: 'La mossa base fra F e il suo inverso: la struttura non cambia, cambia dove agisce.' },
  { name: 'Sune', text: "R U R' U R U2 R'", note: "Riorienta tre angoli dell'ultimo strato e sposta tre spigoli." },
  { name: 'Ciclo di tre spigoli', text: "R U' R U R U R U' R' U' R2", note: 'Sposta tre spigoli e lascia fermo tutto il resto.' },
  { name: 'Ciclo di tre angoli', text: "R' F R' B2 R F' R' B2 R2", note: 'Sposta tre angoli e lascia fermo tutto il resto.' },
  { name: 'Permutazione T', text: "R U R' U' R' F R2 U' R' U' R U R' F'", note: 'Due angoli e due spigoli scambiati: un solo scambio sarebbe impossibile.' },
  { name: 'Ciclo di centri', text: "M E M' E'", note: 'Il commutatore di due strati centrali sposta solo i sei centri, in due cicli da tre.' },
  { name: 'Scacchiera', text: 'M2 E2 S2', note: 'Mosse che commutano: ripeterle le annulla.' },
  { name: 'Sei punti', text: "U D' R L' F B' U D'", note: 'Lo stesso disegno del ciclo di centri, ma girando le facce: i centri restano fermi e ruota tutto il resto.' },
  { name: 'Cubo nel cubo', text: "F L F U' R U F2 L2 U' L' B D' B' L2 U", note: 'Disegna un cubo piccolo dentro quello grande.' },
  { name: 'Superflip', text: "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2", note: 'Ribalta tutti i 12 spigoli. Fu la prima posizione di cui si dimostrò che servono 20 mosse.' }
];

const FLIP = "2R2 B2 U2 2L U2 2R' U2 2R U2 F2 2R F2 2L' B2 2R2";
const FOUR: Sequence[] = [
  { name: 'Prima parità', text: FLIP, note: 'Ribalta un solo spigolo completo, cosa impossibile sul 3×3: qui i suoi due pezzi si scambiano di posto. I centri mossi sono dello stesso colore e non si notano.' },
  { name: 'Seconda parità', text: '2R2 U2 2R2 U2 2U2 2R2 2U2', note: 'Scambia due spigoli completi e nient\'altro. Anche questo è impossibile sul 3×3: un solo scambio violerebbe la parità.' },
  { name: 'Unione degli spigoli', text: "2U' R U R' 2U", note: 'La manovra con cui si uniscono i pezzi di spigolo: lo strato interno si apre, la faccia lavora, lo strato si richiude e i centri tornano a posto.' },
  { name: 'Ciclo di tre centri', text: "2R 2D 2R' U 2R 2D' 2R' U'", note: 'Un commutatore che sposta solo tre centri. Due si notano, il terzo va dove il colore è lo stesso.' },
  { name: 'Ciclo di tre pezzi di spigolo', text: "2R U R U' 2R' U R' U'", note: 'Sposta tre pezzi di spigolo e lascia fermo tutto il resto.' },
  { name: 'Commutatore interno', text: "2R 2U 2R' 2U'", note: 'La mossa base fatta con gli strati interni: si spostano solo i centri.' },
  { name: 'Due strati interni', text: '2R 2U', note: 'Gli angoli non si muovono mai: tutto accade fra centri e spigoli.' },
  { name: 'Strato interno e faccia', text: '2R U', note: 'Una mossa interna e una esterna.' },
  { name: 'Mossa base', text: "R U R' U'", note: 'Girando solo le facce il 4×4 si comporta come un 3×3: stesso ordine.' },
  { name: 'Due facce', text: 'R U', note: 'Ancora 105, come sul 3×3: i pezzi di spigolo viaggiano a coppie.' },
  { name: 'Ordine 1260', text: "R U2 D' B D'", note: 'La sequenza di ordine massimo del 3×3 conserva il suo ordine.' }
];
const FIVE: Sequence[] = [
  { name: 'Parità degli spigoli', text: FLIP, note: 'Scambia i due pezzi laterali di uno spigolo e lascia fermo quello centrale. È l\'unica parità del 5×5: i centri fissi escludono la seconda.' },
  { name: 'Unione degli spigoli', text: "2U' R U R' 2U", note: 'La manovra con cui si uniscono i pezzi di spigolo: lo strato interno si apre, la faccia lavora, lo strato si richiude.' },
  { name: "Ciclo di tre centri d'angolo", text: "2R 2D 2R' U 2R 2D' 2R' U'", note: 'Sposta tre dei centri disposti a X. Quelli a croce restano fermi: i due tipi non si mescolano mai.' },
  { name: 'Ciclo di tre centri a croce', text: "2R E 2R' U 2R E' 2R' U'", note: 'Lo stesso commutatore con lo strato centrale: ora si muovono tre centri a croce.' },
  { name: 'Ciclo di tre spigoli laterali', text: "2R U R U' 2R' U R' U'", note: 'Sposta tre pezzi laterali e lascia fermo tutto il resto.' },
  { name: 'Commutatore centrale', text: "M E M' E'", note: 'Sposta solo i sei centri fissi, come sul 3×3.' },
  { name: 'Due strati interni', text: '2R 2U', note: 'Gli angoli non si muovono mai: tutto accade fra centri e spigoli.' },
  { name: 'Strato interno e faccia', text: '2R U', note: 'Sul 4×4 la stessa coppia ha ordine 20: qui i centri a croce aggiungono un fattore 7.' },
  { name: 'Scacchiera', text: '2R2 2L2 2U2 2D2 2F2 2B2', note: 'Mezzi giri degli strati pari: ogni casella scambia il colore con la faccia opposta, una sì e una no.' },
  { name: 'Mossa base', text: "R U R' U'", note: 'Girando solo le facce il 5×5 si comporta come un 3×3: stesso ordine.' },
  { name: 'Due facce', text: 'R U', note: 'Ancora 105, come sul 3×3 e sul 4×4.' }
];
export const SEQUENCES: Record<Size, Sequence[]> = { 3: THREE, 4: FOUR, 5: FIVE };

type Kind = 'angolo' | 'spigolo' | 'laterale' | 'centro';
export interface Orbit {
  kind: Kind;
  /** pezzi nel ciclo */
  length: number;
  /** ripetizioni dopo cui il ciclo appare di nuovo com'era: piu' di length se i pezzi tornano ruotati, meno se hanno colori uguali */
  period: number;
  count: number;
}
export interface Study { moves: Move[]; order: number; orbits: Orbit[]; moved: Record<Kind, number>; /** dove va ogni adesivo con una ripetizione */ to: number[] }

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
export const lcm = (v: readonly number[]): number => v.reduce((a, b) => (a / gcd(a, b)) * b, 1);

/** Scompone la sequenza in cicli di pezzi: l'ordine e' il minimo comune multiplo dei loro periodi. */
export function study(text: string, n: Size = 3): Study {
  const moves = parseAll(n, text), g = geometry(n), each = n * n, s = applyMoves(n, solved(n), moves);
  const to = Array(6 * each).fill(0) as number[];
  s.forEach((from, at) => { to[from] = at; });
  const cubie = g.stickers.map((x) => x.cell.join());
  const kindOf = (i: number): Kind => {
    const free = g.stickers[i].cell.filter((v) => v > 0 && v < n - 1);
    return free.length === 0 ? 'angolo' : free.length === 2 ? 'centro' : free[0] === (n - 1) / 2 ? 'spigolo' : 'laterale';
  };
  const seen = new Set<string>(), orbits: Orbit[] = [], moved = { angolo: 0, spigolo: 0, laterale: 0, centro: 0 };
  for (let i = 0; i < 6 * each; i++) {
    if (seen.has(cubie[i])) continue;
    let length = 0, k = i; const colors: number[] = [];
    do { if (!seen.has(cubie[k])) { seen.add(cubie[k]); length++; } colors.push(Math.floor(k / each)); k = to[k]; } while (k !== i);
    const kind = kindOf(i), total = colors.length;
    // i centri dello stesso colore sono indistinguibili: conta quando si ripete la successione dei colori lungo il ciclo
    let period = total;
    if (kind === 'centro') { period = 1; while (total % period || !colors.every((c, q) => c === colors[(q + period) % total])) period++; }
    if (period === 1) continue;
    moved[kind] += length;
    const same = orbits.find((o) => o.kind === kind && o.length === length && o.period === period);
    if (same) same.count++; else orbits.push({ kind, length, period, count: 1 });
  }
  orbits.sort((a, b) => b.period - a.period);
  return { moves, order: lcm(orbits.map((o) => o.period)), orbits, moved, to };
}

/** Stato dopo k ripetizioni della sequenza, per quadrati successivi: immediato anche per ordini enormi. */
export function repeated(info: Study, state: ArrayLike<number>, k: number): Uint8Array {
  let out = Array.from(state), power = info.to;
  for (let q = k; q > 0; q = Math.floor(q / 2)) {
    if (q % 2) { const v = Array(out.length) as number[]; out.forEach((x, i) => { v[power[i]] = x; }); out = v; }
    power = power.map((x) => power[x]);
  }
  return Uint8Array.from(out);
}

const names = (kind: Kind, n: number): [string, string] => kind === 'laterale' ? (n === 4 ? ['pezzo di spigolo', 'pezzi di spigolo'] : ['spigolo laterale', 'spigoli laterali'])
  : kind === 'spigolo' ? (n === 3 ? ['spigolo', 'spigoli'] : ['spigolo centrale', 'spigoli centrali']) : kind === 'angolo' ? ['angolo', 'angoli'] : ['centro', 'centri'];

/** Per esempio: «5 angoli in ciclo con rotazione (15)», «2 coppie di spigoli scambiati (2)». Fra parentesi il periodo. */
export function describeOrbit(o: Orbit, n: number): string {
  const c = o.count, corner = o.kind === 'angolo', [one, many] = names(o.kind, n);
  const extra = o.period > o.length ? (corner ? ' con rotazione' : ' con ribaltamento') : o.period < o.length ? ' con colori ripetuti' : '';
  const body = o.length === 1 ? (c === 1 ? `1 ${one} ${corner ? 'ruotato' : 'ribaltato'} sul posto` : `${c} ${many} ${corner ? 'ruotati' : 'ribaltati'} sul posto`)
    : o.length === 2 ? `${c === 1 ? `2 ${many}` : `${c} coppie di ${many}`} scambiati${extra}`
      : `${c === 1 ? `${o.length} ${many} in ciclo` : `${c} cicli di ${o.length} ${many}`}${extra}`;
  return `${body} (${o.period})`;
}

export const CUSTOM_LIMIT = 40;
/** Legge una sequenza scritta a mano: tollera apostrofi tipografici, virgole, mosse attaccate; Rw vale R e 2R insieme. */
export function readCustom(text: string, n: Size = 3): { text: string } | { error: string } {
  const clean = text.replace(/[’‘´`]/g, "'").replace(/([A-Za-z])2'/g, '$12').replace(/[,;.]/g, ' ').trim();
  if (!clean) return { error: 'Scrivi almeno una mossa.' };
  const parts = clean.match(/\d?[A-Za-z]w?[2']?|\S/g) as string[], out: string[] = [];
  for (const p of parts) {
    const k = /^(\d?)([RUFLDBMES])(w?)(2|')?$/.exec(p);
    const bad = !k || (k[3] && (k[1] || 'MES'.includes(k[2]))) || (k[1] && ('MES'.includes(k[2]) || Number(k[1]) < 1 || Number(k[1]) > n)) || ('MES'.includes(k[2]) && n % 2 === 0);
    if (bad) return { error: `«${p}» non è una mossa del ${n}×${n}. Usa R U F L D B${n % 2 ? ' M E S' : ''} maiuscole, con ' o 2${n > 3 ? ', e 2 davanti per lo strato interno: 2R' : ''}.` };
    const t = k[4] ?? '';
    for (const m of k[3] ? [`${k[2]}${t}`, `2${k[2]}${t}`] : [p]) out.push(notation(n, parse(n, m)));
  }
  return out.length > CUSTOM_LIMIT ? { error: `Al massimo ${CUSTOM_LIMIT} mosse.` } : { text: out.join(' ') };
}
