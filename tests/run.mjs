// Runs every test and exits non-zero if any fails.
//   node tests/run.mjs            unit tests and engine tests (Node only, a few seconds)
//   node tests/run.mjs --e2e      also the browser tests (needs Playwright with Chromium and the local
//                                 server on port 8161, see CLAUDE.md; GitHub Actions does this on every PR)
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const list = (dir, re) => readdirSync(path.join(here, dir)).filter(f => re.test(f)).sort().map(f => path.join(dir, f));

const groups = [
    ['unit', list('.', /\.test\.mjs$/)],
    ['engine', list('engine', /\.test\.mjs$/)],
];
if (process.argv.includes('--e2e')) groups.push(['browser', list('e2e', /\.cjs$/)]);

const failed = [];
let count = 0;
for (const [group, files] of groups) {
    for (const file of files) {
        count++;
        const t = Date.now();
        const r = spawnSync(process.execPath, [path.join(here, file)], { encoding: 'utf8', timeout: 15 * 60 * 1000 });
        const secs = ((Date.now() - t) / 1000).toFixed(1);
        const out = `${r.stdout || ''}${r.stderr || ''}`;
        if (r.status === 0) console.log(`pass  ${group.padEnd(7)} ${file} (${secs}s)`);
        else {
            failed.push(file);
            console.log(`FAIL  ${group.padEnd(7)} ${file} (${secs}s)\n${out.split('\n').map(l => '      ' + l).join('\n')}`);
        }
    }
}
console.log(`\n${count - failed.length} of ${count} test files passed${failed.length ? `; failed: ${failed.join(', ')}` : ''}`);
process.exit(failed.length ? 1 : 0);
