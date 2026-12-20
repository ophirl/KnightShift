"""Turns a recording made by record.py into a vertical 1080x1920 MP4 with the voices.

  python3 tools/demo/render.py OUTPUT_DIR      -> OUTPUT_DIR/knightshift-demo.mp4 and stills/

Edits made, all of them waits: the Chess.com list loading, the analysis and the coach's thinking time are
shortened (the analysis shows a "sped up" badge). Every picture is a real screencast frame, in order.
"""
import bisect, json, math, pathlib, subprocess, sys

import numpy as np
import soundfile as sf
from PIL import Image, ImageDraw, ImageFont

OUT = pathlib.Path(sys.argv[1])
REPO = pathlib.Path(__file__).resolve().parents[2]
data = json.loads((OUT / 'events.json').read_text())
events, clips = data['events'], data['clips']
W, H, DSF = data['viewport']
FPS, CW, CH = 30, 1080, 1920
BAND = 150
PH = CH - BAND - 40
PW = round(PH * W / H)
PX, PY = (CW - PW) // 2, BAND
BG = (31, 52, 40)
END_CARD = 3.0

frames = [json.loads(l) for l in (OUT / 'frames' / 'index.jsonl').read_text().splitlines() if l.strip()]
frames.sort(key=lambda f: f['t'])
ts = [f['t'] for f in frames]

def ev(name, **kw):
    return [e for e in events if e['ev'] == name and all(e.get(k) == v for k, v in kw.items())]
def first(name, **kw):
    x = ev(name, **kw); return x[0]['t'] if x else None

t0 = max(ts[0], first('rec_start') or ts[0])
t_end = first('end') or ts[-1]

# waits to shorten: (from, to, new length, badge)
squash = []
def add(a, b, new, badge=None, min_len=None):
    if a is None or b is None: return
    if b - a > (min_len if min_len is not None else new + 0.5): squash.append((a, b, new, badge))
add(first('wait_start', what='games') and first('wait_start', what='games') + 0.8, first('wait_end', what='games'), 0.8)
a, b = first('analysis_start'), first('analysis_end')
if a and b: add(a + 1.5, b - 0.4, 3.0, 'Analysis sped up', min_len=6.0)
# from a second after the question ends until just before the coach speaks: the app's listening pause and
# the model's thinking time
speaks = [e['t'] for e in events if e['ev'] == 'coach_speaks']
for c in clips:
    if c['who'] != 'user' or not c['start']: continue
    s = c['start'] + c['dur']
    nxt = next((x for x in speaks if x > s), None)
    if nxt: add(s + 1.0, nxt - 0.5, 0.0, None, min_len=0.5)
# dead air inside an answer (the next sentence still arriving from the model) is shortened
qtimes = [e['t'] for e in events if e['ev'] == 'question']
spoken = sorted((c['start'], c['start'] + c['dur']) for c in clips if c['who'] == 'coach' and c['start'])
for (s0, e0), (s1, _) in zip(spoken, spoken[1:]):
    if not any(e0 < q < s1 for q in qtimes): add(e0 + 0.35, s1 - 0.3, 0.45, None, min_len=1.2)
for c0, c1 in zip([e['t'] for e in events if e['ev'] == 'cut_start'], [e['t'] for e in events if e['ev'] == 'cut_end']):
    add(c0, c1 + 0.05, 0.0, None, min_len=0)
squash.sort()
merged = []
for s in squash:
    if merged and s[0] < merged[-1][1]: continue
    merged.append(s)
squash = merged

def to_out(t):
    out, prev = 0.0, t0
    for a, b, new, _ in squash:
        if t <= a: break
        out += a - prev
        if t < b: return out + (t - a) / (b - a) * new
        out += new; prev = b
    return out + (t - prev)

def to_wall(tau):
    prev_w, prev_o = t0, 0.0
    for a, b, new, _ in squash:
        oa = prev_o + (a - prev_w)
        if tau <= oa: break
        if tau < oa + new: return a + (tau - oa) / new * (b - a)
        prev_w, prev_o = b, oa + new
    return prev_w + (tau - prev_o)

def badge_at(tau):
    for a, b, new, badge in squash:
        if badge and to_out(a) <= tau < to_out(b): return f'{badge} ×{round((b - a) / new)}'
    return None

chapters = [(to_out(e['t']), e['text']) for e in events if e['ev'] == 'chapter']
# while the person speaks (and the coach thinks), the band shows their words
asks = []
for e in events:
    if e['ev'] == 'question':
        nxt = next((x['t'] for x in events if x['ev'] == 'coach_speaks' and x['t'] > e['t']), e['t'] + 6)
        asks.append((to_out(e['t']), to_out(nxt), '\u201c' + e['text'] + '\u201d'))
def chapter_at(tau):
    for a, b, text in asks:
        if a <= tau < b: return text
    c = None
    for at, text in chapters:
        if at <= tau + 0.2: c = text
    return c

# font: the app's own Jost, else DejaVu
def load_font(size, weight=600):
    try:
        from fontTools.ttLib import TTFont
        for f in sorted((REPO / 'assets/fonts').glob('*.woff2')):
            tt = TTFont(str(f))
            if ord('K') in tt.getBestCmap() and ord('w') in tt.getBestCmap() and not tt['post'].italicAngle:
                path = OUT / 'jost.ttf'; tt.flavor = None; tt.save(str(path))
                font = ImageFont.truetype(str(path), size)
                try: font.set_variation_by_axes([weight])
                except Exception: pass
                return font
    except Exception as e:
        print('Jost not used:', e)
    return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', size)
