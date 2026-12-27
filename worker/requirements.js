// worker/requirements.js
// Submission requirements: what a class must hand in (title, term, category, deadline) and who must hand it in (every group of a
// group set, or every enrolled student). A lecturer links uploads to a requirement; the status shows who submitted, who is late,
// who has not submitted, and who has more than one upload for the same thing (a duplicate).
//   GET  /api/requirements?courseId                    -> { requirements: [{ ..., counts, lateFiles, dupFiles }] }
//   GET  /api/requirement-status?courseId&requirementId -> { requirement, parties: [{ key, name, members, status, late, duplicate, uploads }], unplaced }
//   POST /api/requirement-save    { courseId, requirementId?, title, term, category, deadline, setId, notify }  (notify: remind students in their bell until they submit)
//   GET  /api/student-requirements?courseId&studentId   what a student can tag an upload to (student self, enrolled; see auth.js)
//   POST /api/requirement-delete  { courseId, requirementId }   (its uploads become "not linked")
//   GET  /api/class-reminder?courseId  -> every requirement of the class that still has someone who has not submitted, with who, and the email plan
//   POST /api/class-reminder-email { courseId } -> one email per student listing everything that student has not submitted (no reply notice), sent by the mail script
//   POST /api/requirement-record-scores { courseId, requirementId, assessmentId? | title, maxScore }  (create or pick the Record Scores assessment for this requirement and apply it to every linked upload)
//   POST /api/link-submission     { courseId, submissionId, requirementId|null, force? }  (a group upload links every member's row)
// Lecturer-only (not in auth.js RULES): courseId is checked by the gate and again here against the requirement and the lecturer.
import { ensureGroupTables, ensureRequirements } from './schema.js';
import { replaceScoreStatements } from './scores.js';
import { setRows, setBelongs, REPORTING } from './groups.js';
import { sectionLabel } from './shared.js';
import { callMail, mailConfigured, mailAccounts, mailQuota } from './gas.js';

export const CATEGORIES = ['Narrative', 'Individual', 'Report'];
export const INDIVIDUAL = 'individual';
const TERMS = ['MidTerm', 'FinalTerm'];
const MAX_REQUIREMENTS = 100;
const json = (data, status, corsHeaders) => new Response(JSON.stringify(data), { status, headers: corsHeaders });

// Deadlines are Philippine time ("2026-12-05T17:00"); upload times are UTC ("2026-12-05 08:30:00").
export const deadlineMs = (d) => { const ms = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(String(d || '')) ? Date.parse(`${d}:00+08:00`) : NaN; return Number.isFinite(ms) ? ms : null; };
const uploadMs = (t) => { const ms = Date.parse(String(t || '').replace(' ', 'T') + 'Z'); return Number.isFinite(ms) ? ms : null; };

// Who must submit, and what each has uploaded. Pure data in, status out (also used by the tests).
export const buildStatus = (req, roster, memberRows, subs) => {
    const nameOf = new Map(roster.map(r => [r.Student_ID, r.Name || r.Student_ID]));
    const parties = [], partyOf = new Map();
    if (req.Set_ID === INDIVIDUAL) {
        for (const r of roster) { const p = { key: r.Student_ID, name: nameOf.get(r.Student_ID), members: [nameOf.get(r.Student_ID)], uploads: [] }; parties.push(p); partyOf.set(r.Student_ID, p); }
    } else {
        const by = new Map();
        for (const m of memberRows) {
            if (!nameOf.has(m.Student_ID)) continue;
            let p = by.get(m.Group_Name);
            if (!p) { p = { key: m.Group_Name, name: m.Group_Name, members: [], uploads: [] }; by.set(m.Group_Name, p); parties.push(p); }
            p.members.push(nameOf.get(m.Student_ID)); partyOf.set(m.Student_ID, p);
        }
        parties.sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
    }
    // Addresses of the members (lecturer only): the reminder email goes to the people of the parties that have not submitted.
    const mailOf = new Map(roster.map(r => [r.Student_ID, String(r.Email || '').trim()]));
    const isMail = (e) => /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(e);
    for (const [sid, p] of partyOf) {
        p.contacts = p.contacts || []; p.emails = p.emails || [];
        const e = mailOf.get(sid);
        if (isMail(e) && !p.emails.includes(e)) { p.emails.push(e); p.contacts.push({ name: nameOf.get(sid), email: e }); }
    }
    const dl = deadlineMs(req.Deadline);
    let orphans = 0;
    const seen = new Set();
    for (const s of [...subs].sort((a, b) => String(a.Timestamp).localeCompare(String(b.Timestamp)))) {
        const p = partyOf.get(s.Student_ID);
        if (!p) { orphans++; continue; }
        const fileKey = `${p.key}|${s.File_URL || s.Submission_ID}`;
        if (seen.has(fileKey)) continue;            // a group upload has a row per member: one upload
        seen.add(fileKey);
        const t = uploadMs(s.Timestamp);
        p.uploads.push({ submissionId: s.Submission_ID, fileUrl: s.File_URL || '', title: s.Title || '', time: s.Timestamp || '', late: dl != null && t != null && t > dl });
    }
    for (const p of parties) {
        p.duplicate = p.uploads.length > 1;
        // late only when every upload came after the deadline (an on-time upload counts)
        p.late = p.uploads.length > 0 && p.uploads.every(u => u.late);
        p.status = !p.uploads.length ? 'missing' : p.late ? 'late' : 'submitted';
    }
    return { parties, orphans };
};

