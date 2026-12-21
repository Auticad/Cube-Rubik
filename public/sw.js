/* Service worker di Cube-Rubik: l'app funziona offline dopo il primo caricamento.
   - pagina (navigazione): prima la rete, in mancanza la copia salvata;
   - file statici dello stesso sito: prima la copia salvata, aggiornata in secondo piano;
   - richieste di altri siti: non intercettate.
   ignoreVary: la copia salvata vale anche se il server dichiara "Vary" (succede con vite preview). */
// Il numero va aumentato a ogni nuova pubblicazione: cosi' anche i file usati di rado, come il risolutore, si riscaricano subito.
const CACHE = 'cube-rubik-v2';
const SHELL = ['./', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/apple-touch-icon.png'];

// precache.json e' scritto dalla build ed elenca tutti i file generati: programma, stile, caratteri e risolutore.
async function precache() {
  const c = await caches.open(CACHE);
  const files = await (await fetch('precache.json', { cache: 'reload' })).json();
  await c.addAll([...SHELL, ...files.filter((f) => !f.endsWith('.woff'))]);
}

self.addEventListener('install', (e) => {
  e.waitUntil(precache().then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith('cube-rubik') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req).then((r) => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put('./', copy)); } return r; })
        .catch(() => caches.match('./', { ignoreVary: true }).then((r) => r || Response.error()))
    );
    return;
  }
  e.respondWith(
    caches.match(req, { ignoreVary: true }).then((hit) => {
      const net = fetch(req).then((r) => {
        if (r.ok) { const copy = r.clone(); caches.open(CACHE).then((c) => c.put(req, copy)); }
        return r;
      }).catch(() => hit || Response.error());
      return hit || net;
    })
  );
});
