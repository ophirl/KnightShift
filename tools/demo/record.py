"""Records a demo of KnightShift on the live site, at phone size, with the real coach.

  python3 tools/demo/record.py OUTPUT_DIR            (DEMO_MODE=live needs ANTHROPIC_API_KEY)

Writes OUTPUT_DIR/frames/*.jpg (Chrome's own screencast, one picture per change, with its time),
OUTPUT_DIR/clips/*.wav (the spoken sentences), and OUTPUT_DIR/events.json. render.py turns them into an MP4.

Nothing on screen is staged: the page is the live site. Two things a headless browser lacks are supplied:
- the phone's voice: speechSynthesis is replaced by Kokoro (an open voice), and each sentence lasts as long
  as its audio, so the board keeps time with the voice as on a phone;
- the microphone: SpeechRecognition hears the scripted question word by word, as Chrome's recogniser does.
The API key is typed while the recording is paused (see enter_key), so it is never on screen, and it is never printed.
"""
import asyncio, base64, json, os, pathlib, re, sys, time, urllib.parse
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import soundfile as sf
from playwright.async_api import async_playwright

OUT = pathlib.Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
FRAMES = OUT / 'frames'; FRAMES.mkdir(exist_ok=True)
CLIPS = OUT / 'clips'; CLIPS.mkdir(exist_ok=True)
HERE = pathlib.Path(__file__).resolve().parent
SCRIPT = json.loads((HERE / 'script.json').read_text())
MODE = os.environ.get('DEMO_MODE') or (HERE / 'mode.txt').read_text().strip()
LIVE = MODE == 'live'
URL = os.environ.get('DEMO_URL', 'https://ophirl.github.io/KnightShift/')
W, H, DSF = SCRIPT['viewport']
KEY = os.environ.get('ANTHROPIC_API_KEY', '').strip() if LIVE else 'sk-ant-mock-0000000000000000'
if LIVE and not KEY:
    sys.exit('DEMO_MODE=live needs ANTHROPIC_API_KEY')

from kokoro_onnx import Kokoro
KDIR = pathlib.Path(os.environ.get('KOKORO_DIR', str(pathlib.Path.home() / 'kokoro')))
kokoro = Kokoro(str(KDIR / 'kokoro-v1.0.onnx'), str(KDIR / 'voices-v1.0.bin'))
POOL = ThreadPoolExecutor(1)

events, clips, log = [], {}, []
def mark(ev, **kw):
    events.append({'t': time.time(), 'ev': ev, **kw}); print(f'[{time.strftime("%H:%M:%S")}] {ev} {kw if kw else ""}', flush=True)

def say_text(text):
    """What the voice should read: the text the app hands to speechSynthesis, cleaned of symbols."""
    t = re.sub(r'[*_`#]', '', text)
    return re.sub(r'\s+', ' ', t).strip()

def synth(text, who):
    voice = SCRIPT['voices'][who]
    samples, sr = kokoro.create(say_text(text) or '.', voice=voice['name'], speed=voice['speed'], lang='en-us')
    return np.asarray(samples, dtype=np.float32), sr

async def tts(text, who='coach'):
    samples, sr = await asyncio.get_running_loop().run_in_executor(POOL, synth, text, who)
    cid = len(clips) + 1
    path = CLIPS / f'{cid:03d}-{who}.wav'
    sf.write(path, samples, sr)
    dur = len(samples) / sr
    clips[cid] = {'id': cid, 'who': who, 'text': text, 'path': path.name, 'dur': dur, 'start': None, 'cut': None}
    return {'id': cid, 'dur': dur}