const counts = (parties) => ({
    total: parties.length,
    submitted: parties.filter(p => p.uploads.length).length,
    missing: parties.filter(p => !p.uploads.length).length,
    late: parties.filter(p => p.late).length,
    duplicate: parties.filter(p => p.duplicate).length
});

async function ownsCourse(env, courseId, user) {
    if (!user) return true;   // gate switched off (tests of the old open mode)
    const c = await env.DB.prepare('SELECT Lecturer_ID FROM Courses WHERE Course_ID = ?').bind(courseId).first();
    return !!c && c.Lecturer_ID === user.id;
}

async function load(env, req) {
    const roster = ((await env.DB.prepare('SELECT e.Student_ID, u.Name, u.Email FROM Enrollments e JOIN Users u ON u.User_ID = e.Student_ID WHERE e.Course_ID = ?').bind(req.Course_ID).all()).results) || [];
    const memberRows = req.Set_ID === INDIVIDUAL ? [] : await setRows(env, req.Course_ID, req.Set_ID);
    const subs = ((await env.DB.prepare('SELECT Submission_ID, Student_ID, Title, File_URL, Timestamp FROM Submissions WHERE Course_ID = ? AND Requirement_ID = ?').bind(req.Course_ID, req.Requirement_ID).all()).results) || [];
    const st = buildStatus(req, roster, memberRows, subs);
    return { ...st, unplaced: req.Set_ID === INDIVIDUAL ? 0 : roster.filter(r => !memberRows.some(m => m.Student_ID === r.Student_ID)).length };
}

const DAY = 86400000;
const NAG_PAST_DAYS = 14;      // a student keeps seeing a missed requirement this long after the deadline
const LECTURER_PAST_DAYS = 30; // a lecturer keeps seeing "not submitted" this long after the deadline
const LECTURER_AHEAD_DAYS = 7; // ...and starts seeing it this long before
const BELL_MAX = 10;

async function requirementsOf(env, courseIds, onlyNotify = false, openOnly = false) {
    if (!courseIds.length) return [];
    await ensureGroupTables(env); await ensureRequirements(env);
    const marks = courseIds.map(() => '?').join(',');
    return ((await env.DB.prepare(`SELECT * FROM Submission_Requirements WHERE Course_ID IN (${marks})${onlyNotify ? ' AND COALESCE(Notify, 0) = 1' : ''}${openOnly ? ' AND COALESCE(Closed, 0) = 0' : ''} ORDER BY Created_At LIMIT 100`).bind(...courseIds).all()).results) || [];
}
const byDeadline = (a, b) => (deadlineMs(a.deadline) ?? Infinity) - (deadlineMs(b.deadline) ?? Infinity);

