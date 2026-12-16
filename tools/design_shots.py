"""Before/after screenshots of each tab, phone and desktop (design review). Not part of the app."""
import subprocess, sys, time, urllib.parse, pathlib
from playwright.sync_api import sync_playwright

OUT = pathlib.Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
SITES = {'before': sys.argv[2], 'after': sys.argv[3]}
PGN = """[White "Ophir"]
[Black "Opponent"]
[Result "1-0"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Nc3 Nxe4 8. O-O Nxc3 9. bxc3 Bxc3 10. Qb3 d5 11. Bxd5 O-O 12. Bxf7+ Kh8 13. Qxc3 Rxf7 14. Ng5 Rf6 15. d5 1-0"""
SIZES = {'phone': (412, 915), 'desktop': (1440, 900)}
TABS = ['coach', 'summary', 'games', 'settings']

servers = []
for i, (name, root) in enumerate(SITES.items()):
    servers.append(subprocess.Popen([sys.executable, '-m', 'http.server', str(8170 + i), '-d', root],
                                    stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
time.sleep(2)
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        for i, name in enumerate(SITES):
            base = f'http://localhost:{8170 + i}/index.html'
            for size, (w, h) in SIZES.items():
                mobile = size == 'phone'
                for state, url in (('nogame', base), ('game', base + '?pgn=' + urllib.parse.quote(PGN))):
                    ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2 if mobile else 1,
                                        is_mobile=mobile, has_touch=mobile)
                    page = ctx.new_page()
                    page.goto(url)
                    page.wait_for_timeout(25000 if state == 'game' else 6000)
                    for tab in TABS:
                        if state == 'nogame' and tab == 'settings':
                            continue
                        page.click(f'.tab-button[data-tab="{tab}"]')
                        page.wait_for_timeout(1200)
                        page.evaluate('window.scrollTo(0,0)')
                        page.screenshot(path=str(OUT / f'{name}-{size}-{state}-{tab}.png'))
                        if state == 'game' and tab == 'coach':
                            # The rooster and its bubble only show once the coach talks (needs a key), so show a sample line
                            page.evaluate('''() => {
                                const st = document.getElementById('coach-stage'); if (!st) return;
                                st.hidden = false;
                                document.getElementById('coach-stage-avatar').src = 'assets/avatars/rooster.png';
                                document.getElementById('coach-stage-text').textContent = 'Sample line: Knight to f3 develops a piece and keeps an eye on e5.';
                                window.scrollTo(0, 0);
                            }''')
                            page.wait_for_timeout(800)
                            page.screenshot(path=str(OUT / f'{name}-{size}-{state}-coach-rooster.png'))
                            if name == 'after':
                                # frames of the talking rooster, for a short animation
                                page.evaluate("document.getElementById('coach-stage').classList.add('speaking')")
                                st = page.locator('#coach-stage')
                                for k in range(8):
                                    page.wait_for_timeout(75)
                                    st.screenshot(path=str(OUT / f'frames-{size}-{k}.png'))
                                page.evaluate("document.getElementById('coach-stage').classList.remove('speaking')")
                    ctx.close()
        b.close()
finally:
    for s in servers:
        s.terminate()
