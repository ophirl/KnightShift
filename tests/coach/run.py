"""Plays real coach conversations in a headless browser and checks the board.

  ANTHROPIC_API_KEY=... python3 tests/coach/run.py OUTPUT_DIR     real model
  python3 tests/coach/run.py OUTPUT_DIR --mock                    canned reply, to test the harness

Automatic checks cover the board (position shown, arrows, legality, colours) and the owner's standard
for every reply (src/assistant/replyCheck.js): short, plain chess talk with no engine talk, not preachy,
one game move, and every move it names drawn on the board. Chess claims are not judged: read report.md.
"""
import json, os, pathlib, re, subprocess, sys, time, urllib.parse
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = pathlib.Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
MOCK = '--mock' in sys.argv
KEY = 'mock-key' if MOCK else os.environ.get('ANTHROPIC_API_KEY', '').strip()
if not KEY:
    sys.exit('ANTHROPIC_API_KEY is not set')
# Check the key itself first (listing models is free): a refused key should say so plainly, not look like a coach failure.
if not MOCK:
    import urllib.request, urllib.error
    try:
        urllib.request.urlopen(urllib.request.Request('https://api.anthropic.com/v1/models?limit=1', headers={'x-api-key': KEY, 'anthropic-version': '2023-06-01'}), timeout=30)
        print('key check: Anthropic accepts the key', flush=True)
    except urllib.error.HTTPError as e:
        print(f'key check: Anthropic answered {e.code} ({e.read()[:200]!r}); the ANTHROPIC_API_KEY secret needs replacing', flush=True)
        sys.exit(1)
spec = json.loads((ROOT / 'tests/coach/cases.json').read_text())
only = os.environ.get('CASES', '').split()

# Arrows must be legal: red and blue (compare) from the shown position or the one before it; gold ones
# a playable line from the shown position, or each a legal move in it.
LEGAL = """async (arrows) => {
  const { Chess } = await import('/libs/chess.js');
  const node = window.__cr.ui.moveTree.currentNode, fen = node.fen, before = node.move?.before;
  const move = (c, a) => { const [from, to] = a.split('-'); try { return c.move({ from, to, promotion: 'q' }); } catch { return null; } };
  const flip = f => { const p = f.split(' '); p[1] = p[1] === 'w' ? 'b' : 'w'; p[3] = '-'; return p.join(' '); };
  const single = a => [fen, flip(fen), ...(before ? [before] : [])].some(f => { try { return !!move(new Chess(f), a); } catch { return false; } });
  const gold = arrows.filter(a => a.split(' ')[1] === 'gold').map(a => a.split(' ')[0]);
  const other = arrows.filter(a => a.split(' ')[1] !== 'gold').map(a => a.split(' ')[0]);
  const line = new Chess(fen);
  const blue = other.find(a => arrows.includes(a + ' blue'));   // a line after the better move
  const afterBetter = () => { if (!before || !blue) return false; const c = new Chess(before); if (!move(c, blue)) return false; return gold.every(a => move(c, a)); };
  // side lines the coach said in words are drawn from the position they start in (spokenLines.js)
  const spoken = new Set((window.__cr.lastLines || []).flatMap(l => { const c = new Chess(l.fen); return l.moves.filter(a => move(c, a)); }));
  const rest = gold.filter(a => !spoken.has(a));
  const line2 = new Chess(fen);
  return other.every(single) && (gold.every(a => move(line, a)) || rest.every(a => move(line2, a)) || gold.every(a => spoken.has(a) || single(a)) || afterBetter());
}"""

# The moves a "play" command steps through, as from-to pairs (it runs at its own pace, so the
# board may not have reached them yet when the reply is graded).
PLAYED = """async () => {
  const p = window.__playLine; if (!p) return [];
  const { Chess } = await import('/libs/chess.js');
  const c = new Chess(p.start), out = [];
  for (const san of p.moves) { try { const m = c.move(san); out.push(m.from + '-' + m.to); } catch { break; } }
  return out;
}"""

def mock_reply(route):
    text = 'Knight takes b5 starts it. The red arrow is the move played.\n```viewer\nshow before 10. Nxb5\nvariation 10. Nxb5 cxb5 11. Bxb5+\n```'
    events = [{'type': 'message_start', 'message': {'usage': {'input_tokens': 1}}},
              {'type': 'content_block_start', 'index': 0, 'content_block': {'type': 'text', 'text': ''}},
              {'type': 'content_block_delta', 'index': 0, 'delta': {'type': 'text_delta', 'text': text}},
              {'type': 'content_block_stop', 'index': 0},
              {'type': 'message_delta', 'delta': {'stop_reason': 'end_turn'}, 'usage': {'output_tokens': 1}}]
    body = ''.join(f'data: {json.dumps(e)}\n\n' for e in events)
    CAPTURED.append(body)
    route.fulfill(status=200, content_type='text/event-stream', headers={'access-control-allow-origin': '*'}, body=body)

