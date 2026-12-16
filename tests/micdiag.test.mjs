import assert from 'node:assert/strict';
import { diagnose, overlap, MicLog } from '../src/assistant/micDiag.js';
import { transcriptMarkdown } from '../src/assistant/report.js';

const spoken = 'The quick brown fox jumps over the lazy dog';
const quiet = { heard: '', endedEarly: false };
const find = (f, n) => f.find(x => x.startsWith(n));

// phone that hears the coach and also catches the person
let f = diagnose({ quiet, echo: { heard: 'the quick brown fox jumps over', endedEarly: false }, voice: { heard: 'knight banana rocket banana', endedEarly: false }, spokenEcho: spoken });
assert.match(find(f, 'Test 2'), /DOES hear itself/);
assert.match(find(f, 'Test 3'), /words got through/);

// phone that goes deaf while it speaks
f = diagnose({ quiet, echo: { heard: '', endedEarly: true }, voice: { heard: '', endedEarly: true }, spokenEcho: spoken });
assert.match(find(f, 'Test 2'), /STOPPED LISTENING/);
assert.match(find(f, 'Test 3'), /stopped listening/);

// echo turned into wrong words
f = diagnose({ quiet, echo: { heard: 'sick brown fax jump over a lazy mug', endedEarly: false }, voice: { heard: 'sick brown fax', endedEarly: false }, spokenEcho: spoken });
assert.match(find(f, 'Test 2'), /mostly NOT what the coach said|DOES hear itself/);
assert.match(find(f, 'Test 3'), /got through/);
// only the coach's own sentence heard during test 3: drowned out
f = diagnose({ quiet, echo: { heard: spoken, endedEarly: false }, voice: { heard: 'knight to f three develops a piece', endedEarly: false }, spokenEcho: spoken, spokenVoice: 'Knight to f three develops a piece and controls the centre' });
assert.match(find(f, 'Test 3'), /drowned out/);

// background noise and errors are reported
f = diagnose({ quiet: { heard: 'hello', endedEarly: false, error: 'Microphone is blocked.' }, echo: quiet, voice: quiet, spokenEcho: spoken });
assert.match(f[0], /PROBLEM/);
assert.match(find(f, 'Test 1'), /background noise/);

assert.equal(overlap('', spoken), 0);
const log = new MicLog(2); log.add('a'); log.add('b'); log.add('c');
assert.equal(log.size, 2);
const md = transcriptMarkdown([], { micLog: log.text() + ' sk-ant-abcdef123' });
assert.match(md, /## Mic log/);
assert.ok(!md.includes('sk-ant-abcdef123'));
console.log('micdiag tests passed');

// utterances: pieces split by short pauses are handed over together, once
import { UtteranceBuffer } from '../src/assistant/micDiag.js';
import { isEchoLoose } from '../src/assistant/speech.js';
{
  let now = 0, queue = [];
  const timers = { set: (fn, ms) => { const t = { fn, at: now + ms }; queue.push(t); return t; }, clear: t => { queue = queue.filter(x => x !== t); } };
  const adv = ms => { now += ms; for (const t of queue.filter(x => x.at <= now)) { queue = queue.filter(x => x !== t); t.fn(); } };
  const got = [];
  const buf = new UtteranceBuffer(t => got.push(t), 1400, timers);
  buf.add('what was my'); adv(800); buf.add('main mistake'); adv(1000);
  assert.deepEqual(got, []);              // still inside the pause window
  adv(500);
  assert.deepEqual(got, ['what was my main mistake']);
  buf.add('okay'); buf.cancel(); adv(5000);
  assert.equal(got.length, 1);            // cancelled
}
// short replies right after the coach spoke are never treated as echo
assert.equal(isEchoLoose('okay', 'Knight takes e5 would keep the game close'), false);
assert.equal(isEchoLoose('yes please', 'Do you want to see that line'), false);
assert.equal(isEchoLoose('knight takes e5 would keep the game close', 'Knight takes e5 would keep the game close'), true);
console.log('utterance tests passed');

// Regression: browsers throw "Illegal invocation" when setTimeout is called as a method of another object.
{
    const realSet = globalThis.setTimeout, realClear = globalThis.clearTimeout;
    const strict = fn => function (...a) { if (this !== undefined && this !== globalThis) throw new TypeError('Illegal invocation'); return fn(...a); };
    globalThis.setTimeout = strict(realSet); globalThis.clearTimeout = strict(realClear);
    try {
        const { UtteranceBuffer } = await import('../src/assistant/micDiag.js');
        const got = [];
        const u = new UtteranceBuffer(t => got.push(t), 10);
        u.add('hello'); u.touch(); u.cancel(); u.add('again');
        await new Promise(r => realSet(r, 60));
        assert.deepEqual(got, ['again']);
    } finally { globalThis.setTimeout = realSet; globalThis.clearTimeout = realClear; }
    console.log('ok   default timers survive a strict setTimeout');
}
