// Browser test of the guided "Mic test" with a fake microphone and a fake voice.
const { chromium } = require('playwright');
(async () => {
    const b = await chromium.launch();
    const p = await (await b.newContext({ viewport: { width: 412, height: 915 } })).newPage();
    // the earlier phone layout (tabs and dock); the Game Review layout has its own test, gamereview.cjs
    await p.addInitScript(() => { try { localStorage.setItem('centichess.layout', 'classic'); } catch { /* private mode */ } });
    await p.addInitScript(() => {
        let speakingUntil = 0, spoken = '';
        const synth = {
            get speaking() { return Date.now() < speakingUntil; }, pending: false,
            cancel() { speakingUntil = 0; }, getVoices() { return []; }, addEventListener() {},
            speak(u) { spoken = u.text; speakingUntil = Date.now() + 1500; setTimeout(() => u.onstart && u.onstart(), 10); setTimeout(() => u.onend && u.onend(), 1500); },
        };
        Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
        window.SpeechSynthesisUtterance = class { constructor(t) { this.text = t; } };
        window.SpeechRecognition = window.webkitSpeechRecognition = class {
            start() {
                // a phone that hears the coach, and the person when they say the test words
                const tick = setInterval(() => {
                    if (synth.speaking && !this.said) {
                        this.said = true;
                        const t = /quick brown/.test(spoken) ? spoken.split(' ').slice(0, 7).join(' ') : 'banana rocket banana';
                        this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: t }], { isFinal: true })] });
                    }
                }, 100);
                this.stopTick = () => clearInterval(tick);
            }
            stop() { this.stopTick && this.stopTick(); } abort() { this.stopTick && this.stopTick(); }
        };
    });
    p.on('pageerror', e => console.log('ERR', e.message));
    await p.goto('http://localhost:8161/centichess/index.html?debug=1');
    await p.waitForTimeout(2000);
    await p.evaluate(() => document.getElementById('coach-mictest').click());
    await p.waitForFunction(() => /Mic test done/.test(document.getElementById('coach-status').textContent), null, { timeout: 90000 });
    const text = await p.evaluate(() => document.getElementById('coach-status').textContent);
    console.log(text);
    await b.close();
    if (!/DOES hear itself/.test(text) || !/words got through/.test(text)) { console.error('FAIL: findings not as expected'); process.exit(1); }
    console.log('ok: mic test produced the expected findings');
})();
