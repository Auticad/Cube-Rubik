import { describe, expect, it } from 'vitest';
import { applyMove, applyMoves, geometry, isSolved, solved, type Axis, type Move, type Size } from '../src/engine/cube';
import { notation, parseAll, scramble } from '../src/engine/moves';
import { EMPTY, blank, inspect, isCenter } from '../src/engine/paint';
import { solveBig, wings } from '../src/engine/reduce';
import { SEQUENCES, readCustom, repeated, study } from '../src/engine/sequences';
import { solve3, toCubie } from '../src/engine/solver3';
import { TYPICAL, balanced, classify, type RGB } from '../src/engine/vision';
import { NAMES } from '../src/render/palette';

const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const colorsOf = (n: number, s: ArrayLike<number>) => Array.from(s, (v) => Math.floor(v / (n * n)));
const mixed = (n: number, k: number) => applyMoves(n, solved(n), scramble(n, rng(k)));
const sizes: Size[] = [3, 4, 5];

describe('risolutore per riduzione', () => {
  it.each([[4, 25, 85], [5, 14, 135]])('%i: risolve %i mescolate entro %i mosse', (n, many, limit) => {
    const L: number[] = [];
    for (let k = 0; k < many; k++) {
      let s = mixed(n, 500 + k);
      if (n === 5 && k % 3 === 0) s = applyMove(n, s, { axis: (k % 2) as Axis, layer: 2, turns: 1 }); // anche con i centri spostati
      const sol = solveBig(n, colorsOf(n, s), 0) as Move[];
      expect(sol).not.toBeNull(); expect(isSolved(n, applyMoves(n, s, sol))).toBe(true); L.push(sol.length);
      const phases = sol.map((m) => m.phase as number); expect(phases).toEqual([...phases].sort()); // le tappe sono in ordine
    }
    console.log(n, 'media', L.reduce((a, b) => a + b, 0) / many, 'max', Math.max(...L));
    expect(Math.max(...L)).toBeLessThanOrEqual(limit);
  }, 120000);
  it('casi limite: risolto, due mosse, le parita\'', () => {
    for (const n of [4, 5] as Size[]) {
      expect(solveBig(n, colorsOf(n, solved(n)))).toEqual([]);
      expect(solveBig(n, colorsOf(n, applyMoves(n, solved(n), parseAll(n, "2R U'"))))).toHaveLength(2);
      for (const q of SEQUENCES[n]) { const s = applyMoves(n, solved(n), parseAll(n, q.text)), sol = solveBig(n, colorsOf(n, s), 0) as Move[]; expect([q.name, isSolved(n, applyMoves(n, s, sol))]).toEqual([q.name, true]); }
    }
  }, 60000);
  it('i pezzi laterali sono 24 e ogni mossa ne conserva l\'ordine degli adesivi', () => {
    for (const n of [4, 5]) {
      const w = new Set(wings(n).map((p) => p.join())); expect(w.size).toBe(24);
      for (const row of geometry(n).quarter) for (const p of row) for (const [a, b] of wings(n)) expect(w.has(`${p[a]},${p[b]}`)).toBe(true);
    }
  });
});

