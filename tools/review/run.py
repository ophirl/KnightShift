"""Game Review rebuild check: a full recorded run at 412x915 and stills of every screen at several phone sizes.

  python3 tools/review/run.py OUTPUT_DIR BASE_URL

OUTPUT_DIR gets NN-name.png stills, run.webm (the full run), metrics.json (sizes, scroll heights, what failed).
No real key: the coach uses a made-up key and canned TEST answers. Chess.com refuses GitHub's machines, so the
games list is replayed from tools/review/chesscom-ophlands-2026-12.json. Speech is faked (no microphone in CI).
"""
import asyncio, json, pathlib, sys, time
from playwright.async_api import async_playwright

OUT = pathlib.Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
BASE = sys.argv[2].rstrip('/') + '/'
HERE = pathlib.Path(__file__).resolve().parent
FAKE_KEY = 'sk-ant-api03-SCREENSHOT-TEST-ONLY-000000000000000000000000'
CHESSCOM = json.loads((HERE / 'chesscom-ophlands-2026-12.json').read_text())
shots, log, metrics = [], [], {}

INIT = r"""
(() => {
  const synth = { speaking: false, pending: false, speak(u) { synth.speaking = true; setTimeout(() => { u.onstart && u.onstart({}); setTimeout(() => { synth.speaking = false; u.onend && u.onend({}); }, 2200); }, 30); },
    cancel() { synth.speaking = false; }, pause() {}, resume() {}, getVoices() { return []; }, addEventListener() {}, removeEventListener() {} };
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
  class FakeSR { start() { setTimeout(() => this.onstart && this.onstart({}), 50); } stop() { setTimeout(() => this.onend && this.onend({}), 30); } abort() { this.stop(); } }
  window.SpeechRecognition = window.webkitSpeechRecognition = FakeSR;
})();
"""

ANSWERS = [
    ("Knight to e5 on move three was the mistake; better was knight to c3. Your e4 pawn was attacked by the bishop on b7, "
     "and the knight move left it, so bishop takes e4 won a pawn.\n```viewer\nshow 3. Ne5\ncompare 3. Ne5 3. Nc3\nvariation 3... Bxe4\n```"),
    ("You won, but the game turned on move three, when knight to e5 left your e4 pawn without a defender. Black took it with the bishop, "
     "and you were a pawn down. Black's later mistakes gave the game back: queen to g5 on move six let you out of trouble, "
     "and bishop takes f3 on move nine opened lines towards Black's king.\n```viewer\nshow 3. Ne5\ncompare 3. Ne5 3. Nc3\n```"),
]

def sse(text):
    ev = lambda t, o: f'event: {t}\ndata: {json.dumps({"type": t, **o})}\n\n'
    return (ev('message_start', {'message': {'usage': {'input_tokens': 5}}})
            + ev('content_block_start', {'index': 0, 'content_block': {'type': 'text', 'text': ''}})
            + ev('content_block_delta', {'index': 0, 'delta': {'type': 'text_delta', 'text': text}})
            + ev('content_block_stop', {'index': 0})
            + ev('message_delta', {'delta': {'stop_reason': 'end_turn'}, 'usage': {'output_tokens': 9}}) + ev('message_stop', {}))

answer_no = [0]
async def api(route):
    cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS'}
    if route.request.method == 'OPTIONS': return await route.fulfill(status=200, headers=cors)
    text = ANSWERS[min(answer_no[0], len(ANSWERS) - 1)]
    answer_no[0] += 1
    await route.fulfill(status=200, headers={**cors, 'content-type': 'text/event-stream'}, body=sse(text))

async def chesscom(route):
    cors = {'access-control-allow-origin': '*', 'content-type': 'application/json'}
    path = route.request.url.split('/pub/player/')[-1].lower().rstrip('/')
    if path == 'ophlands/games/archives':
        return await route.fulfill(status=200, headers=cors, body=json.dumps({'archives': ['https://api.chess.com/pub/player/ophlands/games/2026/12']}))
    if path == 'ophlands/games/2026/12':
        return await route.fulfill(status=200, headers=cors, body=json.dumps(CHESSCOM))
    return await route.fulfill(status=404, headers=cors, body='{}')

