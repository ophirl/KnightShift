import { setupStep } from '../src/components/board/SetupScreen.js';
const cases = [
    [{ hasKey: false }, 'key'],
    [{ hasKey: true }, 'done'],
];
let bad = 0;
for (const [input, want] of cases) { const got = setupStep(input); if (got !== want) { bad++; console.error('FAIL', JSON.stringify(input), got, want); } }
if (bad) process.exit(1);
console.log('setupscreen: ok');
