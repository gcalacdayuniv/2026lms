// js/requirement-reminder.js
// Reminder for a whole class (Requirements tab): every requirement that still has someone who has not submitted, all at once.
//  - Copy message: text for a Messenger group chat. A group requirement lists the groups, an individual one lists the students.
//  - Email: the Worker sends ONE no-reply email to each student listing everything that student has not submitted (the group, for a
//    group requirement), through the mail Apps Script (a separate Google account). Data: GET /api/class-reminder, POST /api/class-reminder-email.
import { apiFetch } from './globals.js';
import { UI } from './ui-feedback.js';

const TERM_LABEL = { MidTerm: 'Mid Term', FinalTerm: 'Final Term' };

// "Last, Given" -> "Given Last"
export const spoken = (name) => { const m = /^([^,]+),\s*(.+)$/.exec(String(name || '').trim()); return m ? `${m[2]} ${m[1]}` : String(name || '').trim(); };

const dueText = (deadline) => {
    const ms = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(deadline || '')) ? Date.parse(`${deadline}:00+08:00`) : NaN;
    if (!Number.isFinite(ms)) return '';
    return `${Date.now() > ms ? 'was due' : 'is due'} ${new Date(ms).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' })}`;
};

// The group-chat text for the whole class (data = GET /api/class-reminder).
export const chatMessage = (data) => {
    const c = data.course || {};
    const head = [c.code, c.title, c.section].filter(Boolean).join(' ');
    const out = [`Reminder${head ? ` for ${head}` : ''}: these are not yet submitted in the portal.`];
    for (const r of data.requirements || []) {
        const due = dueText(r.deadline);
        out.push('', `${r.title} (${TERM_LABEL[r.term] || r.term}, ${r.category})${due ? ', ' + due : ''}`);
        for (const m of r.missing) out.push(`- ${r.who === 'group' ? m.name : spoken(m.name)}`);
    }
    out.push('', 'Please upload them as soon as you can. If you already did, ignore this message. Thank you!');
    return out.join('\n');
};

// Copy right inside the tap: copying after a network call loses the "user tapped" permission on phones, so the clipboard is handed a
// promise of the text while it is still being fetched. If the phone refuses anyway, a sheet shows the text with a Copy button
// (a fresh tap) and the text selected, so it can also be copied by hand.
const copyNow = (ta) => {
    ta.focus(); ta.select(); ta.setSelectionRange(0, ta.value.length);
    try { if (document.execCommand('copy')) return true; } catch (e) { /* try the clipboard API */ }
    return false;
};
const showCopySheet = (text) => {
    const o = UI.overlay({
        id: 'reminderCopySheet', label: 'Reminder message', z: 400, padClass: 'p-0', panelClass: 'sheet-panel app-page bg-white h-full overflow-y-auto p-4 sm:max-w-xl sm:rounded-none',
        html: `<div class="flex items-center justify-between gap-3 mb-3"><h3 class="text-lg font-black text-gray-900">Reminder message</h3>
            <button type="button" data-overlay-close aria-label="Close" class="min-w-[44px] min-h-[44px] rounded-full text-gray-500 hover:bg-gray-100 text-xl"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>
            <label for="reminderCopyText" class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Message</label>
            <textarea id="reminderCopyText" readonly rows="14" class="w-full border border-gray-300 rounded-md p-2 text-base bg-gray-50"></textarea>
            <button type="button" id="reminderCopyBtn" class="mt-3 w-full min-h-[44px] rounded-md bg-blue-600 text-white text-sm font-bold hover:bg-blue-700"><i class="fa-regular fa-copy mr-1" aria-hidden="true"></i>Copy message</button>`
    });
    const ta = o.panel.querySelector('#reminderCopyText'); ta.value = text;
    const tap = (btn) => btn.addEventListener('click', async () => {
        if (copyNow(ta)) { UI.success('Reminder copied. Paste it in your group chat.'); o.close(); return; }
        try { await navigator.clipboard.writeText(text); UI.success('Reminder copied. Paste it in your group chat.'); o.close(); } catch (e) { UI.error('Could not copy. Touch and hold the text, then choose Copy.'); }
    });
    tap(o.panel.querySelector('#reminderCopyBtn'));
    setTimeout(() => { try { ta.focus(); ta.select(); } catch (e) { /* ignore */ } }, 50);
};

const load = (courseId) => apiFetch(`/api/class-reminder?courseId=${encodeURIComponent(courseId)}&_t=${Date.now()}`);

