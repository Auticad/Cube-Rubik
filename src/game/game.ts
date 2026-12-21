/**
 * Regista della partita: stato, giro in corso, cronologia, strada verso la soluzione, tempo.
 * Le due viste (cubo 3D e diagramma) leggono da qui lo stesso stato e lo stesso angolo: restano allineate per costruzione.
 */
import { applyMove, applyMoves, isSolved, solved, type Axis, type Move, type Size, type State } from '../engine/cube';
import { PHOTO_SCRAMBLE, invert, invertAll, parseAll, scramble, simplify } from '../engine/moves';
import type { Best, Saved, Slot } from '../storage';

type Kind = 'user' | 'undo' | 'redo' | 'scramble' | 'path';
/** Giro in corso: `quarters` e' l'angolo attuale in quarti di giro. In trascinamento lo decide il dito, poi l'animazione. */
export interface Turn { axis: Axis; layer: number; quarters: number }
interface Anim { from: number; to: number; t0: number; dur: number; kind: Kind }
export interface LayerRef { axis: Axis; layer: number }
export type Clock = 'ferma' | 'corre' | 'pausa';
export interface Result { ms: number; moves: number; assisted: boolean; record: boolean }

export interface GameHooks { onTurn(): void; onSolved(r: Result): void; persist(patch: Partial<Saved>): void }

export class Game {
  n: Size;
  state: State;
  trail: Move[] = [];
  turn: Turn | null = null;
  hover: LayerRef | null = null;
  hoverSticker: number | null = null;

  moves = 0;
  playing = false;
  assisted = false;
  clock: Clock = 'ferma';
  path: Move[] | null = null;
  done = 0;
  auto = false;
  thinking = false;
  result: Result | null = null;
  undoStack: Move[] = [];
  redoStack: Move[] = [];

  /** cresce a ogni cambiamento visibile nei comandi: React si aggiorna su questo numero */
  version = 0;
  dirty = true;

  private anim: Anim | null = null;
  private queue: { move: Move; kind: Kind }[] = [];
  private msBase = 0;
  private msStart = 0;
  private listeners = new Set<() => void>();
  private worker: Worker | null = null;
  private ask = 0;

  constructor(private saved: Saved, private hooks: GameHooks) {
    this.n = saved.size;
    this.state = solved(this.n);
    this.restore();
  }

  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  getVersion = () => this.version;
  private changed(): void { this.version++; this.dirty = true; this.listeners.forEach((f) => f()); }

  // ---- memoria -------------------------------------------------------------------------------------------------
  private restore(): void {
    const s = this.saved.slots[this.n];
    this.state = s ? Uint8Array.from(s.state) : solved(this.n);
    this.trail = s ? s.trail : []; this.moves = s?.moves ?? 0; this.msBase = s?.ms ?? 0;
    this.playing = s?.playing ?? false; this.assisted = s?.assisted ?? false;
    this.clock = this.playing && this.msBase > 0 ? 'pausa' : 'ferma';
    this.undoStack = []; this.redoStack = []; this.path = null; this.done = 0; this.auto = false; this.result = null;
    this.turn = null; this.anim = null; this.queue = []; this.hover = null; this.hoverSticker = null; this.thinking = false; this.ask++;
  }
  store(): void {
    const slot: Slot = { state: Array.from(this.state), trail: this.trail, moves: this.moves, ms: this.elapsed(), playing: this.playing, assisted: this.assisted };
    this.saved = { ...this.saved, size: this.n, slots: { ...this.saved.slots, [this.n]: slot } };
    this.hooks.persist({ size: this.n, slots: this.saved.slots, best: this.saved.best });
  }
  best(): Best | undefined { return this.saved.best[this.n]; }

  // ---- tempo ---------------------------------------------------------------------------------------------------
  elapsed(): number { return this.msBase + (this.clock === 'corre' ? performance.now() - this.msStart : 0); }
  private startClock(): void { if (this.clock !== 'corre') { this.msStart = performance.now(); this.clock = 'corre'; } }
  pauseClock(): void { if (this.clock === 'corre') { this.msBase = this.elapsed(); this.clock = 'pausa'; this.store(); this.changed(); } }
  toggleClock(): void { if (this.clock === 'corre') this.pauseClock(); else if (this.clock === 'pausa') { this.startClock(); this.changed(); } }

