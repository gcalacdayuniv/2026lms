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
            const done = []; UI.toast(`Sending ${people} email${people === 1 ? '' : 's'}... keep this screen open.`, 'info', 4000);
            try {
                for (let guard = 0; guard < 200; guard++) {
                    const r = await apiFetch('/api/class-reminder-email', { method: 'POST', body: JSON.stringify({ courseId, done }), timeoutMs: 90000 });
                    done.push(...(r.sentEmails || []));
                    if (!r.left) break;
                    if (!r.sent) throw new Error('Nothing more could be sent.');
                }
            } catch (err) {
                if (err.data && Array.isArray(err.data.sentEmails)) done.push(...err.data.sentEmails);
                UI.error(`Sent ${done.length} of ${people}. ${err.message || 'Stopped.'}${done.length < people ? ' You can press Email again to send the rest.' : ''}`);
                return;
            }
            UI.success(`Sent ${done.length} email${done.length === 1 ? '' : 's'}.`);
        } catch (err) { UI.error(err.message || 'Could not send.'); }
    }
};
