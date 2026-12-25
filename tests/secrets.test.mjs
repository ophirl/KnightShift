// A key or token never stays on screen, becomes a question or lands in a saved transcript
// (owner's screenshot 2026-12-20: his Claude key in plain text in the coach's question box).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { findSecret, scrubSecrets } from '../src/assistant/secrets.js';

let fails = 0;
const t = (name, fn) => { try { fn(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, '-', e.message); } };
const fake = (p, n) => p + 'A1b2C3d4E5'.repeat(Math.ceil(n / 10)).slice(0, n);

t('finds Claude, Google and GitHub keys', () => {
    assert.equal(findSecret(fake('sk-ant-api03-', 90)).kind, 'anthropic');
    assert.equal(findSecret('my key is ' + fake('sk-ant-', 40) + ' ok').kind, 'anthropic');
    assert.equal(findSecret(fake('AIza', 35)).kind, 'google');
    assert.equal(findSecret(fake('AQ.', 50)).kind, 'google');
    assert.equal(findSecret('AQ.Ab8RN6.short_seg.' + fake('', 25)).kind, 'google');
    assert.equal(findSecret(fake('ghp_', 36)).kind, 'github');
    assert.equal(findSecret(fake('github_pat_', 60)).kind, 'github');
});
t('leaves chess questions alone', () => {
    for (const q of ['What was wrong with 9... b5?', 'Show me the sequence starting with knight takes b5.', 'sk is short', 'Why not Nxe5 Qxe5 Bxe5?', 'AIza is a word', 'AQ. is short'])
        assert.equal(findSecret(q), null, q);
});
t('scrubs every key from a transcript', () => {
    const k = fake('sk-ant-api03-', 90);
    const aq = fake('AQ.', 50);
    const out = scrubSecrets(`**PERSON:** ${k}\n**PERSON:** again ${k} and ${fake('AIza', 35)} and ${aq}`);
    assert.ok(!out.includes('sk-ant') && !out.includes('AIza') && !out.includes('AQ.'));
    assert.equal(out.match(/\[key removed\]/g).length, 4);
});
t('the coach guards the question box, the question and the saved transcript', () => {
    const src = readFileSync(new URL('../src/assistant/Coach.js', import.meta.url), 'utf8');
    assert.match(src, /\$\('#coach-text'\)\.on\('input paste'/);
    assert.match(src, /async ask\(question\) \{[\s\S]{0,200}findSecret\(question\)/);
    assert.match(src, /saveReport\(reportFileName\(\), scrubSecrets\(/);
});

if (fails) { console.log(`${fails} failed`); process.exit(1); }
