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
