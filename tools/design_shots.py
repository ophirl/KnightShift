"""Before/after header screenshots for the Night Shift logo. Not part of the app."""
import subprocess, sys, time, pathlib
from playwright.sync_api import sync_playwright
OUT = pathlib.Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
SITES = {'before': sys.argv[2], 'after': sys.argv[3]}
SIZES = {'phone': (412, 915), 'desktop': (1440, 900)}
servers = [subprocess.Popen([sys.executable, '-m', 'http.server', str(8170 + i), '-d', r], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL) for i, r in enumerate(SITES.values())]
time.sleep(2)
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        for i, name in enumerate(SITES):
            for size, (w, h) in SIZES.items():
                m = size == 'phone'
                ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2 if m else 1, is_mobile=m, has_touch=m)
                page = ctx.new_page(); page.goto(f'http://localhost:{8170 + i}/index.html'); page.wait_for_timeout(6000)
                page.screenshot(path=str(OUT / f'{name}-{size}-full.png'))
                page.screenshot(path=str(OUT / f'{name}-{size}-header.png'), clip={'x': 0, 'y': 0, 'width': w, 'height': 90 if m else 70})
                ctx.close()
        b.close()
finally:
    for s in servers: s.terminate()
