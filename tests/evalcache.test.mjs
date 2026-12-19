// Run with: node tests/evalcache.test.mjs
import assert from 'node:assert/strict';
import { EvalCache, cacheKey, STORAGE_KEY } from '../src/evaluation/EvalCache.js';

class MemStorage {
    constructor(limit = Infinity) { this.data = {}; this.limit = limit; }
    getItem(k) { return k in this.data ? this.data[k] : null; }
    setItem(k, v) { if (v.length > this.limit) throw new Error('QuotaExceededError'); this.data[k] = String(v); }
}
const FEN = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
const LINES = [{ id: 1, depth: 14, score: 30, type: 'cp', pv: ['e7e5'], uciMove: 'e7e5' }];

// Settings that change the answer give different keys
assert.notEqual(cacheKey(FEN, { depth: 14 }), cacheKey(FEN, { depth: 18 }));
assert.notEqual(cacheKey(FEN, { online: true }), cacheKey(FEN, { online: false }));
assert.notEqual(cacheKey(FEN, { engineType: 'stockfish-17-lite' }), cacheKey(FEN, { engineType: 'stockfish-11' }));

// What one load stores, the next load (a new page) reads back unchanged: same game, same numbers
const storage = new MemStorage();
const a = new EvalCache({ storage });
a.set(cacheKey(FEN), LINES, 'Stockfish 17 Lite');
a.save();
const b = new EvalCache({ storage });
assert.deepEqual(b.get(cacheKey(FEN)), { lines: LINES, engine: 'Stockfish 17 Lite' });
assert.equal(b.get(cacheKey(FEN, { depth: 18 })), null);

// A copy is handed out, so changing it does not change the stored lines
b.get(cacheKey(FEN)).lines[0].score = 999;
assert.equal(b.get(cacheKey(FEN)).lines[0].score, 30);

// Empty results are not kept; the oldest entries go past the limit
const c = new EvalCache({ storage: new MemStorage(), max: 2 });
c.set('x', []);
assert.equal(c.size, 0);
c.set('k1', LINES); c.set('k2', LINES); c.get('k1'); c.set('k3', LINES);
assert.equal(c.get('k2'), null, 'least recently used dropped');
assert.ok(c.get('k1') && c.get('k3'));

// Full storage: keeps the newer half instead of failing; broken or missing storage is ignored
const small = new MemStorage(400);
const d = new EvalCache({ storage: small });
for (let i = 0; i < 10; i++) d.set(`k${i}`, LINES);
d.save();
const kept = JSON.parse(small.getItem(STORAGE_KEY));
assert.ok(kept.length > 0 && kept.length < 10 && kept[kept.length - 1][0] === 'k9');
const broken = new MemStorage(); broken.data[STORAGE_KEY] = '{not json';
assert.equal(new EvalCache({ storage: broken }).get('k1'), null);
const none = new EvalCache({ storage: null });
none.set('k', LINES); none.save();
assert.ok(none.get('k'));
console.log('eval cache tests passed');
