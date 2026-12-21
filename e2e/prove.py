"""Prove nel browser vero. Prima: npm run build e npm run preview. Poi: python e2e/prove.py [indirizzo]
Richiede: pip install playwright, playwright install chromium"""
import asyncio, sys
from playwright.async_api import async_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4175/'
ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
G = 'window.cubeRubik.game'
fails = 0

def check(name, ok, extra=''):
    global fails
    fails += not ok
    print(('ok   ' if ok else 'NO   ') + name, extra)

async def idle(p, ms=60000):
    await p.wait_for_function(f'() => !{G}.busy && !{G}.turn && !{G}.thinking', timeout=ms)

async def drag(p, pts, steps=8, wait=120):
    await p.mouse.move(*pts[0]); await p.mouse.down()
    for a, b in zip(pts, pts[1:]):
        await p.mouse.move(*b, steps=steps)
    await p.wait_for_timeout(wait); await p.mouse.up(); await idle(p)

async def ring_path(p, axis, layer, start, count):
    """Punti sullo schermo lungo un cerchio, dal pallino start per count posizioni."""
    return await p.evaluate('''([a, l, s, c]) => {
      const { game, rings } = window.cubeRubik, r = rings.canvas.getBoundingClientRect(), out = [];
      const ids = window.__ring(game.n, a, l), k = ids.length;
      for (let i = 0; i <= Math.abs(c); i++) { const q = rings.screenOf(ids[((s + Math.sign(c) * i) % k + k) % k]); out.push([r.left + q[0], r.top + q[1]]); }
      return out; }''', [axis, layer, start, count])

RING = '''window.__ring = (n, axis, layer) => {
  // stesso ordine del motore, ricostruito qui in modo indipendente
  const out = [], cell = (f, r, c) => { const m = n - 1; return [[c, m, r], [m, m - r, m - c], [c, m - r, m], [c, 0, m - r], [0, m - r, c], [m - c, m - r, 0]][f]; };
  const N = [[1, 1], [0, 1], [2, 1], [1, -1], [0, -1], [2, -1]], uv = [[1, 2], [2, 0], [0, 1]][axis];
  for (let f = 0; f < 6; f++) for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    const q = cell(f, r, c); if (q[axis] !== layer || N[f][0] === axis) continue;
    const p = q.map((v, k) => k === N[f][0] ? N[f][1] * n : 2 * v - (n - 1)); out.push([Math.atan2(p[uv[1]], p[uv[0]]), f * n * n + r * n + c]);
  }
  const ids = out.sort((a, b) => a[0] - b[0]).map((e) => e[1]), side = (i) => Math.floor(i / (n * n));
  while (side(ids[0]) === side(ids[ids.length - 1])) ids.push(ids.shift()); // si parte dal primo pallino di un gruppo
  return ids;
}'''

async def last(p):
    return await p.evaluate(f'() => {G}.undoStack.length ? {G}.undoStack[{G}.undoStack.length - 1] : null')

