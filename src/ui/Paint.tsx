/** Inserimento di un cubo reale: sviluppo piano da colorare, tavolozza e controllo dei colori. */
import { useMemo, useRef, type PointerEvent } from 'react';
import { EMPTY, inspect, isCenter } from '../engine/paint';
import type { Game } from '../game/game';
import { COLORS, NAMES } from '../render/palette';

const FACE_NAMES = ['Sopra', 'Destra', 'Davanti', 'Sotto', 'Sinistra', 'Dietro'];
/** Posto di ogni faccia nello sviluppo, in blocchi 3x3: colonna, riga. */
const PLACE = [[1, 0], [2, 1], [1, 1], [1, 2], [0, 1], [3, 1]];
/** Dove scrivere il nome: accanto alla faccia dove c'e' spazio, al centro per quella davanti. Colonna, riga. */
const TAG = [[7, 2], [7, 3], [4, 5], [7, 8], [1, 3], [10, 3]];

export const usePaintReport = (game: Game) => { const p = game.paint; return useMemo(() => inspect(p, NAMES), [p]); };

export function Net({ game, bad, onFace }: { game: Game; bad: number[]; onFace: (f: number) => void }) {
  const stroke = useRef<{ id: number; last: number } | null>(null);
  const cellAt = (e: PointerEvent) => { const v = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.dataset.cell; return v === undefined ? -1 : Number(v); };
  const point = (i: number | null) => { if (game.hoverSticker !== i) { game.hoverSticker = i; game.dirty = true; } };
  return (
    <div className="net" role="group" aria-label="Sviluppo del cubo da colorare"
      onPointerDown={(e) => {
        const i = cellAt(e); if (i < 0 || e.button) return;
        e.currentTarget.setPointerCapture(e.pointerId); stroke.current = { id: e.pointerId, last: i };
        onFace(Math.floor(i / 9)); point(i); game.dab(i, true);
      }}
      onPointerMove={(e) => {
        const i = cellAt(e), s = stroke.current;
        if (!s) { if (e.pointerType === 'mouse') point(i < 0 ? null : i); return; }
        if (s.id !== e.pointerId || i < 0 || i === s.last) return;
        s.last = i; point(i); game.dab(i); // si puo' colorare anche strisciando
      }}
      onPointerUp={() => { stroke.current = null; }} onPointerCancel={() => { stroke.current = null; }} onPointerLeave={() => { if (!stroke.current) point(null); }}>
      {game.paint.map((c, i) => {
        const f = Math.floor(i / 9), r = Math.floor((i % 9) / 3), k = i % 3, fixed = isCenter(i);
        return (
          <button key={i} data-cell={i} disabled={fixed} className={`cell${bad.includes(i) ? ' bad' : ''}${c === EMPTY ? ' empty' : ''}`}
            style={{ gridColumn: PLACE[f][0] * 3 + k + 1, gridRow: PLACE[f][1] * 3 + r + 1, transform: `translate(${PLACE[f][0] * 4}px, ${PLACE[f][1] * 4}px)`, background: c === EMPTY ? undefined : COLORS[c] }}
            aria-label={`${FACE_NAMES[f]}, riga ${r + 1}, colonna ${k + 1}: ${c === EMPTY ? 'vuota' : NAMES[c]}`}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); game.dab(i, true); } }}
            onFocus={() => point(i)} />
        );
      })}
      {FACE_NAMES.map((name, f) => <span key={name} className={`tag${f === 2 ? ' inner' : ''}`} style={{ gridColumn: `${TAG[f][0]} / span 3`, gridRow: TAG[f][1], transform: `translate(${PLACE[f][0] * 4}px, ${PLACE[f][1] * 4}px)` }}>{name}</span>)}
    </div>
  );
}

export function Palette({ game, count }: { game: Game; count: number[] }) {
  return (
    <div className="palette" role="group" aria-label="Colore">
      {COLORS.map((c, i) => (
        <button key={c} aria-pressed={game.brush === i} onClick={() => game.setBrush(i)} aria-label={`${NAMES[i]}, ${count[i]} su 9`} title={NAMES[i]}>
          <i style={{ background: c }} /><small className={count[i] > 9 ? 'over' : ''}>{count[i]}/9</small>
        </button>
      ))}
      <button aria-pressed={game.brush === EMPTY} onClick={() => game.setBrush(EMPTY)}><i className="rubber" /><small>Gomma</small></button>
    </div>
  );
}
