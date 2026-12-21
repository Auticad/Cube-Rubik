import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { click, fanfare, setMuted, unlockAudio } from './audio';
import { SIZES, type Axis } from './engine/cube';
import { notation } from './engine/moves';
import { Game } from './game/game';
import { Cube3D } from './render/cube3d';
import { Diagram2D } from './render/diagram2d';
import { load, save, type Saved } from './storage';
import { Help } from './ui/Help';

type View = 'cubo' | 'entrambi' | 'cerchi';
const POSITIONS: Record<number, [string, string]> = { 3: ['4,33', '19'], 4: ['7,40', '45'], 5: ['2,83', '74'] };

export function formatTime(ms: number, tenths = false): string {
  const s = Math.floor(ms / 1000), h = Math.floor(s / 3600), two = (v: number) => String(v).padStart(2, '0');
  return `${h ? `${h}:` : ''}${two(Math.floor(s / 60) % 60)}:${two(s % 60)}${tenths ? `,${Math.floor(ms / 100) % 10}` : ''}`;
}

/** Il tempo si aggiorna da solo, senza ridisegnare il resto della pagina. */
function Time({ game }: { game: Game }) {
  const [, tick] = useState(0);
  useEffect(() => { const id = window.setInterval(() => tick((v) => v + 1), 200); return () => window.clearInterval(id); }, []);
  return <>{formatTime(game.elapsed())}</>;
}