describe.each(sizes)('cubo reale %i', (n) => {
  it('dai soli colori ricostruisce una posizione valida con gli stessi colori', () => {
    for (let k = 0; k < 60; k++) {
      let s = mixed(n, k);
      if (n === 4) s = applyMoves(n, s, [0, 1, 2, 3].map((layer) => ({ axis: (k % 3) as Axis, layer, turns: 1 + (k % 3) }))); // in qualunque verso
      const c = colorsOf(n, s), r = inspect(n, c, NAMES);
      expect(r.problem).toBeNull(); expect(colorsOf(n, r.state as Uint8Array)).toEqual(c); expect(new Set(r.state).size).toBe(6 * n * n);
      if (n === 3) expect(r.state).toEqual(s);
    }
  });
  it('conta gli adesivi mancanti senza segnalare errori', () => {
    expect(inspect(n, blank(n), NAMES)).toMatchObject({ missing: 6 * n * n - (n % 2 ? 6 : 0), problem: null, state: null });
    const c = colorsOf(n, mixed(n, 3)); let left = 0;
    for (let i = 0; i < c.length; i += 5) if (!isCenter(n, i)) { c[i] = EMPTY; left++; }
    expect(inspect(n, c, NAMES)).toMatchObject({ missing: left, problem: null, state: null });
  });
  it('uno scambio di due colori viene accettato solo se produce un cubo che il risolutore risolve', () => {
    const r = rng(77); let ok = 0;
    for (let k = 0; k < 200; k++) {
      const c = colorsOf(n, mixed(n, k % 9)), a = Math.floor(r() * c.length), b = Math.floor(r() * c.length);
      if (isCenter(n, a) || isCenter(n, b)) continue;
      const same = c[a] === c[b]; [c[a], c[b]] = [c[b], c[a]];
      const rep = inspect(n, c, NAMES);
      expect(rep.state === null).toBe(rep.problem !== null);
      if (n === 3) expect(rep.state !== null).toBe(toCubie(c) !== null);
      if (rep.state && !same && ok < 6) { ok++; const s = rep.state, sol = (n === 3 ? solve3(s, 100) : solveBig(n, colorsOf(n, s), 0)) as Move[]; expect(isSolved(n, applyMoves(n, s, sol))).toBe(true); }
    }
  }, 60000);
});

describe('errori nei colori inseriti', () => {
  it('3x3: ogni tipo di errore ha il suo messaggio', () => {
    const base = colorsOf(3, solved(3)), swap = (...p: number[]) => { const c = [...base]; p.forEach((i, k) => { c[p[(k + 1) % p.length]] = base[i]; }); return inspect(3, c, NAMES); };
    expect(swap(8, 9, 20).problem).toMatch(/angolo risulta ruotato/);
    expect(swap(5, 10).problem).toMatch(/spigolo risulta ribaltato/);
    expect(swap(10, 19).problem).toMatch(/due pezzi risultano scambiati/);
    expect(swap(9, 20).problem).toMatch(/ordine inverso/);
    const tooMany = [...base]; tooMany[0] = 1; expect(inspect(3, tooMany, NAMES).problem).toMatch(/bianco compare 10 volte/);
    const ghost = blank(3); ghost[5] = 0; ghost[10] = 3; expect(inspect(3, ghost, NAMES)).toMatchObject({ bad: [5, 10], problem: 'Nel cubo non esiste uno spigolo blu, verde.' });
    const twin = blank(3); [twin[5], twin[10], twin[7], twin[19]] = [0, 1, 1, 0]; expect(inspect(3, twin, NAMES).problem).toMatch(/due volte/);
  });
  it('4x4: uno spigolo ribaltato o scambiato e\' legale, un angolo ruotato no', () => {
    for (const q of SEQUENCES[4].slice(0, 2)) expect(inspect(4, colorsOf(4, applyMoves(4, solved(4), parseAll(4, q.text))), NAMES).problem).toBeNull();
    const c = colorsOf(4, solved(4)); [c[15], c[16], c[35]] = [c[16], c[35], c[15]]; expect(inspect(4, c, NAMES).problem).toMatch(/angolo risulta ruotato/);
    const d = colorsOf(4, solved(4)); [d[7], d[18]] = [d[18], d[7]]; expect(inspect(4, d, NAMES).problem).toMatch(/due volte/); // un pezzo laterale non puo' ribaltarsi da solo
  });
  it('5x5: distingue centri a croce e centri d\'angolo', () => {
    const c = colorsOf(5, solved(5)); [c[6], c[25 + 7]] = [c[25 + 7], c[6]]; expect(inspect(5, c, NAMES).problem).toMatch(/centri di colore/);
  });
});