INIT = r"""
(() => {
  // the phone's voice: one sentence at a time, each lasting as long as its recorded audio
  const q = []; let cur = null;
  const synth = {
    get speaking() { return !!cur; }, get pending() { return q.length > 0; }, paused: false, onvoiceschanged: null,
    speak(u) { u.__p = window.__tts(String(u.text || ''), 'coach'); q.push(u); if (!cur) next(); },
    cancel() {
      q.length = 0; const c = cur; cur = null;
      if (c) { clearTimeout(c.__timer); c.__p.then(r => window.__ttsCut(r.id, Date.now() / 1000)); try { c.onend && c.onend({}); } catch (e) {} }
    },
    pause() {}, resume() {}, getVoices() { return []; }, addEventListener() {}, removeEventListener() {},
  };
  async function next() {
    const u = q.shift(); if (!u) { cur = null; return; }
    cur = u;
    let r; try { r = await u.__p; } catch (e) { r = { id: -1, dur: 1 }; }
    if (cur !== u) return;
    window.__ttsStart(r.id, Date.now() / 1000);
    try { u.onstart && u.onstart({}); } catch (e) {}
    u.__timer = setTimeout(() => { if (cur !== u) return; cur = null; try { u.onend && u.onend({}); } catch (e) {} next(); }, r.dur * 1000 + 180);
  }
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };

  // the microphone: hears what the demo script says, word by word, like Chrome's recogniser
  let active = null;
  class FakeSR {
    constructor() { this.continuous = false; this.interimResults = false; this.lang = 'en-US'; }
    start() { active = this; setTimeout(() => { this.onstart && this.onstart({}); this.onaudiostart && this.onaudiostart({}); }, 60); }
    stop() { if (active === this) active = null; setTimeout(() => this.onend && this.onend({}), 40); }
    abort() { this.stop(); }
  }
  window.SpeechRecognition = window.webkitSpeechRecognition = FakeSR;
  window.__micActive = () => !!active;
  window.__heard = (text, final) => {
    const r = active; if (!r) return false;
    const alt = { transcript: text, confidence: 0.95 };
    const res = [alt]; res.isFinal = !!final; res.item = i => res[i];
    const results = [res]; results.item = i => results[i];
    try { r.onresult && r.onresult({ resultIndex: 0, results }); } catch (e) { console.error(e); }
    return true;
  };

  // a soft circle where the finger touches, as screen recordings on a phone show
  const style = `.__tap{position:fixed;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;
    background:rgba(40,40,40,.22);border:2px solid rgba(255,255,255,.9);box-shadow:0 0 0 1px rgba(0,0,0,.25);
    pointer-events:none;z-index:2147483647;animation:__tap .6s ease-out forwards}
    @keyframes __tap{0%{transform:scale(.6);opacity:1}100%{transform:scale(1.25);opacity:0}}`;
  const add = () => {
    const s = document.createElement('style'); s.textContent = style; document.head.appendChild(s);
    document.addEventListener('pointerdown', e => {
      const d = document.createElement('div'); d.className = '__tap';
      d.style.left = e.clientX + 'px'; d.style.top = e.clientY + 'px';
      document.body.appendChild(d); setTimeout(() => d.remove(), 700);
    }, true);
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', add); else add();
})();
"""

def sse(text):
    ev = lambda t, o: f'event: {t}\ndata: {json.dumps({"type": t, **o})}\n\n'
    return (ev('message_start', {'message': {'usage': {'input_tokens': 5}}})
            + ev('content_block_start', {'index': 0, 'content_block': {'type': 'text', 'text': ''}})
            + ev('content_block_delta', {'index': 0, 'delta': {'type': 'text_delta', 'text': text}})
            + ev('content_block_stop', {'index': 0})
            + ev('message_delta', {'delta': {'stop_reason': 'end_turn'}, 'usage': {'output_tokens': 9}})
            + ev('message_stop', {}))

MOCK_I = [0]
async def mock_api(route):
    cors = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': 'POST, OPTIONS'}
    if route.request.method == 'OPTIONS':
        return await route.fulfill(status=200, headers=cors)
    replies = SCRIPT['mock_replies']
    text = replies[min(MOCK_I[0], len(replies) - 1)]; MOCK_I[0] += 1
    await asyncio.sleep(2.5)
    await route.fulfill(status=200, headers={**cors, 'content-type': 'text/event-stream'}, body=sse(text))

