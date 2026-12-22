/**
 * Regista della partita: stato, giro in corso, cronologia, strada verso la soluzione, tempo.
 * Le due viste (cubo 3D e diagramma) leggono da qui lo stesso stato e lo stesso angolo: restano allineate per costruzione.
 */
import { applyMove, applyMoves, colorAt, isSolved, solved, type Axis, type Move, type Size, type State } from '../engine/cube';
import { EMPTY, blank, isCenter } from '../engine/paint';
import { advise, type Advice } from '../engine/coach';
import { LESSONS, inFocus, lessonMoves, lessonStart, reached, watched, type Lesson } from '../engine/lessons';
import { NAMES } from '../render/palette';
import { repeated, study, type Study } from '../engine/sequences';
import { PHOTO_SCRAMBLE, invert, invertAll, parseAll, scramble, simplify } from '../engine/moves';
import type { Best, Saved, Slot } from '../storage';

type Kind = 'user' | 'undo' | 'redo' | 'scramble' | 'path' | 'study' | 'lesson' | 'back';
/** gioco normale, inserimento di un cubo reale, studio delle sequenze, lezioni sulla riduzione */
export type Mode = 'gioco' | 'colora' | 'studio' | 'lezione';
export interface LessonRun { data: Lesson; moves: Move[][]; /** passo in corso */ step: number; /** mosse gia' fatte del passo */ sub: number; ended: boolean; /** l'esercizio lo fa chi gioca */ practice: boolean; watch: Set<number> }
export interface StudyRun { text: string; info: Study; /** passo dentro la sequenza */ step: number; /** ripetizioni complete */ reps: number; all: boolean }
/** Giro in corso: `quarters` e' l'angolo attuale in quarti di giro. In trascinamento lo decide il dito, poi l'animazione. */
export interface Turn { axis: Axis; layer: number; quarters: number }
interface Anim { from: number; to: number; t0: number; dur: number; kind: Kind }
export interface LayerRef { axis: Axis; layer: number }
export type Clock = 'ferma' | 'corre' | 'pausa';
export interface Result { ms: number; moves: number; assisted: boolean; record: boolean }

export interface GameHooks { onTurn(): void; onSolved(r: Result): void; /** una sequenza di studio ha riportato il cubo com'era */ onReturn(): void; persist(patch: Partial<Saved>): void }

export class Game {
  n: Size;
  state: State;
  trail: Move[] = [];
  turn: Turn | null = null;
  hover: LayerRef | null = null;
  hoverSticker: number | null = null;
  mode: Mode = 'gioco';
  /** colori inseriti a mano (EMPTY = da fare): valgono solo in modalita' colora */
  paint: number[] = blank(3);
  brush = 0;
  run: StudyRun | null = null;
  lesson: LessonRun | null = null;

