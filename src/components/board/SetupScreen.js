/**
 * First-run setup screen (phones): key, PIN and microphone in one place, before the game list.
 * It does not store or send anything itself: it only moves the coach's existing key / PIN rows
 * (src/assistant/Coach.js) into a full-screen card while it is open, then puts them back.
 * Shown while the coach has no key (new visit) or a locked key waits for its PIN; "Skip for now"
 * hides it until the next visit (sessionStorage flag, not secret).
 */
const SKIP = 'centichess.setupSkipped';
const ROWS = ['coach-key-row', 'coach-unlock-row', 'coach-pin-row'];

/** Which step the screen shows, from the state of the coach's rows. Pure, unit tested. */
export function setupStep({ hasKey, locked, pinOffered }) {
    if (locked) return 'unlock';
    if (!hasKey) return 'key';
    if (pinOffered) return 'pin';
    return 'done';
}

export class SetupScreen {
    static #home = new Map();
    static #card = null;
    static #micDone = false;

    static init() {
        if (SetupScreen.started || typeof document === 'undefined') return;
        const controls = document.getElementById('coach-controls');
        if (!controls || !window.matchMedia('(max-width: 655px)').matches) return;
        // Browser tests drive the coach panel directly; they opt in with ?setup=1 (tests/e2e/setupscreen.cjs)
        if (navigator.webdriver && new URLSearchParams(location.search).get('setup') !== '1') return;
        SetupScreen.started = true;
        SetupScreen.controls = controls;
        const sync = () => SetupScreen.sync();
        if ('MutationObserver' in window) {
            const mo = new MutationObserver(sync);
            mo.observe(controls, { attributes: true, attributeFilter: ['hidden'] });
            ROWS.forEach(id => { const el = document.getElementById(id); if (el) mo.observe(el, { attributes: true, attributeFilter: ['hidden'] }); });
        }
        sync();
    }

    static state() {
        const unlockRow = document.getElementById('coach-unlock-row');
        const pinRow = document.getElementById('coach-pin-row');
        return {
            hasKey: !SetupScreen.controls.hidden,
            locked: !!unlockRow && !unlockRow.hidden,
            pinOffered: !!pinRow && !pinRow.hidden,
        };
    }

    static sync() {
        const step = setupStep(SetupScreen.state());
        const shown = !!SetupScreen.#card && !SetupScreen.#card.hidden;
        // Key and PIN are dealt with: a screen that is already up stays for the microphone step until Done
        if (step === 'done' && shown && !SetupScreen.skipped) { SetupScreen.open('mic'); return; }
        if (step === 'done' || SetupScreen.skipped || SetupScreen.wasSkipped(step)) { SetupScreen.close(); return; }
        SetupScreen.open(step);
    }

    /** "Skip for now" on the key step is remembered (a person who only wants game review is not nagged every visit); a waiting PIN is asked again each visit. */
    static wasSkipped(step) {
        try { return (step === 'key' ? localStorage : sessionStorage).getItem(SKIP) === '1'; } catch { return false; }
    }

    static open(step) {
        if (!SetupScreen.#card) {
            const card = document.createElement('div');
            card.id = 'setup-screen';
            card.setAttribute('role', 'dialog');
            card.setAttribute('aria-label', 'Set up the coach');
            card.innerHTML = '<h2>Set up your coach</h2>'
                + '<ol class="setup-steps"><li data-step="key">Paste your Claude key</li><li data-step="pin">Choose a PIN (optional)</li><li data-step="mic">Allow the microphone</li></ol>'
                + '<div class="setup-slot"></div>'
                + '<div class="setup-mic"><button type="button" id="setup-mic-btn">Allow microphone</button><span id="setup-mic-note" role="status"></span></div>'
                + '<div class="setup-actions"><button type="button" id="setup-done">Done</button><button type="button" id="setup-skip">Skip for now</button></div>';
            document.body.appendChild(card);
            SetupScreen.#card = card;
            card.querySelector('#setup-skip').addEventListener('click', () => {
                const key = SetupScreen.#card.dataset.step === 'key';
                try { (key ? localStorage : sessionStorage).setItem(SKIP, '1'); } catch { /* ignore */ }
                SetupScreen.skipped = true;
                SetupScreen.close();
            });
            card.querySelector('#setup-done').addEventListener('click', () => {
                SetupScreen.skipped = true;
                SetupScreen.close();
            });
            card.querySelector('#setup-mic-btn').addEventListener('click', () => SetupScreen.askMic());
        }
        const slot = SetupScreen.#card.querySelector('.setup-slot');
        for (const id of ROWS) {
            const el = document.getElementById(id);
            if (!el) continue;
            if (!SetupScreen.#home.has(id)) SetupScreen.#home.set(id, { parent: el.parentNode, next: el.nextSibling });
            if (el.parentNode !== slot) slot.appendChild(el);
        }
        SetupScreen.#card.dataset.step = step;
        SetupScreen.#card.hidden = false;
        document.body.classList.add('setup-open');
        SetupScreen.#card.querySelectorAll('.setup-steps li').forEach(li => {
            li.classList.toggle('now', li.dataset.step === (step === 'unlock' ? 'key' : step));
        });
        SetupScreen.#card.querySelector('.setup-mic').hidden = step === 'unlock';
        SetupScreen.#card.querySelector('#setup-done').hidden = step === 'key' || step === 'unlock';
    }

    static close() {
        const card = SetupScreen.#card;
        if (!card || card.hidden) return;
        for (const [id, { parent, next }] of SetupScreen.#home) {
            const el = document.getElementById(id);
            if (!el) continue;
            if (next && next.parentNode === parent) parent.insertBefore(el, next); else parent.appendChild(el);
        }
        card.hidden = true;
        document.body.classList.remove('setup-open');
    }

    /** The microphone permission prompt needs a tap. The stream is stopped at once; nothing is recorded. */
    static async askMic() {
        const note = document.getElementById('setup-mic-note');
        try {
            const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            stream.getTracks().forEach(t => t.stop());
            SetupScreen.#micDone = true;
            if (note) note.textContent = 'Microphone allowed.';
        } catch {
            if (note) note.textContent = 'Not allowed. You can allow it later in Chrome\'s site settings.';
        }
    }
}