// The lecturer's bell: requirements (their own classes) that still have groups or students who have not submitted, or that have late uploads.
export async function lecturerNotSubmitted(env, courseIds, now = Date.now()) {
  const out = [];
  for (const r of await requirementsOf(env, courseIds, false, true)) {
    const dl = deadlineMs(r.Deadline);
    if (dl != null && (dl < now - LECTURER_PAST_DAYS * DAY || dl > now + LECTURER_AHEAD_DAYS * DAY)) continue;
    const st = await load(env, r);
    const missing = st.parties.filter(p => !p.uploads.length).length, late = st.parties.filter(p => p.late).length;
    if (missing || late) out.push({ requirementId: r.Requirement_ID, courseId: r.Course_ID, title: r.Title, deadline: r.Deadline || '', overdue: dl != null && dl < now, missing, late, total: st.parties.length, who: r.Set_ID === INDIVIDUAL ? 'student' : 'group' });
  }
  return out.sort(byDeadline).slice(0, BELL_MAX);
}

// The student's bell: requirements (the lecturer turned Notify on) for their own classes that their group (or they) have not submitted yet.
export async function studentOpenRequirements(env, studentId, courseIds, now = Date.now()) {
  const out = [];
  for (const r of await requirementsOf(env, courseIds, true, true)) {
    const dl = deadlineMs(r.Deadline);
    if (dl != null && dl < now - NAG_PAST_DAYS * DAY) continue;
    const party = await partyOf(env, r, studentId);
    if (!party) continue;
    const done = await hasUpload(env, r, party.members);
    if (!done) out.push({ requirementId: r.Requirement_ID, courseId: r.Course_ID, title: r.Title, category: r.Category, deadline: r.Deadline || '', overdue: dl != null && dl < now, group: party.group });
  }
  return out.sort(byDeadline).slice(0, BELL_MAX);
}

// The student's own party for a requirement: who counts as "us" (the student, or every member of their group in that set).
async function partyOf(env, r, studentId) {
    if (r.Set_ID === INDIVIDUAL) return { members: [studentId], group: '' };
    const rows = await setRows(env, r.Course_ID, r.Set_ID);
    const mine = rows.find(m => m.Student_ID === studentId);
    if (!mine) return null;                      // not in a group of this set: nothing is expected from them
    return { members: rows.filter(m => m.Group_Name === mine.Group_Name).map(m => m.Student_ID), group: mine.Group_Name };
}
const hasUpload = async (env, r, members) => !!(await env.DB.prepare(`SELECT 1 AS ok FROM Submissions WHERE Course_ID = ? AND Requirement_ID = ? AND Student_ID IN (${members.map(() => '?').join(',')}) LIMIT 1`).bind(r.Course_ID, r.Requirement_ID, ...members).first());

// "Seen earlier" in the student bell: requirements the student's group (or the student) already submitted in the last SUBMITTED_DAYS days.
const SUBMITTED_DAYS = 30;
export async function studentSubmittedRequirements(env, studentId, courseIds, now = Date.now()) {
  const out = [];
  const cutoff = new Date(now - SUBMITTED_DAYS * DAY).toISOString().slice(0, 19).replace('T', ' ');
  for (const r of await requirementsOf(env, courseIds)) {
    const party = await partyOf(env, r, studentId);
    if (!party) continue;
    const row = await env.DB.prepare(`SELECT MAX(Timestamp) AS at, MIN(Timestamp) AS first FROM Submissions WHERE Course_ID = ? AND Requirement_ID = ? AND Student_ID IN (${party.members.map(() => '?').join(',')})`).bind(r.Course_ID, r.Requirement_ID, ...party.members).first();
    if (row && row.at && row.at >= cutoff) {
      // on time = the first upload came by the deadline (same rule as the lecturer's list: late only when every upload is late); no deadline = no chip
      const dl = deadlineMs(r.Deadline), t = uploadMs(row.first);
      out.push({ requirementId: r.Requirement_ID, courseId: r.Course_ID, title: r.Title, group: party.group, submittedAt: String(row.at).slice(0, 10), late: dl != null && t != null ? t > dl : null });
    }
  }
  return out.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt)).slice(0, BELL_MAX);
}

// What a student can tag an upload to: every requirement of the class that applies to them (shown whether or not the bell reminds them).
export async function studentRequirementChoices(env, courseId, studentId, now = Date.now()) {
  const out = [];
  for (const r of await requirementsOf(env, [courseId], false, true)) {
    const party = await partyOf(env, r, studentId);
    if (!party) continue;
    const dl = deadlineMs(r.Deadline);
    out.push({ requirementId: r.Requirement_ID, title: r.Title, term: r.Term, category: r.Category, deadline: r.Deadline || '', overdue: dl != null && dl < now, setId: r.Set_ID, group: party.group, submitted: await hasUpload(env, r, party.members) });
  }
  return out;
}