async def shot(page, name, label, pause=700):
    await page.wait_for_timeout(pause)
    n = len(shots) + 1
    f = f'{n:02d}-{name}.png'
    await page.screenshot(path=str(OUT / f))
    shots.append({'file': f, 'label': label})
    print(f, label, flush=True)

async def tap(page, sel, pause=600, nth=0):
    loc = page.locator(sel).nth(nth)
    await loc.tap(timeout=10000)
    await page.wait_for_timeout(pause)

async def step(what, coro):
    try: await coro
    except Exception as e: log.append(f'{what}: {e!r}'[:500]); print('SKIPPED', what, repr(e)[:300], flush=True)

MEASURE = r"""
() => {
  const r = sel => { const el = document.querySelector(sel); if (!el || el.offsetParent === null && getComputedStyle(el).position !== 'fixed') return null; const b = el.getBoundingClientRect(); return b.width || b.height ? { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height), bottom: Math.round(b.bottom) } : null; };
  const sc = document.scrollingElement;
  const over = [];
  for (const el of document.querySelectorAll('#coach-stage-text, #coach-stage-bubble, .stage-title, .move-strip-item, .gr-action, #gr-title')) {
    if (el.offsetParent === null) continue;
    if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).textOverflow !== 'ellipsis') over.push(`${el.id || el.className} wide ${el.scrollWidth}>${el.clientWidth}`);
  }
  return {
    screen: document.body.dataset.screen, vw: innerWidth, vh: innerHeight,
    scrollH: sc.scrollHeight, clientH: sc.clientHeight, scrollY: Math.round(scrollY),
    bar: r('#gr-bar'), stage: r('#coach-stage'), bubble: r('#coach-stage-bubble'), board: r('#chessboard'), evalbar: r('.eval-bar'),
    strip: r('#move-strip'), graph: r('.chess-container > .game-graph'), dock: r('.bottom-content'), back: r('#backward'), mic: r('#dock-mic'), next: r('#forward'),
    sheet: r('#gr-sheet'), toast: r('#gr-toast'), start: r('#gr-start'), overlay: r('.analysis-overlay'),
    tabsVisible: !!r('.tab-buttons'), boardVar: getComputedStyle(document.documentElement).getPropertyValue('--gr-board'),
    bubbleText: (document.getElementById('coach-stage-bubble')?.innerText || '').slice(0, 300), overflow: over,
    micLabel: document.getElementById('dock-mic')?.getAttribute('aria-label'), tapHighlight: getComputedStyle(document.querySelector('#forward') || document.body).webkitTapHighlightColor,
  };
}
"""

async def measure(page, name):
    try: metrics[name] = await page.evaluate(MEASURE)
    except Exception as e: log.append(f'measure {name}: {e!r}'[:300])

def sq(name, flipped=False):
    f = 'abcdefgh'.index(name[0]); r = int(name[1])
    i = (8 - r) * 8 + f
    return 63 - i if flipped else i

