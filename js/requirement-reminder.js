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

const copy = async (text, done) => {
    try { await navigator.clipboard.writeText(text); UI.success(done); return; } catch (e) { /* fall back below */ }
    const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); UI.success(done); } catch (e) { UI.error('Could not copy. Select and copy the text by hand.'); }
    t.remove();
};

const load = (courseId) => apiFetch(`/api/class-reminder?courseId=${encodeURIComponent(courseId)}&_t=${Date.now()}`);

export const RequirementReminder = {
    copyChat: async (courseId) => {
        try {
            const d = await load(courseId);
            if (!(d.requirements || []).length) { UI.success('Everything is submitted. Nothing to remind.'); return; }
            await copy(chatMessage(d), 'Reminder copied. Paste it in your group chat.');
        } catch (err) { UI.error(err.message || 'Could not prepare the message.'); }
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
            const ok = await UI.confirm({ title: 'Send reminder emails', message: `${people} email${people === 1 ? '' : 's'}, one for each student, listing what that student has not submitted. Uses ${people} of today's email quota. Nobody is replied to (no-reply notice).\n${lines}${d.noEmail ? `\n${d.noEmail} without an email address are skipped.` : ''}`, confirmText: 'Send' });
            if (!ok) return;
            const r = await apiFetch('/api/class-reminder-email', { method: 'POST', body: JSON.stringify({ courseId }) });
            UI.success(`Sent ${r.emails} email${r.emails === 1 ? '' : 's'} to ${r.sent} student${r.sent === 1 ? '' : 's'}.`);
        } catch (err) { UI.error(err.message || 'Could not send.'); }
    }
};