// Used by the upload routes: null when the requirement may be used for this upload, otherwise the message to show.
export async function requirementProblem(env, meta) {
  if (!meta || !meta.requirementId) return null;
  await ensureGroupTables(env); await ensureRequirements(env);
  const r = await env.DB.prepare('SELECT * FROM Submission_Requirements WHERE Requirement_ID = ? AND Course_ID = ?').bind(String(meta.requirementId), String(meta.courseId)).first();
  if (!r) return 'That requirement is not part of this class.';
  if (!await partyOf(env, r, meta.studentId)) return 'This requirement is for students who are in a group of that set.';
  return null;
}

const MAIL_CHUNK = 10;   // emails per request (every request stays short; the browser repeats until all are sent)
const fmtDue = (d) => {
    const ms = deadlineMs(d);
    return ms == null ? '' : new Date(ms).toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'medium', timeStyle: 'short' });
};

// Everything a reminder needs for one class: each requirement with the parties that have not submitted, and the email plan:
// ONE email per student, listing all of that student's unsubmitted requirements (and, for a group requirement, which group).
export async function classReminder(env, courseId) {
    await ensureGroupTables(env); await ensureRequirements(env);
    const course = (await env.DB.prepare('SELECT * FROM Courses WHERE Course_ID = ?').bind(courseId).first()) || {};
    const rows = ((await env.DB.prepare('SELECT * FROM Submission_Requirements WHERE Course_ID = ? AND COALESCE(Closed, 0) = 0 ORDER BY Created_At, Title LIMIT ?').bind(courseId, MAX_REQUIREMENTS).all()).results) || [];
    const requirements = [], people = new Map();   // email -> { name, items: [{ title, deadline, group }] }
    let noEmail = 0;
    for (const r of rows) {
        const miss = (await load(env, r)).parties.filter(p => !p.uploads.length);
        if (!miss.length) continue;
        const who = r.Set_ID === INDIVIDUAL ? 'student' : 'group';
        requirements.push({ requirementId: r.Requirement_ID, title: r.Title, term: r.Term, category: r.Category, deadline: r.Deadline || '', who, missing: miss.map(p => ({ name: p.name, members: p.members })) });
        for (const p of miss) {
            if (!(p.contacts || []).length) noEmail++;
            for (const c of (p.contacts || [])) {
                if (!people.has(c.email)) people.set(c.email, { name: c.name, email: c.email, items: [] });
                people.get(c.email).items.push({ title: r.Title, deadline: r.Deadline || '', group: who === 'group' ? p.name : '' });
            }
        }
    }
    // For the confirm screen: how many students are missing the same set of requirements.
    const bySet = new Map();
    for (const pe of people.values()) { const key = pe.items.map(i => i.title).sort().join('\n'); if (!bySet.has(key)) bySet.set(key, { requirements: pe.items.map(i => i.title), count: 0 }); bySet.get(key).count++; }
    return { course: { code: course.CourseCode || '', title: course.CourseTitle || '', section: sectionLabel(course) }, requirements, people: [...people.values()], plan: [...bySet.values()], noEmail };
}

// One student's email. A no-reply notice: fixed subject, everything the student has not submitted, the group for a group requirement.
export const NO_REPLY_SUBJECT = 'No reply: A requirement is not yet submitted';
export const reminderEmail = (course, person) => {
    const label = [course.code, course.title].filter(Boolean).join(' ');
    const given = String(person.name || '').split(',').slice(1).join(',').trim();
    const lines = person.items.map(i => { const due = fmtDue(i.deadline); return `- ${i.title}${i.group ? ` (Group: ${i.group})` : ''}${due ? `, ${deadlineMs(i.deadline) < Date.now() ? 'was due' : 'is due'} ${due}` : ''}`; });
    return {
        subject: NO_REPLY_SUBJECT,
        body: [`Hello${given ? ' ' + given : ''},`, '', `This is a no-reply message from the Class Portal${label ? ` (${label})` : ''}. Please do not reply to this email.`, '',
            `Not yet submitted in the portal:`, ...lines, '', 'Please upload ' + (person.items.length === 1 ? 'it' : 'them') + ' as soon as you can. If you already did, ignore this message.', '', 'Thank you.'].join('\n')
    };
};

