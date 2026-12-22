import { describe, expect, it } from 'vitest';
import { applyMove, applyMoves, isSolved, solved, type Move, type Size } from '../src/engine/cube';
import { advise, centersDone, joined, paletteOf, parts } from '../src/engine/coach';
import { LESSONS, inFocus, lessonMoves, lessonStart, reached, watched } from '../src/engine/lessons';
import { invert, parseAll, scramble, simplify } from '../src/engine/moves';
import { LAST, PAIRING, solveBig } from '../src/engine/reduce';
import { NAMES } from '../src/render/palette';

const rng = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
const big: Size[] = [4, 5];

describe.each(big)('spiegazione della riduzione sul %i', (n) => {
  it('conta i pezzi giusti', () => {
    expect(parts(n).centers).toHaveLength(n === 4 ? 24 : 48); expect(parts(n).edges).toHaveLength(12);
    const c = paletteOf(n, solved(n)); expect(joined(n, c).size).toBe(12); expect(centersDone(n, c)).toBe(true);
    expect(joined(n, paletteOf(n, applyMoves(n, solved(n), parseAll(n, "R U F' L2 D")))).size).toBe(12); // le facce non dividono gli spigoli
    expect(joined(n, paletteOf(n, applyMoves(n, solved(n), parseAll(n, '2R')))).size).toBe(8);
  });
  it('ad ogni passo dice il vero: avanzamenti, promesse mantenute, tappe complete', () => {
    for (let k = 0; k < 6; k++) {
      let s = applyMoves(n, solved(n), scramble(n, rng(900 + k))), path = solveBig(n, paletteOf(n, s), 0) as Move[]; const seen = new Set<string>();
      while (path.length) {
        const a = advise(n, s, path, NAMES)!; seen.add(a.title);
        expect(a.text).not.toMatch(/undefined|NaN/); expect(a.done).toBeLessThanOrEqual(a.total);
        const promise = /^Fra (\d+) moss[ae]/.exec(a.text);
        if (promise) {
          const q = Number(promise[1]), later = paletteOf(n, applyMoves(n, s, path.slice(0, q))), before = joined(n, paletteOf(n, s)); expect(centersDone(n, later)).toBe(true);
          const fresh = [...joined(n, later)].filter((p) => !before.has(p)); expect(fresh.length).toBeGreaterThan(0);
          for (const p of fresh.slice(0, 3)) expect(a.text).toContain(`${NAMES[Math.floor(p / 6)]}-${NAMES[p % 6]}`);
          if (fresh.length > 3) expect(a.text).toContain(`si uniscono ${fresh.length} spigoli`);
          expect(a.marks).toHaveLength(Math.min(3, fresh.length) * (n - 2) * 2);
        }
        const phase = path[0].phase as number, m = path[0];
        if (phase >= PAIRING && (path.length === 1 || phase === LAST)) { expect(joined(n, paletteOf(n, s)).size).toBe(phase === LAST ? 12 : joined(n, paletteOf(n, s)).size); }
        if (phase === LAST) { expect(centersDone(n, paletteOf(n, s))).toBe(true); expect(m.layer === 0 || m.layer === n - 1).toBe(true); }
        const next = path[1]?.phase;
        s = applyMove(n, s, m); path = path.slice(1);
        if (next !== undefined && next !== phase && phase < 2) { const b = advise(n, applyMove(n, s, invert(m)), [m, ...path], NAMES)!; expect(b.total).toBeGreaterThan(0); }
      }
      expect(isSolved(n, s)).toBe(true);
      expect([...seen]).toEqual(expect.arrayContaining(['Centri, passaggio 1 di 3', 'Spigoli', 'Finale']));
    }
  }, 60000);
  it('una mossa sbagliata diventa una correzione, una mossa a meta\' resta nella tappa', () => {
    const s = applyMoves(n, solved(n), scramble(n, rng(7))), path = solveBig(n, paletteOf(n, s), 0) as Move[];
    const off: Move = { axis: ((path[0].axis + 1) % 3) as Move['axis'], layer: 0, turns: 1 };
    expect(advise(n, applyMove(n, s, off), simplify([invert(off), ...path]), NAMES)?.title).toBe('Correzione');
    const two = path.findIndex((m) => m.turns === 2), half = simplify([invert({ ...path[two], turns: 1, phase: undefined } as Move), ...path.slice(two)]); expect(half[0].phase).toBe(path[two].phase);
  });
});

