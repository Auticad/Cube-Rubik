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

        # cubo reale: colori della foto inseriti con clic veri sullo sviluppo
        await btn('3×3').click(); await btn('Mescola').click(); await idle(p); await p.keyboard.press('r'); await p.keyboard.press('u'); await idle(p)
        before = await p.evaluate(f'() => Array.from({G}.state).join()')
        FOTO = [int(c) for c in '220201500131111442342322430325435453441045335500551102']
        await btn('Colora').click(); pal = p.locator('.palette button'); cell = lambda i: p.locator(f'[data-cell="{i}"]')
        for color in range(6):
            await pal.nth(color).click()
            for i, v in enumerate(FOTO):
                if v == color and i % 9 != 4: await cell(i).click()
        check('colora: 48 clic danno un cubo coerente', await btn('Risolvi').is_enabled(), await p.locator('.strip').inner_text())
        await pal.nth(3).click(); await cell(5).click()
        check('colora: un colore di troppo viene segnalato', 'verde compare 10 volte' in await p.locator('.strip').inner_text() and await btn('Risolvi').is_disabled())
        await pal.nth(6).click(); await cell(5).click(); await pal.nth(6).click(); await cell(0).click(); await pal.nth(3).click(); await cell(5).click()
        t = await p.locator('.strip').inner_text(); check('colora: un pezzo inesistente viene evidenziato', await p.locator('.cell.bad').count() >= 2, t)
        await pal.nth(FOTO[5]).click(); await cell(5).click(); await pal.nth(FOTO[0]).click()
        q = await p.evaluate('() => { const c = cubeRubik.cube; c.resetView(); return new Promise((ok) => setTimeout(() => { const r = c.canvas.getBoundingClientRect(), s = c.toScreen(c.camera.position.clone().set(-2/3, 1, -2/3)); ok([r.left + s[0], r.top + s[1]]); }, 700)); }')
        await p.mouse.click(*q); await p.wait_for_timeout(100)
        check('colora: si puo\' colorare anche toccando il cubo 3D', await btn('Risolvi').is_enabled(), await p.locator('.strip').inner_text())
        await p.reload(); await p.wait_for_timeout(400); await btn('Colora').click()
        check('colora: la bozza resta dopo la ricarica', await btn('Risolvi').is_enabled())
        await btn('Esci').click(); check('colora: uscendo la partita in corso e\' intatta', before == await p.evaluate(f'() => Array.from({G}.state).join()'))
        await btn('Colora').click(); await btn('Risolvi').click(); await p.wait_for_timeout(100)
        await p.keyboard.press('f'); await p.wait_for_timeout(100)
        check('mentre calcola la strada il cubo resta fermo', await p.evaluate(f'() => {G}.thinking && !{G}.busy && {G}.moves === 0'))
        await idle(p); got = await p.evaluate(f'() => [Array.from({G}.state, (v) => Math.floor(v / 9)), {G}.path.length]')
        check('colora: la posizione risolta e\' quella inserita', got[0] == FOTO and got[1] == 12, f'{got[1]} mosse')
        await btn('Fino in fondo').click(); await p.wait_for_function(f'() => {G}.solved', timeout=30000)
        check('colora: seguendo la strada il cubo si risolve', await p.evaluate(f'() => {G}.result.assisted && !{G}.result.record'))
        await btn('Colora').click(); await btn('Svuota').click(); await pal.nth(2).click(); boxes = [await cell(i).bounding_box() for i in (18, 19, 20)]
        await p.mouse.move(boxes[0]['x'] + 9, boxes[0]['y'] + 9); await p.mouse.down(); await p.mouse.move(boxes[2]['x'] + 9, boxes[2]['y'] + 9, steps=12); await p.mouse.up()
        check('colora: strisciando si colorano piu\' caselle', await p.evaluate(f'() => {G}.paint.slice(18, 21).join()') == '2,2,2')
        await btn('Esci').click()

        # studio delle sequenze
        await btn('4×4').click(); await btn('3×3').click(); await btn('Mescola').click(); await idle(p); await p.keyboard.press('r'); await idle(p)
        before = await p.evaluate(f'() => [Array.from({G}.state).join(), {G}.moves, {G}.undoStack.length]')
        await btn('Studio').click(); rows = p.locator('.sequences li button'); state = f'() => [{G}.run.reps, {G}.run.info.order, {G}.state.every((v, i) => v === i), {G}.studying]'
        await btn('Una volta').click(); await p.wait_for_function(f'() => !{G}.studying'); r = await p.evaluate(state); check('studio: una volta sola non riporta al via', r == [1, 6, False, False], r)
        await btn('Fino al ritorno').click(); await p.wait_for_function(f'() => !{G}.studying', timeout=40000); r = await p.evaluate(state); check('studio: la mossa base torna dopo 6', r == [6, 6, True, False], r)
        await rows.nth(2).click(); await btn('Fino al ritorno').click(); await p.wait_for_timeout(1200); await btn('Ferma').click(); await p.wait_for_function(f'() => !{G}.studying'); r = await p.evaluate(state); check('studio: si puo\' fermare', 0 < r[0] < 105 and not r[2], r)
        await btn('Fino al ritorno').click(); await p.wait_for_function(f'() => !{G}.studying', timeout=60000); r = await p.evaluate(state); check('studio: R U torna dopo 105', r == [105, 105, True, False], r)
        await rows.nth(4).click(); await btn('Fino al ritorno').click(); await p.wait_for_function(f'() => !{G}.studying', timeout=60000); r = await p.evaluate(state); check('studio: ordine 1260', r == [1260, 1260, True, False], r)
        await p.locator('#tua').fill("RUF’"); await p.keyboard.press('Enter'); r = await p.evaluate(state); check('studio: sequenza scritta a mano', r[1] == 60, r[1])
        await p.locator('#tua').fill('R x'); await p.keyboard.press('Enter'); check('studio: errore spiegato', '«x»' in await p.locator('.sequences .error').inner_text())
        await btn('Esci').click(); check('studio: uscendo si ritrova la partita', before == await p.evaluate(f'() => [Array.from({G}.state).join(), {G}.moves, {G}.undoStack.length]'))
        await btn('Studio').click(); await p.reload(); await p.wait_for_timeout(400); check('studio: anche ricaricando la partita e\' salva', before[0] == await p.evaluate(f'() => Array.from({G}.state).join()'))

        # cubi grandi: due strade, inserimento, studio
        for n in (4, 5):
            await btn(f'{n}×{n}').click(); await btn('Mescola').click(); await idle(p); await btn('Strada').click(); await idle(p)
            r = await p.evaluate(f'() => [{G}.path.length, {G}.other.length, {G}.route]'); text = await p.locator('.path .left').inner_text()
            check(f'{n}x{n}: riduzione calcolata, con la strada a ritroso come alternativa', r[2] == 'riduzione' and 'Centri' in text and r[0] < 140, f'{r} {text}')
            if n == 5: await p.screenshot(path='/tmp/due-strade.png')
            await btn('Avanti').click(); await idle(p); await btn('A ritroso').click(); q = await p.evaluate(f'() => [{G}.path.length, {G}.route]')
            check(f'{n}x{n}: si puo\' cambiare strada a meta\'', q[1] == 'ritroso' and q[0] <= r[1] + 1, q)
            await btn('Riduzione').click(); await btn('Fino in fondo').click(); await p.wait_for_function(f'() => {G}.solved', timeout=90000); check(f'{n}x{n}: la riduzione arriva in fondo', True)
            await btn('Mescola').click(); await idle(p); want = await p.evaluate(f'() => Array.from({G}.state, (_, i) => {G}.colorOf(i))'); await btn('Colora').click()
            pal = p.locator('.palette button')
            for color in range(6):
                await pal.nth(color).click()
                await p.evaluate('([w, c, n]) => w.forEach((v, i) => { if (v === c && !(n === 5 && i % 25 === 12)) cubeRubik.game.dab(i); })', [want, color, n])
            await p.wait_for_timeout(100); check(f'{n}x{n}: colori inseriti e accettati', await btn('Risolvi').is_enabled(), await p.locator('.strip').inner_text())
            await p.screenshot(path=f'/tmp/colora{n}.png')
            await btn('Risolvi').click(); await idle(p); r = await p.evaluate(f'() => [Array.from({G}.state, (_, i) => {G}.colorOf(i)), {G}.path.length, {G}.other]')
            check(f'{n}x{n}: il cubo inserito ha la sua strada', r[0] == want and r[1] > 0 and r[2] is None, r[1])
            await btn('Studio').click(); await p.wait_for_timeout(150); await btn('Fino al ritorno').click(); await p.wait_for_function(f'() => !{G}.studying', timeout=60000)
            t = await p.locator('.study').inner_text(); check(f'{n}x{n}: studio, la parita\' torna dopo 2', await p.evaluate(f'() => {G}.run.reps') == 2 and 'tornato' in t, t.replace(chr(10), ' ')[:150]); await p.screenshot(path=f'/tmp/studio{n}.png')
            await p.locator('#tua').fill("Rw U M" if n == 5 else "Rw U"); await p.keyboard.press('Enter'); r = await p.evaluate(f'() => [{G}.run.text, {G}.run.info.order]'); await btn('Fino al ritorno').click(); await p.wait_for_function(f'() => !{G}.studying', timeout=60000)
            check(f'{n}x{n}: studio, sequenza propria con strati larghi', await p.evaluate(f'() => {G}.solved && {G}.run.reps === {G}.run.info.order'), r)
            await btn('3×3').click(); check('cambiando formato si resta in Studio', await p.evaluate(f'() => {G}.mode === "studio" && {G}.n === 3')); await btn('Esci').click()

        # spiegazione e lezioni
        for n in (4, 5):
            await btn(f'{n}×{n}').click(); await btn('Mescola').click(); await idle(p); await p.keyboard.press('r'); await idle(p); await btn('Strada').click(); await idle(p)
            t = await p.locator('.why').inner_text(); k = await p.evaluate(f'() => {G}.marks().length'); check(f'{n}x{n}: la strada spiega la tappa e cerchia i pezzi', 'passaggio 1 di 3' in t and k > 0, f'{k} cerchi, {t[:60]}')
            await btn('Avanti').click(); await idle(p); await p.keyboard.press('Shift+D' if await p.evaluate(f'() => {G}.path[0].axis !== 1') else 'l'); await idle(p)
            check(f'{n}x{n}: una mossa fuori strada viene riconosciuta', 'Correzione' in await p.locator('.why').inner_text()); await btn('Avanti').click(); await idle(p)
            keep = await p.evaluate(f'() => [Array.from({G}.state).join(), {G}.path.length, {G}.undoStack.length, {G}.moves]')
            await btn('Apri la lezione').click(); check(f'{n}x{n}: dalla strada si apre la lezione giusta', await p.evaluate(f'() => {G}.lesson.data.id') == 'centri')
            many = await p.locator('.lessons li').count(); names = []
            for i in range(many):
                await p.locator('.lessons li button').nth(i).click(); await p.wait_for_timeout(60); steps = await p.evaluate(f'() => {G}.lesson.moves.length')
                for j in range(steps):
                    if j == 1: await btn('Indietro').click(); await idle(p); await btn('Esegui').click(); await idle(p)
                    await btn('Esegui').click(); await idle(p)
                names.append(await p.evaluate(f'() => {G}.lesson.ended && {G}.solved'))
            check(f'{n}x{n}: tutte le {many} lezioni arrivano in fondo, anche tornando indietro', all(names), names)
            await p.locator('.lessons li button').nth(1).click(); await btn('Prova tu').click(); await p.wait_for_timeout(80)
            for q in (('2', 'r'), ('u',), ('u',), ('2', 'Shift+R')):
                for z in q: await p.keyboard.press(z)
                await idle(p)
            check(f'{n}x{n}: esercizio riconosciuto come riuscito', await p.evaluate(f'() => {G}.lesson.ended && {G}.lesson.practice') and 'Fatto' in await p.locator('.lesson p').inner_text())
            await btn('Rivedi').click(); await btn('Prova tu').click(); await p.keyboard.press('f'); await idle(p); check(f'{n}x{n}: una mossa a caso non vale, e si annulla', await p.evaluate(f'() => !{G}.lesson.ended')); await btn('Annulla').click(); await idle(p)
            check('annullando si torna alla partenza', await p.evaluate(f'() => {G}.undoStack.length === 0'))
            await btn('Esci').click(); check(f'{n}x{n}: uscendo si ritrovano partita e strada', keep == await p.evaluate(f'() => [Array.from({G}.state).join(), {G}.path.length, {G}.undoStack.length, {G}.moves]'))
            await p.reload(); await p.wait_for_timeout(400); check('le lezioni completate restano segnate', await p.evaluate(f'() => {G}.learned().length') >= many)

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
        await h.get_by_role('button', name='3×3').tap()
        for mode in ('Colora', 'Studio'):
            await h.get_by_role('button', name=mode).tap(); await h.wait_for_timeout(400)
            over = await h.evaluate('() => [document.querySelector(".app").scrollHeight, innerHeight, document.documentElement.scrollWidth, innerWidth, Math.round(document.querySelector(".stage .pane").getBoundingClientRect().height)]')
            check(f'telefono: {mode} sta nello schermo', over[0] <= over[1] + 1 and over[2] <= over[3] and over[4] > 150, over)
            if mode == 'Colora': await h.locator('.palette button').nth(1).tap(); await h.locator('[data-cell="27"]').tap(); check('telefono: si colora con il dito', await h.evaluate(f'() => {G}.paint[27]') == 1)
            await h.get_by_role('button', name='Esci').tap()
        for n in (4, 5):
            await h.get_by_role('button', name=f'{n}×{n}').tap(); await h.get_by_role('button', name='Colora').tap(); await h.wait_for_timeout(300)
            await h.locator('.faces button').nth(5).tap(); await h.locator('.palette button').nth(5).tap(); i = 3 * n * n; await h.locator(f'[data-cell="{i}"]').tap(); await h.wait_for_timeout(450)
            box = await h.locator(f'[data-cell="{i}"]').bounding_box(); over = await h.evaluate('() => document.querySelector(".app").scrollHeight <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth')
            check(f'telefono {n}x{n}: una faccia alla volta, caselle toccabili', await h.evaluate(f'() => {G}.paint[{i}]') == 5 and box['width'] >= 26 and over, round(box['width'])); await h.screenshot(path=f'/tmp/tel{n}.png')
            await h.get_by_role('button', name='Esci').tap()
            await h.get_by_role('button', name='Mescola').tap(); await idle(h); await h.get_by_role('button', name='Strada').tap(); await idle(h); await h.wait_for_timeout(200)
            w = await h.evaluate('() => [document.querySelector(".app").scrollHeight <= innerHeight + 1, Math.round(document.querySelector(".path ol").getBoundingClientRect().width)]'); check(f'telefono {n}x{n}: due strade, elenco delle mosse leggibile', w[0] and w[1] > 300, w); await h.screenshot(path=f'/tmp/telstrada{n}.png')
            t = await h.locator('.why').inner_text(); d = await h.locator('.stage').bounding_box(); check(f'telefono {n}x{n}: la strada e\' spiegata e il cubo resta grande', 'Centri, passaggio 1' in t and d['height'] > 330, round(d['height']))
            await h.get_by_role('button', name='Chiudi', exact=True).tap()
            await h.get_by_role('button', name='Impara').tap(); await h.locator('.lessons li button').nth(1).tap(); await h.wait_for_timeout(200)
            for k in range(3): await h.get_by_role('button', name='Esegui').tap(); await idle(h)
            check(f'telefono {n}x{n}: lezione completata', await h.evaluate(f'() => {G}.lesson.ended') and await h.evaluate('() => document.querySelector(".app").scrollHeight <= innerHeight + 1')); await h.get_by_role('button', name='Esci').tap()
        await h.get_by_role('button', name='3×3').tap()
        await h.get_by_role('button', name='Mescola').tap(); await idle(h)
        await h.get_by_role('button', name='Strada').tap(); await idle(h); await h.wait_for_timeout(300)
        over = await h.evaluate('() => document.querySelector(".app").scrollHeight > innerHeight + 1 || document.documentElement.scrollWidth > innerWidth')
        check('telefono: anche con la strada aperta niente esce dallo schermo', not over)
        await h.screenshot(path='/tmp/tel-strada.png')
        check('nessun errore in console', not errs, errs[:3])
        await b.close()
    print('\nTutto a posto' if not fails else f'\n{fails} prove non superate'); sys.exit(1 if fails else 0)

asyncio.run(main())
