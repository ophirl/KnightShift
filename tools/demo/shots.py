"""Screenshots of every screen of the live site at phone size (412x915), in the order a person meets them.

  python3 tools/demo/shots.py OUTPUT_DIR      -> OUTPUT_DIR/NN-name.png, shots.json, sheet.jpg

No real key: the coach screens use a made-up key and a canned test answer (labelled as such in shots.json).
Chess.com refuses GitHub's machines, so the games list is replayed from tools/demo/chesscom-ophlands-2026-12.json.
"""
import asyncio, json, pathlib, sys
from playwright.async_api import async_playwright

OUT = pathlib.Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
HERE = pathlib.Path(__file__).resolve().parent
URL = 'https://ophirl.github.io/KnightShift/'
W, H, DSF = 412, 915, 2
FAKE_KEY = 'sk-ant-api03-SCREENSHOT-TEST-ONLY-000000000000000000000000'
PIN = '482916'
CHESSCOM = json.loads((HERE / 'chesscom-ophlands-2026-12.json').read_text())
shots, log = [], []

INIT = r"""
(() => {
  const synth = { speaking: false, pending: false, speak(u) { setTimeout(() => { u.onstart && u.onstart({}); setTimeout(() => u.onend && u.onend({}), 1500); }, 30); },
    cancel() {}, pause() {}, resume() {}, getVoices() { return []; }, addEventListener() {}, removeEventListener() {} };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  class FakeSR { start() { setTimeout(() => this.onstart && this.onstart({}), 50); } stop() { setTimeout(() => this.onend && this.onend({}), 30); } abort() { this.stop(); } }
  window.SpeechRecognition = window.webkitSpeechRecognition = FakeSR;
})();
"""

def sse(text):
    ev = lambda t, o: f'event: {t}\ndata: {json.dumps({"type": t, **o})}\n\n'
    return (ev('message_start', {'message': {'usage': {'input_tokens': 5}}})
            + ev('content_block_start', {'index': 0, 'content_block': {'type': 'text', 'text': ''}})
            + ev('content_block_delta', {'index': 0, 'delta': {'type': 'text_delta', 'text': text}})
            + ev('content_block_stop', {'index': 0})
            + ev('message_delta', {'delta': {'stop_reason': 'end_turn'}, 'usage': {'output_tokens': 9}}) + ev('message_stop', {}))

async def api(route):
    cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS'}
    if route.request.method == 'OPTIONS': return await route.fulfill(status=200, headers=cors)
    text = ("Knight to e5 on move three was the mistake; better was knight to c3. Your e4 pawn was attacked by the bishop on b7, "
            "and the knight move left it, so Bxe4 won a pawn.\n```viewer\nshow 3. Ne5\ncompare 3. Ne5 3. Nc3\nvariation 3... Bxe4\n```")
    await route.fulfill(status=200, headers={**cors, 'content-type': 'text/event-stream'}, body=sse(text))

async def chesscom(route):
    cors = {'access-control-allow-origin': '*', 'content-type': 'application/json'}
    path = route.request.url.split('/pub/player/')[-1].lower().rstrip('/')
    if path == 'ophlands/games/archives':
        return await route.fulfill(status=200, headers=cors, body=json.dumps({'archives': ['https://api.chess.com/pub/player/ophlands/games/2026/12']}))
    if path == 'ophlands/games/2026/12':
        return await route.fulfill(status=200, headers=cors, body=json.dumps(CHESSCOM))
    return await route.fulfill(status=404, headers=cors, body='{}')

async def shot(page, name, label, pause=900):
    await page.wait_for_timeout(pause)
    n = len(shots) + 1
    f = f'{n:02d}-{name}.png'
    await page.screenshot(path=str(OUT / f))
    shots.append({'file': f, 'label': label})
    print(f, label, flush=True)

async def tap(page, sel, pause=700, nth=0):
    loc = page.locator(sel).nth(nth)
    await loc.scroll_into_view_if_needed(timeout=10000)
    await loc.tap(timeout=10000)
    await page.wait_for_timeout(pause)

async def try_step(page, what, coro):
    try: await coro
    except Exception as e: log.append(f'{what}: {e!r}'[:400]); print('SKIPPED', what, repr(e)[:200], flush=True)