describe('lettura dei colori dalle immagini', () => {
  const lin = (v: number) => (v / 255) ** 2.2, gam = (v: number) => Math.round(255 * Math.min(1, Math.max(0, v)) ** (1 / 2.2));
  /** Luce colorata, faccia piu' o meno in ombra, sfumatura e rumore: cio' che cambia da una stanza all'altra. */
  const shoot = (n: number, colors: number[], light: RGB, r: () => number, noise: number, paint: RGB[] = TYPICAL): RGB[][] => Array.from({ length: 6 }, (_, f) => {
    const face = 0.55 + 0.6 * r(), slope = (r() - 0.5) * 0.35;
    return Array.from({ length: n * n }, (_, k): RGB => {
      const g = face * (1 + slope * ((k % n) / (n - 1) - 0.5)), c = paint[colors[f * n * n + k]];
      return c.map((v, q) => gam(lin(v) * light[q] * g) + Math.round((r() - 0.5) * 2 * noise)).map((v) => Math.min(255, Math.max(0, v))) as RGB;
    });
  });
  const LIGHTS: Record<string, RGB> = { neutra: [1, 1, 1], calda: [1.15, 0.9, 0.62], fredda: [0.82, 0.95, 1.15], verdastra: [0.88, 1.05, 0.85] };
  it.each(Object.keys(LIGHTS))('luce %s: legge senza errori 30 cubi per formato', (name) => {
    const r = rng(4);
    for (const n of sizes) for (let k = 0; k < 30; k++) { const c = colorsOf(n, mixed(n, k)); expect(classify(shoot(n, c, LIGHTS[name], r, 8), n)).toEqual(c); }
  });
  it('tinte di cubi diversi: vernice classica, plastica viva, adesivi sbiaditi', () => {
    const PAINTS: Record<string, RGB[]> = {
      classica: [[0, 70, 173], [255, 255, 255], [255, 88, 0], [0, 155, 72], [255, 213, 0], [183, 18, 52]],
      viva: [[40, 110, 225], [240, 240, 240], [255, 125, 50], [60, 200, 90], [235, 230, 60], [230, 45, 55]],
      sbiadita: [[60, 95, 150], [215, 212, 200], [225, 130, 70], [70, 140, 95], [220, 195, 80], [170, 55, 60]]
    };
    const r = rng(14), wrong: Record<string, number> = {};
    for (const [name, paint] of Object.entries(PAINTS)) for (const [lamp, light] of Object.entries(LIGHTS)) for (const n of sizes) for (let k = 0; k < 10; k++) {
      const c = colorsOf(n, mixed(n, k)), got = classify(shoot(n, c, light, r, 8, paint), n);
      const e = got.filter((v, i) => v !== c[i]).length; if (e) wrong[`${name} ${lamp} ${n}`] = (wrong[`${name} ${lamp} ${n}`] ?? 0) + e;
    }
    expect(wrong).toEqual({});
  });
  it('l\'assegnazione bilanciata ha costo minimo (confronto con tutte le alternative)', () => {
    const r = rng(8);
    for (let k = 0; k < 20; k++) {
      const cost = Array.from({ length: 6 }, () => Array.from({ length: 6 }, () => r())), sum = (p: number[]) => p.reduce((s, c, i) => s + cost[i][c], 0);
      let best = Infinity; const go = (p: number[]) => { if (p.length === 6) { best = Math.min(best, sum(p)); return; } for (let c = 0; c < 6; c++) if (!p.includes(c)) go([...p, c]); }; go([]);
      const got = balanced(cost, 1); expect(new Set(got).size).toBe(6); expect(sum(got)).toBeCloseTo(best, 9);
    }
  });
});

