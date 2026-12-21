/** Suoni sintetizzati con Web Audio: nessun file da scaricare, funzionano anche offline. */
let ctx: AudioContext | null = null;
let muted = false;

export function setMuted(m: boolean): void { muted = m; }

/** Va chiamata da un gesto dell'utente (tasto o tocco): i browser, iPhone compreso, lo richiedono. */
export function unlockAudio(): void {
  try {
    if (!ctx) { const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext; if (AC) ctx = new AC(); }
    if (ctx && ctx.state === 'suspended') void ctx.resume();
  } catch { /* senza audio l'app funziona lo stesso */ }
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, delay = 0): void {
  if (!ctx || muted || ctx.state !== 'running') return;
  const t0 = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(ctx.destination); o.start(t0); o.stop(t0 + dur + 0.02);
}

/** Scatto secco dello strato che si ferma: un soffio di rumore filtrato. */
export function click(vol = 0.22): void {
  if (!ctx || muted || ctx.state !== 'running') return;
  const n = Math.floor(ctx.sampleRate * 0.035), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
  const src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
  f.type = 'bandpass'; f.frequency.value = 1500 + Math.random() * 400; f.Q.value = 0.9;
  src.buffer = buf; g.gain.value = vol; src.connect(f).connect(g).connect(ctx.destination); src.start();
}
export function fanfare(): void { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.1, i * 0.11)); }