async def scroll_to(page, sel, block='start'):
    await page.locator(sel).first.evaluate("(el, b) => el.scrollIntoView({ block: b })", block)
    await page.wait_for_timeout(500)

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        ctx = await browser.new_context(viewport={'width': W, 'height': H}, device_scale_factor=DSF, is_mobile=True, has_touch=True,
            user_agent='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
            locale='en-US', timezone_id='Asia/Jerusalem', service_workers='block')
        await ctx.add_init_script(INIT)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: log.append(f'pageerror: {e}'[:400]))
        await page.route('https://api.anthropic.com/**', api)
        await page.route('https://api.chess.com/**', chesscom)

        await page.goto(URL, wait_until='load')
        await page.wait_for_timeout(2500)
        await shot(page, 'open', 'First open: the app starts on the Games tab')
        await tap(page, '#games-tab .search-field', 300)
        await page.keyboard.type('Ophlands', delay=40)
        await tap(page, '#search-btn', 300)
        await page.wait_for_selector('#games-tab .game-item', timeout=20000)
        await shot(page, 'games-list', 'Games: Chess.com list for Ophlands', 1500)
        async def _step1():
            await tap(page, '#filter', 600)
            await shot(page, 'games-filter', 'Games: sort and filter menu')
            await page.keyboard.press('Escape'); await tap(page, '#games-tab .search-field', 300)
        await try_step(page, 'filter', _step1())
        async def _step2():
            await tap(page, '#games-tab .three-tag-layout .tag:nth-child(2)', 800)
            await shot(page, 'games-lichess', 'Games: Lichess tab')
            await tap(page, '#games-tab .three-tag-layout .tag:nth-child(3)', 800)
            await shot(page, 'games-pgn', 'Games: PGN tab (paste or choose a file)')
            await tap(page, '#games-tab .three-tag-layout .tag:nth-child(1)', 800)
        await try_step(page, 'lichess tab', _step2())
        if not await page.locator('#games-tab .game-item:has(h4.name:text-is("Murod17711"))').count():
            await tap(page, '#search-btn', 300)
            await page.wait_for_selector('#games-tab .game-item', timeout=20000)
        await tap(page, '#games-tab .game-item:has(h4.name:text-is("Murod17711"))', 300)
        await page.wait_for_selector('.analysis-overlay.active', state='attached', timeout=60000)
        await shot(page, 'analyzing', 'Analyzing Game while the game is checked', 1200)
        await page.wait_for_selector('.analysis-overlay:not(.active)', state='attached', timeout=900000)
        await shot(page, 'review-start', 'Review: game loaded, start position, coach not set up', 1500)

        for _ in range(5): await tap(page, '#forward', 350)
        await shot(page, 'review-mistake', 'Review: 3. Ne5, a mistake, with the Best line button', 900)
        async def _step3():
            await tap(page, '.stage-line-btn', 600)
            await shot(page, 'bestline-start', 'Best line starting (arrow first)', 200)
            await shot(page, 'bestline-playing', 'Best line playing, move strip shows the line', 2500)
            await tap(page, '#forward', 400); await tap(page, '#forward', 400); await tap(page, '#forward', 400)
            await shot(page, 'bestline-end', 'Best line stepped to the end')
            await tap(page, '#line-banner button', 800)
            await shot(page, 'review-backtogame', 'Back to game after the line')
        await try_step(page, 'best line', _step3())
        async def _step4():
            await page.evaluate('() => window.scrollTo(0, document.body.scrollHeight)')
            await shot(page, 'review-scrolled', 'Review scrolled to the bottom (coach panel)')
            await page.evaluate('() => window.scrollTo(0, 0)')
        await try_step(page, 'scroll review', _step4())

        await tap(page, '.tab-button[data-tab="summary"]', 1200)
        await shot(page, 'report-top', 'Report: top (thumbnail board, graph, accuracy)')
        async def _step5():
            await page.evaluate('() => window.scrollBy(0, 600)')
            await shot(page, 'report-middle', 'Report: move counts, Elo, phases')
            await page.evaluate('() => window.scrollTo(0, document.body.scrollHeight)')
            await shot(page, 'report-bottom', 'Report: key moments')
            await tap(page, '.key-path-item', 1200, nth=1)
            await shot(page, 'report-keymoment', 'Report after tapping a key moment')
        await try_step(page, 'report scroll', _step5())

        await tap(page, '.tab-button[data-tab="settings"]', 1200)
        await page.evaluate('() => window.scrollTo(0, 0)')
        await shot(page, 'settings-top', 'Settings: top')
        async def _step6():
            hgt = await page.evaluate('() => document.body.scrollHeight')
            y, i = 700, 2
            while y < hgt and i <= 5:
                await page.evaluate(f'() => window.scrollTo(0, {y})')
                await shot(page, f'settings-{i}', f'Settings: part {i}')
                y += 700; i += 1
        await try_step(page, 'settings scroll', _step6())
        await page.evaluate('() => window.scrollTo(0, 0)')

        await tap(page, '.tab-button[data-tab="coach"]', 1000)
        async def _step7():
            await tap(page, '#popup-quick-menu', 700)
            await shot(page, 'dock-menu', 'Dock menu (the ☰ button)')
            await tap(page, '#open-dossier', 900)
            await shot(page, 'dossier', 'Dossier for an AI chat (from the menu)')
            await page.keyboard.press('Escape'); await page.wait_for_timeout(500)
        await try_step(page, 'quick menu', _step7())

        # coach: key setup, PIN, locked, unlocked (made-up key only)
        await tap(page, '#dock-mic', 1200)
        await shot(page, 'coach-key', 'Coach set-up: tap the mic without a key, the key box opens')
        await page.fill('#coach-key', FAKE_KEY)
        await page.wait_for_timeout(1200)
        await page.evaluate('() => { const r = document.getElementById("coach-pin-row"); if (r && !r.hidden) r.scrollIntoView({ block: "center" }); }')
        await shot(page, 'coach-pin-offer', 'After a key is pasted: keep it with a PIN?')
        async def _step8():
            await page.fill('#coach-pin-new', PIN)
            await tap(page, '#coach-pin-save', 1200)
            await shot(page, 'coach-pin-saved', 'PIN saved')
            await page.reload(wait_until='load')
            await page.wait_for_timeout(2500)
            await page.evaluate('() => { const r = document.getElementById("coach-unlock-row"); if (r && !r.hidden) r.scrollIntoView({ block: "center" }); }')
            await shot(page, 'coach-locked', 'Next visit: type the PIN to unlock the key')
            await page.fill('#coach-pin-unlock', PIN)
            await page.press('#coach-pin-unlock', 'Enter')
            await page.wait_for_timeout(1500)
            await page.evaluate('() => window.scrollTo(0, 0)')
            await shot(page, 'coach-unlocked', 'Unlocked (no game open after the reload)')
        await try_step(page, 'pin', _step8())
        # a game again, then the coach listening and a canned test answer
        async def _step9():
            await tap(page, '.tab-button[data-tab="games"]', 800)
            await tap(page, '#games-tab .search-field', 200)
            await page.fill('#games-tab .search-field', 'Ophlands')
            await tap(page, '#search-btn', 300)
            await tap(page, '#games-tab .game-item:has(h4.name:text-is("Murod17711"))', 300)
            await page.wait_for_selector('.analysis-overlay:not(.active)', state='attached', timeout=900000)
            await page.wait_for_timeout(1500)
            if await page.locator('#coach-unlock-row:not([hidden])').count():
                await page.fill('#coach-pin-unlock', PIN); await page.press('#coach-pin-unlock', 'Enter'); await page.wait_for_timeout(1200)
            await page.evaluate('() => window.scrollTo(0, 0)')
            await shot(page, 'coach-ready', 'Review with the key unlocked (game reloaded)')
            await tap(page, '#dock-mic', 1200)
            await shot(page, 'coach-listening', 'Mic on: listening')
            await page.evaluate("() => { const t = document.getElementById('coach-text'); if (t) { t.value = 'So I was white, how did I do?'; t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); } }")
            await shot(page, 'coach-answer', 'Coach answer (canned TEST answer, not the real coach) with arrows', 4000)
        await try_step(page, 'coach answer', _step9())
        await browser.close()
    (OUT / 'shots.json').write_text(json.dumps({'shots': shots, 'skipped': log}, indent=1))

asyncio.run(main())