describe.each(big)('lezioni sul %i', (n) => {
  it('ogni esempio parte incompleto e la manovra lo completa', () => {
    for (const l of LESSONS[n]) {
      const start = lessonStart(n, l), moves = lessonMoves(n, l);
      expect([l.id, isSolved(n, applyMoves(n, start, moves.flat()))]).toEqual([l.id, true]);
      if (l.id !== 'pezzi') { expect([l.id, reached(n, l.focus, start)]).toEqual([l.id, false]); expect(watched(n, l).size).toBeGreaterThan(0); }
      expect(l.steps.every((x) => x.text.length > 20)).toBe(true);
    }
  });
  const run = (id: string) => { const l = LESSONS[n].find((x) => x.id === id)!; let s = lessonStart(n, l); return [s, ...lessonMoves(n, l).map((m) => (s = applyMoves(n, s, m)))].map((x) => ({ s: x, c: paletteOf(n, x) })); };
  const off = (c: number[]) => parts(n).centers.filter((i) => c[i] !== Math.floor(i / (n * n)));
  const e = n * n;
  it('barrette: una arancione sopra e una blu davanti; dopo 2R la blu e\' sopra, dopo U2 la colonna di lavoro e\' arancione', () => {
    const [a, b, c] = run('centri'), bar = n - 2;
    expect(off(a.c).filter((i) => i < e && a.c[i] === 2)).toHaveLength(bar); expect(off(a.c).filter((i) => Math.floor(i / e) === 2 && a.c[i] === 0)).toHaveLength(bar); expect(off(a.c)).toHaveLength(2 * bar);
    const column = (x: number[], q: number) => Array.from({ length: bar }, (_, r) => x[(r + 1) * n + q]);
    expect(column(b.c, n - 2).every((v) => v === 0)).toBe(true); expect(column(b.c, 1).every((v) => v === 2)).toBe(true);
    expect(Array.from({ length: bar }, (_, r) => b.c[5 * e + (r + 1) * n + 1]).every((v) => v === 0)).toBe(true); // la blu di sopra e' parcheggiata dietro
    expect(column(c.c, 1).every((v) => v === 0)).toBe(true); expect(column(c.c, n - 2).every((v) => v === 2)).toBe(true);
  });
  it('commutatori: sopra A cambia una sola casella, B vi porta il centro sbagliato, alla fine del terzo passo tutto e\' a posto', () => {
    for (const id of n === 4 ? ['ultimo'] : ['ultimo', 'croce']) {
      const r = run(id), l = LESSONS[n].find((x) => x.id === id)!, A = applyMoves(n, solved(n), lessonMoves(n, l)[0]);
      const active = parts(n).centers.filter((i) => i < e && A[i] !== i); expect(active).toHaveLength(1);
      expect(off(r[0].c).filter((i) => i < e)).toHaveLength(1); expect(off(r[2].c).filter((i) => i < e)).toEqual(active); expect(centersDone(n, r[3].c)).toBe(true);
    }
  });
  it('spigoli: 2U\' completa arancione-blu davanti a destra, R U R\' lo mette sopra e fa scendere uno diviso, 2U unisce gli altri', () => {
    const [a, b, c, d] = run('spigoli'), orangeBlue = 0 * 6 + 2;
    const slot = (x: { c: number[] }, f: number, g: number) => parts(n).edges.find(({ at }) => Math.floor(at[0][0] / e) === f && Math.floor(at[0][1] / e) === g)!.at.map(([p, q]) => [x.c[p], x.c[q]].sort().join());
    const whole = (v: string[]) => new Set(v).size === 1;
    expect(joined(n, a.c).size).toBe(9); expect(centersDone(n, a.c)).toBe(true);
    expect(joined(n, a.c).has(orangeBlue)).toBe(false); expect(joined(n, b.c).has(orangeBlue)).toBe(true); expect(whole(slot(b, 1, 2))).toBe(true); expect(centersDone(n, b.c)).toBe(false);
    expect(joined(n, c.c).has(orangeBlue)).toBe(true); expect(whole(slot(c, 1, 2))).toBe(false); expect(parts(n).edges.some(({ at }) => Math.floor(at[0][0] / e) === 0 && at.every(([p, q]) => [c.c[p], c.c[q]].sort().join() === '0,2'))).toBe(true);
    expect(joined(n, d.c).size).toBe(12); expect(centersDone(n, d.c)).toBe(true);
  });
  it('ultimi due: in partenza sono divisi solo i due davanti; la sequenza centrale tocca un solo spigolo del piano', () => {
    const [a, b, c] = run('ultimi'); expect(joined(n, a.c).size).toBe(10);
    const middle = parts(n).edges.filter(({ at }) => at.every(([p, q]) => ![0, 3].includes(Math.floor(p / e)) && ![0, 3].includes(Math.floor(q / e)))); expect(middle).toHaveLength(4);
    const changed = middle.filter(({ at }) => at.some(([p, q]) => b.c[p] !== c.c[p] || b.c[q] !== c.c[q])); expect(changed).toHaveLength(1);
    const [p] = changed[0].at.map(([x, y]) => [x, y]); expect([Math.floor(p[0] / e), Math.floor(p[1] / e)]).toEqual([1, 2]);
    expect(changed[0].at.map(([x, y]) => `${b.c[x]}${b.c[y]}`).sort()).toEqual(changed[0].at.map(([x, y]) => `${c.c[y]}${c.c[x]}`).sort()); // ribaltato sul posto
  });
  it('parita\': cinque quarti di giro interni, distribuiti come dice il testo', () => {
    const l = LESSONS[n].find((x) => x.id === 'parita')!; expect(lessonMoves(n, l).map((g) => g.filter((m) => m.layer > 0 && m.layer < n - 1 && m.turns !== 2).length)).toEqual([0, 2, 2, 1]);
  });
  it('nei centri si vedono solo i centri', () => { const k = Array.from({ length: 6 * e }, (_, i) => i).filter((i) => inFocus(n, 'centri', i)).length; expect(k).toBe(6 * (n - 2) ** 2); });
});
