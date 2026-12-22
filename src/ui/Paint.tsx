/** Inserimento di un cubo reale: sviluppo piano da colorare, tavolozza e controllo dei colori. */
import { useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import type { Size } from '../engine/cube';
import { EMPTY, inspect, isCenter } from '../engine/paint';
import type { Game } from '../game/game';
import { COLORS, NAMES } from '../render/palette';

export const FACE_NAMES = ['Sopra', 'Destra', 'Davanti', 'Sotto', 'Sinistra', 'Dietro'];
/** Posto di ogni faccia nello sviluppo, in blocchi: colonna, riga. */
const PLACE = [[1, 0], [2, 1], [1, 1], [1, 2], [0, 1], [3, 1]];

export const usePaintReport = (game: Game) => { const p = game.paint; return useMemo(() => inspect(p.length === 54 ? 3 : p.length === 96 ? 4 : 5, p, NAMES), [p]); };

/** Clic, tocco e striscio sulle caselle: comune allo sviluppo e alla faccia ingrandita. */
function usePainter(game: Game, onFace: (f: number) => void) {
  const stroke = useRef<{ id: number; last: number } | null>(null);
  const cellAt = (e: PointerEvent) => { const v = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.dataset.cell; return v === undefined ? -1 : Number(v); };
  const point = (i: number | null) => { if (game.hoverSticker !== i) { game.hoverSticker = i; game.dirty = true; } };
  const area = {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      const i = cellAt(e); if (i < 0 || e.button) return;
      e.currentTarget.setPointerCapture(e.pointerId); stroke.current = { id: e.pointerId, last: i };
      onFace(Math.floor(i / game.n ** 2)); point(i); game.dab(i, true);
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const i = cellAt(e), s = stroke.current;
      if (!s) { if (e.pointerType === 'mouse') point(i < 0 ? null : i); return; }
      if (s.id !== e.pointerId || i < 0 || i === s.last) return;
      s.last = i; point(i); game.dab(i); // si puo' colorare anche strisciando
    },
    onPointerUp: () => { stroke.current = null; },
    onPointerCancel: () => { stroke.current = null; },
    onPointerLeave: () => { if (!stroke.current) point(null); }
  };
  return { area, point };
}

function Cell({ game, i, bad, point, style }: { game: Game; i: number; bad: boolean; point: (i: number) => void; style?: React.CSSProperties }) {
  const n = game.n, c = game.paint[i], f = Math.floor(i / (n * n)), r = Math.floor((i % (n * n)) / n), k = i % n;
  return (
    <button data-cell={i} disabled={isCenter(n, i)} className={`cell${bad ? ' bad' : ''}${c === EMPTY ? ' empty' : ''}`} style={{ ...style, background: c === EMPTY ? undefined : COLORS[c] }}
      aria-label={`${FACE_NAMES[f]}, riga ${r + 1}, colonna ${k + 1}: ${c === EMPTY ? 'vuota' : NAMES[c]}`}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); game.dab(i, true); } }} onFocus={() => point(i)} />
  );
}

const narrow = '(max-width: 640px), (max-height: 480px)';
/** Su telefono le caselle di 4x4 e 5x5 sarebbero troppo piccole: si lavora su una faccia alla volta. */
export function Net({ game, bad, onFace }: { game: Game; bad: number[]; onFace: (f: number) => void }) {
  const [small, setSmall] = useState(() => window.matchMedia(narrow).matches);
  useEffect(() => { const q = window.matchMedia(narrow), on = () => setSmall(q.matches); q.addEventListener('change', on); return () => q.removeEventListener('change', on); }, []);
  return small && game.n > 3 ? <OneFace game={game} bad={bad} onFace={onFace} /> : <FullNet game={game} bad={bad} onFace={onFace} />;
}

function FullNet({ game, bad, onFace }: { game: Game; bad: number[]; onFace: (f: number) => void }) {
  const { area, point } = usePainter(game, onFace), n: Size = game.n, mid = Math.ceil(n / 2);
  // dove scrivere il nome: accanto alla faccia dove c'e' spazio, al centro per quella davanti
  const tag = [[2 * n + 1, `${mid}`], [2 * n + 1, `${n}`], [n + 1, `${n + 1} / span ${n}`], [2 * n + 1, `${2 * n + mid}`], [1, `${n}`], [3 * n + 1, `${n}`]] as [number, string][];
  const shift = (f: number) => `translate(${PLACE[f][0] * 4}px, ${PLACE[f][1] * 4}px)`;
  return (
    <div className={`net n${n}`} style={{ '--n': n } as React.CSSProperties} role="group" aria-label="Sviluppo del cubo da colorare" {...area}>
      {game.paint.map((_, i) => {
        const f = Math.floor(i / (n * n)), r = Math.floor((i % (n * n)) / n), k = i % n;
        return <Cell key={i} game={game} i={i} bad={bad.includes(i)} point={point} style={{ gridColumn: PLACE[f][0] * n + k + 1, gridRow: PLACE[f][1] * n + r + 1, transform: shift(f) }} />;
      })}
      {FACE_NAMES.map((name, f) => <span key={name} className={`tag f${f}`} style={{ gridColumn: `${tag[f][0]} / span ${n}`, gridRow: tag[f][1], transform: shift(f) }}>{name}</span>)}
    </div>
  );
}

function OneFace({ game, bad, onFace }: { game: Game; bad: number[]; onFace: (f: number) => void }) {
  const [face, setFace] = useState(2), { area, point } = usePainter(game, onFace), n = game.n, each = n * n;
  const cells = (f: number) => Array.from({ length: each }, (_, k) => f * each + k);
  return (
    <div className="oneface" style={{ '--n': n } as React.CSSProperties}>
      <div className="big" role="group" aria-label={`Faccia ${FACE_NAMES[face]}`} {...area}>{cells(face).map((i) => <Cell key={i} game={game} i={i} bad={bad.includes(i)} point={point} />)}</div>
      <div className="faces" role="group" aria-label="Faccia da colorare">
        {[0, 4, 2, 1, 5, 3].map((f) => (
          <button key={f} aria-pressed={f === face} className={bad.some((i) => Math.floor(i / each) === f) ? 'wrong' : ''} onClick={() => { setFace(f); onFace(f); }}>
            <span className="mini" aria-hidden="true">{cells(f).map((i) => <i key={i} style={{ background: COLORS[game.paint[i]] }} />)}</span>{FACE_NAMES[f]}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Palette({ game, count }: { game: Game; count: number[] }) {
  const each = game.n ** 2;
  return (
    <div className="palette" role="group" aria-label="Colore">
      {COLORS.map((c, i) => (
        <button key={c} aria-pressed={game.brush === i} onClick={() => game.setBrush(i)} aria-label={`${NAMES[i]}, ${count[i]} su ${each}`} title={NAMES[i]}>
          <i style={{ background: c }} /><small className={count[i] > each ? 'over' : ''}>{count[i]}/{each}</small>
        </button>
      ))}
      <button aria-pressed={game.brush === EMPTY} onClick={() => game.setBrush(EMPTY)}><i className="rubber" /><small>Gomma</small></button>
    </div>
  );
}
