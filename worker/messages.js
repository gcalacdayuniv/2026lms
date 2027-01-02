// worker/messages.js
// Inbox and direct messages (phase 1 of docs/MESSAGING-DESIGN.md): one thread per student-lecturer pair, text + files (Drive), unread counts.
//   GET  /api/inbox                         my conversations (other person, last line, unread) + total unread
//   GET  /api/inbox-unread                  just the numbers (polled for the badge)
//   GET  /api/message-contacts?q=           who I may start a message with (student: lecturers of my classes; lecturer: students of my classes)
//   POST /api/conversation-start {userId, courseId?}   get or create the thread with that person
//   GET  /api/conversation?convId&after=    messages (last 60, or newer than `after`) + what the other person has read
//   POST /api/message-send {convId, body, files:[{name, mimeType, base64}]}
//   POST /api/conversation-read {convId}    mark everything up to now as read
//   POST /api/message-delete {msgId}        delete my own message (it shows "Message deleted")
//   GET  /api/message-file?fileId           a file of a conversation I am in (base64, read through Drive after the membership check)
// Students may also message a classmate (Kind 'peer'); the lecturers of the classes they share are added as silent observers: they read, nobody
// else sees them (not in the member list, no read receipts, no notice in the chat). The disclosure is in the Terms of Use (terms.html, section 5).
// Every handler checks that the caller is a member of the conversation. A student can only start a thread with a lecturer of a class they are
// enrolled in (not archived); a lecturer only with a student of their own classes. Nobody else can message anybody in this phase.
import { json } from './http.js';
import { callGas } from './gas.js';
import { isLecturerRole } from './roles.js';
import { bulletinUnread } from './announcements.js';
import { syncGroupChatsFor } from './group-chats.js';
import { canChat } from './connections.js';
import { sendPush } from './push.js';
import { notifyLive } from './live.js';
import { setRows } from './groups.js';
import { ensureMessaging, ensureCourseRoom, ensureConnections } from './schema.js';

const REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🙏'];
const ROUTES = new Set(['/api/inbox', '/api/inbox-unread', '/api/message-contacts', '/api/conversation-start', '/api/conversation', '/api/message-send', '/api/conversation-read', '/api/message-delete', '/api/message-file', '/api/conversation-files', '/api/message-report', '/api/message-reports', '/api/message-report-handle', '/api/message-search', '/api/message-react']);
const MAX_BODY = 4000, MAX_FILES = 3, MAX_B64 = 5600000, PER_MINUTE = 30, PAGE = 60;
const FILE_TYPES = /\.(png|jpe?g|gif|webp|heic|pdf|docx?|xlsx?|pptx?|csv|txt|zip)$/i;
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
// tell everyone in a conversation (phones open on it refresh); the text is never sent, only which conversation changed
const liveConv = async (env, convId) => {
    const ids = ((await env.DB.prepare("SELECT User_ID FROM Conv_Members WHERE Conv_ID = ? AND Left_At IS NULL").bind(convId).all()).results || []).map(r => r.User_ID);
    await notifyLive(env, ids, { t: 'conv', convId });
};

