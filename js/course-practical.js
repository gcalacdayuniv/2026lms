// js/course-practical.js
// Practical / major-term activity grading screen, opened from the Student Caller ("Grade") for a student or a whole group.
// A countdown timer set by the lecturer, grading criteria the lecturer can add to (each scored separately, total = the grade), and optionally a copy of the grade into an assessment (Record Scores).
// Saved through /api/practical-grade-save (worker/practicals.js). Lecturer-only; the criteria breakdown is saved in the notes and never shown to students.
import { apiFetch } from './globals.js';
import { UI } from './ui-feedback.js';
import { escapeHtml } from './html-utils.js';
import { getLocalDateString } from './date-utils.js';

const FIELD = 'w-full border border-gray-300 rounded-md px-3 py-2 text-base focus:ring-2 focus:ring-blue-500 outline-none bg-white';
const LABEL = 'block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1';
let uid = 0;
const newId = () => `c${Date.now().toString(36)}${uid++}`;
const $ = (id) => document.getElementById(id);
const key = (courseId, k) => `practical_${k}_${courseId}`;
const DEFAULT_CRITERIA = [{ name: 'Content', max: 10 }, { name: 'Delivery', max: 10 }];
// Activity and Record Scores link are remembered for the day, so the next group starts with the same setup.
const dayKey = (courseId) => `practical_day_${courseId}`;
const readDay = (courseId) => { try { const v = JSON.parse(localStorage.getItem(dayKey(courseId))); return v && v.d === getLocalDateString() ? v : {}; } catch (e) { return {}; } };
// Which assessment an activity was copied to, remembered per class and activity name (not only for the day).
const linkKey = (courseId) => `practical_links_${courseId}`;
const norm = (a) => String(a || '').trim().toLowerCase();
const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* private mode */ } }
};
// "15" = 15 min, "1:30" = 1 min 30 s, "1530" = 15 min 30 s. Returns seconds (5 s to 4 h) or 0 when not understood.
export const parseTime = (text) => {
    const v = String(text || '').trim(); if (!v) return 0;
    let sec = 0;
    if (v.includes(':')) { const [m, x] = v.split(':'); sec = (parseInt(m, 10) || 0) * 60 + Math.min(parseInt(x, 10) || 0, 59); }
    else { const d = v.replace(/\D/g, ''); const n = parseInt(d, 10) || 0; sec = d.length <= 3 ? n * 60 : Math.floor(n / 100) * 60 + Math.min(n % 100, 59); }
    return sec >= 5 && sec <= 14400 ? sec : 0;
};
export const fmt = (s) => { const a = Math.abs(Math.round(s)); return `${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`; };

// A short beep (Web Audio) and a buzz when time is up. Browsers only allow sound after a tap, and Start is a tap.
const alarm = (long) => {
    try { navigator.vibrate && navigator.vibrate(long ? [300, 120, 300, 120, 500] : [120]); } catch (e) { /* no vibration */ }
    try {
        const ctx = PracticalGrade.audio || (PracticalGrade.audio = new (window.AudioContext || window.webkitAudioContext)());
        const beeps = long ? 3 : 1;
        for (let i = 0; i < beeps; i++) {
            const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.35;
            o.frequency.value = long ? 880 : 660; o.connect(g); g.connect(ctx.destination);
            g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.3, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
            o.start(t); o.stop(t + 0.3);
        }
    } catch (e) { /* no sound */ }
};