F_CAP, F_Q, F_BADGE, F_END, F_END2 = load_font(52), load_font(44, 500), load_font(34), load_font(104, 700), load_font(44, 500)

mask = Image.new('L', (PW, PH), 0)
ImageDraw.Draw(mask).rounded_rectangle([0, 0, PW - 1, PH - 1], radius=38, fill=255)
base = Image.new('RGB', (CW, CH), BG)
ImageDraw.Draw(base).rounded_rectangle([PX - 5, PY - 5, PX + PW + 4, PY + PH + 4], radius=42, fill=(12, 22, 16))

def compose(fi, caption, badge, end_alpha):
    im = base.copy()
    ph = Image.open(OUT / 'frames' / frames[fi]['f']).convert('RGB').resize((PW, PH), Image.LANCZOS)
    im.paste(ph, (PX, PY), mask)
    d = ImageDraw.Draw(im)
    if caption:
        font = F_CAP if d.textlength(caption, font=F_CAP) < CW - 60 else F_Q
        lines, cur = [], ''
        for w in caption.split():
            if cur and d.textlength(cur + ' ' + w, font=font) > CW - 70: lines.append(cur); cur = w
            else: cur = (cur + ' ' + w).strip()
        lines.append(cur)
        lh = font.size * 1.15
        for i, line in enumerate(lines[:2]):
            d.text((CW // 2, BAND // 2 + 4 + (i - (len(lines[:2]) - 1) / 2) * lh), line, font=font, fill=(255, 255, 255), anchor='mm')
    if badge:
        w = d.textlength(badge, font=F_BADGE) + 44
        x0, y0 = (CW - w) / 2, PY + PH - 300
        d.rounded_rectangle([x0, y0, x0 + w, y0 + 64], radius=32, fill=(20, 20, 20))
        d.text((CW // 2, y0 + 32), badge, font=F_BADGE, fill=(255, 255, 255), anchor='mm')
    if end_alpha > 0:
        veil = Image.new('RGB', (CW, CH), BG)
        im = Image.blend(im, veil, min(0.88, end_alpha))
        d = ImageDraw.Draw(im)
        a = min(1.0, end_alpha * 1.5)
        col = tuple(int(BG[i] + (255 - BG[i]) * a) for i in range(3))
        d.text((CW // 2, CH // 2 - 40), 'KnightShift', font=F_END, fill=col, anchor='mm')
        d.text((CW // 2, CH // 2 + 60), 'ophirl.github.io/KnightShift', font=F_END2, fill=col, anchor='mm')
    return im

body = to_out(t_end)
total = body + END_CARD
nframes = int(math.ceil(total * FPS))
print(f'recording {t_end - t0:.1f}s -> video {total:.1f}s; shortened waits: {[(round(b - a, 1), n) for a, b, n, _ in squash]}')

# audio
SR = 24000
mix = np.zeros(int(math.ceil(total * SR)) + SR, dtype=np.float32)
placed = []
for c in clips:
    if c['start'] is None: continue
    y, sr = sf.read(OUT / 'clips' / c['path'], dtype='float32')
    if y.ndim > 1: y = y.mean(axis=1)
    if c['cut']: y = y[: max(0, int((c['cut'] - c['start']) * sr))]
    at = int(to_out(c['start']) * SR)
    gain = 0.92 if c['who'] == 'user' else 1.0
    mix[at: at + len(y)] += y[: len(mix) - at] * gain
    placed.append({'who': c['who'], 'at': round(at / SR, 2), 'dur': round(len(y) / sr, 2), 'text': c['text']})
peak = float(np.abs(mix).max() or 1)
mix = mix / peak * 0.89
sf.write(OUT / 'audio.wav', mix[: int(total * SR)], SR)
(OUT / 'timeline.json').write_text(json.dumps({'squash': squash, 'chapters': chapters, 'speech': placed, 'video_seconds': total}, indent=1))

mp4 = OUT / 'knightshift-demo.mp4'
ff = subprocess.Popen(['ffmpeg', '-y', '-loglevel', 'error', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{CW}x{CH}', '-r', str(FPS), '-i', '-',
                       '-i', str(OUT / 'audio.wav'), '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p',
                       '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', str(mp4)], stdin=subprocess.PIPE)
stills = OUT / 'stills'; stills.mkdir(exist_ok=True)
cache_key, cache_bytes = None, None
for k in range(nframes):
    tau = k / FPS
    end_alpha = 0.0 if tau < body else (tau - body) / 0.8
    t = to_wall(min(tau, body))
    fi = max(0, bisect.bisect_right(ts, t) - 1)
    key = (fi, chapter_at(tau), badge_at(tau), round(min(end_alpha, 1.0), 2))
    if key != cache_key:
        im = compose(fi, key[1], key[2], key[3])
        cache_key, cache_bytes = key, im.tobytes()
        if k % (FPS * 3) == 0: im.resize((360, 640)).save(stills / f'{tau:06.1f}.jpg', quality=80)
    elif k % (FPS * 3) == 0:
        Image.frombytes('RGB', (CW, CH), cache_bytes).resize((360, 640)).save(stills / f'{tau:06.1f}.jpg', quality=80)
    ff.stdin.write(cache_bytes)
ff.stdin.close(); ff.wait()
print('wrote', mp4, mp4.stat().st_size // 1024, 'KB')