export function App() {
  const [prefs, setPrefs] = useState<Saved>(load);
  const stored = useRef(prefs);
  const persist = useCallback((p: Partial<Saved>) => { stored.current = { ...stored.current, ...p }; save(stored.current); }, []);
  const [game] = useState(() => new Game(prefs, { onTurn: () => click(), onSolved: () => fanfare(), persist }));
  useSyncExternalStore(game.subscribe, game.getVersion);

  const setPref = useCallback((p: Partial<Pick<Saved, 'muted' | 'timer'>>) => { persist(p); setPrefs((o) => ({ ...o, ...p })); }, [persist]);
  useEffect(() => { setMuted(prefs.muted); }, [prefs.muted]);

  const [view, setView] = useState<View>('entrambi');
  const [help, setHelp] = useState(false);
  const cubeCanvas = useRef<HTMLCanvasElement>(null), ringCanvas = useRef<HTMLCanvasElement>(null);
  const cube = useRef<Cube3D | null>(null), rings = useRef<Diagram2D | null>(null);
  const [noWebgl, setNoWebgl] = useState(false);

  // Le due viste e il ciclo di disegno: si ridisegna solo quando qualcosa e' cambiato
  useEffect(() => {
    const a = cubeCanvas.current!, b = ringCanvas.current!;
    try { cube.current = new Cube3D(a, game, unlockAudio); } catch { setNoWebgl(true); }
    rings.current = new Diagram2D(b, game, unlockAudio);
    const fit = () => {
      const r = a.parentElement!.getBoundingClientRect(), q = b.parentElement!.getBoundingClientRect();
      cube.current?.resize(r.width, r.height); rings.current?.resize(q.width, q.height);
    };
    fit();
    const ro = new ResizeObserver(fit); ro.observe(a.parentElement!); ro.observe(b.parentElement!);
    let raf = 0;
    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      game.update(t);
      const all = game.dirty; game.dirty = false;
      if (cube.current && (all || cube.current.dirty)) cube.current.render(t);
      if (rings.current && (all || rings.current.dirty)) rings.current.render();
    };
    raf = requestAnimationFrame(loop);
    Object.assign(window, { cubeRubik: { game, cube: cube.current, rings: rings.current } }); // per le prove automatiche e per chi e' curioso
    return () => { cancelAnimationFrame(raf); ro.disconnect(); cube.current?.dispose(); rings.current?.dispose(); cube.current = null; };
  }, [game]);

  // In secondo piano il tempo si ferma: riparte con la mossa successiva
  useEffect(() => {
    const hide = () => { if (document.hidden) game.pauseClock(); };
    const leave = () => { if (!game.busy) game.store(); };
    document.addEventListener('visibilitychange', hide); window.addEventListener('pagehide', leave);
    return () => { document.removeEventListener('visibilitychange', hide); window.removeEventListener('pagehide', leave); };
  }, [game]);

  // Tastiera: lettere della notazione, Maiusc per il verso opposto, 2 davanti per il secondo strato
  useEffect(() => {
    let deep = false;
    const key = (e: KeyboardEvent) => {
      if (help) return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (k === 'z') { e.preventDefault(); if (e.shiftKey) game.redo(); else game.undo(); } else if (k === 'y') { e.preventDefault(); game.redo(); }
        return;
      }
      if (e.altKey || e.repeat) return;
      if (e.key.startsWith('Arrow')) { e.preventDefault(); cube.current?.orbit(k === 'arrowleft' ? -0.3 : k === 'arrowright' ? 0.3 : 0, k === 'arrowup' ? -0.25 : k === 'arrowdown' ? 0.25 : 0); return; }
      if (k === '2') { deep = game.n > 3; return; }
      if (k === ' ' && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); game.step(); return; }
      if (k === 'home') { cube.current?.resetView(); return; }
      const n = game.n, outer = 'rufldb'.indexOf(k), mid = 'mes'.indexOf(k), inv = e.shiftKey;
      if (outer < 0 && (mid < 0 || n % 2 === 0)) { if (k !== 'shift') deep = false; return; }
      unlockAudio();
      const axis = (outer >= 0 ? outer % 3 : mid) as Axis, near = outer >= 0 && outer < 3, depth = deep ? 1 : 0;
      const layer = outer >= 0 ? (near ? n - 1 - depth : depth) : (n - 1) / 2;
      const clockwise = near || k === 's' ? 3 : 1;
      game.play({ axis, layer, turns: inv ? 4 - clockwise : clockwise });
      deep = false;
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [game, help]);

  const act = (f: () => void) => () => { unlockAudio(); f(); };
  const n = game.n, best = game.best(), idle = !game.busy && !game.turn, path = game.path;
  const [mantissa, exponent] = POSITIONS[n];

  return (
    <div className="app">
      <header>
        <h1>Cube-Rubik</h1>
        <div className="seg" role="group" aria-label="Formato del cubo">
          {SIZES.map((s) => <button key={s} aria-pressed={s === n} onClick={act(() => game.setSize(s))}>{s}×{s}</button>)}
        </div>
        <dl className="meter">
          {prefs.timer && (
            <div><dt>Tempo</dt><dd>
              <button className="clock" onClick={act(() => game.toggleClock())} disabled={game.clock === 'ferma'} title={game.clock === 'corre' ? 'Metti in pausa il tempo' : 'Fai ripartire il tempo'} aria-label={game.clock === 'corre' ? 'Metti in pausa il tempo' : 'Tempo'}>
                <Time game={game} />{game.clock === 'pausa' && <small>pausa</small>}
              </button>
            </dd></div>
          )}
          <div><dt>Mosse</dt><dd>{game.moves}</dd></div>
          <div className="best"><dt>Record</dt><dd>{best ? (prefs.timer ? formatTime(best.ms) : `${best.moves} mosse`) : '–'}</dd></div>
        </dl>
      </header>

      <main className={`stage ${view}`}>
        <div className="pane"><canvas ref={cubeCanvas} aria-label={`Cubo ${n} per ${n} in tre dimensioni: trascina una casella per girare uno strato, lo sfondo per girare la vista`} />
          {noWebgl && <p className="notice">Questo browser non mostra la grafica 3D. Puoi giocare con il diagramma a cerchi.</p>}
        </div>
        <div className="pane"><canvas ref={ringCanvas} aria-label="Diagramma a cerchi: ogni cerchio è uno strato, trascinalo per girarlo" /></div>
        {game.result && (
          <div className="result" role="status">
            <strong>Risolto</strong>
            <span>{prefs.timer && `${formatTime(game.result.ms, true)} · `}{game.result.moves} {game.result.moves === 1 ? 'mossa' : 'mosse'}{game.result.assisted ? ' · con la strada' : game.result.record ? ' · nuovo record' : ''}</span>
            <button className="btn main" onClick={act(() => game.mix())}>Mescola di nuovo</button>
          </div>
        )}
      </main>

      <section className="strip" aria-live="polite">
        {game.thinking ? <p>Cerco una strada corta…</p> : path ? (
          <div className="path">
            <p><b>{path.length}</b> {path.length === 1 ? 'mossa' : 'mosse'} alla fine{n > 3 && ' · a ritroso'}</p>
            <ol>{path.map((m, i) => <li key={`${path.length - i}`} className={i === 0 ? 'now' : ''}>{notation(n, m)}</li>)}</ol>
            <div className="group">
              <button className="btn" onClick={act(() => game.undo())} disabled={!idle || !game.undoStack.length}>Indietro</button>
              <button className="btn" onClick={act(() => game.step())} disabled={!idle || game.auto}>Avanti</button>
              <button className="btn main" onClick={act(() => game.toggleAuto())}>{game.auto ? 'Ferma' : 'Fino in fondo'}</button>
              <button className="btn" onClick={act(() => game.closePath())}>Chiudi</button>
            </div>
          </div>
        ) : (
          <p className="facts"><span><b>{6 * n * n}</b> adesivi</span><span><b>{3 * n}</b> cerchi</span><span><b>{4 * n}</b> adesivi per cerchio</span><span><b>{mantissa} × 10<sup>{exponent}</sup></b> posizioni</span></p>
        )}
      </section>

      <footer>
        <div className="group">
          <button className="btn main" onClick={act(() => game.mix())} disabled={game.scrambling}>Mescola</button>
          <button className="btn" onClick={act(() => game.openPath())} disabled={!idle || game.solved || !!path || game.thinking}>Strada</button>
          <button className="btn" onClick={act(() => game.undo())} disabled={!idle || !game.undoStack.length}>Annulla</button>
          <button className="btn" onClick={act(() => game.redo())} disabled={!idle || !game.redoStack.length}>Ripeti</button>
          <button className="btn" onClick={act(() => game.reset())} disabled={game.solved && !game.playing && !game.moves}>Azzera</button>
          {n === 3 && <button className="btn" onClick={act(() => game.photo())} title="La posizione della foto da cui nasce il progetto">Foto</button>}
        </div>
        <div className="group">
          <div className="seg small" role="group" aria-label="Vista">
            {(['cubo', 'entrambi', 'cerchi'] as View[]).map((v) => <button key={v} aria-pressed={view === v} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>)}
          </div>
          <button className="btn" aria-pressed={prefs.timer} onClick={() => setPref({ timer: !prefs.timer })}>{prefs.timer ? 'Tempo sì' : 'Tempo no'}</button>
          <button className="btn" aria-pressed={!prefs.muted} onClick={() => { unlockAudio(); setPref({ muted: !prefs.muted }); }}>{prefs.muted ? 'Audio no' : 'Audio sì'}</button>
          <button className="btn" onClick={() => setHelp(true)}>Aiuto</button>
        </div>
      </footer>
      {help && <Help n={n} onClose={() => setHelp(false)} />}
    </div>
  );
}
