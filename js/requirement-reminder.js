// js/requirement-reminder.js
// Reminder for a requirement (Requirements tab, detail screen): the text to paste into a Messenger group chat, and one email for
// everybody who has not submitted. The email is a generic reminder with no names, sent from the lecturer's own mail app
// (mailto:) with everybody in BCC, so nobody sees the others' addresses and the portal's email quota is not used.
import { UI } from './ui-feedback.js';

const MAIL_BATCH = 40;   // addresses per email (keeps the mailto: link short enough for phones)
const TERM_LABEL = { MidTerm: 'Mid Term', FinalTerm: 'Final Term' };
let nextBatch = 0;

// "Last, Given" -> "Given Last"
export const spoken = (name) => { const m = /^([^,]+),\s*(.+)$/.exec(String(name || '').trim()); return m ? `${m[2]} ${m[1]}` : String(name || '').trim(); };

const dueText = (r) => {
    const ms = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(r.Deadline || '')) ? Date.parse(`${r.Deadline}:00+08:00`) : NaN;
    if (!Number.isFinite(ms)) return '';
    const when = new Date(ms).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });
    return `${Date.now() > ms ? 'was due' : 'is due'} ${when}`;
};

export const missingParties = (detail) => (detail.parties || []).filter(p => p.status === 'missing');

// For the group chat: groups by name for a group requirement, students by name for an individual one.
export const chatMessage = (detail) => {
    const r = detail.requirement, miss = missingParties(detail);
    const group = r.Set_ID !== 'individual';
    const who = group ? miss.map(p => p.name) : miss.map(p => spoken(p.name));
    const due = dueText(r);
    return [`Reminder: ${r.Title} (${TERM_LABEL[r.Term] || r.Term}, ${r.Category})${due ? ' ' + due : ''}.`,
        `Still waiting for ${group ? 'these groups' : 'these students'} to upload it in the portal:`,
        ...who.map(n => `- ${n}`),
        'Please upload it as soon as you can. If you already did, message me. Thank you!'].join('\n');
};

// For the email: nothing that names anyone.
export const emailParts = (detail) => {
    const r = detail.requirement, group = r.Set_ID !== 'individual', due = dueText(r);
    const emails = [...new Set(missingParties(detail).flatMap(p => p.emails || []))];
    return {
        emails,
        subject: `Reminder: ${r.Title} not yet submitted`,
        body: [`Hello,`, '', `This is a reminder that ${r.Title} (${TERM_LABEL[r.Term] || r.Term}, ${r.Category})${due ? ' ' + due : ''} has not been submitted yet${group ? ' by your group' : ''}.`,
            'Please upload it in the portal as soon as you can. If you already submitted it, please reply to this email.', '', 'Thank you.'].join('\n')
    };
};

export const mailtoUrl = (emails, subject, body) => `mailto:?bcc=${emails.map(encodeURIComponent).join(',')}&subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

const copy = async (text, done) => {
    try { await navigator.clipboard.writeText(text); UI.success(done); return; } catch (e) { /* fall back below */ }
    const t = document.createElement('textarea'); t.value = text; t.setAttribute('readonly', ''); t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select();
    try { document.execCommand('copy'); UI.success(done); } catch (e) { UI.error('Could not copy. Select and copy the text by hand.'); }
    t.remove();
};

export const RequirementReminder = {
    copyChat: (detail) => copy(chatMessage(detail), 'Reminder copied. Paste it in your group chat.'),
    // Opens the mail app with everybody who has not submitted in BCC; a long list is split in batches (tap again for the next one).
    email: (detail) => {
        const { emails, subject, body } = emailParts(detail);
        const miss = missingParties(detail);
        const noMail = miss.filter(p => !(p.emails || []).length).length;
        if (!emails.length) { UI.error('Nobody who has not submitted has an email address on file. Use Copy message instead.'); return; }
        const batches = Math.ceil(emails.length / MAIL_BATCH);
        const i = nextBatch % batches; nextBatch = i + 1;
        const slice = emails.slice(i * MAIL_BATCH, (i + 1) * MAIL_BATCH);
        window.location.href = mailtoUrl(slice, subject, body);
        UI.toast(`${batches > 1 ? `Email ${i + 1} of ${batches} opened (${slice.length} in BCC). Tap again for the next one.` : `Email opened with ${slice.length} in BCC.`}${noMail ? ` ${noMail} without an email address.` : ''}`, 'info', 5000);
    },
    resetBatch: () => { nextBatch = 0; }
};
