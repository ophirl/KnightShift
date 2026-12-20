// Browser test (needs playwright and a static server on :8161 serving the repo as /centichess/):
// in conversation mode with nobody speaking, the microphone must not be restarted every few
// seconds (each restart beeps on Android). Simulated time: 3 minutes of silence.
const { chromium } = require('playwright');
(async () => {
    const b = await chromium.launch();
    const p = await (await b.newContext({ viewport: { width: 412, height: 915 } })).newPage();
    // the earlier phone layout (tabs and dock); the Game Review layout has its own test, gamereview.cjs
    await p.addInitScript(() => { try { localStorage.setItem('centichess.layout', 'classic'); } catch { /* private mode */ } });
    await p.addInitScript(() => {
        window.__starts = []; window.__continuous = null;
        window.SpeechRecognition = window.webkitSpeechRecognition = class {
            start() { window.__starts.push(Date.now()); window.__continuous = this.continuous; setTimeout(() => this.onend && this.onend(), 300); }
            stop() {} abort() {}
        };
    });
    await p.clock.install();
    await p.goto('http://localhost:8161/centichess/index.html?debug=1');
    await p.clock.runFor(2000);
    await p.evaluate(() => document.getElementById('coach-mic').click());
    await p.clock.runFor(180000);   // 3 minutes of silence
    const starts = await p.evaluate(() => window.__starts.length);
    const continuous = await p.evaluate(() => window.__continuous);
    const gaps = await p.evaluate(() => window.__starts.slice(1).map((t, i) => Math.round((t - window.__starts[i]) / 1000)));
    console.log({ starts, continuous, gaps });
    await b.close();
    if (!continuous) { console.error('FAIL: recognition must be continuous'); process.exit(1); }
    if (starts > 12) { console.error('FAIL: too many mic restarts (beeps): ' + starts); process.exit(1); }
    const early = gaps.slice(0, 5);
    if (!(early[4] > early[0])) { console.error('FAIL: restarts are not backing off'); process.exit(1); }
    console.log('ok: few restarts, backing off');
})();
