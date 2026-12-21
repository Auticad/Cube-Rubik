/** Sequenze classiche sul 3x3 e il loro ordine: quante volte vanno ripetute perche' il cubo torni com'era. */
import { applyMoves, geometry, solved, type Move } from './cube';
import { parseAll } from './moves';

export interface Sequence { name: string; text: string; note: string }

export const SEQUENCES: Sequence[] = [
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

export interface Orbit { kind: 'angolo' | 'spigolo' | 'centro'; /** pezzi nel ciclo */ length: number; /** giri del ciclo prima che i pezzi tornino anche orientati */ factor: number; count: number }
export interface Study { moves: Move[]; order: number; orbits: Orbit[]; moved: Record<Orbit['kind'], number> }

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
export const lcm = (v: readonly number[]): number => v.reduce((a, b) => (a * b) / gcd(a, b), 1);

/** Scompone la sequenza in cicli di pezzi: l'ordine e' il minimo comune multiplo delle loro durate. */
export function study(text: string): Study {
  const n = 3, moves = parseAll(n, text), g = geometry(n), s = applyMoves(n, solved(n), moves);
  const to = Array(54).fill(0) as number[];
  s.forEach((from, at) => { to[from] = at; });
  const cubie = g.stickers.map((x) => x.cell.join()), size = new Map<string, number>();
  cubie.forEach((c) => size.set(c, (size.get(c) ?? 0) + 1));
  const kinds = { 1: 'centro', 2: 'spigolo', 3: 'angolo' } as Record<number, Orbit['kind']>;
  const seen = new Set<string>(), orbits: Orbit[] = [], moved = { angolo: 0, spigolo: 0, centro: 0 };
  for (let i = 0; i < 54; i++) {
    if (seen.has(cubie[i])) continue;
    let length = 0, total = 0, k = i;
    do { if (!seen.has(cubie[k])) { seen.add(cubie[k]); length++; } k = to[k]; total++; } while (k !== i);
    if (total === 1) continue;
    const kind = kinds[size.get(cubie[i]) as number], factor = total / length, same = orbits.find((o) => o.kind === kind && o.length === length && o.factor === factor);
    moved[kind] += length;
    if (same) same.count++; else orbits.push({ kind, length, factor, count: 1 });
  }
  orbits.sort((a, b) => b.length * b.factor - a.length * a.factor);
  return { moves, order: lcm(orbits.map((o) => o.length * o.factor)), orbits, moved };
}

const PLURAL = { angolo: 'angoli', spigolo: 'spigoli', centro: 'centri' };
/** Per esempio: «5 angoli in ciclo con rotazione (15)», «2 coppie di spigoli scambiati (2)». Fra parentesi la durata. */
export function describeOrbit(o: Orbit): string {
  const c = o.count, corner = o.kind === 'angolo', name = PLURAL[o.kind];
  const twist = o.factor > 1 ? (corner ? ' con rotazione' : ' con ribaltamento') : '';
  const body = o.length === 1 ? (c === 1 ? `1 ${o.kind} ${corner ? 'ruotato' : 'ribaltato'} sul posto` : `${c} ${name} ${corner ? 'ruotati' : 'ribaltati'} sul posto`)
    : o.length === 2 ? `${c === 1 ? `2 ${name}` : `${c} coppie di ${name}`} scambiati${twist}`
      : `${c === 1 ? `${o.length} ${name} in ciclo` : `${c} cicli di ${o.length} ${name}`}${twist}`;
  return `${body} (${o.length * o.factor})`;
}

export const CUSTOM_LIMIT = 40;
/** Legge una sequenza scritta a mano, tollerando apostrofi tipografici, virgole e mosse attaccate. */
export function readCustom(text: string): { text: string } | { error: string } {
  const clean = text.replace(/[’‘´`]/g, "'").replace(/2'/g, '2').replace(/[,;.]/g, ' ').trim();
  if (!clean) return { error: 'Scrivi almeno una mossa.' };
  const parts = clean.match(/[A-Za-z][2']?|\S/g) as string[], wrong = parts.find((p) => !/^[RUFLDBMES][2']?$/.test(p));
  if (wrong) return { error: `«${wrong}» non è una mossa. Usa R U F L D B M E S maiuscole, con ' o 2.` };
  if (parts.length > CUSTOM_LIMIT) return { error: `Al massimo ${CUSTOM_LIMIT} mosse.` };
  return { text: parts.join(' ') };
}