// Shared with announcements.js: check and store attached files (Drive, folder per conversation / bulletin).
export const checkFiles = (files) => {
    if (files.length > MAX_FILES) return `Attach up to ${MAX_FILES} files per message.`;
    for (const f of files) {
        if (typeof f.base64 !== 'string' || f.base64.length < 4 || f.base64.length > MAX_B64) return 'Each file must be 4 MB or smaller.';
        if (!FILE_TYPES.test(clean(f.name, 120))) return 'That file type is not allowed. Use an image, PDF, Office file, CSV, TXT or ZIP.';
    }
    return null;
};
export const storeFiles = async (env, files, pathParts) => {
    const stored = [];
    for (const f of files) {
        const name = clean(f.name, 120).replace(/[\\/:*?"<>|]/g, '_');
        const mime = clean(f.mimeType, 100) || 'application/octet-stream';
        const gas = await callGas(env, JSON.stringify({ filename: `${Date.now()}_${name}`, mimeType: mime, base64: f.base64, pathParts }));
        if (!gas.fileId) throw new Error('Google Drive did not return a file id.');
        stored.push({ fileId: crypto.randomUUID(), drive: gas.fileId, name, mime, size: Math.floor(f.base64.length * 3 / 4) });
    }
    return stored;
};

export async function handleMessages(request, env, path, url, corsHeaders, user) {
    if (!ROUTES.has(path) || !user) return null;
    await ensureMessaging(env);
    await ensureCourseRoom(env);
    await ensureConnections(env);
    const me = user.id;
    const q = url.searchParams;
    const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
    const now = new Date().toISOString();

    const person = async (id) => env.DB.prepare("SELECT User_ID, Name, Avatar, role FROM Users WHERE User_ID = ?").bind(id).first();
    const isLecturerRow = (r) => isLecturerRole(r && r.role);
    const shape = (r) => ({ id: r.User_ID, name: r.Name || '', avatar: r.Avatar || '', role: isLecturerRow(r) ? 'lecturer' : 'student' });

    // classes a student and a lecturer share (the student is enrolled, the class is the lecturer's and not archived)
    const sharedClasses = async (studentId, lecturerId) => (await env.DB.prepare(
        `SELECT c.Course_ID, c.CourseCode FROM Enrollments en JOIN Courses c ON c.Course_ID = en.Course_ID
         WHERE en.Student_ID = ? AND c.Lecturer_ID = ? AND COALESCE(c.Archived, 0) = 0 ORDER BY c.CourseCode`).bind(studentId, lecturerId).all()).results || [];

    // classes two students are both enrolled in (not archived), with each class's lecturer
    const commonClasses = async (a, b) => (await env.DB.prepare(
        `SELECT c.Course_ID, c.CourseCode, c.Lecturer_ID FROM Enrollments x JOIN Enrollments y ON y.Course_ID = x.Course_ID AND y.Student_ID = ? JOIN Courses c ON c.Course_ID = x.Course_ID
         WHERE x.Student_ID = ? AND COALESCE(c.Archived, 0) = 0 ORDER BY c.CourseCode`).bind(b, a).all()).results || [];

    const memberOf = async (convId) => {
        const m = await env.DB.prepare("SELECT Last_Read_Msg_ID, Role, Left_At FROM Conv_Members WHERE Conv_ID = ? AND User_ID = ?").bind(String(convId || ''), me).first();
        if (!m) return null;
        const c = await env.DB.prepare("SELECT * FROM Conversations WHERE Conv_ID = ?").bind(String(convId)).first();
        if (c) { c._role = m.Role || 'member'; c._left = m.Left_At || null; }
        return c;
    };
    const groupShape = (c) => ({ id: '', name: c.Title || c.Group_Name || 'Group', avatar: '', role: 'group' });
    const otherOf = async (convId, c) => {
        if (c && c.Kind === 'group') return groupShape(c);
        if (c && c.Kind === 'peer' && (c._role || c.MyRole) === 'observer') {
            const two = (await env.DB.prepare("SELECT u.Name FROM Conv_Members m JOIN Users u ON u.User_ID = m.User_ID WHERE m.Conv_ID = ? AND m.Role = 'member' ORDER BY u.Name").bind(convId).all()).results || [];
            const nice = (n) => { const p = String(n || '').split(','); return p.length > 1 ? `${p[1].trim()} ${p[0].trim()}` : String(n || ''); };
            return { id: '', name: two.map(r => nice(r.Name)).join(' & '), avatar: '', role: 'group' };
        }
        const o = await env.DB.prepare("SELECT u.User_ID, u.Name, u.Avatar, u.role FROM Conv_Members m JOIN Users u ON u.User_ID = m.User_ID WHERE m.Conv_ID = ? AND m.User_ID <> ? AND m.Role <> 'observer'").bind(convId, me).first();
        return o ? shape(o) : { id: '', name: 'Unknown', avatar: '', role: 'student' };
    };
    const unreadCounts = async () => (await env.DB.prepare(
        `SELECT m.Conv_ID, COUNT(*) AS N FROM Conv_Members cm JOIN Messages m ON m.Conv_ID = cm.Conv_ID AND m.Msg_ID > cm.Last_Read_Msg_ID AND m.Sender_ID <> ? AND m.Deleted_At IS NULL
         WHERE cm.User_ID = ? AND cm.Role <> 'observer' AND cm.Left_At IS NULL GROUP BY m.Conv_ID`).bind(me, me).all()).results || [];

    if (request.method === 'GET' && (path === '/api/inbox-unread' || path === '/api/inbox')) await syncGroupChatsFor(env, user);

    if (request.method === 'GET' && path === '/api/inbox-unread') {
        const rows = await unreadCounts();
        const messages = rows.reduce((a, r) => a + r.N, 0);
        const bulletin = await bulletinUnread(env, user);
        let requests = 0;   // colleague requests waiting for an answer (lecturers)
        if (user.role === 'lecturer') { await ensureConnections(env); requests = (await env.DB.prepare("SELECT COUNT(*) AS n FROM Connections WHERE Addressee_ID = ? AND Status = 'pending'").bind(me).first()).n || 0; }
        return json(corsHeaders, { success: true, unread: messages + bulletin + requests, messages, bulletin, requests, conversations: rows.length });
    }

    if (request.method === 'GET' && path === '/api/inbox') {
        const convs = (await env.DB.prepare(
            `SELECT c.Conv_ID, c.Class_Tag, c.Kind, c.Title, c.Group_Name, c.Last_Message_At, cm.Role AS MyRole, cm.Left_At FROM Conv_Members cm JOIN Conversations c ON c.Conv_ID = cm.Conv_ID WHERE cm.User_ID = ? ORDER BY COALESCE(c.Last_Message_At, c.Created_At) DESC LIMIT 200`).bind(me).all()).results || [];
        const unread = new Map((await unreadCounts()).map(r => [r.Conv_ID, r.N]));
        const out = [];
        for (const c of convs) {
            const last = await env.DB.prepare("SELECT Msg_ID, Sender_ID, Plan_ID, Body, Created_At, Deleted_At, (SELECT COUNT(*) FROM Message_Files f WHERE f.Msg_ID = Messages.Msg_ID) AS Files FROM Messages WHERE Conv_ID = ? ORDER BY Msg_ID DESC LIMIT 1").bind(c.Conv_ID).first();
            out.push({
                convId: c.Conv_ID, classTag: c.Class_Tag || '', other: await otherOf(c.Conv_ID, c), kind: c.Kind === 'group' ? 'group' : 'direct', observer: c.MyRole === 'observer', left: !!c.Left_At, unread: unread.get(c.Conv_ID) || 0,
                last: last ? { mine: last.Sender_ID === me, body: last.Deleted_At ? '' : clean(last.Body, 140) || (last.Plan_ID ? 'Shared a Course Plan' : ''), deleted: !!last.Deleted_At, files: last.Files || 0, at: last.Created_At } : null
            });
        }
        return json(corsHeaders, { success: true, conversations: out, unread: [...unread.values()].reduce((a, b) => a + b, 0) });
    }

    if (request.method === 'GET' && path === '/api/message-contacts') {
        const term = `%${clean(q.get('q'), 60).toLowerCase()}%`;
        let rows;
        if (user.role === 'student') {
            rows = (await env.DB.prepare(
                `SELECT u.User_ID, u.Name, u.Avatar, u.role, GROUP_CONCAT(DISTINCT c.CourseCode) AS Classes FROM Enrollments en JOIN Courses c ON c.Course_ID = en.Course_ID JOIN Users u ON u.User_ID = c.Lecturer_ID
                 WHERE en.Student_ID = ? AND COALESCE(c.Archived, 0) = 0 AND LOWER(u.Name) LIKE ? GROUP BY u.User_ID ORDER BY u.Name LIMIT 50`).bind(me, term).all()).results || [];
        } else {
            rows = (await env.DB.prepare(
                `SELECT u.User_ID, u.Name, u.Avatar, u.role, GROUP_CONCAT(DISTINCT c.CourseCode) AS Classes FROM Courses c JOIN Enrollments en ON en.Course_ID = c.Course_ID JOIN Users u ON u.User_ID = en.Student_ID
                 WHERE c.Lecturer_ID = ? AND COALESCE(c.Archived, 0) = 0 AND (LOWER(u.Name) LIKE ? OR LOWER(COALESCE(u.Student_Number, '')) LIKE ?) GROUP BY u.User_ID ORDER BY u.Name LIMIT 50`).bind(me, term, term).all()).results || [];
        }
        let mates = [];
        if (user.role === 'lecturer') {   // colleagues (and, for an Admin, any lecturer when searching by name)
            const tq = clean(q.get('q'), 60);
            const colleagues = (await env.DB.prepare(
                `SELECT u.User_ID, u.Name, u.Avatar, u.role FROM Connections cn JOIN Users u ON u.User_ID = CASE WHEN cn.Requester_ID = ? THEN cn.Addressee_ID ELSE cn.Requester_ID END
                 WHERE cn.Status = 'accepted' AND (cn.Requester_ID = ? OR cn.Addressee_ID = ?) AND LOWER(u.Name) LIKE ? ORDER BY u.Name LIMIT 30`).bind(me, me, me, term).all()).results || [];
            mates = colleagues.map(r => ({ ...r, Classes: 'Colleague' }));
            if (user.admin && tq.length >= 2) {
                const all = (await env.DB.prepare("SELECT User_ID, Name, Avatar, role FROM Users WHERE LOWER(role) = 'lecturer' AND User_ID <> ? AND COALESCE(account_status, 'Active') = 'Active' AND LOWER(Name) LIKE ? ORDER BY Name LIMIT 30").bind(me, term).all()).results || [];
                for (const r of all) if (!mates.some(m => m.User_ID === r.User_ID) && await canChat(env, me, r.User_ID, true)) mates.push({ ...r, Classes: 'Lecturer' });
            }
        }
        if (user.role === 'student' && clean(q.get('q'), 60).length >= 2) {   // classmates only when searching by name (the roster is not listed)
            mates = (await env.DB.prepare(
                `SELECT u.User_ID, u.Name, u.Avatar, u.role, GROUP_CONCAT(DISTINCT c.CourseCode) AS Classes FROM Enrollments e1 JOIN Enrollments e2 ON e2.Course_ID = e1.Course_ID AND e2.Student_ID <> e1.Student_ID
                 JOIN Courses c ON c.Course_ID = e1.Course_ID JOIN Users u ON u.User_ID = e2.Student_ID
                 WHERE e1.Student_ID = ? AND COALESCE(c.Archived, 0) = 0 AND LOWER(u.Name) LIKE ? GROUP BY u.User_ID ORDER BY u.Name LIMIT 30`).bind(me, term).all()).results || [];
        }
        return json(corsHeaders, { success: true, contacts: [...rows, ...mates].map(r => ({ ...shape(r), classes: r.Classes ? String(r.Classes).split(',') : [] })) });
    }

    // student <-> classmate: a private-looking thread; the lecturers of the shared classes read it as silent observers
    const startPeer = async (other) => {
        const shared = await commonClasses(me, other.User_ID);
        if (!shared.length) return json(corsHeaders, { error: 'You can only message classmates of your own classes.' }, 403);
        const key = [me, other.User_ID].sort().join('|');
        let conv = await env.DB.prepare("SELECT Conv_ID FROM Conversations WHERE Pair_Key = ?").bind(key).first();
        const ops = [];
        if (!conv) {
            const convId = crypto.randomUUID();
            ops.push(env.DB.prepare("INSERT INTO Conversations (Conv_ID, Kind, Pair_Key, Class_Tag, Created_By, Created_At) VALUES (?, 'peer', ?, ?, ?, ?)").bind(convId, key, shared[0].CourseCode, me, now),
                env.DB.prepare("INSERT INTO Conv_Members (Conv_ID, User_ID, Role, Joined_At) VALUES (?, ?, 'member', ?)").bind(convId, me, now),
                env.DB.prepare("INSERT INTO Conv_Members (Conv_ID, User_ID, Role, Joined_At) VALUES (?, ?, 'member', ?)").bind(convId, other.User_ID, now));
            conv = { Conv_ID: convId };
        }
        const have = new Set(((await env.DB.prepare("SELECT User_ID FROM Conv_Members WHERE Conv_ID = ?").bind(conv.Conv_ID).all()).results || []).map(r => r.User_ID));
        for (const lid of new Set(shared.map(c => c.Lecturer_ID))) if (!have.has(lid)) ops.push(env.DB.prepare("INSERT INTO Conv_Members (Conv_ID, User_ID, Role, Joined_At) VALUES (?, ?, 'observer', ?)").bind(conv.Conv_ID, lid, now));
        if (ops.length) await env.DB.batch(ops);
        return json(corsHeaders, { success: true, convId: conv.Conv_ID, other: shape(other) });
    };

    if (request.method === 'POST' && path === '/api/conversation-start') {
        const other = await person(String(body.userId || ''));
        if (!other || other.User_ID === me) return json(corsHeaders, { error: 'Choose the person to message.' }, 400);
        const meRow = await person(me);
        if (isLecturerRow(meRow) && isLecturerRow(other)) {   // lecturer <-> lecturer: colleagues only (an Admin may write to any lecturer)
            if (!(await canChat(env, me, other.User_ID, !!user.admin))) return json(corsHeaders, { error: 'You can message a lecturer after they accept you as a colleague.' }, 403);
            const lkey = [me, other.User_ID].sort().join('|');
            let lc = await env.DB.prepare("SELECT Conv_ID FROM Conversations WHERE Pair_Key = ?").bind(lkey).first();
            if (!lc) {
                const convId = crypto.randomUUID();
                await env.DB.batch([
                    env.DB.prepare("INSERT INTO Conversations (Conv_ID, Kind, Pair_Key, Class_Tag, Created_By, Created_At) VALUES (?, 'direct', ?, ?, ?, ?)").bind(convId, lkey, '', me, now),
                    env.DB.prepare("INSERT INTO Conv_Members (Conv_ID, User_ID, Role, Joined_At) VALUES (?, ?, 'member', ?)").bind(convId, me, now),
                    env.DB.prepare("INSERT INTO Conv_Members (Conv_ID, User_ID, Role, Joined_At) VALUES (?, ?, 'member', ?)").bind(convId, other.User_ID, now)
                ]);
                lc = { Conv_ID: convId };
            }
            return json(corsHeaders, { success: true, convId: lc.Conv_ID, other: shape(other) });
        }
        if (!isLecturerRow(meRow) && !isLecturerRow(other)) return startPeer(other);
        const studentId = isLecturerRow(meRow) ? other.User_ID : me, lecturerId = isLecturerRow(meRow) ? me : other.User_ID;
        const shared = await sharedClasses(studentId, lecturerId);
        const key = [me, other.User_ID].sort().join('|');
        let conv = await env.DB.prepare("SELECT Conv_ID FROM Conversations WHERE Pair_Key = ?").bind(key).first();
        if (!conv) {
            if (!shared.length) return json(corsHeaders, { error: 'You can only message a lecturer or student of your own classes.' }, 403);
            const tag = (body.courseId && shared.find(c => c.Course_ID === body.courseId)) || shared[0];
            const convId = crypto.randomUUID();
            await env.DB.batch([
                env.DB.prepare("INSERT INTO Conversations (Conv_ID, Kind, Pair_Key, Class_Tag, Created_By, Created_At) VALUES (?, 'direct', ?, ?, ?, ?)").bind(convId, key, tag.CourseCode, me, now),
                env.DB.prepare("INSERT INTO Conv_Members (Conv_ID, User_ID, Role, Joined_At) VALUES (?, ?, 'member', ?)").bind(convId, me, now),
                env.DB.prepare("INSERT INTO Conv_Members (Conv_ID, User_ID, Role, Joined_At) VALUES (?, ?, 'member', ?)").bind(convId, other.User_ID, now)
            ]);
            conv = { Conv_ID: convId };
        }
        return json(corsHeaders, { success: true, convId: conv.Conv_ID, other: shape(other) });
    }

    if (request.method === 'GET' && path === '/api/conversation') {
        const conv = await memberOf(q.get('convId'));
        if (!conv) return json(corsHeaders, { error: 'Conversation not found.' }, 404);
        const after = Number(q.get('after')) || 0;
        const upTo = conv._left || '9999';   // someone who left the group reads only up to the day they left
        const rows = after
            ? (await env.DB.prepare("SELECT * FROM Messages WHERE Conv_ID = ? AND Msg_ID > ? AND Created_At <= ? ORDER BY Msg_ID ASC LIMIT 200").bind(conv.Conv_ID, after, upTo).all()).results || []
            : ((await env.DB.prepare("SELECT * FROM Messages WHERE Conv_ID = ? AND Created_At <= ? ORDER BY Msg_ID DESC LIMIT ?").bind(conv.Conv_ID, upTo, PAGE).all()).results || []).reverse();
        const isGroup = conv.Kind === 'group';
        const senders = new Map();
        if (isGroup) for (const id of new Set(rows.map(r => r.Sender_ID))) senders.set(id, (await env.DB.prepare("SELECT Name FROM Users WHERE User_ID = ?").bind(id).first() || {}).Name || '');
        const people = ((await env.DB.prepare("SELECT m.User_ID, m.Role, m.Last_Read_Msg_ID AS Rd, u.Name, u.Avatar, u.role AS URole FROM Conv_Members m JOIN Users u ON u.User_ID = m.User_ID WHERE m.Conv_ID = ? AND m.Left_At IS NULL ORDER BY u.Name").bind(conv.Conv_ID).all()).results || [])
            .filter(r => conv._role === 'observer' || r.Role !== 'observer')   // an observer leaves no trace: the others never see them listed or as a reader
            .map(r => ({ id: r.User_ID, name: r.Name || '', avatar: r.Avatar || '', role: isLecturerRole(r.URole) ? 'lecturer' : 'student', observer: r.Role === 'observer', me: r.User_ID === me, read: r.Rd || 0 }));
        const members = isGroup ? ((await env.DB.prepare("SELECT u.Name FROM Conv_Members m JOIN Users u ON u.User_ID = m.User_ID WHERE m.Conv_ID = ? AND m.Role = 'member' AND m.Left_At IS NULL ORDER BY u.Name").bind(conv.Conv_ID).all()).results || []).map(r => r.Name) : [];
        const ids = rows.map(r => r.Msg_ID);
        const files = ids.length ? ((await env.DB.prepare(`SELECT File_ID, Msg_ID, Name, Mime, Size FROM Message_Files WHERE Msg_ID IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results || []) : [];
        const otherRead = await env.DB.prepare("SELECT Last_Read_Msg_ID AS r FROM Conv_Members WHERE Conv_ID = ? AND User_ID <> ? AND Role <> 'observer'").bind(conv.Conv_ID, me).first();
        const mine = await env.DB.prepare("SELECT Last_Read_Msg_ID AS r FROM Conv_Members WHERE Conv_ID = ? AND User_ID = ?").bind(conv.Conv_ID, me).first();
        // reactions of the newest messages (so a change on an older one shows on the next poll) and the plan cards in this page
        const rx = ((await env.DB.prepare("SELECT r.Msg_ID, r.User_ID, r.Emoji FROM Message_Reactions r WHERE r.Msg_ID IN (SELECT Msg_ID FROM Messages WHERE Conv_ID = ? ORDER BY Msg_ID DESC LIMIT 60)").bind(conv.Conv_ID).all()).results || []);
        const reactions = {};
        for (const r of rx) { const a = (reactions[r.Msg_ID] = reactions[r.Msg_ID] || {}); const e = (a[r.Emoji] = a[r.Emoji] || { emoji: r.Emoji, count: 0, mine: false }); e.count++; if (r.User_ID === me) e.mine = true; }
        const planIds = [...new Set(rows.map(r => r.Plan_ID).filter(Boolean))];
        const plans = new Map();
        for (const id of planIds) { const t = await env.DB.prepare("SELECT Template_ID, Name, Course_Code FROM Plan_Templates WHERE Template_ID = ?").bind(id).first(); if (t) plans.set(id, { id: t.Template_ID, name: t.Name, code: t.Course_Code || '' }); }
        return json(corsHeaders, {
            success: true, convId: conv.Conv_ID, classTag: conv.Class_Tag || '', other: await otherOf(conv.Conv_ID, conv), otherRead: isGroup ? 0 : (otherRead ? otherRead.r : 0), myRead: mine ? mine.r : 0,
            kind: isGroup ? 'group' : conv.Kind === 'peer' ? 'peer' : 'direct', myRole: conv._role, left: !!conv._left, members, people,
            reactions: Object.fromEntries(Object.entries(reactions).map(([k, v]) => [k, Object.values(v)])),
            messages: rows.map(r => ({
                plan: r.Plan_ID ? (plans.get(r.Plan_ID) || { id: '', name: '', gone: true }) : null,
                system: r.Kind === 'system', senderName: isGroup ? (senders.get(r.Sender_ID) || '') : '',
                id: r.Msg_ID, mine: r.Sender_ID === me, body: r.Deleted_At ? '' : (r.Body || ''), deleted: !!r.Deleted_At, at: r.Created_At,
                files: r.Deleted_At ? [] : files.filter(f => f.Msg_ID === r.Msg_ID).map(f => ({ fileId: f.File_ID, name: f.Name, mimeType: f.Mime, size: f.Size }))
            }))
        });
    }

    // Search inside my chats (text only; deleted messages, system lines and chats I left are left out)
    if (request.method === 'GET' && path === '/api/message-search') {
        const term = clean(url.searchParams.get('q'), 60).toLowerCase();
        if (term.length < 2) return json(corsHeaders, { success: true, hits: [] });
        const like = '%' + term.replace(/[\\%_]/g, (c) => '\\' + c) + '%';
        const rows = (await env.DB.prepare(
            `SELECT m.Msg_ID, m.Conv_ID, m.Sender_ID, m.Body, m.Created_At FROM Messages m JOIN Conv_Members cm ON cm.Conv_ID = m.Conv_ID AND cm.User_ID = ?
             WHERE cm.Left_At IS NULL AND m.Deleted_At IS NULL AND m.Kind IS NULL AND LOWER(m.Body) LIKE ? ESCAPE '\\' ORDER BY m.Msg_ID DESC LIMIT 25`).bind(me, like).all()).results || [];
        const hits = rows.map(r => {
            const body = String(r.Body || ''), at = Math.max(0, body.toLowerCase().indexOf(term));
            const start = Math.max(0, at - 30);
            return { msgId: r.Msg_ID, convId: r.Conv_ID, mine: r.Sender_ID === me, createdAt: r.Created_At, snippet: (start ? '...' : '') + body.slice(start, start + 120).replace(/\s+/g, ' ') + (start + 120 < body.length ? '...' : '') };
        });
        return json(corsHeaders, { success: true, hits });
    }

    if (request.method === 'POST' && path === '/api/message-send') {
        const conv = await memberOf(body.convId);
        if (!conv) return json(corsHeaders, { error: 'Conversation not found.' }, 404);
        const text = clean(body.body, MAX_BODY + 1);
        if (text.length > MAX_BODY) return json(corsHeaders, { error: `A message can have up to ${MAX_BODY} characters.` }, 400);
        const files = Array.isArray(body.files) ? body.files : [];
        const planId = clean(body.planId, 80);
        if (!text && !files.length && !planId) return json(corsHeaders, { error: 'Type a message or attach a file.' }, 400);
        if (files.length > MAX_FILES) return json(corsHeaders, { error: `Attach up to ${MAX_FILES} files per message.` }, 400);
        for (const f of files) {
            if (typeof f.base64 !== 'string' || f.base64.length < 4 || f.base64.length > MAX_B64) return json(corsHeaders, { error: 'Each file must be 4 MB or smaller.' }, 400);
            if (!FILE_TYPES.test(clean(f.name, 120))) return json(corsHeaders, { error: 'That file type is not allowed. Use an image, PDF, Office file, CSV, TXT or ZIP.' }, 400);
        }
        const meRow = await person(me);
        const lecturerSide = isLecturerRow(meRow);
        if (conv.Kind === 'peer') {
            if (conv._role !== 'member') return json(corsHeaders, { error: 'You are only reading this chat.' }, 403);
            const mate = await otherOf(conv.Conv_ID, conv);
            if (!(await commonClasses(me, mate.id)).length) return json(corsHeaders, { error: 'You no longer share a class with this person, so you cannot send a message. You can still read the thread.' }, 403);
        } else if (conv.Kind === 'group') {
            // a group chat: I must be a member (not the silent observer, not someone who left), the chat must be on, and I must still be in the group
            if (conv._role !== 'member' || conv._left) return json(corsHeaders, { error: conv._role === 'observer' ? 'You are only reading this chat. Tap "Join chat" to write.' : 'You are no longer in this group, so you cannot send a message.' }, 403);
            const on = await env.DB.prepare("SELECT 1 AS x FROM Group_Chats_On WHERE Course_ID = ? AND Set_ID = ?").bind(conv.Grp_Course, conv.Set_ID).first();
            const course = await env.DB.prepare("SELECT Lecturer_ID FROM Courses WHERE Course_ID = ? AND COALESCE(Archived, 0) = 0").bind(conv.Grp_Course).first();
            const inGroup = lecturerSide ? !!course && course.Lecturer_ID === me : (await setRows(env, conv.Grp_Course, conv.Set_ID)).some(r => r.Student_ID === me && r.Group_Name === conv.Group_Name);
            if (!on || !course || !inGroup) return json(corsHeaders, { error: 'This group chat is closed, so you cannot send a message. You can still read it.' }, 403);
        } else {
        const other = await otherOf(conv.Conv_ID, conv);
        if (lecturerSide && other.role === 'lecturer') {
            if (!(await canChat(env, me, other.id, !!user.admin))) return json(corsHeaders, { error: 'You are no longer colleagues, so you cannot send a message. You can still read the thread.' }, 403);
        } else
        if (!(await sharedClasses(lecturerSide ? other.id : me, lecturerSide ? me : other.id)).length) return json(corsHeaders, { error: 'You no longer share a class with this person, so you cannot send a message. You can still read the thread.' }, 403);
        }
        let planShareWith = null;
        if (planId) {   // a Course Plan card: only in a chat between two lecturers, only a plan I own; it is shared with the other lecturer
            const other = conv.Kind === 'direct' ? await otherOf(conv.Conv_ID, conv) : null;
            if (!lecturerSide || !other || other.role !== 'lecturer') return json(corsHeaders, { error: 'Plans can be sent in a chat with a colleague.' }, 400);
            const t = await env.DB.prepare("SELECT Template_ID, User_ID FROM Plan_Templates WHERE Template_ID = ?").bind(planId).first();
            if (!t || t.User_ID !== me) return json(corsHeaders, { error: 'You can send only a plan you wrote yourself.' }, 403);
            planShareWith = other.id;
        }
        const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM Messages WHERE Sender_ID = ? AND Created_At > ?").bind(me, new Date(Date.now() - 60000).toISOString()).first();
        if (recent.n >= PER_MINUTE) return json(corsHeaders, { error: 'You are sending too fast. Wait a moment.' }, 429);

        const stored = [];
        for (const f of files) {
            if (!env.GAS_WEBHOOK_URL) return json(corsHeaders, { error: 'Files cannot be sent right now (Drive is not set up).' }, 503);
            const name = clean(f.name, 120).replace(/[\\/:*?"<>|]/g, '_');
            const mime = clean(f.mimeType, 100) || 'application/octet-stream';
            const gas = await callGas(env, JSON.stringify({ filename: `${Date.now()}_${name}`, mimeType: mime, base64: f.base64, pathParts: ['Messages', conv.Conv_ID] }));
            if (!gas.fileId) throw new Error('Google Drive did not return a file id.');
            stored.push({ fileId: crypto.randomUUID(), drive: gas.fileId, name, mime, size: Math.floor(f.base64.length * 3 / 4) });
        }
        const ins = await env.DB.prepare("INSERT INTO Messages (Conv_ID, Sender_ID, Body, Created_At, Plan_ID) VALUES (?, ?, ?, ?, ?) RETURNING Msg_ID").bind(conv.Conv_ID, me, text || null, now, planId || null).first();
        const msgId = ins.Msg_ID;
        const ops = stored.map(f => env.DB.prepare("INSERT INTO Message_Files (File_ID, Msg_ID, Drive_File_ID, Name, Mime, Size) VALUES (?, ?, ?, ?, ?, ?)").bind(f.fileId, msgId, f.drive, f.name, f.mime, f.size));
        ops.push(env.DB.prepare("UPDATE Conversations SET Last_Message_At = ? WHERE Conv_ID = ?").bind(now, conv.Conv_ID),
            env.DB.prepare("UPDATE Conv_Members SET Last_Read_Msg_ID = ? WHERE Conv_ID = ? AND User_ID = ?").bind(msgId, conv.Conv_ID, me));
        if (planShareWith) ops.push(env.DB.prepare("INSERT OR IGNORE INTO Plan_Shares (Template_ID, Lecturer_ID) VALUES (?, ?)").bind(planId, planShareWith));
        await env.DB.batch(ops);
        // notify the other members (not me, not the silent observer, not someone who left or muted); the text is never sent
        const others = ((await env.DB.prepare("SELECT User_ID FROM Conv_Members WHERE Conv_ID = ? AND User_ID <> ? AND Role = 'member' AND Left_At IS NULL AND COALESCE(Muted, 0) = 0").bind(conv.Conv_ID, me).all()).results || []).map(r => r.User_ID);
        const given = String(meRow && meRow.Name || '').split(',').reverse().map(x => x.trim()).filter(Boolean).join(' ') || 'Someone';
        await liveConv(env, conv.Conv_ID);
        await sendPush(env, others, { title: conv.Kind === 'group' ? `${given} in ${conv.Group_Name || 'your group'}` : given, body: planId ? 'Shared a Course Plan' : 'Sent you a message', url: './', tag: 'conv-' + conv.Conv_ID });
        return json(corsHeaders, { success: true, id: msgId, at: now, files: stored.map(f => ({ fileId: f.fileId, name: f.name, mimeType: f.mime, size: f.size })) }, 201);
    }

    // React to a message: one reaction per person; the same emoji again removes it, another one replaces it. Observers only read.
    if (request.method === 'POST' && path === '/api/message-react') {
        const m = await env.DB.prepare("SELECT Msg_ID, Conv_ID, Deleted_At, Kind FROM Messages WHERE Msg_ID = ?").bind(Number(body.msgId) || 0).first();
        const conv = m ? await memberOf(m.Conv_ID) : null;
        if (!m || !conv) return json(corsHeaders, { error: 'Message not found.' }, 404);
        if (conv._role !== 'member' || conv._left) return json(corsHeaders, { error: 'You are only reading this chat.' }, 403);
        if (m.Deleted_At || m.Kind === 'system') return json(corsHeaders, { error: 'You cannot react to this message.' }, 400);
        const emoji = String(body.emoji || '');
        if (!REACTIONS.includes(emoji)) return json(corsHeaders, { error: 'Choose one of the reactions.' }, 400);
        const cur = await env.DB.prepare("SELECT Emoji FROM Message_Reactions WHERE Msg_ID = ? AND User_ID = ?").bind(m.Msg_ID, me).first();
        if (cur && cur.Emoji === emoji) await env.DB.prepare("DELETE FROM Message_Reactions WHERE Msg_ID = ? AND User_ID = ?").bind(m.Msg_ID, me).run();
        else await env.DB.prepare("INSERT OR REPLACE INTO Message_Reactions (Msg_ID, User_ID, Emoji, Created_At) VALUES (?, ?, ?, ?)").bind(m.Msg_ID, me, emoji, now).run();
        await liveConv(env, m.Conv_ID);
        return json(corsHeaders, { success: true });
    }

    if (request.method === 'POST' && path === '/api/conversation-read') {
        const conv = await memberOf(body.convId);
        if (!conv) return json(corsHeaders, { error: 'Conversation not found.' }, 404);
        await env.DB.prepare("UPDATE Conv_Members SET Last_Read_Msg_ID = COALESCE((SELECT MAX(Msg_ID) FROM Messages WHERE Conv_ID = ?), 0) WHERE Conv_ID = ? AND User_ID = ?").bind(conv.Conv_ID, conv.Conv_ID, me).run();
        await liveConv(env, conv.Conv_ID);   // the others see "seen" at once
        return json(corsHeaders, { success: true });
    }

    if (request.method === 'POST' && path === '/api/message-delete') {
        const m = await env.DB.prepare("SELECT Msg_ID, Conv_ID, Sender_ID FROM Messages WHERE Msg_ID = ? AND Kind IS NULL").bind(Number(body.msgId) || 0).first();
        if (!m || m.Sender_ID !== me || !(await memberOf(m.Conv_ID))) return json(corsHeaders, { error: 'You can only delete your own messages.' }, 403);
        await env.DB.prepare("UPDATE Messages SET Deleted_At = ?, Body = NULL WHERE Msg_ID = ?").bind(now, m.Msg_ID).run();
        await liveConv(env, m.Conv_ID);
        return json(corsHeaders, { success: true });
    }

    if (request.method === 'GET' && path === '/api/conversation-files') {
        const conv = await memberOf(q.get('convId'));
        if (!conv) return json(corsHeaders, { error: 'Conversation not found.' }, 404);
        const rows = (await env.DB.prepare(
            `SELECT f.File_ID, f.Name, f.Mime, f.Size, m.Created_At, m.Sender_ID FROM Message_Files f JOIN Messages m ON m.Msg_ID = f.Msg_ID
             WHERE m.Conv_ID = ? AND m.Deleted_At IS NULL AND m.Created_At <= ? ORDER BY m.Msg_ID DESC LIMIT 200`).bind(conv.Conv_ID, conv._left || '9999').all()).results || [];
        const names = new Map();
        for (const id of new Set(rows.map(r => r.Sender_ID))) names.set(id, (await person(id) || {}).Name || '');
        return json(corsHeaders, { success: true, files: rows.map(r => ({ fileId: r.File_ID, name: r.Name, mimeType: r.Mime, size: r.Size, at: r.Created_At, from: names.get(r.Sender_ID) || '' })) });
    }

    if (request.method === 'POST' && path === '/api/message-report') {
        const conv = await memberOf(body.convId);
        if (!conv) return json(corsHeaders, { error: 'Conversation not found.' }, 404);
        const reason = clean(body.reason, 40), note = clean(body.note, 500);
        if (!['Harassment or bullying', 'Inappropriate content', 'Spam', 'Other'].includes(reason)) return json(corsHeaders, { error: 'Choose a reason.' }, 400);
        let msgId = null;
        if (body.msgId) {
            const m = await env.DB.prepare("SELECT Msg_ID FROM Messages WHERE Msg_ID = ? AND Conv_ID = ?").bind(Number(body.msgId) || 0, conv.Conv_ID).first();
            if (!m) return json(corsHeaders, { error: 'Message not found.' }, 404);
            msgId = m.Msg_ID;
        }
        const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM Message_Reports WHERE Reporter_ID = ? AND Created_At > ?").bind(me, new Date(Date.now() - 3600000).toISOString()).first();
        if (recent.n >= 10) return json(corsHeaders, { error: 'You have sent many reports in the last hour. Please wait.' }, 429);
        await env.DB.prepare("INSERT INTO Message_Reports (Report_ID, Conv_ID, Msg_ID, Reporter_ID, Reason, Note, Created_At) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(crypto.randomUUID(), conv.Conv_ID, msgId, me, reason, note || null, now).run();
        return json(corsHeaders, { success: true }, 201);
    }

    // Admin only: the reports, each with the reported message and the few before it for context
    if (path === '/api/message-reports' || path === '/api/message-report-handle') {
        if (!user.admin) return json(corsHeaders, { error: 'Only an Admin can review message reports.' }, 403);
        if (request.method === 'POST') {
            await env.DB.prepare("UPDATE Message_Reports SET Handled_At = ?, Handled_By = ? WHERE Report_ID = ? AND Handled_At IS NULL").bind(now, me, String(body.reportId || '')).run();
            return json(corsHeaders, { success: true });
        }
        const reps = (await env.DB.prepare("SELECT * FROM Message_Reports ORDER BY (Handled_At IS NOT NULL), Created_At DESC LIMIT 100").all()).results || [];
        const out = [];
        for (const r of reps) {
            const c = await env.DB.prepare("SELECT Kind, Title, Class_Tag FROM Conversations WHERE Conv_ID = ?").bind(r.Conv_ID).first() || {};
            const ctx = r.Msg_ID ? ((await env.DB.prepare("SELECT m.Msg_ID, m.Body, m.Deleted_At, m.Created_At, u.Name FROM Messages m JOIN Users u ON u.User_ID = m.Sender_ID WHERE m.Conv_ID = ? AND m.Msg_ID <= ? ORDER BY m.Msg_ID DESC LIMIT 4").bind(r.Conv_ID, r.Msg_ID).all()).results || []).reverse() : [];
            out.push({
                id: r.Report_ID, reason: r.Reason, note: r.Note || '', at: r.Created_At, handled: !!r.Handled_At, reporter: (await person(r.Reporter_ID) || {}).Name || '',
                chat: c.Kind === 'group' ? `${c.Title} (${c.Class_Tag})` : 'Direct message', reportedMsgId: r.Msg_ID,
                context: ctx.map(m => ({ id: m.Msg_ID, from: m.Name, body: m.Deleted_At ? '(deleted)' : (m.Body || '(file)'), at: m.Created_At }))
            });
        }
        return json(corsHeaders, { success: true, reports: out });
    }

    if (request.method === 'GET' && path === '/api/message-file') {
        const f = await env.DB.prepare("SELECT f.*, m.Conv_ID, m.Deleted_At FROM Message_Files f JOIN Messages m ON m.Msg_ID = f.Msg_ID WHERE f.File_ID = ?").bind(clean(q.get('fileId'), 64)).first();
        if (!f || f.Deleted_At || !(await memberOf(f.Conv_ID))) return json(corsHeaders, { error: 'File not found.' }, 404);
        const gas = await callGas(env, JSON.stringify({ action: 'read', fileId: f.Drive_File_ID, anyType: true }));
        if (!gas.base64) throw new Error('Google Drive did not return the file.');
        return json(corsHeaders, { success: true, name: f.Name, mimeType: f.Mime, base64: gas.base64 });
    }
    return null;
}