  // ---- comandi -------------------------------------------------------------------------------------------------
  get busy(): boolean { return this.anim !== null || this.queue.length > 0; }
  get scrambling(): boolean { return this.anim?.kind === 'scramble' || this.queue[0]?.kind === 'scramble'; }
  get solved(): boolean { return isSolved(this.n, this.state); }

  setSize(n: Size): void { if (n === this.n) return; this.finish(); this.pauseClock(); this.store(); this.n = n; this.restore(); this.store(); this.changed(); }

  private fresh(playing: boolean): void {
    this.finish(); this.restoreEmpty(); this.playing = playing; this.changed();
  }
  private restoreEmpty(): void {
    this.state = solved(this.n); this.trail = []; this.moves = 0; this.msBase = 0; this.clock = 'ferma'; this.assisted = false;
    this.undoStack = []; this.redoStack = []; this.closePath(); this.result = null; this.hover = null;
  }
  reset(): void { this.fresh(false); this.store(); }
  mix(): void { this.fresh(true); this.queue = scramble(this.n).map((move) => ({ move, kind: 'scramble' as const })); this.changed(); }
  /** Posizione della foto da cui nasce il progetto: subito pronta, senza animazione. */
  photo(): void {
    if (this.n !== 3) this.setSize(3);
    this.fresh(true);
    this.trail = simplify(parseAll(3, PHOTO_SCRAMBLE)); this.state = applyMoves(3, this.state, this.trail);
    this.store(); this.changed();
  }

  /** Mossa da tastiera. */
  play(m: Move): void { if (this.scrambling || (this.turn && !this.anim)) return; this.auto = false; this.queue.push({ move: m, kind: 'user' }); this.changed(); }
  undo(): void { const m = this.undoStack[this.undoStack.length - 1]; if (!m || this.busy || this.turn) return; this.auto = false; this.queue.push({ move: invert(m), kind: 'undo' }); this.changed(); }
  redo(): void { const m = this.redoStack[this.redoStack.length - 1]; if (!m || this.busy || this.turn) return; this.auto = false; this.queue.push({ move: m, kind: 'redo' }); this.changed(); }