def expose_runner(route):
    src = (ROOT / 'src/commands/CommandRunner.js').read_text()
    src = src.replace("board.on('clear'", "window.__cr = this; board.on('clear'", 1)
    src = src.replace("async run(text) {", "async run(text) { window.__lastCmds = String(text || ''); window.__playLine = null;", 1)
    src = src.replace("const chess = new Chess(start);", "window.__playLine = { start, moves }; const chess = new Chess(start);", 1)
    route.fulfill(content_type='text/javascript', body=src)

LAST_RAW = ['']  # the whole streamed reply of the last question, for the report
CAPTURED = []  # every answer body from the API during the current question (all tool rounds)

def capture_api(route):
    """Passes the request on and keeps the answer, so the reply is graded exactly as the model wrote it
    (the speech bubble only shows one page at a time)."""
    if route.request.method == 'OPTIONS':
        return route.continue_()
    resp = route.fetch(timeout=240000)
    CAPTURED.append(resp.text())
    route.fulfill(response=resp)

def reply_from_stream(bodies):
    text = ''
    for body in bodies:
        for line in body.splitlines():
            if not line.startswith('data:'):
                continue
            try:
                ev = json.loads(line[5:].strip())
            except ValueError:
                continue
            if ev.get('type') == 'content_block_delta' and ev.get('delta', {}).get('type') == 'text_delta':
                text += ev['delta']['text']
        text += ' '
    return text

def ask(page, case):
    CAPTURED.clear()
    page.evaluate("() => { if (window.__cr) window.__cr.lastCommands = ''; }")   # a reply without a block runs nothing
    page.evaluate("() => { document.getElementById('coach-status').textContent = ''; }")
    if not page.is_visible('#coach-text') and page.is_visible('#dock-ask'):
        page.click('#dock-ask')   # phones: the question field opens from the dock
    page.fill('#coach-text', case['say'])
    page.press('#coach-text', 'Enter')
    deadline = time.time() + 240
    while time.time() < deadline:
        page.wait_for_timeout(1000)
        status = page.inner_text('#coach-status')
        done = status.startswith('Tokens') or (status and not re.match(r'(Thinking|Checking|Saving)', status)
                                               and page.evaluate("() => document.getElementById('coach-status').classList.contains('error')"))
        if done:
            page.wait_for_timeout(1500)
            raw = reply_from_stream(CAPTURED)
            split = page.evaluate("async (raw) => { const m = await import('/src/assistant/prompt.js'); return m.splitReply(raw); }", raw)
            ran = page.evaluate("() => window.__cr && window.__cr.lastCommands")   # what the board really ran
            LAST_RAW[0] = raw
            return split['text'], (ran if ran is not None else split['commands']), page.inner_text('#coach-status')
    return '', '', 'TIMED OUT'

def check(page, case, reply, commands, status):
    fails, warns = [], []
    state = page.evaluate("""() => { const t = window.__cr.ui.moveTree; return {
        ply: t.getNodeIndex(t.currentNode), arrows: window.__cr.describeArrows(),
        last: t.currentNode.move ? t.currentNode.move.to : null }; }""")
    pairs = [a.split()[0] for a in state['arrows']]
    colours = {a.split()[1] for a in state['arrows']}
    if not reply or not status.startswith('Tokens'):
        fails.append(f'no complete reply: {status}')
    if 'ignored' in status:
        fails.append('a board command was rejected')
    plies = list(case.get('ply', []))
    if re.search(r'^compare \S+(?: \S+)? \S+', commands or '', re.M):   # compare shows the position after the move
        plies += [n + 1 for n in plies]
    if 'ply' in case and state['ply'] not in plies:
        fails.append(f"shows ply {state['ply']}, expected one of {case['ply']}")
    for a in case.get('arrows', []):
        if a not in pairs:
            fails.append(f'missing arrow {a}')
    want = case.get('sequence')
    played = page.evaluate(PLAYED)
    if want and [p for p in pairs if p in want] != want and [p for p in played if p in want][:len(want)] != want:
        fails.append(f'sequence {want} not drawn in order')
    if pairs and not page.evaluate(LEGAL, state['arrows']):
        fails.append(f'arrows are not legal from the shown position: {pairs}')
    for c in ('red', 'blue', 'green', 'yellow'):
        if re.search(rf'\b{c} arrow', reply, re.I) and c not in colours:
            fails.append(f'talks about a {c} arrow that is not there')
    # moves named but not drawn are checked by the standard below (replyCheck.js)
    grade = page.evaluate("""async (reply) => { const m = await import('/src/assistant/replyCheck.js');
        return m.gradeReply(reply[0], reply[1]).map(i => `${i.rule}: ${i.detail}`); }""", [reply, commands])
    # a game move played just before the shown position, named as context ("Black's last move, knight to d7,
    # had left ..."), is history the board already shows: the piece stands on its square
    recent = page.evaluate("""() => { const t = window.__cr.ui.moveTree, m = t.mainline, i = m.indexOf(t.currentNode);
        return [1, 2].map(k => m[i - k]?.move?.to).filter(Boolean); }""")
    grade = [g for g in grade if not any(g == f'board: names a move to {sq} that is not drawn' for sq in recent)]
    fails += [f'standard: {g}' for g in grade]
    return state, fails, warns

