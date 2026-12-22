/** Vista a cerchi (canvas 2D). Stesso stato e stesso angolo della vista 3D; trascinando un cerchio si gira lo strato. */
import { geometry, type Axis } from '../engine/cube';
import { diagram, movingPoint, ringAngle, ringPosition, type Pt } from '../engine/diagram';
import type { Game, LayerRef } from '../game/game';
import { COLORS } from './palette';

const LINE = '#97979b', INK = '#2b2c31', LIT = '#e0a400';
interface Target { rings: LayerRef[]; sticker: number | null }

export class Diagram2D {
  dirty = true;
  private w = 0;
  private h = 0;
  private scale = 1;
  private ox = 0;
  private oy = 0;
  private drag: { id: number; x: number; y: number; target: Target; ring: LayerRef | null; pos: number; q: number; speed: number; t: number } | null = null;
  private off: (() => void)[] = [];

  constructor(private canvas: HTMLCanvasElement, private game: Game, private onGesture: () => void) {
    const on = <K extends keyof HTMLElementEventMap>(k: K, f: (e: HTMLElementEventMap[K]) => void) => { canvas.addEventListener(k, f); this.off.push(() => canvas.removeEventListener(k, f)); };
    on('pointerdown', this.down); on('pointermove', this.move); on('pointerup', this.up); on('pointercancel', this.up); on('lostpointercapture', this.up);
    on('pointerleave', () => { if (!this.drag) this.setHover(null); });
  }
  dispose(): void { this.off.forEach((f) => f()); }

  resize(w: number, h: number): void {
    if (w < 2 || h < 2) return;
    const k = Math.min(window.devicePixelRatio || 1, 3);
    this.w = w; this.h = h; this.canvas.width = Math.round(w * k); this.canvas.height = Math.round(h * k); this.dirty = true;
  }
  private fit(): void {
    const b = diagram(this.game.n).bounds, pad = 10;
    this.scale = Math.max(1, Math.min((this.w - 2 * pad) / b.w, (this.h - 2 * pad) / b.h));
    this.ox = this.w / 2 - (b.x + b.w / 2) * this.scale; this.oy = this.h / 2 - (b.y + b.h / 2) * this.scale;
  }
  /** Posizione sullo schermo di una casella: usata anche dalle prove automatiche. */
  screenOf(i: number): Pt { this.fit(); const p = diagram(this.game.n).points[i]; return [this.ox + p[0] * this.scale, this.oy + p[1] * this.scale]; }

  render(): void {
    this.dirty = false;
    const c = this.canvas.getContext('2d'), { game } = this, n = game.n;
    if (!c || !this.w) return;
    this.fit();
    const k = this.canvas.width / this.w, d = diagram(n), g = geometry(n), s = this.scale;
    const X = (p: Pt) => this.ox + p[0] * s, Y = (p: Pt) => this.oy + p[1] * s;
    c.setTransform(k, 0, 0, k, 0, 0); c.clearRect(0, 0, this.w, this.h);
    const turn = game.turn, next = game.nextMove, marks = new Set(game.marks());
    const lit = game.scrambling ? null : turn ?? next ?? game.hover;
    const hs = !turn && !next ? game.hoverSticker : null, thin = Math.max(1.1, s * 0.014);
    const circle = (axis: number, layer: number, width: number, color: string) => {
      const r = d.rings[axis][layer]; c.beginPath(); c.arc(X(r.center), Y(r.center), r.r * s, 0, 2 * Math.PI); c.lineWidth = width; c.strokeStyle = color; c.stroke();
    };
    for (let a = 0; a < 3; a++) for (let l = 0; l < n; l++) circle(a, l, thin, LINE);
    if (hs !== null) { const st = g.stickers[hs]; for (let a = 0; a < 3; a++) if (a !== st.axis) circle(a, st.cell[a], thin * 1.9, INK); }
    if (lit) { circle(lit.axis, lit.layer, thin * 3.4, LIT); circle(lit.axis, lit.layer, thin, '#7d5b00'); }
    if (next) {
      // frecce nei quattro archi liberi fra i gruppi di pallini
      const r = d.rings[next.axis][next.layer], sign = (next.turns === 3 ? -1 : 1) * r.dir, size = Math.max(7, s * 0.075);
      const steps = g.ring[next.axis][next.layer].map((i) => g.stickers[i].face);
      steps.forEach((f, q) => {
        if (f === steps[(q + 1) % steps.length]) return;
        const heads = next.turns === 2 ? [-0.6, 0.6] : [0];
        for (const e of heads) {
          const a = ringAngle(r, q + 0.5) + (e * size) / (r.r * s) * 1.3, x = X(r.center) + r.r * s * Math.cos(a), y = Y(r.center) + r.r * s * Math.sin(a);
          c.save(); c.translate(x, y); c.rotate(a + (sign > 0 ? Math.PI / 2 : -Math.PI / 2));
          c.beginPath(); c.moveTo(size, 0); c.lineTo(-size * 0.7, size * 0.8); c.lineTo(-size * 0.3, 0); c.lineTo(-size * 0.7, -size * 0.8); c.closePath();
          c.lineWidth = 3; c.strokeStyle = '#faf8f4'; c.stroke(); c.fillStyle = INK; c.fill(); c.restore();
        }
      });
    }
    const dot = d.dot * s, draw = (i: number) => {
      const p = turn ? movingPoint(n, i, turn.axis, turn.layer, turn.quarters) : d.points[i];
      c.beginPath(); c.arc(X(p), Y(p), dot - thin * 0.6, 0, 2 * Math.PI); c.fillStyle = COLORS[game.colorOf(i)] ?? '#dedbd3'; c.fill();
      c.lineWidth = i === hs ? thin * 2.6 : thin * 1.25; c.strokeStyle = INK; c.stroke();
      if (marks.has(i)) { // pezzo da seguire: anello scuro interno bordato di bianco
        c.beginPath(); c.arc(X(p), Y(p), dot * 0.56, 0, 2 * Math.PI); c.lineWidth = dot * 0.5; c.strokeStyle = '#fff'; c.stroke(); c.lineWidth = dot * 0.26; c.strokeStyle = INK; c.stroke();
      }
    };
    const moving = (i: number) => !!turn && g.stickers[i].cell[turn.axis] === turn.layer;
    for (let i = 0; i < d.points.length; i++) if (!moving(i)) draw(i);
    if (turn) for (let i = 0; i < d.points.length; i++) if (moving(i)) draw(i);
  }

