/** Studio delle sequenze: elenco con l'ordine di ognuna e campo per provarne una propria. */
import { useMemo, useState } from 'react';
import { SEQUENCES, describeOrbit, readCustom, study } from '../engine/sequences';
import type { Game } from '../game/game';

export function SequenceList({ game }: { game: Game }) {
  const rows = useMemo(() => SEQUENCES.map((q) => ({ ...q, order: study(q.text).order })), []);
  const [text, setText] = useState(''), [error, setError] = useState('');
  const current = game.run?.text, known = SEQUENCES.some((q) => q.text === current);
  const tryIt = () => { const r = readCustom(text); if ('error' in r) { setError(r.error); return; } setError(''); setText(r.text); game.openStudy(r.text); };
  return (
    <aside className="sequences" aria-label="Sequenze">
      <form onSubmit={(e) => { e.preventDefault(); tryIt(); }}>
        <label htmlFor="tua">Prova una tua sequenza</label>
        <div><input id="tua" value={text} onChange={(e) => { setText(e.target.value); setError(''); }} placeholder="R U2 F'" autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false} aria-invalid={!!error} />
          <button className="btn">Prova</button></div>
        {error && <p className="error" role="alert">{error}</p>}
      </form>
      <ul>
        {!known && current && <li><button aria-pressed="true"><b>La tua</b><span>{current}</span><em>{game.run?.info.order}</em></button></li>}
        {rows.map((q) => (
          <li key={q.text}><button aria-pressed={q.text === current} onClick={() => game.openStudy(q.text)}><b>{q.name}</b><span>{q.text}</span><em>{q.order}</em></button></li>
        ))}
      </ul>
    </aside>
  );
}

export function StudyStrip({ game }: { game: Game }) {
  const r = game.run;
  if (!r) return null;
  const { info } = r, note = SEQUENCES.find((q) => q.text === r.text)?.note, back = r.reps >= info.order;
  const cycles = info.orbits.map((o) => o.length * o.factor);
  return (
    <div className="study">
      <div className="reps"><b>{r.reps}</b> di {info.order}<progress max={info.order} value={r.reps} aria-label="Ripetizioni" /></div>
      <ol>{info.moves.map((_, i) => <li key={i} className={i === r.step && game.studying ? 'now' : ''}>{r.text.split(' ')[i]}</li>)}</ol>
      <p>
        {back ? <b>Il cubo è tornato com'era. </b> : note && `${note} `}
        {info.orbits.length ? <>Muove: {info.orbits.map(describeOrbit).join(', ')}. {new Set(cycles).size > 1 && <span className="mcm">mcm({[...new Set(cycles)].join(', ')}) = {info.order}</span>}</> : 'Le mosse si annullano: il cubo non cambia.'}
      </p>
    </div>
  );
}
