// Run with: node tests/classical.test.mjs
import assert from 'node:assert/strict';
import { parseEvalTrace, classicalForCoach } from '../src/evaluation/ClassicalEval.js';

// Real output of Stockfish 11 `eval`
const out = `     Term    |    White    |    Black    |    Total   
             |   MG    EG  |   MG    EG  |   MG    EG 
 ------------+-------------+-------------+------------
    Material |  ----  ---- |  ----  ---- |  3.22  4.49
   Imbalance |  ----  ---- |  ----  ---- |  0.46  0.46
       Pawns |  0.48 -0.02 |  0.48 -0.02 |  0.00  0.00
     Knights | -0.12 -0.13 | -0.17 -0.20 |  0.06  0.07
 King safety |  0.45 -0.08 |  0.52 -0.08 | -0.07  0.00
       Space |  0.43  0.00 |  0.36  0.00 |  0.07  0.00
 ------------+-------------+-------------+------------
       Total |  ----  ---- |  ----  ---- |  3.38  4.27

Total evaluation: 3.56 (white side)`.split('\n');
const p = parseEvalTrace(out);
assert.deepEqual(p.terms.material, { total: [3.22, 4.49] });
assert.deepEqual(p.terms.knights, { white: [-0.12, -0.13], black: [-0.17, -0.2], total: [0.06, 0.07] });
assert.deepEqual(p.terms.king_safety.total, [-0.07, 0]);
assert.deepEqual(p.total, [3.38, 4.27]);
assert.equal(p.final, 3.56);
assert.equal(p.terms.total, undefined);
const c = classicalForCoach(p);
assert.match(c.units, /positive favours White/);
assert.equal(classicalForCoach(parseEvalTrace(['hello'])), null);
assert.equal(parseEvalTrace(['Total evaluation: none (in check)']).in_check, true);
console.log('classical tests passed');