// The Record Scores assessment of each grade box for a requirement (the older single Assessment_ID counts for its own category box).
export const requirementLinks = (r) => Object.fromEntries(CATEGORIES.map(b => [b, r['Assess_' + b] || (r.Category === b ? r.Assessment_ID : null) || null]));

export async function handleRequirements(request, env, path, url, corsHeaders, user = null) {
    if (request.method === 'GET' && path === '/api/student-requirements') {
        const courseId = String(url.searchParams.get('courseId') || ''), studentId = String(url.searchParams.get('studentId') || '');
        if (!courseId || !studentId) return json({ error: 'Missing courseId or studentId' }, 400, corsHeaders);
        return json({ success: true, requirements: await studentRequirementChoices(env, courseId, studentId) }, 200, corsHeaders);
    }
    const mine = ['/api/class-reminder', '/api/class-reminder-email', '/api/requirements', '/api/requirement-status', '/api/requirement-save', '/api/requirement-delete', '/api/requirement-close', '/api/link-submission', '/api/requirement-record-scores'];
    if (!mine.includes(path)) return null;
    await ensureGroupTables(env);
    await ensureRequirements(env);
    const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
    const courseId = String(request.method === 'GET' ? url.searchParams.get('courseId') || '' : body.courseId || '');
    if (!courseId) return json({ error: 'Missing courseId' }, 400, corsHeaders);
    if (!await ownsCourse(env, courseId, user)) return json({ error: 'This belongs to another lecturer.' }, 403, corsHeaders);
    if (request.method === 'GET' && path === '/api/class-reminder') {
        const d = await classReminder(env, courseId);
        const q = mailConfigured(env) ? await Promise.all(mailAccounts(env).map((_, i) => mailQuota(env, i))) : [];
        const quotaLeft = q.length && q.every(x => x == null) ? null : q.reduce((t, x) => t + (x || 0), 0);
        return json({ success: true, course: d.course, requirements: d.requirements, plan: d.plan, emails: d.people.length, noEmail: d.noEmail, mailReady: mailConfigured(env), quotaLeft }, 200, corsHeaders);
    }
    // Sends one chunk (up to MAIL_CHUNK emails) and answers how many are left; the browser repeats until nothing is left, so no single
    // request runs long enough to time out while the mail scripts are still sending. `done` = addresses already sent in this run.
    // Recipients are always computed here; `done` can only remove people from the list.
    if (request.method === 'POST' && path === '/api/class-reminder-email') {
        if (!mailConfigured(env)) return json({ error: 'Email is not set up yet: add MAIL_WEBHOOK_URL (the mail Apps Script) to the Worker.' }, 400, corsHeaders);
        const done = new Set((Array.isArray(body.done) ? body.done : []).map(String));
        const d = await classReminder(env, courseId);
        const todo = d.people.filter(p => !done.has(p.email));
        if (!todo.length) return json({ success: true, sent: 0, sentEmails: [], left: 0, noEmail: d.noEmail }, 200, corsHeaders);
        const chunk = todo.slice(0, Math.max(1, Math.min(Number(body.count) || MAIL_CHUNK, MAIL_CHUNK)));
        // Fill account 1 first, the rest goes to account 2: 10 emails with 2 left in account 1 = 2 there, 8 in account 2.
        const quotas = await Promise.all(mailAccounts(env).map((_, i) => mailQuota(env, i)));
        const plan = []; let at = 0;
        quotas.forEach((qn, i) => { const take = Math.min(Math.max(qn || 0, 0), chunk.length - at); if (take > 0) { plan.push({ index: i, before: qn, people: chunk.slice(at, at + take) }); at += take; } });
        if (at < chunk.length) return json({ error: `Not enough email quota today: ${todo.length} still to send, ${quotas.reduce((t, x) => t + (x || 0), 0)} left in total. Use Copy message, or send again tomorrow.`, sentEmails: [], left: todo.length }, 400, corsHeaders);
        // The original Apps Script sends one email per request, so send one by one (each answer is known, nothing is guessed).
        // The two accounts work at the same time. An account that runs out of quota stops; the rest stays in `left`.
        const sentEmails = []; let failure = '';
        await Promise.all(plan.map(async (pl) => {
            for (const pe of pl.people) {
                try { await callMail(env, { action: 'email', to: pe.email, ...reminderEmail(d.course, pe) }, pl.index); sentEmails.push(pe.email); }
                catch (e) { failure = failure || `${e.message || e}`; break; }
            }
        }));
        const left = todo.length - sentEmails.length;
        if (failure) return json({ error: `${failure}${sentEmails.length ? '' : ''}`, sent: sentEmails.length, sentEmails, left }, 502, corsHeaders);
        return json({ success: true, sent: sentEmails.length, sentEmails, left, noEmail: d.noEmail }, 200, corsHeaders);
    }
    const getReq = (id) => env.DB.prepare('SELECT * FROM Submission_Requirements WHERE Requirement_ID = ? AND Course_ID = ?').bind(String(id || ''), courseId).first();

    if (request.method === 'GET' && path === '/api/requirements') {
        const rows = ((await env.DB.prepare('SELECT * FROM Submission_Requirements WHERE Course_ID = ? ORDER BY Created_At, Title LIMIT ?').bind(courseId, MAX_REQUIREMENTS).all()).results) || [];
        const sets = new Map(((await env.DB.prepare('SELECT Set_ID, Name FROM Group_Sets WHERE Course_ID = ?').bind(courseId).all()).results || []).map(s => [s.Set_ID, s.Name]));
        const out = [];
        for (const r of rows) {
            const st = await load(env, r);
            out.push({ ...r, SetName: r.Set_ID === INDIVIDUAL ? 'Each student' : r.Set_ID === REPORTING ? 'Reporting groups' : (sets.get(r.Set_ID) || 'Group set'),
                counts: counts(st.parties),
                lateFiles: st.parties.flatMap(p => p.uploads.filter(u => u.late).map(u => u.fileUrl || u.submissionId)),
                dupFiles: st.parties.filter(p => p.duplicate).flatMap(p => p.uploads.map(u => u.fileUrl || u.submissionId)) });
        }
        return json({ success: true, requirements: out }, 200, corsHeaders);
    }

    if (request.method === 'GET' && path === '/api/requirement-status') {
        const r = await getReq(url.searchParams.get('requirementId'));
        if (!r) return json({ error: 'Requirement not found' }, 404, corsHeaders);
        const st = await load(env, r);
        return json({ success: true, requirement: r, counts: counts(st.parties), parties: st.parties, unplaced: st.unplaced, orphans: st.orphans }, 200, corsHeaders);
    }

    if (request.method === 'POST' && path === '/api/requirement-save') {
        const title = String(body.title == null ? '' : body.title).trim();
        const deadline = String(body.deadline || '').trim();
        const setId = String(body.setId || '').trim();
        const notify = body.notify ? 1 : 0;
        if (!title || title.length > 150) return json({ error: 'Title is required (150 characters maximum).' }, 400, corsHeaders);
        if (!TERMS.includes(body.term)) return json({ error: 'Invalid term.' }, 400, corsHeaders);
        if (!CATEGORIES.includes(body.category)) return json({ error: 'Invalid category.' }, 400, corsHeaders);
        if (deadline && deadlineMs(deadline) == null) return json({ error: 'Invalid deadline.' }, 400, corsHeaders);
        if (setId !== INDIVIDUAL && !await setBelongs(env, courseId, setId)) return json({ error: 'Group set not found.' }, 400, corsHeaders);
        if (body.requirementId) {
            if (!await getReq(body.requirementId)) return json({ error: 'Requirement not found' }, 404, corsHeaders);
            await env.DB.prepare('UPDATE Submission_Requirements SET Title = ?, Term = ?, Category = ?, Deadline = ?, Set_ID = ?, Notify = ? WHERE Requirement_ID = ? AND Course_ID = ?')
                .bind(title, body.term, body.category, deadline || null, setId, notify, body.requirementId, courseId).run();
            return json({ success: true, requirementId: body.requirementId }, 200, corsHeaders);
        }
        const n = await env.DB.prepare('SELECT COUNT(*) AS n FROM Submission_Requirements WHERE Course_ID = ?').bind(courseId).first();
        if ((n && n.n) >= MAX_REQUIREMENTS) return json({ error: 'Too many requirements for one class.' }, 400, corsHeaders);
        const id = crypto.randomUUID();
        await env.DB.prepare('INSERT INTO Submission_Requirements (Requirement_ID, Course_ID, Title, Term, Category, Deadline, Set_ID, Notify) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
            .bind(id, courseId, title, body.term, body.category, deadline || null, setId, notify).run();
        return json({ success: true, requirementId: id }, 200, corsHeaders);
    }

    // Close (or reopen) a requirement: closed ones leave the bells, the reminder emails and the students' tag list, and sit under "Closed" on the list.
    if (request.method === 'POST' && path === '/api/requirement-close') {
        if (!await getReq(body.requirementId)) return json({ error: 'Requirement not found' }, 404, corsHeaders);
        const closed = body.closed === false || body.closed === 0 || body.closed === '0' ? 0 : 1;
        await env.DB.prepare('UPDATE Submission_Requirements SET Closed = ? WHERE Requirement_ID = ? AND Course_ID = ?').bind(closed, body.requirementId, courseId).run();
        return json({ success: true, closed: !!closed }, 200, corsHeaders);
    }

    if (request.method === 'POST' && path === '/api/requirement-delete') {
        if (!await getReq(body.requirementId)) return json({ error: 'Requirement not found' }, 404, corsHeaders);
        await env.DB.batch([
            env.DB.prepare('UPDATE Submissions SET Requirement_ID = NULL WHERE Course_ID = ? AND Requirement_ID = ?').bind(courseId, body.requirementId),
            env.DB.prepare('DELETE FROM Submission_Requirements WHERE Requirement_ID = ? AND Course_ID = ?').bind(body.requirementId, courseId)
        ]);
        return json({ success: true }, 200, corsHeaders);
    }

    if (request.method === 'POST' && path === '/api/link-submission') {
        const sub = await env.DB.prepare('SELECT Submission_ID, Student_ID, Title, File_URL, Course_ID FROM Submissions WHERE Submission_ID = ?').bind(String(body.submissionId || '')).first();
        if (!sub || sub.Course_ID !== courseId) return json({ error: 'Submission not found' }, 404, corsHeaders);
        const reqId = body.requirementId || null;
        if (reqId) {
            const r = await getReq(reqId);
            if (!r) return json({ error: 'Requirement not found' }, 404, corsHeaders);
            // A second, different upload for the same group or student is a duplicate: say so before linking, unless told to go on.
            if (!body.force) {
                const st = await load(env, r);
                let party = null;
                if (r.Set_ID === INDIVIDUAL) party = st.parties.find(x => x.key === sub.Student_ID) || null;
                else {
                    const g = (await setRows(env, courseId, r.Set_ID)).find(m => m.Student_ID === sub.Student_ID);
                    party = g ? st.parties.find(x => x.key === g.Group_Name) || null : null;
                }
                const mine = party ? party.uploads.filter(u => (u.fileUrl || u.submissionId) !== (sub.File_URL || sub.Submission_ID)) : [];
                if (mine.length) return json({ error: 'This already has an upload.', duplicate: true, existing: mine.map(u => ({ title: u.title, time: u.time })) }, 409, corsHeaders);
            }
        }
        // every member's row of a group upload moves together (same class, file and title)
        if (sub.File_URL) await env.DB.prepare('UPDATE Submissions SET Requirement_ID = ? WHERE Course_ID = ? AND File_URL = ? AND Title = ?').bind(reqId, courseId, sub.File_URL, sub.Title).run();
        else await env.DB.prepare('UPDATE Submissions SET Requirement_ID = ? WHERE Submission_ID = ?').bind(reqId, sub.Submission_ID).run();
        // A requirement with Record Scores passes them to the upload (one assessment per grade box).
        if (reqId) {
            const r2 = await getReq(reqId);
            const links = r2 ? requirementLinks(r2) : {};
            for (const [box, id] of Object.entries(links)) {
                if (!id) continue;
                const col = 'Assess_' + box;
                if (sub.File_URL) await env.DB.prepare(`UPDATE Submissions SET ${col} = ? WHERE Course_ID = ? AND File_URL = ? AND Title = ?`).bind(id, courseId, sub.File_URL, sub.Title).run();
                else await env.DB.prepare(`UPDATE Submissions SET ${col} = ? WHERE Submission_ID = ?`).bind(id, sub.Submission_ID).run();
            }
        }
        return json({ success: true }, 200, corsHeaders);
    }

    // Create (or pick) the Record Scores assessments of a requirement and apply them to every upload linked to it.
    // boxes: { Narrative|Individual|Report: { assessmentId } | { title, maxScore } | null }  (null = stop counting that box; a box left out is unchanged).
    // The old body { assessmentId | title, maxScore } means the requirement's own category box.
    // Grades already given are copied now; later grades follow when the upload is saved, and uploads linked later get the links.
    if (request.method === 'POST' && path === '/api/requirement-record-scores') {
        const r = await getReq(body.requirementId);
        if (!r) return json({ error: 'Requirement not found' }, 404, corsHeaders);
        let boxes = body.boxes && typeof body.boxes === 'object' ? body.boxes : null;
        if (!boxes) {
            if (!CATEGORIES.includes(r.Category)) return json({ error: 'Invalid category.' }, 400, corsHeaders);
            boxes = { [r.Category]: body.assessmentId ? { assessmentId: body.assessmentId } : { title: body.title, maxScore: body.maxScore } };
        }
        const have = requirementLinks(r), next = { ...have }, made = [];
        for (const box of CATEGORIES) {
            if (!Object.prototype.hasOwnProperty.call(boxes, box)) continue;
            const b = boxes[box];
            if (!b) { next[box] = null; continue; }
            let id = String(b.assessmentId || '').trim();
            if (id) {
                const a = await env.DB.prepare('SELECT Assessment_ID FROM Assessments WHERE Assessment_ID = ? AND Course_ID = ?').bind(id, courseId).first();
                if (!a) return json({ error: 'That assessment is not in this class.' }, 400, corsHeaders);
            } else {
                const title = String(b.title || r.Title || '').trim().slice(0, 150), max = parseFloat(b.maxScore);
                if (!title) return json({ error: 'Give the Record Score a title.' }, 400, corsHeaders);
                if (!(max > 0) || max > 1000) return json({ error: 'Maximum score must be greater than 0.' }, 400, corsHeaders);
                id = crypto.randomUUID();
                made.push({ id, box, title, max });
            }
            next[box] = id;
        }
        const used = Object.values(next).filter(Boolean);
        if (new Set(used).size !== used.length) return json({ error: 'Choose a different Record Score for each grade box.' }, 400, corsHeaders);
        for (const m of made) await env.DB.prepare('INSERT INTO Assessments (Assessment_ID, Course_ID, Term, Category, Title, Max_Score, Date) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(m.id, courseId, r.Term, m.box, m.title, m.max, null).run();
        await env.DB.prepare('UPDATE Submission_Requirements SET Assess_Narrative = ?, Assess_Individual = ?, Assess_Report = ?, Assessment_ID = ? WHERE Requirement_ID = ? AND Course_ID = ?').bind(next.Narrative || null, next.Individual || null, next.Report || null, next[r.Category] || null, r.Requirement_ID, courseId).run();
        let copied = 0;
        const rows = ((await env.DB.prepare('SELECT Student_ID, Grade_Narrative, Grade_Individual, Grade_Report FROM Submissions WHERE Course_ID = ? AND Requirement_ID = ?').bind(courseId, r.Requirement_ID).all()).results) || [];
        for (const box of CATEGORIES) {
            if (!Object.prototype.hasOwnProperty.call(boxes, box)) continue;
            const id = next[box];
            await env.DB.prepare(`UPDATE Submissions SET Assess_${box} = ? WHERE Course_ID = ? AND Requirement_ID = ?`).bind(id || null, courseId, r.Requirement_ID).run();
            if (!id) continue;
            const st = []; const seen = new Set();
            for (const x of rows) {
                const v = x['Grade_' + box];
                if (!x.Student_ID || seen.has(x.Student_ID) || v === null || v === undefined || !Number.isFinite(Number(v))) continue;
                seen.add(x.Student_ID);
                st.push(...replaceScoreStatements(env, id, x.Student_ID, Number(v)));
                copied++;
            }
            if (st.length) await env.DB.batch(st);
        }
        const first = made[0] || null;
        return json({ success: true, assessmentId: first ? first.id : (next[r.Category] || null), created: made.length > 0, createdCount: made.length, links: next, uploads: new Set(rows.map(x => x.Student_ID)).size, copied }, 200, corsHeaders);
    }
    return null;
}
