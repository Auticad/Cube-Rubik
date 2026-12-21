import { describe, expect, it } from 'vitest';
import { applyMove, applyMoves, geometry, isSolved, solved, type Axis, type Move } from '../src/engine/cube';
import { CENTERS, diagram, movingPoint, offset, radius, ringAngle, ringPosition } from '../src/engine/diagram';
import { PHOTO_SCRAMBLE, invertAll, notation, parse, parseAll, scramble, simplify } from '../src/engine/moves';
import { solve3, toCubie } from '../src/engine/solver3';
import { EMPTY, blank, inspect, isCenter } from '../src/engine/paint';
import { SEQUENCES, readCustom, study } from '../src/engine/sequences';
import { NAMES } from '../src/render/palette';
import foto from './foto.json';

const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const all = (n: number): Move[] => [0, 1, 2].flatMap((axis) => Array.from({ length: n }, (_, layer) => ({ axis: axis as Axis, layer, turns: 1 })));
const order = (n: number, seq: string) => { const ms = parseAll(n, seq); let s = solved(n), k = 0; do { s = applyMoves(n, s, ms); k++; } while (!s.every((v, i) => v === i)); return k; };

describe.each([3, 4, 5])('cubo %i', (n) => {
  const g = geometry(n), d = diagram(n);

  it('ogni mossa e\' una permutazione di ordine 4 e tocca le caselle giuste', () => {
    for (const m of all(n)) {
      let s = applyMove(n, solved(n), m);
      const outer = m.layer === 0 || m.layer === n - 1, moved = s.filter((v, i) => v !== i).length;
      expect(new Set(s).size).toBe(6 * n * n);
      expect(moved).toBe(4 * n + (outer ? n * n - (n % 2) : 0));
      for (let k = 0; k < 3; k++) s = applyMove(n, s, m);
      expect(s).toEqual(solved(n));
    }
  });
  it('ogni adesivo sta su due cerchi e ogni cerchio ne porta 4N', () => {
    const count = Array(6 * n * n).fill(0);
    for (const m of all(n)) {
      const ids = g.ring[m.axis][m.layer], r = d.rings[m.axis][m.layer];
      expect(ids).toHaveLength(4 * n);
      for (const i of ids) { count[i]++; expect(Math.hypot(d.points[i][0] - r.center[0], d.points[i][1] - r.center[1])).toBeCloseTo(r.r, 9); }
    }
    expect(count.every((c) => c === 2)).toBe(true);
  });
  it('sul cubo e sul cerchio gli adesivi hanno lo stesso ordine', () => {
    for (const m of all(n)) {
      const r = d.rings[m.axis][m.layer];
      expect(Math.abs(r.angles[4 * n] - r.angles[0])).toBeCloseTo(2 * Math.PI, 9); // un solo giro: nessuna inversione d'ordine
      const ids = g.ring[m.axis][m.layer], p = g.quarter[m.axis][m.layer];
      ids.forEach((i, k) => expect(p[i]).toBe(ids[(k + n) % (4 * n)]));
      for (const k of [0.3, n + 0.5, 4 * n - 0.2]) expect(ringPosition(r, ringAngle(r, k))).toBeCloseTo(k, 6);
    }
  });
  it('un quarto di giro porta ogni pallino esattamente sulla sua nuova casella', () => {
    for (const m of all(n)) for (let i = 0; i < 6 * n * n; i++) {
      const a = movingPoint(n, i, m.axis, m.layer, 1), b = d.points[g.quarter[m.axis][m.layer][i]];
      expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(1e-9);
    }
  });
  it('i pallini non si sovrappongono e le facce visibili stanno dentro il cerchio piu\' piccolo', () => {
    for (let i = 0; i < d.points.length; i++) {
      for (let j = 0; j < i; j++) expect(Math.hypot(d.points[i][0] - d.points[j][0], d.points[i][1] - d.points[j][1])).toBeGreaterThan(2 * d.dot);
      const s = g.stickers[i], c = CENTERS[s.axis], q = Math.hypot(d.points[i][0] - c[0], d.points[i][1] - c[1]);
      if (s.sign > 0) expect(q).toBeLessThan(radius(n, offset(n, n - 1))); else expect(q).toBeGreaterThan(radius(n, offset(n, 0)));
    }
  });
  it('mescolare e ripercorrere a ritroso riporta al cubo risolto', () => {
    for (let k = 0; k < 30; k++) {
      const ms = scramble(n, rng(k)), s = applyMoves(n, solved(n), ms);
      expect(isSolved(n, s)).toBe(false);
      expect(simplify(ms)).toHaveLength(ms.length);
      expect(applyMoves(n, s, simplify(invertAll(ms)))).toEqual(solved(n));
    }
  });
  it('la semplificazione non cambia il risultato', () => {
    const r = rng(9);
    for (let k = 0; k < 50; k++) {
      const ms: Move[] = Array.from({ length: 40 }, () => ({ axis: Math.floor(r() * 3) as Axis, layer: Math.floor(r() * n), turns: 1 + Math.floor(r() * 3) }));
      const s = simplify(ms);
      expect(s.length).toBeLessThanOrEqual(ms.length);
      expect(applyMoves(n, solved(n), s)).toEqual(applyMoves(n, solved(n), ms));
      expect(simplify([...ms, ...invertAll(ms)])).toHaveLength(0);
    }
  });
  it('la notazione si legge e si scrive senza perdite', () => {
    for (const m of all(n)) for (const turns of [1, 2, 3]) expect(parse(n, notation(n, { ...m, turns }))).toEqual({ ...m, turns });
  });
  it('risolto vale in qualunque orientamento', () => {
    const turnWhole = Array.from({ length: n }, (_, layer) => ({ axis: 1 as Axis, layer, turns: 1 }));
    expect(isSolved(n, applyMoves(n, solved(n), turnWhole))).toBe(true);
  });
});

