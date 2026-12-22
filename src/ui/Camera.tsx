/** Lettura delle sei facce con la fotocamera. Le immagini restano nel dispositivo: si leggono solo i colori delle caselle. */
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Size } from '../engine/cube';
import { classify, guess, sample, type RGB } from '../engine/vision';
import { COLORS, NAMES } from '../render/palette';
import { FACE_NAMES } from './Paint';

/** Ordine di lettura: davanti, destra, dietro, sinistra, sopra, sotto. */
const ORDER = [2, 1, 5, 4, 0, 3];
/** Colore del centro che deve stare in alto nell'inquadratura, faccia per faccia. */
const UP: Record<number, number> = { 2: 0, 1: 0, 5: 0, 4: 0, 0: 5, 3: 2 };
const BOX = 0.8;

function guide(n: Size, step: number, mirrored: boolean): string {
  const f = ORDER[step];
  if (n % 2) return `Inquadra la faccia con il centro ${NAMES[f]}, tenendo in alto il centro ${NAMES[UP[f]]}.`;
  const side = mirrored ? 'sinistra' : 'destra';
  return ['Scegli una faccia come davanti e inquadrala. Da qui in poi segui le rotazioni indicate.',
    `Ruota il cubo: la faccia a ${side} nello schermo viene davanti.`, `Ancora una volta: la faccia a ${side} viene davanti.`, `Ancora una volta: la faccia a ${side} viene davanti.`,
    `Ruota ancora per tornare alla prima faccia, poi inclina il cubo: la faccia di sopra viene davanti.`,
    'Torna alla prima faccia, poi inclina dalla parte opposta: la faccia di sotto viene davanti.'][step];
}

function explain(e: unknown): string {
  const name = e instanceof DOMException ? e.name : '';
  if (name === 'NotAllowedError' || name === 'SecurityError') return "L'accesso alla fotocamera è stato negato. Consentilo nelle impostazioni del browser per questo sito, oppure inserisci i colori a mano.";
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return 'Non trovo nessuna fotocamera. Puoi inserire i colori a mano.';
  if (name === 'NotReadableError') return "La fotocamera è usata da un'altra applicazione. Chiudila e riprova.";
  return 'Questo browser non dà accesso alla fotocamera. Serve un indirizzo https oppure localhost.';
}

export function Camera({ n, onDone, onClose }: { n: Size; onDone: (colors: number[]) => void; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null), video = useRef<HTMLVideoElement>(null), work = useRef<HTMLCanvasElement | null>(null);
  const [step, setStep] = useState(0), [shots, setShots] = useState<(RGB[] | null)[]>(() => Array(6).fill(null));
  const [live, setLive] = useState<number[]>([]), [error, setError] = useState(''), [mirrored, setMirrored] = useState(false);
  const [devices, setDevices] = useState<string[]>([]), [device, setDevice] = useState(''), [ready, setReady] = useState(false);

  useEffect(() => { const d = dialog.current; if (d && !d.open) d.showModal(); }, []);

  useEffect(() => {
    let stream: MediaStream | null = null, dead = false;
    setReady(false); setError('');
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('assente');
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...(device ? { deviceId: { exact: device } } : { facingMode: { ideal: 'environment' } }), width: { ideal: 1280 }, height: { ideal: 960 } } });
        if (dead) { s.getTracks().forEach((t) => t.stop()); return; }
        stream = s;
        const v = video.current!; v.srcObject = s; await v.play();
        // specchio solo in anteprima, e solo per le fotocamere rivolte verso chi guarda: la lettura usa sempre l'immagine diritta
        const facing = s.getVideoTracks()[0]?.getSettings().facingMode;
        setMirrored(facing ? facing === 'user' : !window.matchMedia('(pointer: coarse)').matches);
        setDevices((await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput').map((d) => d.deviceId).filter(Boolean));
        if (!dead) setReady(true);
      } catch (e) { if (!dead) setError(explain(e)); }
    })();
    return () => { dead = true; stream?.getTracks().forEach((t) => t.stop()); };
  }, [device]);

  const read = useCallback((): RGB[] | null => {
    const v = video.current;
    if (!v || v.readyState < 2 || !v.videoWidth) return null;
    const c = (work.current ??= document.createElement('canvas')), side = Math.min(v.videoWidth, v.videoHeight), px = Math.min(480, side);
    c.width = px; c.height = px;
    const g = c.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.drawImage(v, (v.videoWidth - side) / 2, (v.videoHeight - side) / 2, side, side, 0, 0, px, px);
    const m = (px * (1 - BOX)) / 2;
    return sample(g.getImageData(0, 0, px, px).data, px, { x: m, y: m, size: px * BOX }, n);
  }, [n]);

  useEffect(() => {
    if (!ready) return;
    const id = window.setInterval(() => { const s = read(); if (s) setLive(guess(s)); }, 160);
    return () => window.clearInterval(id);
  }, [ready, read]);

  const shoot = () => {
    const s = read();
    if (!s) return;
    const next = shots.map((v, k) => (k === ORDER[step] ? s : v)); setShots(next);
    const missing = ORDER.findIndex((f) => !next[f]);
    if (missing < 0) onDone(classify(next as RGB[][], n)); else setStep(missing);
  };

  const cells = Array.from({ length: n * n }, (_, i) => (mirrored ? i - (i % n) + (n - 1 - (i % n)) : i));
  return (
    <dialog ref={dialog} className="camera" onClose={onClose} aria-labelledby="fotocamera">
      <div className="sheet">
        <h2 id="fotocamera">{FACE_NAMES[ORDER[step]]}, {step + 1} di 6</h2>
        <p className="todo">{error || guide(n, step, mirrored)}</p>
        <div className={`finder${mirrored ? ' mirrored' : ''}${error ? ' off' : ''}`}>
          <video ref={video} playsInline muted autoPlay />
          {ready && !error && <div className="grid" style={{ gridTemplate: `repeat(${n}, 1fr) / repeat(${n}, 1fr)`, inset: `${((1 - BOX) / 2) * 100}%` }}>{cells.map((i, k) => <span key={k}><i style={{ background: COLORS[live[i]] }} /></span>)}</div>}
        </div>
        <ol className="shots">
          {ORDER.map((f, k) => <li key={f}><button aria-pressed={k === step} onClick={() => setStep(k)}>
            <span className="mini" style={{ gridTemplate: `repeat(${n}, 1fr) / repeat(${n}, 1fr)` }} aria-hidden="true">{(shots[f] ?? Array(n * n).fill(null)).map((p, i) => <i key={i} style={{ background: p ? `rgb(${(p as RGB).join()})` : undefined }} />)}</span>{FACE_NAMES[f]}
          </button></li>)}
        </ol>
        <div className="group">
          <button className="btn main" onClick={shoot} disabled={!ready || !!error}>{shots[ORDER[step]] ? 'Rileggi la faccia' : 'Leggi la faccia'}</button>
          {devices.length > 1 && <button className="btn" onClick={() => setDevice(devices[(devices.indexOf(device || (video.current?.srcObject as MediaStream | null)?.getVideoTracks()[0]?.getSettings().deviceId || '') + 1) % devices.length])}>Cambia fotocamera</button>}
          <button className="btn" onClick={() => dialog.current?.close()}>Annulla</button>
        </div>
        <p className="small">Riempi il riquadro con la faccia ed evita i riflessi. Le immagini non lasciano il dispositivo.</p>
      </div>
    </dialog>
  );
}