async def main():
    async with async_playwright() as pw:
        b = await pw.chromium.launch(args=ARGS)
        ctx = await b.new_context(viewport={'width': 1366, 'height': 768})
        p = await ctx.new_page(); errs = []
        p.on('pageerror', lambda e: errs.append(str(e)))
        p.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        await p.goto(URL); await p.evaluate(RING); await p.wait_for_timeout(300)
        btn = lambda t: p.get_by_role('button', name=t, exact=True)

        for n in (3, 4, 5):
            await btn(f'{n}×{n}').click(); await btn('Azzera').click() if await btn('Azzera').is_enabled() else None
            bad = []
            for axis in range(3):
                for layer in range(n):
                    for start, count in ((0, n), (2 * n - 1, -n)):
                        await drag(p, await ring_path(p, axis, layer, start, count), steps=3, wait=90)
                        m = await last(p)
                        if m != {'axis': axis, 'layer': layer, 'turns': 1 if count > 0 else 3}: bad.append((axis, layer, count, m))
            check(f'{n}x{n}: trascinando ogni cerchio nei due versi gira lo strato giusto', not bad, bad[:3])

        # trascinamento sul cubo: dalla casella verso la vicina, la mossa deve portare la prima sulla seconda
        for n in (3, 4, 5):
            await btn(f'{n}×{n}').click(); await btn('Azzera').click(); await p.wait_for_timeout(100)
            bad = []
            for face, r, c, r2, c2, to in ((0, 1, 0, 1, n - 1, 1), (0, 0, 1, n - 1, 1, 2), (1, 0, 0, n - 1, 0, 3), (1, 1, n - 1, 1, 0, 2), (2, n - 1, 1, 0, 1, 0), (2, 0, 0, 0, n - 1, 1)):
                q = await p.evaluate('''([n, f, cells]) => { const c = window.cubeRubik.cube, r = c.canvas.getBoundingClientRect(), k = (v) => (2 * v - (n - 1)) / n;
                  const pos = (R, C) => f === 0 ? [k(C), 1, k(R)] : f === 1 ? [1, k(n - 1 - R), k(n - 1 - C)] : [k(C), k(n - 1 - R), 1];
                  return cells.map(([R, C]) => { const v = c.camera.position.clone().set(...pos(R, C)), s = c.toScreen(v); return [r.left + s[0], r.top + s[1]]; }); }''', [n, face, [[r, c], [r2, c2]]])
                before = await p.evaluate(f'() => Array.from({G}.state)')
                await drag(p, q, steps=10)
                after = await p.evaluate(f'() => Array.from({G}.state)')
                # l'adesivo trascinato deve finire sulla faccia verso cui va il gesto
                a = before[face * n * n + r * n + c]
                m = await last(p)
                row = r == r2
                axis = {0: 2 if row else 0, 1: 1 if row else 2, 2: 1 if row else 0}[face]
                if m is None or m['axis'] != axis or m['turns'] == 2 or after.index(a) // (n * n) != to: bad.append((face, r, c, m))
            check(f'{n}x{n}: trascinando sul cubo gira lo strato giusto', not bad, bad[:3])

        await btn('3×3').click(); await btn('Azzera').click()
        for k in ('r', 'u', 'Shift+R', 'Shift+U'): await p.keyboard.press(k)
        await idle(p)
        check("tastiera: R U R' U' registra 4 mosse", await p.evaluate(f'() => {G}.moves') == 4)
        for _ in range(5):
            for k in ('r', 'u', 'Shift+R', 'Shift+U'): await p.keyboard.press(k)
        await idle(p)
        check("sei volte R U R' U' torna al cubo risolto", await p.evaluate(f'() => {G}.solved'))

        for n in (3, 4, 5):
            await btn(f'{n}×{n}').click(); await btn('Mescola').click(); await idle(p)
            check(f'{n}x{n}: mescolato, tempo fermo', await p.evaluate(f'() => !{G}.solved && {G}.clock === "ferma" && {G}.moves === 0'))
            await p.keyboard.press('f'); await idle(p)
            check(f'{n}x{n}: il tempo parte alla prima mossa', await p.evaluate(f'() => {G}.clock') == 'corre')
            await btn('Strada').click(); await idle(p)
            L = await p.evaluate(f'() => {G}.path.length')
            await btn('Avanti').click(); await idle(p)
            await p.keyboard.press('l'); await idle(p)          # mossa fuori strada: la strada si adegua
            await btn('Fino in fondo').click()
            await p.wait_for_function(f'() => {G}.solved', timeout=90000); await p.wait_for_timeout(200)
            r = await p.evaluate(f'() => {G}.result')
            check(f'{n}x{n}: la strada porta alla soluzione anche dopo un errore', r and r['assisted'] and await p.evaluate(f'() => !{G}.best()'), f'{L} mosse')
        await p.screenshot(path='/tmp/risolto.png')

        # partita senza aiuto: annullo tutto a mano e controllo il record
        await btn('3×3').click(); await btn('Foto').click()
        for k in ('r', 'Shift+F', 'Shift+U', 'd', 'Shift+R', 'u', 'f', 'Shift+D', 'Shift+B', 'Shift+R', 'l', 'u'): await p.keyboard.press(k)
        await idle(p); r = await p.evaluate(f'() => {G}.result')
        check('la posizione della foto si risolve in 12 mosse da tastiera e vale come record', bool(r) and r['moves'] == 12 and r['record'], r)

        await btn('4×4').click(); await btn('Mescola').click(); await idle(p); await p.keyboard.press('u'); await idle(p)
        await p.locator('.clock').click()
        s = await p.evaluate(f'() => [Array.from({G}.state).join(), {G}.moves, {G}.clock, Math.floor({G}.elapsed())]')
        await p.evaluate('() => navigator.serviceWorker.ready.then(() => 1)'); await p.wait_for_timeout(800)
        await ctx.set_offline(True); await p.reload(); await p.wait_for_timeout(600)
        t = await p.evaluate(f'() => [Array.from({G}.state).join(), {G}.moves, {G}.clock, Math.floor({G}.elapsed())]')
        check('senza rete la pagina si ricarica e ritrova la partita', s == t, t[1:])
        await btn('3×3').click(); await btn('Mescola').click(); await idle(p); await btn('Strada').click(); await idle(p)
        L = await p.evaluate(f'() => {G}.path.length')
        check('il risolutore funziona anche offline', L <= 22, f'{L} mosse')
        fonts = await p.evaluate("() => document.fonts.check('700 20px \"Barlow Condensed\"')")
        check('caratteri disponibili offline', fonts)
        await ctx.set_offline(False)
        await btn('Tempo sì').click(); check('il tempo si nasconde', await p.locator('.clock').count() == 0)

        # telefono, con tocco vero
        m = await b.new_context(viewport={'width': 390, 'height': 760}, has_touch=True, is_mobile=True, device_scale_factor=3)
        h = await m.new_page(); h.on('pageerror', lambda e: errs.append(str(e)))
        await h.goto(URL); await h.evaluate(RING); cdp = await m.new_cdp_session(h)
        async def swipe(pts):
            await cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': pts[0][0], 'y': pts[0][1]}]})
            for a, c in zip(pts, pts[1:]):
                for i in range(1, 5): await cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': a[0] + (c[0] - a[0]) * i / 4, 'y': a[1] + (c[1] - a[1]) * i / 4}]})
            await h.wait_for_timeout(120); await cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []}); await idle(h)
        for n in (3, 4, 5):
            await h.get_by_role('button', name=f'{n}×{n}').tap(); await h.wait_for_timeout(150); bad = []
            for axis in range(3):
                for layer in range(n):
                    await swipe(await ring_path(h, axis, layer, 0, n)); x = await last(h)
                    if x != {'axis': axis, 'layer': layer, 'turns': 1}: bad.append((axis, layer, x))
            check(f'telefono {n}x{n}: con il dito ogni cerchio gira lo strato giusto', not bad, bad[:4])
        over = await h.evaluate('() => document.documentElement.scrollWidth > innerWidth || document.querySelector(".app").scrollHeight > innerHeight + 1')
        check('telefono: niente esce dallo schermo', not over)
        await h.get_by_role('button', name='Mescola').tap(); await idle(h)
        await h.get_by_role('button', name='Strada').tap(); await idle(h); await h.wait_for_timeout(300)
        over = await h.evaluate('() => document.querySelector(".app").scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth')
        check('telefono: anche con la strada aperta niente esce dallo schermo', not over)
        await h.screenshot(path='/tmp/tel-strada.png')
        check('nessun errore in console', not errs, errs[:3])
        await b.close()
    print('\nTutto a posto' if not fails else f'\n{fails} prove non superate'); sys.exit(1 if fails else 0)

asyncio.run(main())
