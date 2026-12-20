import { setupStep } from '../src/components/board/SetupScreen.js';
const cases = [
    [{ hasKey: false, locked: false, pinOffered: false }, 'key'],
    [{ hasKey: false, locked: true, pinOffered: false }, 'unlock'],
    [{ hasKey: true, locked: false, pinOffered: true }, 'pin'],
    [{ hasKey: true, locked: false, pinOffered: false }, 'done'],
];
let bad = 0;
for (const [input, want] of cases) { const got = setupStep(input); if (got !== want) { bad++; console.error('FAIL', JSON.stringify(input), got, want); } }
if (bad) process.exit(1);
console.log('setupscreen: ok');
