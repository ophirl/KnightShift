// Browser test: while the coach is speaking, real words from the microphone stop the coach.
const { chromium } = require('playwright');
(async () => {
    const b = await chromium.launch();
    const p = await (await b.newContext({ viewport: { width: 412, height: 915 } })).newPage();
    // the earlier phone layout (tabs and dock); the Game Review layout has its own test, gamereview.cjs
    await p.addInitScript(() => { try { localStorage.setItem('centichess.layout', 'classic'); } catch { /* private mode */ } });
    await p.addInitScript(() => {
        window.__cancels = 0; window.__rec = null;
        window.SpeechRecognition = window.webkitSpeechRecognition = class {
            start() { window.__rec = this; }
            stop() {} abort() {}
        };
        const synth = { speaking: true, pending: false, cancel() { window.__cancels++; this.speaking = false; }, speak() {}, getVoices() { return []; }, addEventListener() {} };
        Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
    });
    p.on('pageerror', e => console.log('ERR', e.message));
    await p.goto('http://localhost:8161/centichess/index.html?debug=1');
    await p.waitForTimeout(2000);
    await p.evaluate(() => document.getElementById('coach-mic').click());
    await p.waitForTimeout(300);   // (starting the mic cancels once itself)
    await p.evaluate(() => {   // the person says something while the coach is "speaking"
        const r = window.__rec;
        r.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: 'wait why not rook' }], { isFinal: false })] });
    });
    const cancels = await p.evaluate(() => window.__cancels);
    console.log({ cancels });
    await b.close();
    if (cancels < 2) { console.error('FAIL: coach was not interrupted'); process.exit(1); }
    console.log('ok: talking over the coach stops it');
})();
