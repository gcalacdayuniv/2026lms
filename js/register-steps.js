// js/register-steps.js
// The registration form is a 5-step wizard (components-auth.js: sections [data-reg-step]): About you / Contact and school ID / Your program /
// Create your login / Almost done (optional extras + Terms). Next checks only the fields of the current step; Enter moves to the next step;
// only the last step submits (the real submit handler is in auth.js). An error from the server jumps to the step that holds the problem.
const $ = (id) => document.getElementById(id);
const TITLES = ['You', 'Contact', 'Program', 'Login', 'Finish'];
const LAST = TITLES.length;

export const RegisterSteps = {
    bound: false,

    form: () => $('registerForm'),
    current: () => { const f = RegisterSteps.form(); return f ? Number(f.dataset.step || 1) : 1; },

    go: (n, focus = true) => {
        const f = RegisterSteps.form();
        if (!f) return;
        n = Math.max(1, Math.min(LAST, n));
        f.dataset.step = String(n);
        f.querySelectorAll('[data-reg-step]').forEach(s => s.classList.toggle('hidden', Number(s.dataset.regStep) !== n));
        f.querySelectorAll('[data-reg-dot]').forEach(d => {
            const on = Number(d.dataset.regDot) <= n;
            d.classList.toggle('bg-green-600', on);
            d.classList.toggle('bg-gray-200', !on);
        });
        $('regStepLabel').textContent = `Step ${n} of ${LAST} · ${TITLES[n - 1]}`;
        $('regStepOpt').textContent = n === LAST ? 'Optional details' : '';
        $('regBack').classList.toggle('hidden', n === 1);
        $('regNext').classList.toggle('hidden', n === LAST);
        $('regSubmitBtn').classList.toggle('hidden', n !== LAST);
        if (focus) {
            const first = f.querySelector(`[data-reg-step="${n}"] input:not([type=hidden]):not([type=file]), [data-reg-step="${n}"] select`);
            f.scrollIntoView({ block: 'start', behavior: 'smooth' });
            if (first && n !== 1) first.focus({ preventScroll: true });
        }
    },

    // true when every field of the step is valid (shows the browser's message on the first bad one)
    valid: (n) => {
        const f = RegisterSteps.form();
        const err = $('registerError');
        if (n === 1 && !$('regAvatarBase64').value && !(($('regFileInput').files || []).length || ($('regCameraInput').files || []).length)) {
            err.textContent = 'Add your profile photo (Camera or File).';
            err.classList.remove('hidden');
            err.scrollIntoView({ block: 'center', behavior: 'smooth' });
            return false;
        }
        err.classList.add('hidden');
        for (const el of f.querySelectorAll(`[data-reg-step="${n}"] input, [data-reg-step="${n}"] select, [data-reg-step="${n}"] textarea`)) {
            if (!el.checkValidity()) { el.reportValidity(); return false; }
        }
        return true;
    },

    next: () => { const n = RegisterSteps.current(); if (RegisterSteps.valid(n)) RegisterSteps.go(n + 1); },

    // an error message from the server or the checks in auth.js: show the step it is about
    showFor: (msg) => {
        const m = String(msg || '').toLowerCase();
        const pick = /photo|given|last name|middle|barangay|suffix/.test(m) ? 1
            : /gmail|email|student number|contact number|already used/.test(m) ? 2
            : /program|course|year|section|class code|invite|eye/.test(m) ? 3
            : /username|password/.test(m) ? 4
            : /birth|sex|address|guardian|terms/.test(m) ? 5 : 0;
        if (pick) RegisterSteps.go(pick, false);
    },

    init: () => {
        if (RegisterSteps.bound) return;
        RegisterSteps.bound = true;
        document.addEventListener('click', (e) => {
            if (!e.target.closest) return;
            if (e.target.closest('#regNext')) RegisterSteps.next();
            else if (e.target.closest('#regBack')) RegisterSteps.go(RegisterSteps.current() - 1);
        });
        // capture phase: runs before the submit handler in auth.js; Enter on a middle step means Next
        document.addEventListener('submit', (e) => {
            if (e.target.id !== 'registerForm') return;
            if (RegisterSteps.current() < LAST) { e.preventDefault(); e.stopImmediatePropagation(); RegisterSteps.next(); return; }
            // last step: make sure the earlier steps are still valid (a field may have been cleared), jump back to the first bad one
            for (let n = 1; n < LAST; n++) {
                const f = RegisterSteps.form();
                if ([...f.querySelectorAll(`[data-reg-step="${n}"] :invalid`)].length) { e.preventDefault(); e.stopImmediatePropagation(); RegisterSteps.go(n, false); RegisterSteps.valid(n); return; }
            }
        }, true);
        document.addEventListener('reset', (e) => { if (e.target.id === 'registerForm') setTimeout(() => RegisterSteps.go(1, false), 0); });
    }
};