export const PracticalGrade = {
    audio: null,
    s: null,   // state of the open screen

    // targets: [{ User_ID, Name }]; groupName/setId when a group was called.
    open: async ({ courseId, targets, groupName = '', setId = '', edit = null }) => {
        if (!courseId || !targets || !targets.length) return;
        PracticalGrade.close(true);
        const day = readDay(courseId);
        const secs = Number(store.get(key(courseId, 'seconds'))) || (Number(store.get(key(courseId, 'minutes'))) || 10) * 60;
        PracticalGrade.s = {
            courseId, targets, groupName, setId, mode: targets.length > 1 ? 'group' : 'one',
            total: secs, startedAt: 0, pausedLeft: secs, running: false, fired: false, warned: false, tick: null, wake: null,
            day, assessments: [], templates: [], criteria: PracticalGrade.loadCriteria(courseId), edit, prefill: {}
        };
        const s0 = PracticalGrade.s;
        if (edit) {   // reopening a saved grade: its criteria, points and scores come back
            if (edit.criteria && edit.criteria.length) s0.criteria = edit.criteria.map(c => ({ id: newId(), name: String(c.name || ''), max: Number(c.max) || 10 }));
            s0.prefill['*'] = { score: edit.score, notes: edit.notes || '', crit: s0.criteria.map((c, i) => (edit.criteria && edit.criteria[i] ? edit.criteria[i].score : '')) };
        }
        const many = targets.length > 1;
        const who = many ? `${groupName ? escapeHtml(groupName) + ' · ' : ''}${targets.length} students` : escapeHtml(targets[0].Name);
        UI.overlay({
            id: 'practicalModal', label: 'Practical grading', z: 200, padClass: 'p-0',
            panelClass: 'sheet-panel page-full bg-white h-full overflow-y-auto p-4 sm:rounded-none',
            onClose: () => PracticalGrade.stop(),
            html: `
            <div class="max-w-3xl md:max-w-5xl mx-auto">
                <div class="flex items-center justify-between gap-3 mb-1">
                    <div class="min-w-0">
                        <h3 class="text-base font-black text-gray-900 truncate"><i class="fa-solid fa-clipboard-check text-emerald-600 mr-2" aria-hidden="true"></i>Practical grading</h3>
                        <p class="text-sm text-gray-600 truncate">${who}</p>
                    </div>
                    <button type="button" data-overlay-close aria-label="Close" class="min-w-[44px] min-h-[44px] rounded-full text-gray-500 hover:bg-gray-100 text-xl"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
                </div>

                <div class="sticky top-0 z-20 -mx-4 px-4 pt-1 pb-2 bg-white">
                <section class="rounded-xl border border-gray-200 bg-gray-50 px-3 py-2" aria-label="Timer">
                    <div class="flex items-center gap-2">
                        <div class="flex-1 min-w-0">
                            <input id="pgClock" type="text" inputmode="numeric" autocomplete="off" aria-label="Time left. Tap to set: 15 is 15 minutes, 1:30 is 1 minute 30 seconds" value="${fmt(secs)}" class="pg-clock w-full bg-transparent text-center font-black tabular-nums text-6xl leading-none text-emerald-600 outline-none border-b-2 border-dashed border-gray-300 focus:border-emerald-500 py-1">
                            <p id="pgClockNote" class="text-center text-[11px] font-bold text-gray-500 min-h-[14px] mt-0.5"></p>
                        </div>
                        <button type="button" id="pgStart" aria-label="Start" class="w-14 h-14 shrink-0 rounded-full bg-emerald-600 text-white text-xl hover:bg-emerald-700"><i class="fa-solid fa-play" aria-hidden="true"></i></button>
                        <button type="button" id="pgReset" aria-label="Reset the timer" class="w-12 h-12 shrink-0 rounded-full bg-white border border-gray-300 text-gray-700 hover:bg-gray-100"><i class="fa-solid fa-rotate-left" aria-hidden="true"></i></button>
                    </div>
                </section>
                </div>

                <div id="pgError" role="alert" class="hidden bg-red-100 text-red-700 p-2 rounded text-sm font-medium mb-2"></div>

                <details id="pgSetup" class="rounded-xl border border-gray-200 mb-3" ${((edit && edit.activity) || day.activity) ? '' : 'open'}>
                    <summary class="flex items-center justify-between gap-2 min-h-[44px] px-3 cursor-pointer text-sm font-bold text-gray-700 list-none">
                        <span class="min-w-0 truncate"><i class="fa-solid fa-sliders mr-1.5 text-gray-400" aria-hidden="true"></i>Setup: <span id="pgSetupNote" class="font-normal text-gray-500"></span></span>
                        <i class="fa-solid fa-chevron-down text-gray-400 text-xs" aria-hidden="true"></i></summary>
                    <div class="px-3 pb-3">
                        <div class="grid grid-cols-[1fr_5.5rem] gap-2 mb-2">
                            <div><label for="pgActivity" class="${LABEL}">Activity</label>
                                <input id="pgActivity" type="text" maxlength="80" placeholder="e.g. Practical 1" value="${escapeHtml((edit && edit.activity) || day.activity || '')}" class="${FIELD}"></div>
                            <div><label for="pgMax" class="${LABEL}">Total pts</label>
                                <input id="pgMax" type="number" readonly class="${FIELD} bg-gray-100 font-black text-center"></div>
                        </div>
                        <label for="pgAssessment" class="${LABEL}">Also save the grade as a score in (Record Scores)</label>
                        <select id="pgAssessment" class="${FIELD} mb-3"><option value="">Do not copy to Record Scores</option></select>

                        <div class="flex items-center justify-between mb-2 pt-2 border-t border-gray-100"><h4 class="${LABEL} mb-0">Criteria</h4>
                            <button type="button" id="pgAddCrit" class="min-h-[44px] px-3 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-sm font-bold"><i class="fa-solid fa-plus mr-1" aria-hidden="true"></i>Add criterion</button></div>
                        <div id="pgCriteria"></div>
                        <div class="mt-2 pt-2 border-t border-gray-100">
                            <label class="${LABEL}" for="pgTpl">Templates (shared by your classes with this course title)</label>
                            <div class="flex gap-2 mb-2"><select id="pgTpl" class="${FIELD}"></select>
                                <button type="button" id="pgTplDel" class="min-w-[44px] min-h-[44px] rounded-md text-red-600 hover:bg-red-50" aria-label="Delete this template"><i class="fa-solid fa-trash" aria-hidden="true"></i></button></div>
                            <div class="flex gap-2"><input id="pgTplName" type="text" maxlength="40" placeholder="Save these criteria as... (e.g. Practical)" class="${FIELD}">
                                <button type="button" id="pgTplSave" class="min-h-[44px] px-3 rounded-md bg-blue-50 text-blue-700 border border-blue-200 text-sm font-bold whitespace-nowrap">Save template</button></div>
                        </div>
                    </div>
                </details>

                ${many ? `<div class="flex gap-2 mb-3" role="group" aria-label="How to grade">
                    <button type="button" data-pg-mode="group" class="pg-mode flex-1 min-h-[44px] rounded-md border text-sm font-bold">Grade as a group</button>
                    <button type="button" data-pg-mode="each" class="pg-mode flex-1 min-h-[44px] rounded-md border text-sm font-bold">Grade each member</button></div>` : ''}
                <div id="pgGrades"></div>

                <div class="sticky bottom-0 bg-white pt-3 pb-2 mt-4 border-t border-gray-200">
                <p id="pgLinkLine" class="text-xs font-bold mb-2" aria-live="polite"></p>
                <div class="flex gap-2">
                    <button type="button" data-overlay-close class="min-h-[48px] px-4 rounded-lg bg-gray-100 text-gray-700 font-bold hover:bg-gray-200">Close</button>
                    <button type="button" id="pgSave" class="flex-1 min-h-[48px] rounded-lg bg-blue-600 text-white font-bold hover:bg-blue-700"><i class="fa-solid fa-floppy-disk mr-1" aria-hidden="true"></i>Save grade</button>
                </div>
                </div>
            </div>`
        });
        PracticalGrade.paintTemplates();
        PracticalGrade.loadTemplates();
        PracticalGrade.paintCriteria();
        PracticalGrade.paintMode();
        PracticalGrade.paintClock();
        PracticalGrade.paintSetupNote();
        PracticalGrade.loadAssessments();
    },

    close: (silent) => { const el = $('practicalModal'); if (el) UI.closeOverlay('practicalModal'); if (!silent) PracticalGrade.stop(); },
    stop: () => {
        const s = PracticalGrade.s; if (!s) return;
        clearInterval(s.tick); s.tick = null; s.running = false;
        try { s.wake && s.wake.release(); } catch (e) { /* not held */ }
        PracticalGrade.s = null;
    },

    loadAssessments: async () => {
        const s = PracticalGrade.s; if (!s) return;
        try {
            const r = await apiFetch(`/api/assessments?courseId=${encodeURIComponent(s.courseId)}`);
            s.assessments = r.assessments || []; s.assessLoaded = true;
            const sel = $('pgAssessment'); if (!sel || PracticalGrade.s !== s) return;
            const last = (s.edit ? s.edit.assessmentId : (s.day.assessment || PracticalGrade.linkFor(s.courseId, ($('pgActivity') || {}).value))) || '';
            sel.innerHTML = '<option value="">Do not copy to Record Scores</option>' + s.assessments.map(a =>
                `<option value="${escapeHtml(a.Assessment_ID)}" ${a.Assessment_ID === last ? 'selected' : ''}>${escapeHtml(a.Title || 'Untitled')} (${escapeHtml(String(a.Term || ''))}, ${a.Max_Score} pts)</option>`).join('');
            PracticalGrade.paintLinkNote();
        } catch (err) { /* the grade can still be saved without copying it */ }
    },
    paintLinkNote: () => PracticalGrade.paintSetupNote(),
    linkFor: (courseId, activity) => { try { return (JSON.parse(store.get(linkKey(courseId)) || '{}') || {})[norm(activity)] || ''; } catch (e) { return ''; } },
    rememberLink: (courseId, activity, assessmentId) => {
        if (!norm(activity)) return;
        let m = {}; try { m = JSON.parse(store.get(linkKey(courseId)) || '{}') || {}; } catch (e) { m = {}; }
        if (assessmentId) m[norm(activity)] = assessmentId; else delete m[norm(activity)];
        store.set(linkKey(courseId), JSON.stringify(m));
    },
    // One line for the closed Setup box: activity, total points, link, number of criteria.
    paintSetupNote: () => {
        const s = PracticalGrade.s, n = $('pgSetupNote'); if (!s || !n) return;
        const act = ($('pgActivity') || {}).value || '', sel = $('pgAssessment'), o = sel && sel.options[sel.selectedIndex];
        const link = sel && sel.value && o ? 'linked to ' + o.textContent.replace(/ \(.*$/, '') : 'not linked';
        n.textContent = `${act.trim() || 'name the activity'} · ${s.criteria.length ? PracticalGrade.total() + ' pts' : 'one grade'} · ${link}`;
        // The same fact where Save is, so a grade is not saved without Record Scores by mistake.
        const line = $('pgLinkLine');
        if (line) {
            const linked = sel && sel.value && o;
            line.className = `text-xs font-bold mb-2 ${linked ? 'text-green-700' : 'text-amber-700'}`;
            line.textContent = linked ? `Will also be saved in Record Scores: ${o.textContent.replace(/ \(.*$/, '')}` : 'Not copied to Record Scores. Open Setup above to choose where it goes.';
        }
    },
    rememberDay: () => {
        const s = PracticalGrade.s; if (!s || !$('pgActivity')) return;
        try { localStorage.setItem(dayKey(s.courseId), JSON.stringify({ d: getLocalDateString(), activity: ($('pgActivity') || {}).value.trim(), assessment: ($('pgAssessment') || {}).value || '' })); } catch (e) { /* private mode */ }
    },

    // ---- timer: based on clock times, so a phone that sleeps for a moment does not lose time
    left: () => { const s = PracticalGrade.s; return s.running ? s.pausedLeft - (Date.now() - s.startedAt) / 1000 : s.pausedLeft; },
    elapsed: () => { const s = PracticalGrade.s; return Math.max(0, Math.round(s.total - PracticalGrade.left())); },
    paintClock: () => {
        const s = PracticalGrade.s, el = $('pgClock'); if (!s || !el) return;
        const left = PracticalGrade.left(), over = left < 0;
        if (document.activeElement !== el) el.value = (over ? '+' : '') + fmt(left);   // not while the lecturer is typing a new time
        el.readOnly = s.running;
        const warn = !over && (left <= 60 || left <= s.total * 0.2) && s.running;
        el.className = `pg-clock w-full bg-transparent text-center font-black tabular-nums text-5xl leading-none outline-none border-b-2 border-dashed ${s.running ? 'border-transparent' : 'border-gray-300 focus:border-emerald-500'} py-1 ${over ? 'text-red-600' : warn ? 'text-amber-500' : 'text-emerald-600'}`;
        const note = $('pgClockNote');
        if (note) note.textContent = over ? 'Time is up. Overtime is counted.' : s.running ? (warn ? 'Almost time' : 'Running') : (s.pausedLeft < s.total ? 'Paused' : 'Tap the time to set it');
        const start = $('pgStart');
        if (start) { start.innerHTML = `<i class="fa-solid ${s.running ? 'fa-pause' : 'fa-play'}" aria-hidden="true"></i>`; start.setAttribute('aria-label', s.running ? 'Pause' : (s.pausedLeft < s.total ? 'Resume' : 'Start')); }
        if (s.running) {
            if (!s.warned && left <= 60 && s.total > 120 && !over) { s.warned = true; alarm(false); }
            if (!s.fired && left <= 0) { s.fired = true; alarm(true); }
        }
    },
    toggle: async () => {
        const s = PracticalGrade.s; if (!s) return;
        if (s.running) { s.pausedLeft = PracticalGrade.left(); s.running = false; clearInterval(s.tick); s.tick = null; try { s.wake && s.wake.release(); } catch (e) { /* not held */ } }
        else {
            s.startedAt = Date.now(); s.running = true;
            s.tick = setInterval(PracticalGrade.paintClock, 250);
            try { if (navigator.wakeLock) s.wake = await navigator.wakeLock.request('screen'); } catch (e) { /* the screen may sleep */ }
            if (PracticalGrade.audio && PracticalGrade.audio.state === 'suspended') PracticalGrade.audio.resume();
            else alarm(false);   // unlocks sound on iPhone (a tap is needed once)
        }
        PracticalGrade.paintClock();
    },
    setSeconds: (sec) => {
        const s = PracticalGrade.s; if (!s || !(sec > 0)) return;
        s.total = sec; s.pausedLeft = sec; s.running = false; s.fired = false; s.warned = false; clearInterval(s.tick); s.tick = null;
        try { s.wake && s.wake.release(); } catch (e) { /* not held */ }
        store.set(key(s.courseId, 'seconds'), String(sec));
        const el = $('pgClock'); if (el) el.value = fmt(sec);
        PracticalGrade.paintClock();
    },
    reset: () => { const s = PracticalGrade.s; if (s) PracticalGrade.setSeconds(s.total); },

    // ---- templates: named criteria sets, saved on the server and shared by this lecturer's classes with the same course title
    loadTemplates: async () => {
        const s = PracticalGrade.s; if (!s) return;
        try {
            let r = await apiFetch(`/api/practical-templates?courseId=${encodeURIComponent(s.courseId)}`);
            // Templates saved on this phone before sharing existed are moved to the server once.
            let old = []; try { const v = JSON.parse(store.get(key(s.courseId, 'templates'))); if (Array.isArray(v)) old = v; } catch (e) { /* none */ }
            for (const t of old.slice(0, 30)) {
                if (!t || !t.name || !Array.isArray(t.criteria)) continue;
                if ((r.templates || []).some(x => x.name.toLowerCase() === String(t.name).toLowerCase())) continue;
                try { r = await apiFetch('/api/practical-template-save', { method: 'POST', body: JSON.stringify({ courseId: s.courseId, name: t.name, criteria: t.criteria }) }); } catch (e) { break; }
            }
            if (old.length) store.set(key(s.courseId, 'templates'), '[]');
            if (PracticalGrade.s !== s) return;
            s.templates = r.templates || []; PracticalGrade.paintTemplates();
        } catch (e) { /* offline: no templates, criteria can still be typed */ }
    },
    paintTemplates: (pick = '') => {
        const s = PracticalGrade.s, sel = $('pgTpl'); if (!s || !sel) return;
        const list = s.templates || [];
        sel.innerHTML = '<option value="">Templates: choose to load</option>' + list.map((t, i) => `<option value="${i}" ${String(i) === String(pick) ? 'selected' : ''}>${escapeHtml(t.name)} (${t.criteria.length} criteria, ${t.criteria.reduce((a, c) => a + Number(c.max), 0)} pts)</option>`).join('');
    },
    saveTemplate: async () => {
        const s = PracticalGrade.s; if (!s) return;
        const name = $('pgTplName').value.trim();
        if (!name) { UI.fieldError('pgTplName', 'Type a template name first.'); return; }
        if (!s.criteria.length) { UI.fieldError('pgAddCrit', 'Add at least one criterion before saving a template.'); return; }
        const unnamed = [...document.querySelectorAll('[data-pg-cname]')].filter(i => !i.value.trim());
        if (unnamed.length) { unnamed.reverse().forEach(i => UI.fieldError(i, 'Name this criterion.')); return; }   // reversed: the first one ends up focused
        try {
            const r = await apiFetch('/api/practical-template-save', { method: 'POST', body: JSON.stringify({ courseId: s.courseId, name, criteria: s.criteria.map(c => ({ name: c.name.trim(), max: c.max })) }) });
            if (PracticalGrade.s !== s) return;
            s.templates = r.templates || [];
            const at = s.templates.findIndex(x => x.name.toLowerCase() === name.toLowerCase());
            $('pgTplName').value = ''; PracticalGrade.paintTemplates(at); UI.success(`Template "${name}" saved for all your classes with this course title.`);
        } catch (e) { UI.error((e && e.message) || 'Could not save the template.'); }
    },
    loadTemplate: (i) => {
        const s = PracticalGrade.s, t = s && (s.templates || [])[i]; if (!t) return;
        s.criteria = t.criteria.map(c => ({ id: newId(), name: c.name, max: Number(c.max) || 10 }));
        PracticalGrade.saveCriteria(); PracticalGrade.paintCriteria(); PracticalGrade.paintMode();
    },
    deleteTemplate: async (i) => {
        const s = PracticalGrade.s, t = s && (s.templates || [])[i]; if (!t) { UI.fieldError('pgTpl', 'Choose a template first.'); return; }
        const yes = await UI.confirm({ title: 'Delete template?', message: `"${t.name}" will be removed from all your classes with this course title. Saved grades are not affected.`, confirmText: 'Delete' });
        if (!yes || PracticalGrade.s !== s) return;
        try {
            const r = await apiFetch('/api/practical-template-delete', { method: 'POST', body: JSON.stringify({ courseId: s.courseId, name: t.name }) });
            s.templates = r.templates || []; PracticalGrade.paintTemplates();
        } catch (e) { UI.error((e && e.message) || 'Could not delete the template.'); }
    },

    // ---- criteria (kept per class on this device; the lecturer can add, rename, change points or remove)
    loadCriteria: (courseId) => {
        try { const v = JSON.parse(store.get(key(courseId, 'criteria'))); if (Array.isArray(v) && v.length) return v.slice(0, 20).map(c => ({ id: newId(), name: String(c.name || '').slice(0, 60), max: Number(c.max) > 0 ? Number(c.max) : 10 })); } catch (e) { /* use the default */ }
        return DEFAULT_CRITERIA.map(c => ({ id: newId(), ...c }));
    },
    saveCriteria: () => { const s = PracticalGrade.s; if (s) store.set(key(s.courseId, 'criteria'), JSON.stringify(s.criteria.map(c => ({ name: c.name, max: c.max })))); },
    total: () => { const s = PracticalGrade.s; return s.criteria.reduce((a, c) => a + (Number(c.max) || 0), 0); },
    paintCriteria: () => {
        const s = PracticalGrade.s, box = $('pgCriteria'); if (!s || !box) return;
        box.innerHTML = s.criteria.map((c, i) => `
            <div class="flex items-end gap-2 mb-2">
                <div class="flex-1 min-w-0"><label class="sr-only" for="pgCn-${c.id}">Criterion ${i + 1} name</label>
                    <input id="pgCn-${c.id}" data-pg-cname="${c.id}" type="text" maxlength="60" placeholder="Criterion name" value="${escapeHtml(c.name)}" class="${FIELD}"></div>
                <div class="w-24"><label class="sr-only" for="pgCm-${c.id}">Points</label>
                    <input id="pgCm-${c.id}" data-pg-cmax="${c.id}" type="number" min="1" step="any" inputmode="decimal" value="${escapeHtml(String(c.max))}" class="${FIELD} text-center" aria-label="Points for ${escapeHtml(c.name || 'criterion')}"></div>
                <button type="button" data-pg-cdel="${c.id}" aria-label="Remove criterion ${escapeHtml(c.name || String(i + 1))}" class="min-w-[44px] min-h-[44px] rounded-md text-red-600 hover:bg-red-50"><i class="fa-solid fa-trash" aria-hidden="true"></i></button>
            </div>`).join('') || '<p class="text-sm text-gray-500">No criteria. Add one, or grade with a single total below.</p>';
        const max = $('pgMax'); if (max) max.value = s.criteria.length ? String(PracticalGrade.total()) : (store.get(key(s.courseId, 'max')) || '');
        if (max) max.readOnly = s.criteria.length > 0, max.classList.toggle('bg-gray-100', s.criteria.length > 0);
        PracticalGrade.paintCritSummary();
    },

    paintCritSummary: () => PracticalGrade.paintSetupNote(),

    // ---- grades
    paintMode: () => {
        const s = PracticalGrade.s, box = $('pgGrades'); if (!s || !box) return;
        document.querySelectorAll('.pg-mode').forEach(b => {
            const on = b.dataset.pgMode === s.mode;
            b.classList.toggle('bg-blue-600', on); b.classList.toggle('text-white', on); b.classList.toggle('border-blue-600', on);
            b.classList.toggle('bg-white', !on); b.classList.toggle('text-gray-700', !on); b.classList.toggle('border-gray-300', !on);
            b.setAttribute('aria-pressed', String(on));
        });
        const keep = {};   // what was typed stays when switching or when a criterion is added
        const pf = (s.prefill && s.prefill['*']) || null;   // a reopened saved grade fills the first card
        box.querySelectorAll('[data-pg-score]').forEach(i => { keep[`s${i.dataset.pgScore}`] = i.value; });
        box.querySelectorAll('[data-pg-crit]').forEach(i => { keep[`c${i.dataset.pgCrit}`] = i.value; });
        box.querySelectorAll('[data-pg-note]').forEach(i => { keep[`n${i.dataset.pgNote}`] = i.value; });
        const useCrit = s.criteria.length > 0, showNotes = !s.groupName;   // no free notes in a group call: the criteria carry the feedback
        const one = (id, name) => `
            <div class="rounded-lg border border-gray-200 p-3 mb-3" data-pg-card="${escapeHtml(id)}">
                ${name ? `<p class="font-bold text-gray-800 mb-2">${escapeHtml(name)}</p>` : ''}
                ${useCrit ? `<div class="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-2">${s.criteria.map(c => {
                    const v = String(keep[`c${id}|${c.id}`] ?? (pf && (id === '*' || s.targets.length === 1 || id === s.targets[0].User_ID) && pf.crit[s.criteria.indexOf(c)] !== undefined ? pf.crit[s.criteria.indexOf(c)] : ''));
                    return `<div data-pg-cell class="min-w-0">
                        <label class="block text-[11px] font-bold text-gray-500 uppercase leading-tight mb-0.5 truncate" for="pgC-${escapeHtml(id)}-${c.id}" title="${escapeHtml(c.name || 'Criterion')}">${escapeHtml(c.name || 'Criterion')} <span class="normal-case text-gray-500">/${escapeHtml(String(c.max))}</span></label>
                        <select data-pg-sel="${escapeHtml(id)}|${c.id}" aria-label="${escapeHtml(c.name || 'Criterion')} score" class="pg-sel w-full min-h-[44px] border border-gray-300 rounded-md px-1 text-lg font-black text-center bg-white">${PracticalGrade.choices(c.max, v)}</select>
                        <input id="pgC-${escapeHtml(id)}-${c.id}" data-pg-crit="${escapeHtml(id)}|${c.id}" type="number" min="0" max="${escapeHtml(String(c.max))}" step="any" inputmode="decimal" value="${escapeHtml(v)}" placeholder="0-${escapeHtml(String(c.max))}" class="hidden w-full min-h-[44px] border border-blue-400 rounded-md px-1 text-lg font-black text-center bg-white"></div>`; }).join('')}</div>
                    <p class="mt-3 text-right text-sm font-bold text-gray-600">Total <span id="pgT-${escapeHtml(id)}" class="text-2xl font-black text-emerald-600 tabular-nums">0</span> / ${PracticalGrade.total()}</p>`
                : `<div><label class="${LABEL}" for="pgS-${escapeHtml(id)}">Grade</label>
                    <input id="pgS-${escapeHtml(id)}" data-pg-score="${escapeHtml(id)}" type="number" min="0" step="any" inputmode="decimal" value="${escapeHtml(String(keep[`s${id}`] ?? (pf && s.targets.length >= 1 && pf.score != null ? pf.score : '')))}" class="${FIELD} text-2xl font-black text-center"></div>`}
                ${showNotes ? `<div class="mt-3"><label class="${LABEL}" for="pgN-${escapeHtml(id)}">Notes</label>
                    <textarea id="pgN-${escapeHtml(id)}" data-pg-note="${escapeHtml(id)}" rows="2" maxlength="1500" placeholder="What went well, what to improve..." class="${FIELD}">${escapeHtml(keep[`n${id}`] ?? (pf && s.targets.length === 1 ? (pf.notes || '').split('\n').filter(l => !/^.+ \d+(\.\d+)?\/\d+(\.\d+)?(; |$)/.test(l)).join('\n') : ''))}</textarea></div>` : ''}
            </div>`;
        box.innerHTML = s.mode === 'each'
            ? s.targets.map(t => one(t.User_ID, t.Name)).join('')
            : one('*', s.mode === 'group' ? `${s.groupName || 'Group'} (all ${s.targets.length} members get this grade)` : '');
        s.targets.concat([{ User_ID: '*' }]).forEach(t => PracticalGrade.paintTotal(t.User_ID));
    },
    // The dropdown list for a criterion worth `max`: whole steps for small totals, bigger steps for big ones, then "Type...".
    // A score that is not on the list (typed, or from a saved grade) is added so it still shows.
    choices: (max, current) => {
        const m = Number(max) || 0, step = m <= 20 ? 1 : m <= 50 ? 5 : m <= 100 ? 10 : Math.ceil(m / 10);
        const vals = []; for (let v = 0; v < m; v += step) vals.push(Math.round(v * 100) / 100); vals.push(m);
        if (current !== '' && current != null && !vals.some(v => v === Number(current)) && Number.isFinite(Number(current))) { vals.push(Number(current)); vals.sort((a, b) => a - b); }
        const cur = current === '' || current == null ? '' : String(Number(current));
        return '<option value="">-</option>' + vals.map(v => `<option value="${v}" ${String(v) === cur ? 'selected' : ''}>${v}</option>`).join('') + '<option value="__type">Type...</option>';
    },
    // Dropdown or typed box: pick a number from the list, or choose "Type..." to enter any score.
    pickScore: (sel) => {
        const inp = sel.parentElement.querySelector('[data-pg-crit]'); if (!inp) return;
        if (sel.value === '__type') { sel.classList.add('hidden'); inp.classList.remove('hidden'); inp.focus(); return; }
        inp.value = sel.value; inp.dispatchEvent(new Event('input', { bubbles: true }));
    },
    typedScore: (inp) => {
        const cell = inp.parentElement, sel = cell.querySelector('[data-pg-sel]'); if (!sel) return;
        const c = PracticalGrade.s.criteria.find(x => inp.dataset.pgCrit.endsWith('|' + x.id));
        sel.innerHTML = PracticalGrade.choices(c ? c.max : inp.max, inp.value);
        inp.classList.add('hidden'); sel.classList.remove('hidden');
    },
    // Scores typed for one card: [{c, v}] for the criteria that have a number.
    cardScores: (id) => PracticalGrade.s.criteria.map(c => ({ c, v: (($(`pgC-${id}-${c.id}`) || {}).value) })),
    paintTotal: (id) => {
        const el = $(`pgT-${id}`); if (!el || !PracticalGrade.s) return;
        el.textContent = String(Math.round(PracticalGrade.cardScores(id).reduce((a, x) => a + (Number(x.v) || 0), 0) * 100) / 100);
    },

    save: async () => {
        const s = PracticalGrade.s; if (!s) return;
        const err = $('pgError'); err.classList.add('hidden');
        const fail = (m) => { err.textContent = m; err.classList.remove('hidden'); err.scrollIntoView({ block: 'nearest' }); };
        const activity = $('pgActivity').value.trim();
        if (!activity) { const box = $('pgSetup'); if (box) box.open = true; fail('Give the activity a name first (for example Practical 1).'); $('pgActivity').focus(); return; }
        if (s.criteria.some(c => !c.name.trim())) { fail('Give every criterion a name, or remove it.'); return; }
        const note = (id) => (($(`pgN-${id}`) || {}).value || '').trim();
        // One card gives { score, notes }; with criteria the score is the sum and the notes list each criterion.
        const grade = (id) => {
            if (!s.criteria.length) return { score: (($(`pgS-${id}`) || {}).value), notes: note(id) };
            const parts = PracticalGrade.cardScores(id);
            if (parts.every(x => x.v === '' || x.v == null)) return { score: '', notes: '' };
            const bad = parts.find(x => Number(x.v) < 0 || Number(x.v) > Number(x.c.max));
            if (bad) return { error: `${bad.c.name}: enter 0 to ${bad.c.max}.` };
            const total = Math.round(parts.reduce((a, x) => a + (Number(x.v) || 0), 0) * 100) / 100;
            const line = parts.map(x => `${x.c.name} ${Number(x.v) || 0}/${x.c.max}`).join('; ');
            return { score: total, notes: [line, note(id)].filter(Boolean).join('\n'), parts: parts.map(x => ({ name: x.c.name.trim(), max: Number(x.c.max), score: Number(x.v) || 0 })) };
        };
        const g = s.mode === 'each' ? null : grade('*');
        const per = s.mode === 'each' ? s.targets.map(t => grade(t.User_ID)) : null;
        const bad = (g && g.error) || (per && (per.find(x => x.error) || {}).error);
        if (bad) { fail(bad); return; }
        const entries = s.mode === 'each'
            ? s.targets.map((t, i) => ({ studentId: t.User_ID, score: per[i].score, notes: per[i].notes, parts: per[i].parts }))
            : s.targets.map(t => ({ studentId: t.User_ID, score: g.score, notes: g.notes, parts: g.parts }));
        if (!entries.some(e => e.score !== '' && e.score != null)) { fail('Enter a grade first.'); return; }
        const btn = $('pgSave'); btn.disabled = true;
        // The assessment list loads in the background: wait for it, so a quick save does not skip Record Scores.
        if (!s.assessLoaded) await PracticalGrade.loadAssessments();
        const max = $('pgMax').value, assessmentId = $('pgAssessment').value;
        try {
            const r = await apiFetch('/api/practical-grade-save', {
                method: 'POST',
                body: JSON.stringify({ courseId: s.courseId, activity, maxScore: max, timerSeconds: s.total, elapsedSeconds: PracticalGrade.elapsed(), setId: s.setId, groupName: s.groupName, assessmentId, entries })
            });
            store.set(key(s.courseId, 'max'), max); PracticalGrade.rememberDay(); PracticalGrade.rememberLink(s.courseId, activity, assessmentId);
            PracticalGrade.saveCriteria();
            UI.success(`Saved ${r.saved} grade${r.saved === 1 ? '' : 's'}${r.copied ? ` and copied ${r.copied} to Record Scores` : ''}.`);
            document.dispatchEvent(new CustomEvent('practical-saved', { detail: { courseId: s.courseId, copied: r.copied } }));
            PracticalGrade.close();
        } catch (e) { fail((e && e.message) || 'Could not save the grade.'); btn.disabled = false; }
    },

    init: () => {
        document.addEventListener('click', (e) => {
            const t = e.target;
            if (t.closest('#recitationGradeBtn')) { PracticalGrade.fromCaller(); return; }
            if (!$('practicalModal') || !$('practicalModal').contains(t)) return;
            if (t.closest('#pgStart')) { PracticalGrade.toggle(); return; }
            if (t.closest('#pgReset')) { PracticalGrade.reset(); return; }
            const m = t.closest('[data-pg-mode]'); if (m && PracticalGrade.s) { PracticalGrade.s.mode = m.dataset.pgMode; PracticalGrade.paintMode(); return; }
            const st = PracticalGrade.s;
            if (t.closest('#pgTplSave')) { PracticalGrade.saveTemplate(); return; }
            if (t.closest('#pgTplDel')) { PracticalGrade.deleteTemplate($('pgTpl').value); return; }
            if (t.closest('#pgAddCrit') && st) {
                if (st.criteria.length >= 20) { UI.fieldError('pgAddCrit', 'Up to 20 criteria.'); return; }
                st.criteria.push({ id: newId(), name: '', max: 10 }); const box = $('pgSetup'); if (box) box.open = true; PracticalGrade.paintCriteria(); PracticalGrade.paintMode();
                const last = st.criteria[st.criteria.length - 1]; const f = $(`pgCn-${last.id}`); if (f) f.focus(); return;
            }
            const del = t.closest('[data-pg-cdel]');
            if (del && st) { st.criteria = st.criteria.filter(c => c.id !== del.dataset.pgCdel); PracticalGrade.saveCriteria(); PracticalGrade.paintCriteria(); PracticalGrade.paintMode(); return; }
            if (t.closest('#pgSave')) PracticalGrade.save();
        });
        document.addEventListener('input', (e) => {
            const st = PracticalGrade.s; if (!st || !$('practicalModal') || !$('practicalModal').contains(e.target)) return;
            const d = e.target.dataset;
            if (d.pgCname) { const c = st.criteria.find(x => x.id === d.pgCname); if (c) { c.name = e.target.value; PracticalGrade.paintCritSummary(); } }
            else if (d.pgCmax) { const c = st.criteria.find(x => x.id === d.pgCmax); if (c && Number(e.target.value) > 0) { c.max = Number(e.target.value); const m = $('pgMax'); if (m) m.value = String(PracticalGrade.total()); PracticalGrade.paintCritSummary(); } }
            else if (d.pgCrit) PracticalGrade.paintTotal(d.pgCrit.split('|')[0]);
            else if (e.target.id === 'pgActivity') { PracticalGrade.paintSetupNote(); PracticalGrade.rememberDay(); }   // every keystroke: a phone may not fire 'change' when Close is tapped
        });
        // Names/points changed: refresh the score boxes (labels and limits) once the field is left.
        document.addEventListener('change', (e) => {
            const st = PracticalGrade.s, d = e.target.dataset; if (!st) return;
            const id = d.pgCname || d.pgCmax; if (!id) return;
            const c = st.criteria.find(x => x.id === id); if (!c) return;
            PracticalGrade.saveCriteria();
            // Update the score boxes in place so a tap on one of them is not lost to a redraw.
            document.querySelectorAll(`[data-pg-crit$="|${id}"]`).forEach(inp => {
                inp.max = String(c.max); inp.placeholder = `0-${c.max}`;
                const cell = inp.parentElement, lab = cell.querySelector('label'), sel = cell.querySelector('[data-pg-sel]');
                if (lab) lab.innerHTML = `${escapeHtml(c.name || 'Criterion')} <span class="normal-case text-gray-500">/${escapeHtml(String(c.max))}</span>`;
                if (sel) sel.innerHTML = PracticalGrade.choices(c.max, inp.value);
            });
            document.querySelectorAll('[data-pg-card]').forEach(card => { const t = card.querySelector('p span[id^="pgT-"]'); if (t && t.parentElement) t.parentElement.lastChild.textContent = ` / ${PracticalGrade.total()}`; });
        });
        document.addEventListener('change', (e) => {
            if (e.target.dataset && e.target.dataset.pgSel !== undefined) { PracticalGrade.pickScore(e.target); return; }
            if (e.target.id === 'pgActivity' && PracticalGrade.s && $('pgAssessment') && !$('pgAssessment').value) {
                const l = PracticalGrade.linkFor(PracticalGrade.s.courseId, e.target.value);
                if (l && [...$('pgAssessment').options].some(o => o.value === l)) $('pgAssessment').value = l;
            }
            if (e.target.id === 'pgActivity' || e.target.id === 'pgAssessment') { PracticalGrade.rememberDay(); PracticalGrade.paintSetupNote(); }
            if (e.target.id === 'pgTpl' && e.target.value !== '') { PracticalGrade.loadTemplate(e.target.value); return; }
            if (e.target.id === 'pgClock' && PracticalGrade.s && !PracticalGrade.s.running) {
                const sec = parseTime(e.target.value);
                if (sec) PracticalGrade.setSeconds(sec); else { UI.error('Type minutes (15) or minutes:seconds (1:30).'); e.target.value = fmt(PracticalGrade.left()); }
                return;
            }
            if (e.target.id === 'pgAssessment' && PracticalGrade.s) {
                PracticalGrade.paintLinkNote();
                const a = PracticalGrade.s.assessments.find(x => x.Assessment_ID === e.target.value);
                if (a && !$('pgMax').value) $('pgMax').value = a.Max_Score;
                if (a && !$('pgActivity').value.trim()) $('pgActivity').value = a.Title || '';
            }
        });
        document.addEventListener('focusin', (e) => { if (e.target.id === 'pgClock' && !e.target.readOnly) setTimeout(() => e.target.select(), 0); });
        document.addEventListener('keydown', (e) => { if (e.target.id === 'pgClock' && e.key === 'Enter') e.target.blur(); });
        // Leaving a typed score: back to the dropdown showing that score.
        document.addEventListener('focusout', (e) => { if (e.target.dataset && e.target.dataset.pgCrit !== undefined && PracticalGrade.s && !e.target.classList.contains('hidden')) PracticalGrade.typedScore(e.target); });
        // Coming back to the app: show the true time at once.
        document.addEventListener('visibilitychange', () => { if (PracticalGrade.s && document.visibilityState === 'visible') PracticalGrade.paintClock(); });
    },

    // The student the caller just called (the Activity caller sets its own targets).
    fromCaller: async () => {
        const { CourseRecitation } = await import('./course-recitation.js');
        const courseId = window.location.hash.replace('#class-', '');
        if (CourseRecitation.calledGroup) { PracticalGrade.open({ courseId, ...CourseRecitation.calledGroup }); return; }
        const st = CourseRecitation.students.find(x => x.User_ID === CourseRecitation.currentSelectedStudentId);
        if (!st) { UI.error('Call a student first.'); return; }
        PracticalGrade.open({ courseId, targets: [{ User_ID: st.User_ID, Name: st.Name }] });
    }
};