describe('fatti noti sul cubo 3x3', () => {
  it('ordini delle sequenze: R U = 105, R U\' = 63, R U R\' U\' = 6', () => {
    expect(order(3, 'R U')).toBe(105);
    expect(order(3, "R U'")).toBe(63);
    expect(order(3, "R U R' U'")).toBe(6);
  });
  it('R sposta F in U: verso delle facce corretto', () => {
    const s = applyMoves(3, solved(3), parseAll(3, 'R'));
    expect(Math.floor(s[2] / 9)).toBe(2); // in alto a destra di U ora c'e' il colore di F
  });
});

describe('risolutore 3x3', () => {
  it('risolve 24 mescolate, anche con i centri spostati, entro 23 mosse', () => {
    const lengths: number[] = [];
    for (let k = 0; k < 24; k++) {
      const r = rng(1000 + k), ms = scramble(3, r);
      if (k % 2) ms.push({ axis: (k % 3) as Axis, layer: 1, turns: 1 + (k % 3) });
      const s = applyMoves(3, solved(3), ms), sol = solve3(s, 600) as Move[];
      expect(sol).not.toBeNull();
      expect(isSolved(3, applyMoves(3, s, sol))).toBe(true);
      lengths.push(sol.length);
    }
    console.log('mosse: media', lengths.reduce((a, b) => a + b) / 24, 'massimo', Math.max(...lengths));
    expect(Math.max(...lengths)).toBeLessThanOrEqual(23);
  }, 60000);
  it('casi limite: cubo risolto, una mossa, superflip', () => {
    expect(solve3(solved(3))).toEqual([]);
    expect(solve3(applyMove(3, solved(3), parse(3, 'R')), 50)).toHaveLength(1);
    const flip = parseAll(3, "U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2");
    const s = applyMoves(3, solved(3), flip), sol = solve3(s, 1500) as Move[];
    expect(isSolved(3, applyMoves(3, s, sol))).toBe(true);
    expect(sol.length).toBeGreaterThanOrEqual(20); // e' provato che ne servono 20
  }, 20000);
  it('rifiuta un cubo impossibile', () => {
    const s = solved(3); [s[5], s[10]] = [s[10], s[5]]; // uno spigolo girato da solo
    expect(solve3(s)).toBeNull();
  });
});

describe('la foto di partenza', () => {
  it('i 54 pallini letti dalla foto formano un cubo legale e risolvibile', () => {
    // corrispondenza pallino -> casella con la sola geometria del diagramma: centro e scala misurati sulla foto
    const d = diagram(3), scale = 137, colors: number[] = Array(54).fill(-1);
    for (const [x, y, c] of foto as [number, number, string][]) {
      const p = [(x - 902) / scale, (y - 894) / scale];
      let k = 0, best = Infinity;
      d.points.forEach((q, i) => { const e = Math.hypot(q[0] - p[0], q[1] - p[1]); if (e < best) { best = e; k = i; } });
      expect(colors[k]).toBe(-1);
      colors[k] = 'URFDLB'.indexOf(c);
    }
    const cubie = toCubie(colors);
    expect(cubie).not.toBeNull();
    const s = applyMoves(3, solved(3), parseAll(3, PHOTO_SCRAMBLE));
    expect(Array.from(s, (v) => Math.floor(v / 9))).toEqual(colors); // il pulsante Foto riproduce proprio quella posizione
  });
});