async def drag(page, a, b):
    box = page.locator('#chessboard')
    bb = await box.bounding_box()
    s = bb['width'] / 8
    def c(n):
        i = sq(n); return bb['x'] + (i % 8 + 0.5) * s, bb['y'] + (i // 8 + 0.5) * s
    x1, y1 = c(a); x2, y2 = c(b)
    await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move((x1 + x2) / 2, (y1 + y2) / 2, steps=4)
    await page.mouse.move(x2, y2, steps=4); await page.mouse.up()

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch()
        ua = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36'
        ctx = await browser.new_context(viewport={'width': 412, 'height': 915}, device_scale_factor=2, is_mobile=True, has_touch=True,
            user_agent=ua, locale='en-US', timezone_id='Asia/Jerusalem', service_workers='block',
            record_video_dir=str(OUT / 'video'), record_video_size={'width': 412, 'height': 915})
        await ctx.add_init_script(INIT)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: log.append(f'pageerror: {e}'[:400]))
        page.on('console', lambda m: m.type == 'error' and log.append(f'console: {m.text}'[:300]))
        await page.route('https://api.anthropic.com/**', api)
        await page.route('https://api.chess.com/**', chesscom)

        # ---- 1. Games, Settings ----
        await page.goto(BASE, wait_until='load')
        await page.wait_for_timeout(2500)
        await measure(page, 'games-open'); await shot(page, 'games', 'Games: first open')
        await tap(page, '#games-tab .search-field', 200)
        await page.keyboard.type('Ophlands', delay=30)
        await tap(page, '#search-btn', 300)
        await page.wait_for_selector('#games-tab .game-item', timeout=20000)
        await shot(page, 'games-list', 'Games: Chess.com list', 1200)
        async def settings():
            await tap(page, '#gr-gear', 900)
            await measure(page, 'settings'); await shot(page, 'settings-top', 'Settings (gear)')
            await page.evaluate('() => document.getElementById("gr-coach-card")?.scrollIntoView({block:"start"})')
            await shot(page, 'settings-coach', 'Settings: Coach and This game cards')
            await page.evaluate('() => window.scrollTo(0, document.body.scrollHeight)')
            await shot(page, 'settings-bottom', 'Settings: bottom')
            await tap(page, '#gr-back', 800)
        await step('settings', settings())

        # ---- 2. Loading, summary ----
        await tap(page, '#games-tab .game-item:has(h4.name:text-is("Murod17711"))', 200)
        t0 = time.time()
        await page.wait_for_selector('body[data-screen="loading"]', timeout=60000)
        await measure(page, 'loading'); await shot(page, 'loading-early', 'Loading: board plays the game in step with the %', 1500)
        async def mid():
            await page.wait_for_function("() => parseInt(document.querySelector('.progress-percentage')?.textContent) >= 45 || !document.querySelector('.analysis-overlay.active')", timeout=600000)
            await shot(page, 'loading-mid', 'Loading: about half way', 100)
        await step('loading mid', mid())
        await page.wait_for_selector('body[data-screen="summary"]', timeout=900000)
        metrics['analysis_seconds'] = round(time.time() - t0)
        await page.wait_for_timeout(1200)
        await measure(page, 'summary'); await shot(page, 'summary-top', 'Summary: rooster, graph, accuracy, counts')
        await page.evaluate('() => window.scrollTo(0, document.body.scrollHeight)')
        await shot(page, 'summary-bottom', 'Summary: game rating and Advanced Stats; Start Review pinned')
        await page.evaluate('() => window.scrollTo(0, 0)')

        # ---- 3. Review ----
        await tap(page, '#gr-start', 1200)
        await measure(page, 'review-start'); await shot(page, 'review-start', 'Review: start position')
        for _ in range(5): await tap(page, '#forward', 450)
        await measure(page, 'review-mistake'); await shot(page, 'review-mistake', 'Review: 3. Ne5, a mistake: Explain, Best, Retry', 900)
        await tap(page, '#backward', 700)
        await shot(page, 'review-back', 'Review: back one move (2... Bb7)')
        await tap(page, '#forward', 700)
        async def best():
            await tap(page, '.gr-actions .gr-best', 300)
            await shot(page, 'best-start', 'Best line starting', 200)
            await shot(page, 'best-playing', 'Best line playing (banner over the board, moves of the line)', 2600)
            await tap(page, '#line-banner button', 900)
            await shot(page, 'best-back', 'Back to the game')
        await step('best', best())
        async def retry():
            await tap(page, '.gr-actions .gr-retry', 900)
            await measure(page, 'retry'); await shot(page, 'retry', 'Retry: find a better move')
            await drag(page, 'a2', 'a3')
            await shot(page, 'retry-wrong', 'Retry: a wrong try', 500)
            await page.wait_for_timeout(1600)
            await drag(page, 'b1', 'c3')
            await shot(page, 'retry-right', 'Retry: the best move found', 800)
            await tap(page, '#forward', 600)
        await step('retry', retry())

        # ---- 4. Coach: key card, mic listening, answer ----
        async def coach():
            await tap(page, '#dock-mic', 1000)
            await measure(page, 'sheet'); await shot(page, 'coach-sheet', 'Mic without a key: the setup card opens over the review')
            await page.fill('#coach-key', FAKE_KEY)
            await page.wait_for_timeout(1200)
            await shot(page, 'coach-pin', 'Key pasted: keep it with a PIN?')
            await tap(page, '#coach-pin-skip', 900)
            await measure(page, 'after-key'); await shot(page, 'coach-ready', 'Card closed: coach ready')
            await tap(page, '#dock-mic', 1200)
            await measure(page, 'listening'); await shot(page, 'coach-listening', 'Listening: the mic is a stop button')
            await page.evaluate("() => { const t = document.getElementById('coach-text'); t.value = 'So I was white, how did I do?'; t.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); }")
            await page.wait_for_timeout(1500)
            await measure(page, 'answer'); await shot(page, 'coach-answer', 'Coach answer (canned TEST answer), board in step', 500)
            await shot(page, 'coach-answer-2', 'Coach answer a moment later', 2500)
            await tap(page, '#dock-mic', 900)
            await shot(page, 'coach-stopped', 'Stop tapped: listening ends')
            # Explain on the mistake
            await page.wait_for_timeout(2500)
            for _ in range(8): await tap(page, '#backward', 120)
            for _ in range(5): await tap(page, '#forward', 300)
            await page.wait_for_timeout(600)
            await tap(page, '.gr-actions .gr-explain', 2000)
            await measure(page, 'explain'); await shot(page, 'explain', 'Explain: the coach explains the mistake (canned TEST answer)')
            await page.wait_for_timeout(2500)
            await shot(page, 'explain-page2', 'The bubble a moment later (page follows the voice)')
        await step('coach', coach())

        # ---- 5. Back arrows ----
        async def backs():
            await tap(page, '#gr-back', 900)
            await shot(page, 'back-summary', 'Back arrow from the review: the summary')
            await tap(page, '#gr-back', 900)
            await shot(page, 'back-games', 'Back arrow from the summary: the games list')
            await tap(page, '#gr-back', 900)
            await shot(page, 'back-review', 'Back arrow from the games: the review')
        await step('back arrows', backs())

        # ---- 6. Other phone sizes ----
        for (w, h) in [(360, 640), (360, 780), (393, 873), (412, 915), (430, 932)]:
            async def size(w=w, h=h):
                await page.set_viewport_size({'width': w, 'height': h})
                await page.wait_for_timeout(1200)
                for _ in range(8): await tap(page, '#backward', 80)
                for _ in range(5): await tap(page, '#forward', 120)
                await page.wait_for_timeout(900)
                await measure(page, f'review-{w}x{h}'); await shot(page, f'review-{w}x{h}', f'Review at {w}x{h}: 3. Ne5')
                await tap(page, '#gr-back', 900)
                await measure(page, f'summary-{w}x{h}'); await shot(page, f'summary-{w}x{h}', f'Summary at {w}x{h}')
                await tap(page, '#gr-start', 900)
            await step(f'size {w}x{h}', size())
        await ctx.close()
        await browser.close()
    vids = list((OUT / 'video').glob('*.webm'))
    if vids: vids[0].rename(OUT / 'run.webm')
    (OUT / 'metrics.json').write_text(json.dumps({'shots': shots, 'skipped': log, 'metrics': metrics}, indent=1))

asyncio.run(main())
