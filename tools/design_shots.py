"""Before/after header and Coach screenshots for the Night Shift change. Not part of the app."""
import subprocess, sys, time, urllib.parse, pathlib
from playwright.sync_api import sync_playwright
OUT = pathlib.Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
SITES = {'before': sys.argv[2], 'after': sys.argv[3]}
SIZES = {'phone': (412, 915), 'desktop': (1440, 900)}
PGN = """[White "White"]
[Black "Black"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 Nxe4 8. O-O Nxc3 9. bxc3 Bxc3 10. Qb3 d5 1-0"""
SHOW = '''() => {
    const st = document.getElementById('coach-stage'); if (!st) return;
    st.hidden = false;
    document.getElementById('coach-stage-avatar').src = 'assets/avatars/rooster.png';
    document.getElementById('coach-stage-text').textContent = 'Sample line: Knight to f3 develops a piece and keeps an eye on e5.';
    window.scrollTo(0, 0);
}'''
servers = [subprocess.Popen([sys.executable, '-m', 'http.server', str(8170 + i), '-d', r], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) for i, r in enumerate(SITES.values())]
time.sleep(2)
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        for i, name in enumerate(SITES):
            base = f'http://localhost:{8170 + i}/index.html'
            for size, (w, h) in SIZES.items():
                m = size == 'phone'
                ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2 if m else 1, is_mobile=m, has_touch=m)
                page = ctx.new_page(); page.goto(base); page.wait_for_timeout(6000)
                page.screenshot(path=str(OUT / f'{name}-{size}-header.png'), clip={'x': 0, 'y': 0, 'width': w, 'height': 90 if m else 70})
                page.goto(base + '?pgn=' + urllib.parse.quote(PGN)); page.wait_for_timeout(20000)
                page.click('.tab-button[data-tab="coach"]'); page.wait_for_timeout(1200)
                page.evaluate(SHOW); page.wait_for_timeout(800)
                page.screenshot(path=str(OUT / f'{name}-{size}-coach.png'))
                if name == 'after':
                    page.evaluate("document.getElementById('coach-stage').classList.add('speaking')")
                    st = page.locator('#coach-stage')
                    for k in range(15):
                        st.screenshot(path=str(OUT / f'frames-{size}-{k:02d}.png'))
                        page.wait_for_timeout(40)
                    page.evaluate("document.getElementById('coach-stage').classList.remove('speaking')")
                ctx.close()
        b.close()
finally:
    for s in servers: s.terminate()