describe('sequenze di studio', () => {
  /** Ripete davvero la sequenza finche' i colori tornano quelli di partenza. */
  const order = (n: number, text: string) => { const ms = parseAll(n, text), start = colorsOf(n, solved(n)).join(); let s = solved(n), k = 0; do { s = applyMoves(n, s, ms); k++; } while (colorsOf(n, s).join() !== start); return k; };
  it.each(sizes)('%i: l\'ordine calcolato dai cicli coincide con quello ottenuto ripetendo', (n) => {
    for (const q of SEQUENCES[n]) expect([q.name, study(q.text, n).order]).toEqual([q.name, order(n, q.text)]);
    const r = rng(5 + n);
    for (let k = 0; k < 40; k++) {
      const text = Array.from({ length: 1 + Math.floor(r() * 6) }, () => notation(n, { axis: Math.floor(r() * 3) as Axis, layer: Math.floor(r() * n), turns: 1 + Math.floor(r() * 3) })).join(' '), o = study(text, n).order;
      if (o < 3000) expect([text, o]).toEqual([text, order(n, text)]);
    }
  });
  it('ordini noti del 3x3', () => { const o = (t: string) => study(t).order; expect([o("R U R' U'"), o('R U'), o("R U'"), o("R U2 D' B D'")]).toEqual([6, 105, 63, 1260]); });
  it('le note descrivono cio\' che la sequenza fa', () => {
    const m = (n: Size, name: string) => study((SEQUENCES[n].find((q) => q.name === name) as { text: string }).text, n).moved, no = { angolo: 0, spigolo: 0, laterale: 0, centro: 0 };
    expect(m(3, 'Ciclo di tre spigoli')).toEqual({ ...no, spigolo: 3 }); expect(m(3, 'Ciclo di tre angoli')).toEqual({ ...no, angolo: 3 });
    expect(m(3, 'Permutazione T')).toEqual({ ...no, angolo: 2, spigolo: 2 }); expect(m(3, 'Superflip')).toEqual({ ...no, spigolo: 12 }); expect(m(3, 'Ciclo di centri')).toEqual({ ...no, centro: 6 });
    expect(m(4, 'Prima parità')).toEqual({ ...no, laterale: 2 }); expect(m(4, 'Seconda parità')).toEqual({ ...no, laterale: 4 });
    expect(m(4, 'Ciclo di tre centri')).toEqual({ ...no, centro: 3 }); expect(m(4, 'Ciclo di tre pezzi di spigolo')).toEqual({ ...no, laterale: 3 });
    for (const n of [4, 5] as Size[]) expect(m(n, 'Due strati interni').angolo).toBe(0);
    expect(Object.entries(m(4, 'Commutatore interno')).filter(([, v]) => v).map(([k]) => k)).toEqual(['centro']);
    expect(m(5, 'Parità degli spigoli')).toEqual({ ...no, laterale: 2 }); expect(m(5, 'Ciclo di tre spigoli laterali')).toEqual({ ...no, laterale: 3 });
    expect(m(5, 'Commutatore centrale')).toEqual({ ...no, centro: 6 });
    const kinds = (name: string) => { const t = study((SEQUENCES[5].find((q) => q.name === name) as { text: string }).text, 5).to; return t.flatMap((v, i) => (v !== i ? [i % 25] : [])); };
    expect(kinds("Ciclo di tre centri d'angolo").every((k) => [6, 8, 16, 18].includes(k))).toBe(true); expect(kinds('Ciclo di tre centri a croce').every((k) => [7, 11, 13, 17].includes(k))).toBe(true);
    const chess = colorsOf(5, applyMoves(5, solved(5), parseAll(5, '2R2 2L2 2U2 2D2 2F2 2B2'))); chess.forEach((c, i) => { const f = Math.floor(i / 25), odd = (Math.floor((i % 25) / 5) + (i % 5)) % 2; expect(c).toBe(odd ? (f + 3) % 6 : f); });
    expect(study('2R U', 4).order).toBe(20); expect(study('2R U', 5).order).toBe(140);
    const seven = study('2R U', 5).orbits.filter((o) => o.period % 7 === 0); expect(seven.length > 0 && seven.every((o) => o.kind === 'centro')).toBe(true);
  });
  it('la ripetizione rapida equivale a quella passo passo', () => {
    for (const n of sizes) { const i = study('R U', n); let s = solved(n); for (let k = 1; k <= 40; k++) { s = applyMoves(n, s, i.moves); expect(repeated(i, solved(n), k)).toEqual(s); } }
  });
  it('legge le sequenze scritte a mano', () => {
    expect(readCustom('RUR’U’')).toEqual({ text: "R U R' U'" }); expect(readCustom("R2' , U")).toEqual({ text: 'R2 U' });
    expect(readCustom("Rw U2 2L'", 4)).toEqual({ text: "R 2R U2 2L'" }); expect(readCustom('R2U2', 4)).toEqual({ text: 'R2 U2' }); expect(readCustom('Rw', 3)).toEqual({ text: "R M'" });
    for (const [t, n] of [['R x U', 3], ['  ', 3], ['M', 4], ['7R', 5], ['0R', 4]] as [string, Size][]) expect(readCustom(t, n)).toHaveProperty('error');
  });
});
