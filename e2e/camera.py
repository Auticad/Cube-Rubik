"""Prova della fotocamera con un video al posto dell'obiettivo. Richiede opencv-python e numpy. Prima: npm run build, npm run preview."""
import asyncio, sys, os, tempfile
from playwright.async_api import async_playwright
sys.path.insert(0, os.path.dirname(__file__))
from video import make, ORDER
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:4175/'
G = 'window.cubeRubik.game'; fails = 0
def check(name, ok, extra=''):
    global fails; fails += not ok; print(('ok   ' if ok else 'NO   ') + name, extra)
BAR = '''(k) => { const v = document.querySelector('.finder video'); if (!v || v.readyState < 2) return false; const c = document.createElement('canvas'); c.width = 640; c.height = 480;
  const g = c.getContext('2d'); g.drawImage(v, 0, 0, 640, 480); return g.getImageData(75 + 90 * k, 8, 1, 1).data[0] > 150; }'''

async def main():
    async with async_playwright() as pw:
        base = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
        for n in (3, 4, 5):
            b = await pw.chromium.launch(args=base); p = await b.new_page(); await p.goto(URL); await p.wait_for_timeout(300)
            await p.get_by_role('button', name=f'{n}×{n}').click(); await p.get_by_role('button', name='Mescola', exact=True).click(); await p.wait_for_function(f'() => !{G}.busy', timeout=60000)
            colors = await p.evaluate(f'() => Array.from({G}.state, (_, i) => {G}.colorOf(i))'); await b.close()
            clip = os.path.join(tempfile.mkdtemp(), f'cubo{n}.avi'); make(clip, n, colors); mj = clip[:-4] + '.mjpeg'
            os.system(f'ffmpeg -loglevel error -y -i {clip} -c copy -f mjpeg {mj}')
            for kind, ctx in (('PC', dict(viewport=dict(width=1366, height=768))), ('telefono', dict(viewport=dict(width=390, height=760), has_touch=True, is_mobile=True, device_scale_factor=2))):
                b = await pw.chromium.launch(args=base + ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', f'--use-file-for-fake-video-capture={mj}'])
                c = await b.new_context(**ctx); await c.grant_permissions(['camera'], origin=URL.rstrip('/')); p = await c.new_page(); errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
                await p.goto(URL); await p.wait_for_timeout(300); btn = lambda t: p.get_by_role('button', name=t, exact=True)
                await btn(f'{n}×{n}').click(); await btn('Colora').click(); await btn('Fotocamera').click()
                for k in range(6):
                    await p.wait_for_function(BAR, arg=k, timeout=30000, polling=40); await p.wait_for_timeout(350)
                    if k == 2: await p.screenshot(path=f'/tmp/cam-{kind}-{n}.png')
                    await btn('Leggi la faccia').click(); await p.wait_for_timeout(60)
                await p.wait_for_timeout(300); got = await p.evaluate(f'() => {G}.paint'); wrong = sum(a != b for a, b in zip(got, colors))
                check(f'{kind} {n}x{n}: sei facce lette senza errori', wrong == 0, f'{wrong} caselle sbagliate')
                check(f'{kind} {n}x{n}: fotocamera spenta alla fine', await p.locator('.camera').count() == 0)
                if wrong == 0:
                    await btn('Risolvi').click(); await p.wait_for_function(f'() => !{G}.thinking && {G}.path', timeout=60000); L = await p.evaluate(f'() => {G}.path.length')
                    if n > 3: await p.screenshot(path=f'/tmp/path-{kind}-{n}.png')
                    if kind == 'PC':
                        await btn('Fino in fondo').click(); await p.wait_for_function(f'() => {G}.solved', timeout=120000)
                    check(f'{kind} {n}x{n}: il cubo letto si risolve', not errs, f'{L} mosse {errs[:2]}')
                await b.close()
        b = await pw.chromium.launch(args=base + ['--deny-permission-prompts']); p = await b.new_page(); await p.goto(URL); await p.get_by_role('button', name='Colora').click(); await p.get_by_role('button', name='Fotocamera').click(); await p.wait_for_timeout(600)
        t = await p.locator('.camera .todo').inner_text(); check('accesso negato o assente: spiegazione chiara', 'a mano' in t, t); await b.close()
    print('\nTutto a posto' if not fails else f'\n{fails} prove non superate'); sys.exit(1 if fails else 0)
asyncio.run(main())
