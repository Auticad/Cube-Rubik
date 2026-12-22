/** Lezioni sul metodo di riduzione: elenco, spiegazione del passo e comandi. */
import { LESSONS } from '../engine/lessons';
import type { Game } from '../game/game';

export function LessonList({ game, learned }: { game: Game; learned: string[] }) {
  return (
    <nav className="sequences lessons" aria-label="Lezioni">
      <ul>
        {LESSONS[game.n].map((l, i) => (
          <li key={l.id}><button aria-pressed={game.lesson?.data.id === l.id} onClick={() => game.openLesson(l.id)}><b>{i + 1}. {l.title}</b><span>{learned.includes(`${game.n}:${l.id}`) ? 'Completata' : l.steps.map((s) => s.moves).join(' ')}</span></button></li>
        ))}
      </ul>
    </nav>
  );
}

export function LessonStrip({ game }: { game: Game }) {
  const s = game.lesson;
  if (!s) return null;
  const { data, step, sub, ended, practice } = s, last = data.steps.length;
  return (
    <div className="study lesson">
      <ol>{data.steps.map((x, i) => <li key={i} className={`${!practice && !ended && i === step ? 'now' : ''}${!practice && (i < step || ended) ? ' past' : ''}`}>{x.moves}</li>)}</ol>
      <p aria-live="polite">
        {practice ? (ended ? <><b>Fatto. </b>{data.end}</> : <><b>Tocca a te. </b>Riproduci la manovra trascinando gli strati o con la tastiera. I pezzi da sistemare sono cerchiati.</>)
          : ended ? <><b>Completata. </b>{data.end}</>
            : <>{step === 0 && sub === 0 && `${data.intro} `}<b>Passo {step + 1} di {last}. </b>{data.steps[step].text}</>}
      </p>
    </div>
  );
}
