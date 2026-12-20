// The Claude key kept on the phone with the owner's PIN (his phone has no screen lock, Dec 20):
// stored only encrypted, opened only by the right PIN, wrong PINs slowed down, nothing plain left behind.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lockKey, unlockKey, loadLocked, saveLocked, forgetLocked, waitSeconds, noteWrong, noteRight, LOCK_ITEM, PIN_RE } from '../src/assistant/keyLock.js';

let fails = 0;
const t = async (name, fn) => { try { await fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '-', e.message); } };
const store = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), dump: () => [...m.values()].join('\n') }; };
const KEY = 'sk-ant-api03-' + 'Ab3_dE7-'.repeat(12);
const FAST = 1000; // fewer rounds so the test is quick; the page uses ROUNDS

await t('the right PIN opens the key; wrong PINs do not', async () => {
    for (const pin of ['1234', '000000', '98765432']) {
        const blob = await lockKey(KEY, pin, FAST);
        assert.equal(await unlockKey(blob, pin), KEY);
        for (const wrong of ['1235', '0000', pin.slice(0, -1), pin + '0', ''])
            if (wrong !== pin) assert.equal(await unlockKey(blob, wrong), null, wrong);
    }
});
await t('the stored form holds neither the key nor the PIN', async () => {
    const s = store();
    saveLocked(await lockKey(KEY, '482916', FAST), s);
    const raw = s.dump();
    assert.ok(!raw.includes('sk-ant') && !raw.includes(KEY.slice(20, 40)) && !raw.includes('482916'));
    assert.equal(loadLocked(s).len, 6);
    assert.equal(await unlockKey(loadLocked(s), '482916'), KEY);
});
await t('each lock is different (fresh salt and IV)', async () => {
    const a = await lockKey(KEY, '1234', FAST), b = await lockKey(KEY, '1234', FAST);
    assert.notEqual(a.ct, b.ct); assert.notEqual(a.salt, b.salt);
});
await t('the page uses many rounds', async () => {
    const blob = await lockKey(KEY, '1234');
    assert.ok(blob.rounds >= 300000);
});
await t('only 4 to 8 digits make a PIN', async () => {
    for (const ok of ['1234', '12345678']) assert.ok(PIN_RE.test(ok));
    for (const bad of ['123', '123456789', '12a4', '', ' 1234']) assert.ok(!PIN_RE.test(bad), bad);
    await assert.rejects(() => lockKey(KEY, '12'));
});
await t('wrong PINs: 4 free, then waits that double, kept across reloads; right PIN resets', () => {
    const s = store(); let now = 1_000_000;
    for (let i = 0; i < 4; i++) noteWrong(now, s);
    assert.equal(waitSeconds(now, s), 0);
    noteWrong(now, s); assert.equal(waitSeconds(now, s), 30);
    noteWrong(now, s); assert.equal(waitSeconds(now, s), 60);
    assert.equal(waitSeconds(now + 61000, s), 0);
    noteRight(s); noteWrong(now, s); assert.equal(waitSeconds(now, s), 0);
});
await t('forget removes the saved key and the count', async () => {
    const s = store();
    saveLocked(await lockKey(KEY, '1234', FAST), s); noteWrong(1, s);
    forgetLocked(s);
    assert.equal(loadLocked(s), null); assert.equal(s.getItem(LOCK_ITEM), null);
});
await t('the coach and page are wired up', () => {
    const src = readFileSync(new URL('../src/assistant/Coach.js', import.meta.url), 'utf8');
    const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
    for (const id of ['coach-unlock-row', 'coach-pin-unlock', 'coach-unlock', 'coach-forget-locked', 'coach-pin-row', 'coach-pin-new', 'coach-pin-save', 'coach-pin-skip'])
        assert.ok(html.includes(`id="${id}"`), id);
    assert.match(src, /forgetLocked\(\)/);
    assert.match(src, /saveLocked\(await lockKey\(this\.#key, pin\)\)/);
    assert.ok(!/localStorage\.setItem\([^)]*#key/.test(src), 'the plain key is never stored');
});
if (fails) { console.log(`${fails} failed`); process.exit(1); }
console.log('key lock tests passed');