CHESSCOM = json.loads((HERE / 'chesscom-ophlands-2026-12.json').read_text())
async def chesscom(route):
    """Chess.com's own answer when it gives one. GitHub's machines are often refused by Chess.com, so then
    the answer is replayed from a saved copy of the owner's December games (real games, as Chess.com sends them)."""
    url = route.request.url
    cors = {'access-control-allow-origin': '*', 'content-type': 'application/json'}
    try:
        resp = await route.fetch(timeout=6000)
        if resp.ok:
            mark('chesscom_live', url=url.split('/pub/')[-1])
            return await route.fulfill(response=resp)
    except Exception:
        pass
    path = url.split('/pub/player/')[-1].lower().rstrip('/')
    name = SCRIPT['username'].lower()
    if path == f'{name}/games/archives':
        mark('chesscom_replay', url=path)
        return await route.fulfill(status=200, headers=cors, body=json.dumps({'archives': [f'https://api.chess.com/pub/player/{name}/games/2026/12']}))
    if path == f'{name}/games/2026/12':
        mark('chesscom_replay', url=path)
        return await route.fulfill(status=200, headers=cors, body=json.dumps(CHESSCOM))
    return await route.fulfill(status=404, headers=cors, body='{}')

API_LOG = []
async def watch_api(route):
    """Live: passes the request on unchanged and keeps the streamed answer for the log (never the request)."""
    if route.request.method == 'OPTIONS':
        return await route.continue_()
    resp = await route.fetch(timeout=240000)
    API_LOG.append(await resp.text())
    await route.fulfill(response=resp)

def reply_text(bodies):
    text = ''
    for body in bodies:
        for line in body.splitlines():
            if line.startswith('data:'):
                try: ev = json.loads(line[5:].strip())
                except ValueError: continue
                if ev.get('type') == 'content_block_delta' and ev.get('delta', {}).get('type') == 'text_delta':
                    text += ev['delta']['text']
                if ev.get('type') == 'message_start': log.append({'usage_in': ev['message'].get('usage')})
                if ev.get('type') == 'message_delta': log.append({'usage_out': ev.get('usage')})
        text += '\n'
    return text

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        ctx = await browser.new_context(
            viewport={'width': W, 'height': H}, device_scale_factor=DSF, is_mobile=True, has_touch=True,
            user_agent='Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36',
            locale='en-US', timezone_id='Asia/Jerusalem', service_workers='block')
        await ctx.expose_function('__tts', tts)
        def started(cid, t):
            if cid in clips: clips[cid]['start'] = t
        def cut(cid, t):
            if cid in clips and clips[cid]['start'] is not None: clips[cid]['cut'] = t
        await ctx.expose_function('__ttsStart', started)
        await ctx.expose_function('__ttsCut', cut)
        await ctx.add_init_script(INIT)
        page = await ctx.new_page()
        page.on('pageerror', lambda e: log.append({'pageerror': str(e)}))
        page.on('console', lambda m: log.append({'console': m.type, 'text': m.text[:300]}) if m.type in ('error', 'warning') else None)
        await page.route('https://api.anthropic.com/**', watch_api if LIVE else mock_api)
        await page.route('https://api.chess.com/**', chesscom)

        await page.goto(URL, wait_until='load')
        await page.wait_for_function('() => window.centichessApp || document.querySelector("#coach-key")', timeout=60000)
        await page.wait_for_timeout(1500)

        # recording: Chrome's own screencast, a picture each time the screen changes
        global CDP, SHOT
        cdp = CDP = await ctx.new_cdp_session(page)
        index = open(FRAMES / 'index.jsonl', 'w')
        n = [0]
        def on_frame(params):
            n[0] += 1
            name = f'{n[0]:06d}.jpg'
            (FRAMES / name).write_bytes(base64.b64decode(params['data']))
            index.write(json.dumps({'t': params['metadata']['timestamp'], 'f': name}) + '\n')
            asyncio.ensure_future(cdp.send('Page.screencastFrameAck', {'sessionId': params['sessionId']}))
        cdp.on('Page.screencastFrame', on_frame)
        SHOT = {'format': 'jpeg', 'quality': 88, 'maxWidth': int(W * DSF), 'maxHeight': int(H * DSF), 'everyNthFrame': 1}
        await cdp.send('Page.startScreencast', SHOT)
        await page.wait_for_timeout(400)
        mark('rec_start')

        try:
            await run_script(page)
        except Exception as e:
            mark('script_error', error=repr(e)[:500])
            await page.screenshot(path=str(OUT / 'error.png'))
            raise
        finally:
            mark('end')
            await page.wait_for_timeout(300)
            await cdp.send('Page.stopScreencast')
            index.close()
            (OUT / 'events.json').write_text(json.dumps({'events': events, 'clips': list(clips.values()), 'viewport': [W, H, DSF], 'mode': MODE}, indent=1))
            (OUT / 'log.json').write_text(json.dumps(log, indent=1))
            (OUT / 'coach-replies.md').write_text('\n\n---\n\n'.join(reply_text([b]) for b in API_LOG) if LIVE else '(mock)')
            await browser.close()

