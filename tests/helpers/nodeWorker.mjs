// Lets the browser engine code (Engine.js, MoveEvaluator.js) run under Node for tests.
// The app's Stockfish builds read UCI commands on stdin when run by Node, so a fake Worker
// spawns `node <engine.js>` and turns each stdout line into a `message` event.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');

const live = new Set();

export class NodeWorker {
    #listeners = new Map();
    #buf = '';
    #queue = [];
    #draining = false;
    onerror = null;
    onmessage = null;

    constructor(scriptPath) {
        const rel = String(scriptPath).split('#')[0];
        const file = path.resolve(ROOT, rel);
        this.proc = spawn(process.execPath, [file], { cwd: path.dirname(file), stdio: ['pipe', 'pipe', 'ignore'] });
        live.add(this);
        this.proc.stdout.setEncoding('utf8');
        this.proc.stdout.on('data', chunk => {
            this.#buf += chunk;
            let i;
            while ((i = this.#buf.indexOf('\n')) !== -1) {
                const line = this.#buf.slice(0, i).replace(/\r$/, '');
                this.#buf = this.#buf.slice(i + 1);
                // Browsers deliver each worker message as its own task, so promise callbacks
                // run between two messages. Do the same here, so timing bugs show up in tests.
                if (line) this.#queue.push(line);
            }
            this.#drain();
        });
        this.proc.on('error', err => this.#emit('error', err));
        this.proc.on('exit', () => live.delete(this));
    }

    #drain() {
        if (this.#draining || !this.#queue.length) return;
        this.#draining = true;
        setImmediate(() => {
            this.#draining = false;
            const line = this.#queue.shift();
            if (line !== undefined) this.#emit('message', { data: line });
            this.#drain();
        });
    }

    #emit(type, ev) {
        if (type === 'message' && this.onmessage) this.onmessage(ev);
        if (type === 'error' && this.onerror) this.onerror(ev);
        for (const fn of [...(this.#listeners.get(type) || [])]) fn(ev);
    }

    addEventListener(type, fn) {
        if (!this.#listeners.has(type)) this.#listeners.set(type, new Set());
        this.#listeners.get(type).add(fn);
    }

    removeEventListener(type, fn) { this.#listeners.get(type)?.delete(fn); }

    postMessage(msg) { if (this.proc.stdin.writable) this.proc.stdin.write(String(msg) + '\n'); }

    terminate() {
        try { this.proc.stdin.end('quit\n'); } catch { /* already closed */ }
        setTimeout(() => { try { this.proc.kill(); } catch { /* gone */ } }, 200).unref();
        live.delete(this);
    }
}

/** Installs the browser globals the engine code expects. Online lookups are switched off. */
export function installBrowserShims({ online = false } = {}) {
    globalThis.Worker = NodeWorker;
    globalThis.window = globalThis.window || { addEventListener() {}, removeEventListener() {} };
    if (!globalThis.navigator) globalThis.navigator = { hardwareConcurrency: 4 };
    globalThis.crossOriginIsolated = false; // like GitHub Pages: the single-thread build is used
    if (!online) globalThis.fetch = async () => ({ ok: false, status: 404, json: async () => ({}) });
}

export function killAllEngines() { for (const w of [...live]) w.terminate(); }