export const RequirementReminder = {
    copyChat: async (courseId) => {
        const textP = load(courseId).then(d => ((d.requirements || []).length ? chatMessage(d) : ''));
        if (navigator.clipboard && navigator.clipboard.write && window.ClipboardItem) {
            try {
                await navigator.clipboard.write([new window.ClipboardItem({ 'text/plain': textP.then(t => { if (!t) throw new Error('nothing'); return new Blob([t], { type: 'text/plain' }); }) })]);
                UI.success('Reminder copied. Paste it in your group chat.'); return;
            } catch (e) { /* the phone refused: show the sheet below */ }
        }
        let text = '';
        try { text = await textP; } catch (err) { UI.error(err.message || 'Could not prepare the message.'); return; }
        if (!text) { UI.success('Everything is submitted. Nothing to remind.'); return; }
        showCopySheet(text);
    },
    // Asks first (how many emails, how many people), then the Worker sends them.
    email: async (courseId) => {
        try {
            const d = await load(courseId);
            const people = d.emails || 0;
            if (!(d.requirements || []).length) { UI.success('Everything is submitted. Nothing to remind.'); return; }
            if (!d.mailReady) { UI.error('Email is not set up yet. Add the mail script (MAIL_WEBHOOK_URL) to the Worker. Use Copy message meanwhile.'); return; }
            if (!people) { UI.error('Nobody who has not submitted has an email address on file. Use Copy message instead.'); return; }
            const lines = d.plan.map(g => `${g.count} student${g.count === 1 ? '' : 's'}: ${g.requirements.join(', ')}`).join('\n');
            if (d.quotaLeft != null && people > d.quotaLeft) { UI.error(`Not enough email quota today: ${people} needed, ${d.quotaLeft} left. Use Copy message, or send again tomorrow.`); return; }
            const ok = await UI.confirm({ title: 'Send reminder emails', message: `${people} email${people === 1 ? '' : 's'}, one for each student, listing what that student has not submitted. Uses ${people} of today's email quota${d.quotaLeft != null ? ` (${d.quotaLeft} left)` : ''}. Nobody is replied to (no-reply notice).\n${lines}${d.noEmail ? `\n${d.noEmail} without an email address are skipped.` : ''}`, confirmText: 'Send' });
            if (!ok) return;
            // Sent in small chunks so no request runs long enough to time out while the mail script is still sending.
            // A progress window shows how far it is and ends with a result; Stop (or closing) stops after the chunk in progress.
            const done = []; let stopped = false, finished = false;
            const o = UI.overlay({
                id: 'reminderProgress', label: 'Sending reminder emails', z: 420, padClass: 'p-4',
                panelClass: 'bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 text-center', onClose: () => { if (!finished) stopped = true; },
                html: `<div id="rpIcon" class="rp-sky mb-3" aria-hidden="true"><span class="rp-cloud c1"></span><span class="rp-cloud c2"></span><div class="rp-trail"></div><i class="fa-solid fa-paper-plane rp-plane"></i></div>
                    <h3 id="rpTitle" class="text-lg font-black text-gray-900">Sending reminders</h3>
                    <p id="rpPct" class="text-4xl font-black text-blue-600 mt-2" aria-hidden="true">0%</p>
                    <div class="rp-bar-live w-full bg-gray-200 rounded-full h-3 overflow-hidden mt-3" role="progressbar" aria-label="Emails sent" aria-valuemin="0" aria-valuemax="${people}" aria-valuenow="0" id="rpBar"><div id="rpFill" class="bg-blue-600 h-3 rounded-full transition-all duration-500" style="width:0%"></div></div>
                    <p id="rpText" class="text-sm font-bold text-gray-700 mt-3" aria-live="polite">0 of ${people} sent</p>
                    <p id="rpHint" class="text-xs text-gray-500 mt-1">Please keep this screen open.</p>
                    <button type="button" id="rpBtn" data-overlay-close class="mt-5 w-full min-h-[44px] rounded-md border border-gray-300 text-sm font-bold text-gray-700 hover:bg-gray-50">Stop</button>`
            });
            const q = (id) => o.panel.querySelector(id);
            const paint = () => {
                const pct = Math.min(100, Math.round(done.length / people * 100));
                q('#rpFill').style.width = pct + '%'; q('#rpPct').textContent = pct + '%';
                q('#rpBar').setAttribute('aria-valuenow', String(done.length));
                q('#rpText').textContent = `${done.length} of ${people} sent` + (done.length < people ? ` · ${people - done.length} left` : '');
            };
            // The window stays open with the result (so it is not missed), and Close ends it.
            const finish = (kind, title, hint) => {
                finished = true;
                const icon = q('#rpIcon'), fill = q('#rpFill');
                const tone = kind === 'ok' ? ['bg-green-100', 'text-green-600', 'fa-circle-check', 'bg-green-600'] : ['bg-amber-100', 'text-amber-600', 'fa-triangle-exclamation', 'bg-amber-500'];
                icon.className = `mx-auto mb-3 w-14 h-14 rounded-full ${tone[0]} ${tone[1]} flex items-center justify-center text-2xl`;
                icon.innerHTML = `<i class="fa-solid ${tone[2]}" aria-hidden="true"></i>`;
                q('#rpBar').classList.remove('rp-bar-live'); fill.classList.remove('bg-blue-600'); fill.classList.add(tone[3]);
                q('#rpPct').classList.remove('text-blue-600'); q('#rpPct').classList.add(tone[1]);
                q('#rpTitle').textContent = title; q('#rpHint').textContent = hint;
                const btn = q('#rpBtn'); btn.textContent = 'Close'; btn.className = 'mt-5 w-full min-h-[44px] rounded-md bg-blue-600 text-white text-sm font-bold hover:bg-blue-700';
                btn.focus();
            };
            let failMsg = '';
            try {
                for (let guard = 0; guard < 400 && !stopped; guard++) {
                    const r = await apiFetch('/api/class-reminder-email', { method: 'POST', body: JSON.stringify({ courseId, done, count: 5 }), timeoutMs: 90000 });
                    done.push(...(r.sentEmails || []));
                    paint();
                    if (!r.left) break;
                    if (!r.sent) throw new Error('Nothing more could be sent.');
                }
            } catch (err) {
                if (err.data && Array.isArray(err.data.sentEmails)) done.push(...err.data.sentEmails);
                failMsg = err.message || 'Stopped.';
            }
            if (stopped) return;   // the window was closed with Stop: nothing more to show
            paint();
            if (failMsg) finish('warn', 'Not all were sent', `${failMsg} Press Email again to send the rest.`);
            else finish('ok', 'All reminders sent', `${done.length} email${done.length === 1 ? '' : 's'} sent.`);
        } catch (err) { UI.error(err.message || 'Could not send.'); }
    }
};