  // ---- strada verso la soluzione ---------------------------------------------------------------------------------
  openPath(): void {
    if (this.busy || this.turn || this.solved || this.thinking) return;
    if (this.playing) this.assisted = true;
    const back = simplify(invertAll(this.trail));
    this.done = 0; this.auto = false;
    if (this.n !== 3) { this.path = back; this.store(); this.changed(); return; }
    this.thinking = true; this.changed();
    const id = ++this.ask;
    const finish = (found: Move[] | null) => {
      if (id !== this.ask) return;
      this.thinking = false; this.path = found && found.length < back.length ? simplify(found) : back; this.store(); this.changed();
    };
    try {
      this.worker ??= new Worker(new URL('../solver.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<{ id: number; path: Move[] | null }>) => { if (e.data.id === this.ask) finish(e.data.path); };
      this.worker.onerror = () => { this.worker = null; finish(null); };
      this.worker.postMessage({ id, state: Array.from(this.state) });
    } catch { finish(null); }
  }
  closePath(): void { this.path = null; this.done = 0; this.auto = false; this.thinking = false; this.ask++; this.changed(); }
  step(): void { if (this.busy || this.turn || !this.path?.length) return; this.queue.push({ move: this.path[0], kind: 'path' }); this.changed(); }
  toggleAuto(): void { this.auto = !this.auto && !!this.path?.length; if (this.auto) this.step(); this.changed(); }

  // ---- trascinamento, comune alle due viste -----------------------------------------------------------------------
  canGrab(): boolean { return !this.busy && !this.turn; }
  grab(axis: Axis, layer: number): void { this.auto = false; this.turn = { axis, layer, quarters: 0 }; this.hover = { axis, layer }; this.changed(); }
  drag(quarters: number): void { if (this.turn && !this.anim) { this.turn.quarters = quarters; this.dirty = true; } }
  /** Rilascio: scatta al quarto piu' vicino; `speed` (quarti al secondo) fa completare il giro a un colpo rapido. */
  release(speed = 0): void {
    if (!this.turn || this.anim) return;
    const q = this.turn.quarters;
    let to = Math.round(q);
    if (Math.abs(speed) > 1.2 && Math.abs(q) > 0.08 && Math.abs(q - to) > 0.08) to = speed > 0 ? Math.ceil(q) : Math.floor(q);
    this.anim = { from: q, to, t0: performance.now(), dur: 60 + 160 * Math.abs(to - q), kind: 'user' };
    this.changed();
  }

  // ---- avanzamento ---------------------------------------------------------------------------------------------
  /** Chiude all'istante cio' che e' in corso (cambio di formato, nuova partita). */
  private finish(): void { this.turn = null; this.anim = null; this.queue = []; this.auto = false; }

  update(now: number): void {
    if (!this.anim && !this.turn && this.queue.length) {
      const { move, kind } = this.queue.shift()!;
      const to = move.turns === 3 ? -1 : move.turns, unit = kind === 'scramble' ? 55 : kind === 'path' ? (this.auto ? 330 : 280) : 170;
      this.turn = { axis: move.axis, layer: move.layer, quarters: 0 };
      this.anim = { from: 0, to, t0: now, dur: unit * (Math.abs(to) === 2 ? 1.5 : 1), kind };
    }
    if (!this.anim || !this.turn) return;
    const a = this.anim, t = a.dur > 0 ? Math.min(1, Math.max(0, (now - a.t0) / a.dur)) : 1;
    this.turn.quarters = a.from + (a.to - a.from) * (t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t));
    this.dirty = true;
    if (t >= 1) this.commit({ axis: this.turn.axis, layer: this.turn.layer, turns: ((a.to % 4) + 4) % 4 }, a.kind);
  }

  private commit(m: Move, kind: Kind): void {
    this.turn = null; this.anim = null;
    if (!m.turns) { this.changed(); return; }
    this.state = applyMove(this.n, this.state, m);
    this.trail = simplify([...this.trail, m]);
    if (kind !== 'scramble') {
      this.result = null;
      if (kind === 'undo') { this.redoStack.push(this.undoStack.pop()!); this.moves = Math.max(0, this.moves - 1); }
      else { if (kind === 'redo') this.redoStack.pop(); else this.redoStack = []; this.undoStack.push(m); this.moves++; }
      if (this.playing) this.startClock();
      // Qualunque mossa si faccia, la strada resta valida: si antepone il suo inverso e si semplifica.
      // Se la mossa era quella suggerita, le due si annullano e la strada si accorcia da sola.
      if (this.path) { const before = this.path.length; this.path = simplify([invert(m), ...this.path]); if (this.path.length < before) this.done++; }
    }
    if (this.solved) this.finished(kind);
    else if (this.auto && kind === 'path' && this.path?.length) this.queue.push({ move: this.path[0], kind: 'path' });
    if (kind !== 'scramble') { this.hooks.onTurn(); this.store(); }
    else { if (this.queue.length % 3 === 0) this.hooks.onTurn(); if (!this.queue.length) this.store(); }
    this.changed();
  }

  private finished(kind: Kind): void {
    if (kind === 'scramble') return;
    this.trail = []; this.path = null; this.done = 0; this.auto = false;
    if (!this.playing) return;
    const ms = this.elapsed(), old = this.saved.best[this.n];
    this.msBase = ms; this.clock = 'ferma'; this.playing = false;
    const record = !this.assisted && (!old || ms < old.ms);
    if (!this.assisted) this.saved = { ...this.saved, best: { ...this.saved.best, [this.n]: { ms: Math.min(ms, old?.ms ?? ms), moves: Math.min(this.moves, old?.moves ?? this.moves) } } };
    this.result = { ms, moves: this.moves, assisted: this.assisted, record };
    this.undoStack = []; this.redoStack = [];
    this.hooks.onSolved(this.result);
  }
}