CDP, SHOT = None, None

async def enter_key(page):
    """The key lives in page memory only, so it is typed after the game has loaded (picking a game reloads
    the page). The recording is paused meanwhile: no picture is taken while the key is in the field."""
    await CDP.send('Page.stopScreencast')
    mark('cut_start')
    await page.wait_for_timeout(300)
    await page.evaluate("() => { const d = document.querySelector('#coach-key-row'); if (d) d.open = true; }")
    await page.fill('#coach-key', KEY)
    try: await page.click('#coach-use-key', timeout=3000)
    except Exception: pass
    await page.wait_for_selector('#coach-controls:not([hidden])', state='attached', timeout=15000)
    assert await page.evaluate("k => !document.documentElement.outerHTML.includes(k) && !document.getElementById('coach-key').value", KEY), 'key still in the page'
    await page.evaluate("() => { document.activeElement && document.activeElement.blur(); window.scrollTo(0, 0); }")
    await page.wait_for_timeout(800)
    mark('cut_end')
    await CDP.send('Page.startScreencast', SHOT)
    await page.wait_for_timeout(200)

async def tap(page, selector, pause=700, nth=0):
    loc = page.locator(selector).nth(nth)
    await loc.scroll_into_view_if_needed(timeout=10000)
    await loc.tap(timeout=10000)
    await page.wait_for_timeout(pause)

async def visible(page, selector):
    try: return await page.locator(selector).first.is_visible()
    except Exception: return False

async def smooth_scroll_to(page, selector, block='center'):
    await page.locator(selector).first.evaluate("(el, b) => el.scrollIntoView({ behavior: 'smooth', block: b })", block)
    await page.wait_for_timeout(1100)

async def ask(page, q):
    # the mic is open (conversation mode) and the coach has finished talking
    await page.wait_for_function("() => window.__micActive() && !speechSynthesis.speaking && !speechSynthesis.pending", timeout=180000)
    await page.wait_for_timeout(int(q.get('pause', 1.2) * 1000))
    r = await tts(q['say'], 'user')
    words = q['say'].split()
    clips[r['id']]['start'] = time.time()
    mark('question', text=q['say'])
    step = r['dur'] / len(words)
    for i in range(1, len(words) + 1):
        await page.evaluate("([t, f]) => window.__heard(t, f)", [' '.join(words[:i]), False])
        await asyncio.sleep(step)
    await page.evaluate("([t, f]) => window.__heard(t, f)", [q['say'], True])
    mark('question_sent')
    # the coach answers: wait for its first sentence, then for the last one to end
    await page.wait_for_function("() => speechSynthesis.speaking", timeout=240000)
    mark('coach_speaks')
    await page.wait_for_function("""() => !speechSynthesis.speaking && !speechSynthesis.pending
        && /^Tokens|Listening/.test(document.getElementById('coach-status').textContent)""", timeout=300000, polling=250)
    await page.wait_for_timeout(int(q.get('after', 1.5) * 1000))
    mark('answer_done', status=(await page.inner_text('#coach-status'))[:200])