  moves = 0;
  playing = false;
  assisted = false;
  clock: Clock = 'ferma';
  path: Move[] | null = null;
  /** seconda strada sui cubi grandi: si puo' passare dalla riduzione al percorso a ritroso e viceversa */
  other: Move[] | null = null;
  route: 'riduzione' | 'ritroso' = 'riduzione';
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
  private fast: { t0: number; from: number; dur: number } | null = null;
  private kept: { undo: Move[]; redo: Move[]; path: Move[] | null; other: Move[] | null; route: Game['route'] } | null = null;
  private told: { state: State; path: Move[]; advice: Advice | null } | null = null;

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
    this.paint = this.saved.paints[this.n] ?? blank(this.n);
    this.trail = s ? s.trail : []; this.moves = s?.moves ?? 0; this.msBase = s?.ms ?? 0;
    this.playing = s?.playing ?? false; this.assisted = s?.assisted ?? false;
    this.clock = this.playing && this.msBase > 0 ? 'pausa' : 'ferma';
    this.undoStack = []; this.redoStack = []; this.path = null; this.other = null; this.done = 0; this.auto = false; this.result = null;
    this.turn = null; this.anim = null; this.queue = []; this.hover = null; this.hoverSticker = null; this.thinking = false; this.ask++;
  }
  store(): void {
    if (this.mode === 'studio' || this.mode === 'lezione') return; // le prove di studio non toccano la partita salvata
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

  setSize(n: Size): void { if (n === this.n) return; this.leaveMode(); this.finish(); this.pauseClock(); this.store(); this.n = n; this.restore(); this.store(); this.changed(); }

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
  play(m: Move): void { if (!this.handsOn || this.thinking || this.scrambling || (this.turn && !this.anim)) return; this.auto = false; this.queue.push({ move: m, kind: 'user' }); this.changed(); }
  undo(): void { const m = this.undoStack[this.undoStack.length - 1]; if (!m || !this.canGrab()) return; this.auto = false; this.queue.push({ move: invert(m), kind: 'undo' }); this.changed(); }
  redo(): void { const m = this.redoStack[this.redoStack.length - 1]; if (!m || !this.canGrab()) return; this.auto = false; this.queue.push({ move: m, kind: 'redo' }); this.changed(); }

  // ---- strada verso la soluzione ---------------------------------------------------------------------------------
  openPath(): void {
    if (this.busy || this.turn || this.solved || this.thinking) return;
    if (this.playing) this.assisted = true;
    const back = simplify(invertAll(this.trail));
    this.done = 0; this.auto = false;
    if (this.n !== 3) {
      this.search((found) => { this.path = found ?? back; this.route = found ? 'riduzione' : 'ritroso'; this.other = found ? back : null; });
      return;
    }
    this.search((found) => { this.path = found && found.length < back.length ? simplify(found) : back; });
  }
  /** Chiede la soluzione al risolutore; se il processo separato non e' disponibile calcola qui. */
  private search(use: (found: Move[] | null) => void): void {
    this.thinking = true; this.changed();
    const id = ++this.ask, state = Array.from(this.state);
    const finish = (found: Move[] | null) => {
      if (id !== this.ask) return;
      this.ask++; this.thinking = false; use(found); this.store(); this.changed();
    };
    const here = () => { this.worker = null; void import('../engine/solve').then((m) => finish(m.solveAny(this.n, Uint8Array.from(state)))).catch(() => finish(null)); };
    try {
      this.worker ??= new Worker(new URL('../solver.worker.ts', import.meta.url), { type: 'module' });
      this.worker.onmessage = (e: MessageEvent<{ id: number; path: Move[] | null }>) => { if (e.data.id === this.ask) finish(e.data.path); };
      this.worker.onerror = here;
      this.worker.postMessage({ id, n: this.n, state });
    } catch { here(); }
  }
  closePath(): void { this.path = null; this.other = null; this.done = 0; this.auto = false; this.thinking = false; this.ask++; this.changed(); }
  /** Passa all'altra strada: entrambe restano valide perche' si aggiornano a ogni mossa. */
  swapRoute(): void { if (!this.other || !this.canGrab()) return; [this.path, this.other] = [this.other, this.path!]; this.route = this.route === 'riduzione' ? 'ritroso' : 'riduzione'; this.auto = false; this.changed(); }
  step(): void { if (this.busy || this.turn || !this.path?.length) return; this.queue.push({ move: this.path[0], kind: 'path' }); this.changed(); }
  toggleAuto(): void { this.auto = !this.auto && !!this.path?.length; if (this.auto) this.step(); this.changed(); }

  // ---- cubo reale inserito a mano ----------------------------------------------------------------------------------
  colorOf(i: number): number {
    if (this.mode === 'colora') return this.paint[i];
    if (this.lesson && !inFocus(this.n, this.lesson.data.focus, i)) return EMPTY; // i pezzi che non contano restano grigi
    return colorAt(this.n, this.state, i);
  }
  openPaint(): void {
    this.leaveMode(); this.finish(); this.closePath(); this.pauseClock(); this.store(); this.result = null; this.mode = 'colora'; this.changed();
  }
  setBrush(c: number): void { this.brush = c; this.changed(); }
  /** Colora una casella; `toggle` svuota quella che ha gia' il colore scelto. */
  dab(i: number, toggle = false): void {
    if (this.mode !== 'colora' || isCenter(this.n, i)) return;
    const c = toggle && this.paint[i] === this.brush ? EMPTY : this.brush;
    if (this.paint[i] === c) return;
    this.paint = this.paint.map((v, k) => (k === i ? c : v)); this.keepPaint(this.paint);
  }
  /** Tutti i colori in una volta, dalla fotocamera. */
  setPaint(colors: number[]): void { if (this.mode === 'colora' && colors.length === this.paint.length) { this.paint = colors; this.keepPaint(colors); } }
  clearPaint(): void { this.paint = blank(this.n); this.keepPaint(null); }
  private keepPaint(v: number[] | null): void { this.saved = { ...this.saved, paints: { ...this.saved.paints, [this.n]: v ?? undefined } }; this.hooks.persist({ paints: this.saved.paints }); this.changed(); }
  /** Il cubo inserito diventa la partita e la strada si apre subito. */
  usePaint(state: State): void {
    this.mode = 'gioco'; this.fresh(true); this.state = state; this.assisted = true;
    this.search((found) => {
      if (!found) { this.reset(); return; }
      this.trail = simplify(invertAll(found)); this.path = simplify(found); this.route = 'riduzione';
    });
  }

  // ---- spiegazione e lezioni ---------------------------------------------------------------------------------------
  /** Che cosa sta succedendo in questo punto della riduzione. */
  advice(): Advice | null {
    if (this.mode !== 'gioco' || this.n === 3 || !this.path || this.route !== 'riduzione') return null;
    if (this.told?.state !== this.state || this.told.path !== this.path) this.told = { state: this.state, path: this.path, advice: advise(this.n, this.state, this.path, NAMES) };
    return this.told.advice;
  }
  /** Caselle da cerchiare nelle due viste. */
  marks(): number[] {
    const w = this.lesson?.watch;
    if (w) return this.lesson!.ended ? [] : Array.from(this.state.keys()).filter((i) => w.has(this.state[i]));
    return this.advice()?.marks ?? [];
  }
  /** Mossa da indicare con le frecce. */
  get nextMove(): Move | null {
    if (this.turn || this.busy) return null;
    const l = this.lesson;
    if (l) return l.practice || l.ended ? null : l.moves[l.step][l.sub];
    return this.path?.[0] ?? null;
  }
  openLesson(id: string): void {
    const data = LESSONS[this.n].find((l) => l.id === id);
    if (!data) return;
    if (this.mode !== 'lezione') { this.leaveMode(); this.suspend(); this.mode = 'lezione'; }
    this.startLesson(data, false);
  }
  private startLesson(data: Lesson, practice: boolean): void {
    this.finish(); this.undoStack = []; this.redoStack = []; this.hover = null; this.hoverSticker = null;
    this.state = lessonStart(this.n, data);
    this.lesson = { data, moves: lessonMoves(this.n, data), step: 0, sub: 0, ended: false, practice, watch: watched(this.n, data) }; this.changed();
  }
  restartLesson(practice = this.lesson?.practice ?? false): void { if (this.lesson) this.startLesson(this.lesson.data, practice); }
  /** Esegue il passo spiegato. */
  lessonNext(): void { const l = this.lesson; if (!l || l.practice || l.ended || this.busy || this.turn) return; l.moves[l.step].slice(l.sub).forEach((move) => this.queue.push({ move, kind: 'lesson' })); this.changed(); }
  /** Riporta all'inizio del passo precedente. */
  lessonBack(): void {
    const l = this.lesson;
    if (!l || l.practice || this.busy || this.turn || l.step === 0) return;
    l.ended = false; l.step--; l.sub = l.moves[l.step].length;
    invertAll(l.moves[l.step]).forEach((move) => this.queue.push({ move, kind: 'back' })); this.changed();
  }
  private taught(m: Move, kind: Kind): void {
    const l = this.lesson!;
    this.hooks.onTurn();
    if (kind === 'lesson') { if (++l.sub >= l.moves[l.step].length) { l.step++; l.sub = 0; if (l.step >= l.moves.length) this.lessonDone(); } }
    else if (kind === 'back') l.sub--;
    else {
      if (kind === 'undo') this.redoStack.push(this.undoStack.pop()!); else { if (kind === 'redo') this.redoStack.pop(); else this.redoStack = []; this.undoStack.push(m); }
      if (reached(this.n, l.data.focus, this.state)) this.lessonDone();
    }
    this.changed();
  }
  private lessonDone(): void {
    const l = this.lesson!, key = `${this.n}:${l.data.id}`;
    l.ended = true; this.hooks.onReturn();
    if (!this.saved.learned.includes(key)) { this.saved = { ...this.saved, learned: [...this.saved.learned, key] }; this.hooks.persist({ learned: this.saved.learned }); }
  }
  learned(): string[] { return this.saved.learned; }

  /** Mette da parte la partita, strada compresa, prima di studio e lezioni. */
  private suspend(): void {
    this.finish(); this.pauseClock(); this.store(); this.result = null;
    this.kept = { undo: this.undoStack, redo: this.redoStack, path: this.path, other: this.other, route: this.route };
    this.closePath();
  }

  // ---- studio delle sequenze ---------------------------------------------------------------------------------------
  openStudy(text: string): void {
    if (this.mode !== 'studio') {
      this.leaveMode(); this.suspend(); this.mode = 'studio';
    }
    this.finish(); this.state = solved(this.n); this.run = { text, info: study(text, this.n), step: 0, reps: 0, all: false }; this.changed();
  }
  /** Esegue la sequenza una volta, oppure finche' il cubo torna com'era. */
  runStudy(all: boolean): void {
    const r = this.run;
    if (!r || this.busy || this.fast) return;
    if (r.reps >= r.info.order) r.reps = 0;
    r.all = all;
    if (all && r.info.moves.length * (r.info.order - r.reps) > 260 && r.step === 0) this.fast = { t0: performance.now(), from: r.reps, dur: Math.min(14000, 5000 + r.info.order * 7) };
    else this.queueStudy();
    this.changed();
  }
  private queueStudy(): void { const r = this.run!; r.info.moves.slice(r.step).forEach((move) => this.queue.push({ move, kind: 'study' })); }
  stopStudy(): void { if (this.run) this.run.all = false; this.fast = null; this.queue = []; this.changed(); }
  get studying(): boolean { return this.mode === 'studio' && (this.busy || this.fast !== null); }

  /** Torna alla partita lasciata in sospeso. */
  leaveMode(): void {
    if (this.mode === 'gioco') return;
    const from = this.mode; this.finish(); this.mode = 'gioco'; this.hover = null; this.hoverSticker = null;
    if (from === 'studio' || from === 'lezione') {
      this.run = null; this.lesson = null; this.restore();
      if (this.kept) { this.undoStack = this.kept.undo; this.redoStack = this.kept.redo; this.path = this.kept.path; this.other = this.kept.other; this.route = this.kept.route; }
      this.kept = null;
    }
    this.changed();
  }

  // ---- trascinamento, comune alle due viste -----------------------------------------------------------------------
  /** Mentre la strada si calcola il cubo resta fermo: una mossa la renderebbe sbagliata. */
  private get handsOn(): boolean { return this.mode === 'gioco' || (this.mode === 'lezione' && !!this.lesson?.practice && !this.lesson.ended); }
  canGrab(): boolean { return this.handsOn && !this.thinking && !this.busy && !this.turn; }
  canHover(): boolean { return !this.busy && !this.turn; }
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
  private finish(): void { this.turn = null; this.anim = null; this.queue = []; this.auto = false; this.fast = null; }

  update(now: number): void {
    if (this.fast && this.run) {
      // ordini alti: si applicano intere ripetizioni a ogni fotogramma, senza animare i singoli giri
      const { t0, from, dur } = this.fast, r = this.run, goal = from + Math.floor((r.info.order - from) * Math.min(1, Math.max(0, (now - t0) / dur)));
      if (goal > r.reps) { this.state = repeated(r.info, this.state, goal - r.reps); r.reps = goal; this.hooks.onTurn(); this.changed(); }
      if (r.reps >= r.info.order) { this.fast = null; r.all = false; this.hooks.onReturn(); this.changed(); }
      return;
    }
    if (!this.anim && !this.turn && this.queue.length) {
      const { move, kind } = this.queue.shift()!;
      const to = move.turns === 3 ? -1 : move.turns, unit = kind === 'scramble' ? 55 : kind === 'path' ? (this.auto ? (this.n > 3 ? 220 : 330) : 280) : kind === 'study' ? this.studyPace() : kind === 'lesson' ? 420 : kind === 'back' ? 200 : 170;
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
    if (kind === 'study') { this.studied(); return; }
    if (this.mode === 'lezione') { this.taught(m, kind); return; }
    this.trail = simplify([...this.trail, m]);
    if (kind !== 'scramble') {
      this.result = null;
      if (kind === 'undo') { this.redoStack.push(this.undoStack.pop()!); this.moves = Math.max(0, this.moves - 1); }
      else { if (kind === 'redo') this.redoStack.pop(); else this.redoStack = []; this.undoStack.push(m); this.moves++; }
      if (this.playing) this.startClock();
      // Qualunque mossa si faccia, la strada resta valida: si antepone il suo inverso e si semplifica.
      // Se la mossa era quella suggerita, le due si annullano e la strada si accorcia da sola.
      if (this.path) { const before = this.path.length; this.path = simplify([invert(m), ...this.path]); if (this.path.length < before) this.done++; if (this.other) this.other = simplify([invert(m), ...this.other]); }
    }
    if (this.solved) this.finished(kind);
    else if (this.auto && kind === 'path' && this.path?.length) this.queue.push({ move: this.path[0], kind: 'path' });
    if (kind !== 'scramble') { this.hooks.onTurn(); this.store(); }
    else { if (this.queue.length % 3 === 0) this.hooks.onTurn(); if (!this.queue.length) this.store(); }
    this.changed();
  }

  private studyPace(): number { const r = this.run!; return r.all ? Math.max(60, Math.min(260, 14000 / (r.info.moves.length * r.info.order))) : 300; }
  private studied(): void {
    const r = this.run!;
    this.hooks.onTurn(); r.step++;
    if (r.step >= r.info.moves.length) {
      r.step = 0; r.reps++;
      if (r.reps >= r.info.order) { r.all = false; this.hooks.onReturn(); } else if (r.all) this.queueStudy();
    }
    this.changed();
  }

  private finished(kind: Kind): void {
    if (kind === 'scramble') return;
    this.trail = []; this.path = null; this.other = null; this.done = 0; this.auto = false;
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