srv = subprocess.Popen([sys.executable, '-m', 'http.server', '8766', '-d', str(ROOT)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
rows, details, failed = [], [], 0
stopped = ''  # set when the API itself refuses (bad key, no credit): every later case would fail the same way
try:
    time.sleep(1)
    with sync_playwright() as p:
        browser = p.chromium.launch()
        page, game = None, None
        for case in spec['cases']:
            if only and case['id'] not in only:
                continue
            if case['game'] != game:
                if page: page.close()
                game = case['game']
                page = browser.new_page(viewport={'width': 390, 'height': 844}, service_workers='block', bypass_csp=True)
                page.route('**/src/commands/CommandRunner.js*', expose_runner)
                page.route('https://api.anthropic.com/**', mock_reply if MOCK else capture_api)
                page.goto('http://localhost:8766/index.html?pgn=' + urllib.parse.quote(spec['games'][game]))
                page.wait_for_selector('.analysis-overlay.active', state='attached', timeout=30000)
                page.wait_for_selector('.analysis-overlay:not(.active)', state='attached', timeout=600000)
                page.click('.tab-button[data-tab="coach"]')
                page.evaluate("""() => { document.querySelector('#coach-key-row').open = true; }""")
                page.fill('#coach-key', KEY)
                try:
                    page.click('#coach-use-key', timeout=3000)  # a pasted key applies itself and hides the button
                except Exception:
                    pass
                page.wait_for_selector('#coach-controls:not([hidden])', timeout=15000)
            elif not case.get('follow'):
                page.evaluate("async () => { document.querySelector('#coach-reset').click(); await window.__cr.run('show 0\\nclear'); }")
            reply, commands, status = ask(page, case)
            state, fails, warns = check(page, case, reply, commands, status)
            page.evaluate('() => window.scrollTo(0, 0)')
            page.screenshot(path=str(OUT / f"{case['id']}.png"), clip={'x': 0, 'y': 0, 'width': 390, 'height': 520})
            failed += bool(fails)
            verdict = 'FAIL' if fails else 'check' if warns else 'pass'
            rows.append(f"| {case['id']} | {verdict} | {'; '.join(fails + warns)} |")
            details.append(f"## {case['id']}: {verdict}\n\n**Asked:** {case['say']}\n\n**Coach:** {reply}\n\n**Board commands (as run):** {commands.replace(chr(10), ' | ') or 'none'}\n\n**Board:** ply {state['ply']}, arrows: {', '.join(state['arrows']) or 'none'}\n\n**Status:** {status}\n\n<details><summary>Raw reply</summary>\n\n```\n{LAST_RAW[0].replace('```', "'''")}\n```\n</details>\n\n![board]({case['id']}.png)\n")
            print(case['id'], verdict, '; '.join(fails + warns), flush=True)
            if re.search(r'rejected the key|not allowed|no credit|spend limit', status, re.I):
                stopped = status
                print('STOPPED: the API refused the request, so the other cases were not run:', status, flush=True)
                break
        browser.close()
finally:
    srv.terminate()

report = f"# Coach test run\n\n{failed} of {len(rows)} failed.\n\n" + (f"**Stopped early:** the API refused the request ({stopped}). Fix the key or credit and run again.\n\n" if stopped else '') + f"| Case | Result | Notes |\n|---|---|---|\n" + '\n'.join(rows) + '\n\n' + '\n'.join(details)
(OUT / 'report.md').write_text(report.replace(KEY, '***') if not MOCK else report)
print(f'{failed} of {len(rows)} conversations failed' + (f' (stopped early: {stopped})' if stopped else ''), flush=True)
# A run with any failure, or with no conversation at all, must show as failed in GitHub Actions
sys.exit(1 if failed or stopped or not rows else 0)