describe('cubo reale inserito a mano', () => {
  const colorsOf = (s: ArrayLike<number>) => Array.from(s, (v) => Math.floor(v / 9));
  const mixed = (k: number) => applyMoves(3, solved(3), scramble(3, rng(k)));

  it('dai soli colori ricostruisce esattamente la posizione, 200 volte', () => {
    for (let k = 0; k < 200; k++) { const s = mixed(k), r = inspect(colorsOf(s), NAMES); expect(r.problem).toBeNull(); expect(r.state).toEqual(s); }
  });
  it('conta gli adesivi mancanti senza segnalare errori', () => {
    expect(inspect(blank(), NAMES)).toMatchObject({ missing: 48, problem: null, state: null });
    const c = colorsOf(mixed(3)); let left = 0;
    for (let i = 0; i < 54; i += 5) if (!isCenter(i)) { c[i] = EMPTY; left++; }
    expect(inspect(c, NAMES)).toMatchObject({ missing: left, problem: null, state: null });
  });
  it('riconosce ogni tipo di errore', () => {
    const base = colorsOf(solved(3)), swap = (...p: number[]) => { const c = [...base]; p.forEach((i, k) => { c[p[(k + 1) % p.length]] = base[i]; }); return inspect(c, NAMES); };
    expect(swap(8, 9, 20).problem).toMatch(/angolo risulta ruotato/);
    expect(swap(5, 10).problem).toMatch(/spigolo risulta ribaltato/);
    expect(swap(10, 19).problem).toMatch(/due pezzi risultano scambiati/); // UR e UF scambiati
    expect(swap(9, 20).problem).toMatch(/ordine inverso/);
    const tooMany = [...base]; tooMany[0] = 1; expect(inspect(tooMany, NAMES).problem).toMatch(/bianco compare 10 volte/);
    const ghost = blank(); ghost[5] = 0; ghost[10] = 3; expect(inspect(ghost, NAMES)).toMatchObject({ bad: [5, 10] }); // blu e verde sono opposti
    const twin = blank(); [twin[5], twin[10], twin[7], twin[19]] = [0, 1, 1, 0]; expect(inspect(twin, NAMES).problem).toMatch(/due volte/);
  });
  it('su colori messi a caso non accetta mai un cubo che il risolutore rifiuta', () => {
    const r = rng(77);
    for (let k = 0; k < 300; k++) {
      const c = colorsOf(mixed(k)), a = Math.floor(r() * 54), b = Math.floor(r() * 54);
      if (isCenter(a) || isCenter(b)) continue;
      [c[a], c[b]] = [c[b], c[a]];
      const rep = inspect(c, NAMES);
      expect(rep.state !== null).toBe(toCubie(c) !== null);
      expect(rep.state === null).toBe(rep.problem !== null);
    }
  });
});

describe('sequenze classiche', () => {
  it('l\'ordine calcolato dai cicli coincide con quello ottenuto ripetendo davvero', () => {
    for (const q of SEQUENCES) expect([q.name, study(q.text).order]).toEqual([q.name, order(3, q.text)]);
  });
  it('vale anche per 60 sequenze casuali, strati centrali compresi', () => {
    const r = rng(5);
    for (let k = 0; k < 60; k++) {
      const text = Array.from({ length: 1 + Math.floor(r() * 9) }, () => 'RUFLDBMES'[Math.floor(r() * 9)] + ['', "'", '2'][Math.floor(r() * 3)]).join(' ');
      expect([text, study(text).order]).toEqual([text, order(3, text)]);
    }
    expect(order(3, "R U F'")).toBe(60);
  });
  it('ordini noti', () => {
    const o = (name: string) => study((SEQUENCES.find((q) => q.name === name) as { text: string }).text).order;
    expect([o('Mossa base'), o('Due facce'), o('Due facce opposte in verso'), o('Ordine massimo'), o('Permutazione T'), o('Superflip')]).toEqual([6, 105, 63, 1260, 2, 2]);
  });
  it('le note descrivono cio\' che la sequenza fa', () => {
    const m = (name: string) => study((SEQUENCES.find((q) => q.name === name) as { text: string }).text).moved;
    expect(m('Ciclo di tre spigoli')).toEqual({ angolo: 0, spigolo: 3, centro: 0 });
    expect(m('Ciclo di tre angoli')).toEqual({ angolo: 3, spigolo: 0, centro: 0 });
    expect(m('Permutazione T')).toEqual({ angolo: 2, spigolo: 2, centro: 0 });
    expect(m('Superflip')).toEqual({ angolo: 0, spigolo: 12, centro: 0 });
  });
  it('legge le sequenze scritte a mano', () => {
    expect(readCustom("RUR’U’")).toEqual({ text: "R U R' U'" });
    expect(readCustom("R2' , U")).toEqual({ text: 'R2 U' });
    expect(readCustom('R x U')).toHaveProperty('error');
    expect(readCustom('  ')).toHaveProperty('error');
  });
});