async def run_script(page):
    S = SCRIPT
    mark('chapter', text=S['chapters']['open'])
    await page.wait_for_timeout(2200)

    # Games tab: the Chess.com username and the game
    mark('chapter', text=S['chapters']['games'])
    await tap(page, '.tab-button[data-tab="games"]', 900)
    await tap(page, '#games-tab .search-field', 400)
    await page.keyboard.type(S['username'], delay=120)
    await page.wait_for_timeout(400)
    mark('wait_start', what='games')
    await tap(page, '#search-btn', 200)
    row = f'#games-tab .game-item:has(h4.name:text-is("{S["opponent"]}"))'
    found = False
    for _ in range(6):
        try:
            await page.wait_for_selector(row, timeout=15000); found = True; break
        except Exception:
            more = page.locator('#games-tab .load-more-button')
            if await more.count() and await more.first.is_visible():
                await more.first.tap(); continue
            break
    mark('wait_end', what='games')
    await page.wait_for_timeout(1500)
    if found:
        await smooth_scroll_to(page, row)
        await page.wait_for_timeout(600)
        mark('analysis_requested')
        await tap(page, row, 300)
    else:
        # the PGN tab, as on the phone (a reload would lose the key, which lives in page memory only)
        mark('fallback_pgn')
        await tap(page, '#games-tab .three-tag-layout .tag:nth-child(3)', 600)
        await page.fill('#pgn-textarea', (HERE / 'game.pgn').read_text())
        await tap(page, '.pgn-load-button', 300)
    # analysis
    mark('chapter', text=S['chapters']['analysis'])
    await page.wait_for_selector('.analysis-overlay.active', state='attached', timeout=60000)
    mark('analysis_start')
    await page.wait_for_selector('.analysis-overlay:not(.active)', state='attached', timeout=900000)
    mark('analysis_end')
    await page.wait_for_timeout(1500)
    await enter_key(page)
    await page.wait_for_timeout(1000)

    # Review: board, graph, step through the moves
    mark('chapter', text=S['chapters']['review'])
    if not await page.locator('.tab-button[data-tab="coach"].active').count():
        await tap(page, '.tab-button[data-tab="coach"]', 1200)
    for _ in range(S['review_steps']):
        await tap(page, '#forward', 1100)
    await page.wait_for_timeout(1800)
    # a mistake: its Best line, the Chess.com way
    if await visible(page, '.stage-line-btn'):
        mark('chapter', text=S['chapters']['bestline'])
        await page.wait_for_timeout(800)
        await tap(page, '.stage-line-btn', 5000)
        await tap(page, '#backward', 1400)
        await tap(page, '#forward', 1600)
        if await visible(page, '#line-banner button'):
            await tap(page, '#line-banner button', 1800)
    else:
        mark('no_best_line_button')

    # Report
    mark('chapter', text=S['chapters']['report'])
    await tap(page, '.tab-button[data-tab="summary"]', 3000)
    await smooth_scroll_to(page, '#summary-key-moments', 'start')
    await page.wait_for_timeout(2500)
    items = page.locator('.key-path-item')
    if await items.count() > 1:
        await tap(page, '.key-path-item', 2500, nth=min(1, await items.count() - 1))
    await page.evaluate("() => window.scrollTo({ top: 0, behavior: 'smooth' })")
    await page.wait_for_timeout(1000)
    await tap(page, '.tab-button[data-tab="coach"]', 1500)

    # the coach: one tap on the mic, then a conversation
    mark('chapter', text=S['chapters']['coach'])
    await tap(page, '#dock-mic', 800)
    for q in S['questions']:
        await ask(page, q)
    await page.wait_for_timeout(1500)

asyncio.run(main())