  // ---- puntamento ------------------------------------------------------------------------------------------------
  private local(e: PointerEvent): Pt { const r = this.canvas.getBoundingClientRect(); return [(e.clientX - r.left - this.ox) / this.scale, (e.clientY - r.top - this.oy) / this.scale]; }

  /** Cosa c'e' sotto il puntatore: un pallino (che sta su due cerchi) oppure il cerchio piu' vicino. */
  private find(p: Pt, touch: boolean): Target | null {
    const n = this.game.n, d = diagram(n), g = geometry(n);
    let best = Infinity, dot = -1;
    d.points.forEach((q, i) => { const e = Math.hypot(q[0] - p[0], q[1] - p[1]); if (e < best) { best = e; dot = i; } });
    if (best <= Math.max(d.dot, touch ? 12 / this.scale : 0)) {
      const s = g.stickers[dot];
      return { sticker: dot, rings: ([0, 1, 2] as Axis[]).filter((a) => a !== s.axis).map((axis) => ({ axis, layer: s.cell[axis] })) };
    }
    let near = Infinity, ring: LayerRef | null = null;
    d.rings.forEach((ls, axis) => ls.forEach((r, layer) => { const e = Math.abs(Math.hypot(p[0] - r.center[0], p[1] - r.center[1]) - r.r); if (e < near) { near = e; ring = { axis: axis as Axis, layer }; } }));
    return ring && near * this.scale <= (touch ? 24 : 9) ? { sticker: null, rings: [ring] } : null;
  }
  private setHover(t: Target | null): void {
    const g = this.game, ring = t && t.sticker === null ? t.rings[0] : null, st = t?.sticker ?? null;
    if (g.hoverSticker === st && g.hover?.axis === ring?.axis && g.hover?.layer === ring?.layer) return;
    g.hoverSticker = st; g.hover = ring; g.dirty = true;
  }
  private angle(p: Pt, r: LayerRef): number { const c = diagram(this.game.n).rings[r.axis][r.layer].center; return Math.atan2(p[1] - c[1], p[0] - c[0]); }

  private down = (e: PointerEvent): void => {
    if (this.drag || (e.pointerType === 'mouse' && e.button !== 0)) return;
    this.onGesture();
    if (!this.game.canGrab()) return;
    this.fit();
    const target = this.find(this.local(e), e.pointerType !== 'mouse');
    if (!target) return;
    this.canvas.setPointerCapture(e.pointerId);
    this.drag = { id: e.pointerId, x: e.clientX, y: e.clientY, target, ring: null, pos: 0, q: 0, speed: 0, t: e.timeStamp };
  };
  private move = (e: PointerEvent): void => {
    const d = this.drag, n = this.game.n;
    if (!d) {
      if (e.pointerType === 'mouse' && this.game.canHover()) { this.fit(); const t = this.find(this.local(e), false); this.setHover(t); this.canvas.style.cursor = t && this.game.canGrab() ? 'grab' : ''; }
      return;
    }
    if (e.pointerId !== d.id) return;
    const p = this.local(e), dia = diagram(n);
    if (!d.ring) {
      const dx = e.clientX - d.x, dy = e.clientY - d.y, len = Math.hypot(dx, dy);
      if (len < 6) return;
      if (!this.game.canGrab()) { this.drag = null; return; }
      const from: Pt = [p[0] - dx / this.scale, p[1] - dy / this.scale];
      // il pallino sta su due cerchi: vince quello la cui tangente segue meglio il gesto
      const fit = (r: LayerRef) => { const a = this.angle(from, r); return Math.abs(-Math.sin(a) * dx + Math.cos(a) * dy) / len; };
      d.ring = [...d.target.rings].sort((a, b) => fit(b) - fit(a))[0];
      d.pos = ringPosition(dia.rings[d.ring.axis][d.ring.layer], this.angle(from, d.ring));
      this.canvas.style.cursor = 'grabbing'; this.game.grab(d.ring.axis, d.ring.layer);
    }
    const now = ringPosition(dia.rings[d.ring.axis][d.ring.layer], this.angle(p, d.ring));
    let q = (now - d.pos) / n;
    q -= 4 * Math.round((q - d.q) / 4); // continuita' oltre il giro completo
    const dt = Math.max(1, e.timeStamp - d.t);
    d.speed = 0.6 * ((q - d.q) / dt) * 1000 + 0.4 * d.speed; d.q = q; d.t = e.timeStamp;
    this.game.drag(q);
  };
  private up = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    this.drag = null; this.canvas.style.cursor = '';
    if (d.ring) this.game.release(e.type === 'pointerup' && e.timeStamp - d.t < 80 ? d.speed : 0);
    this.game.hover = null; this.game.hoverSticker = null; this.game.dirty = true;
  };
}
