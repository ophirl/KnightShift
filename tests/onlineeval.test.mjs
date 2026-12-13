import assert from 'node:assert/strict';
import { OnlineEval, convertCloudEval } from '../src/evaluation/OnlineEval.js';

const resp = { depth: 60, pvs: [{ moves: 'e7e5 g1f3 b8c6', cp: 22 }, { moves: 'c7c6 d2d4', cp: 27 }, { moves: 'h7h5', mate: -4 }] };
{
  const l = convertCloudEval(resp, 18);
  assert.equal(l.length, 3);
  assert.deepEqual(l[0], { id: 1, uciMove: 'e7e5', depth: 60, score: 22, type: 'cp', pv: ['e7e5', 'g1f3', 'b8c6'] });
  assert.equal(l[2].type, 'mate'); assert.equal(l[2].score, -4);
  assert.equal(convertCloudEval(resp, 70), null, 'cached depth below requested depth must be rejected');
  assert.equal(convertCloudEval({ depth: 30, pvs: [] }, 10), null);
}
const mk = (handler, opts = {}) => { const calls = []; const o = new OnlineEval({ fetchImpl: async (u, i) => { calls.push(u); return handler(u, i); }, ...opts }); return { o, calls }; };
const ok = j => ({ ok: true, status: 200, json: async () => j });
{
  const { o, calls } = mk(() => ok(resp));
  assert.equal((await o.lines('FEN b', 16)).length, 3);
  assert.ok(calls[0].startsWith('https://lichess.org/api/cloud-eval?fen=FEN%20b&multiPv=3'));
  await o.lines('FEN b', 16); assert.equal(calls.length, 1, 'second ask is cached');
}
{ // unknown position -> null (local engine takes over)
  const { o } = mk(() => ({ ok: false, status: 404 }));
  assert.equal(await o.lines('F', 12), null); assert.equal(o.stats.misses, 1);
}
{ // rate limited -> pause, no more requests for a minute
  const { o, calls } = mk(() => ({ ok: false, status: 429 }));
  assert.equal(await o.lines('A', 12), null);
  assert.equal(await o.lines('B', 12), null);
  assert.equal(calls.length, 1, 'paused after 429');
  assert.ok(await new OnlineEval({ fetchImpl: async () => ok(resp) }).lines('C', 12));
}
{ // network failure never throws
  const { o } = mk(() => { throw new Error('offline'); });
  assert.equal(await o.lines('X', 12), null); assert.equal(o.stats.errors, 1);
}
{ // disabled in settings -> no request at all
  const { o, calls } = mk(() => ok(resp), { enabled: () => false });
  assert.equal(await o.lines('Y', 12), null); assert.equal(calls.length, 0);
}
{ // at most 2 requests in flight
  let cur = 0, max = 0;
  const { o } = mk(async () => { cur++; max = Math.max(max, cur); await new Promise(r => setTimeout(r, 15)); cur--; return ok(resp); });
  await Promise.all(['1', '2', '3', '4', '5'].map(f => o.lines(f, 10)));
  assert.equal(max, 2);
}
console.log('online eval tests passed');
