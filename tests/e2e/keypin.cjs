// Browser test: the owner keeps his Claude key on the phone with a PIN of his own (his phone has no screen
// lock, so fingerprints and passkeys are out; Dec 20). Paste once, choose a PIN, and after a reload the
// PIN opens it. The key is never stored or shown in plain text, a wrong PIN opens nothing, "Not now"
// stores nothing, and Forget removes it. Checked on several phone sizes.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const SHOTS = process.env.SHOTS_DIR || null;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
const shot = (page, name) => SHOTS ? page.screenshot({ path: path.join(SHOTS, `${name}.png`) }) : null;

const BASE = process.env.CENTICHESS_URL || 'http://localhost:8161/centichess/index.html';
const PHONES = [{ width: 360, height: 640 }, { width: 393, height: 760 }, { width: 412, height: 915 }];
const KEY = 'sk-ant-api03-' + 'Zy9_Xw8-Vu7'.repeat(8);
const PIN = '482916';
const failures = [];
const fail = (where, msg) => { failures.push(`${where}: ${msg}`); console.log(`FAIL ${where}: ${msg}`); };
const ok = (where, msg) => console.log(`ok   ${where}: ${msg}`);

const open = async (page) => {
    await page.goto(`${BASE}?debug=1`);
    await page.waitForFunction(() => window.centichessApp, null, { timeout: 60000 });
    await page.click('.tab-button[data-tab="coach"]').catch(() => {});
    await page.waitForTimeout(600);
};
const state = page => page.evaluate(k => ({
    keyRow: !document.getElementById('coach-key-row').hidden,
    pinRow: !document.getElementById('coach-pin-row').hidden,
    unlockRow: !document.getElementById('coach-unlock-row').hidden,
    ready: !document.getElementById('coach-controls').hidden,
    status: document.getElementById('coach-status').textContent,
    stored: Object.keys(localStorage).map(x => localStorage.getItem(x)).join('\n') + Object.keys(sessionStorage).map(x => sessionStorage.getItem(x)).join('\n'),
    shown: document.documentElement.outerHTML.includes(k) || [...document.querySelectorAll('input,textarea')].some(e => e.value.includes(k)),
    saved: !!localStorage.getItem('centichess.coachKeyLocked'),
}), KEY);

(async () => {
    const browser = await chromium.launch();
    try {
        for (const vp of PHONES) {
            const where = `${vp.width}x${vp.height}`;
            const name = `${vp.width}x${vp.height}`;
            const ctx = await browser.newContext({ viewport: vp, isMobile: true, hasTouch: true });
            const page = await ctx.newPage();
            // the earlier phone layout (tabs and dock); the Game Review layout has its own test, gamereview.cjs
            await page.addInitScript(() => { try { localStorage.setItem('centichess.layout', 'classic'); } catch { /* private mode */ } });
            const errors = [];
            page.on('pageerror', e => errors.push(e.message));
            await page.route('https://api.anthropic.com/**', r => r.abort());
            await open(page);

            // 1. paste the key: it works at once, and the PIN offer appears
            await page.fill('#coach-key', KEY);
            await page.waitForTimeout(400);
            let s = await state(page);
            if (!s.ready) fail(where, 'the pasted key did not start the coach');
            if (!s.pinRow) fail(where, 'no offer to keep the key with a PIN');
            await page.locator('#coach-pin-row').scrollIntoViewIfNeeded();
            await shot(page, `${name}-pin-offer`);

            // 2. too short a PIN is refused; a 6-digit one keeps it, encrypted
            await page.fill('#coach-pin-new', '12');
            await page.click('#coach-pin-save');
            s = await state(page);
            if (s.saved) fail(where, 'a 2-digit PIN was accepted');
            await page.fill('#coach-pin-new', PIN);
            await page.click('#coach-pin-save');
            await page.waitForFunction(() => !!localStorage.getItem('centichess.coachKeyLocked'), null, { timeout: 15000 }).catch(() => {});
            s = await state(page);
            if (!s.saved) fail(where, 'the key was not kept');
            if (s.stored.includes('sk-ant') || s.stored.includes(KEY.slice(20, 40)) || s.stored.includes(PIN)) fail(where, 'the key or PIN is stored in plain text');
            if (s.pinRow) fail(where, 'the PIN offer stayed after saving');
            if (s.shown) fail(where, 'the key is on the page');
            if (!/Kept on this phone/.test(s.status)) fail(where, `status after saving: "${s.status}"`);
            if (s.saved && !s.shown) ok(where, 'pasted once, kept on the phone only encrypted');

            // 3. reload: the PIN field shows, the key box does not; the dock's mic leads to the PIN
            await open(page);
            s = await state(page);
            if (!s.unlockRow || s.keyRow || s.ready) fail(where, `after reload: unlock ${s.unlockRow}, key box ${s.keyRow}, ready ${s.ready}`);
            const dock = await page.$('#dock-mic');
            if (dock) {
                await dock.click();
                await page.waitForTimeout(600);
                const focused = await page.evaluate(() => document.activeElement && document.activeElement.id);
                if (focused !== 'coach-pin-unlock') fail(where, `the dock's mic put the cursor in ${focused || 'nothing'}, not the PIN`);
            }
            await page.locator('#coach-unlock-row').scrollIntoViewIfNeeded();
            await shot(page, `${name}-unlock`);

            // 4. a wrong PIN opens nothing; the right one opens it with no button (full length tries at once)
            await page.fill('#coach-pin-unlock', '111111');
            await page.waitForTimeout(2500);
            s = await state(page);
            if (s.ready) fail(where, 'a wrong PIN opened the coach');
            if (!/Wrong PIN/.test(s.status)) fail(where, `status after a wrong PIN: "${s.status}"`);
            await page.fill('#coach-pin-unlock', PIN);
            await page.waitForFunction(() => !document.getElementById('coach-controls').hidden, null, { timeout: 15000 }).catch(() => {});
            s = await state(page);
            if (!s.ready) fail(where, 'the right PIN did not open the coach');
            if (s.unlockRow) fail(where, 'the PIN row stayed after unlocking');
            if (s.shown) fail(where, 'the key is on the page after unlocking');
            if (s.ready && !s.shown) ok(where, 'after a reload the PIN opens the key; a wrong PIN does not');
            await shot(page, `${name}-unlocked`);

            // 5. Forget removes it from the phone
            await page.evaluate(() => document.getElementById('coach-forget-key').click());
            await page.waitForTimeout(300);
            s = await state(page);
            if (s.saved || !s.keyRow || s.ready) fail(where, 'Forget key left the key on the phone');
            else ok(where, 'Forget key removes it from the phone');

            // 6. "Not now" keeps nothing
            await page.fill('#coach-key', KEY);
            await page.waitForTimeout(400);
            await page.click('#coach-pin-skip');
            s = await state(page);
            if (s.saved || s.pinRow || s.stored.includes('sk-ant')) fail(where, '"Not now" kept something');
            else ok(where, '"Not now" keeps nothing');
            await open(page);
            s = await state(page);
            if (!s.keyRow || s.unlockRow) fail(where, 'after "Not now" and a reload, the key box should show');

            if (errors.length) fail(where, `page errors: ${errors.join(' | ')}`);
            await ctx.close();
        }
    } finally { await browser.close(); }
    if (failures.length) { console.log(`${failures.length} failed`); process.exit(1); }
    console.log('all passed');
})().catch(e => { console.log('FAIL', e.message); process.exit(1); });
