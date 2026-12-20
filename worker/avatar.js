// worker/avatar.js
// Profile photos after registration.
//   Lecturers (and admins) change their own photo at once.
//   A student's new photo is only a REQUEST: Users.Avatar stays as it is until a lecturer of that student approves it, and while a request
//   is waiting the student cannot send another one. A denied request (with an optional reason) lets the student send a new photo.
//
//   POST /api/avatar-update     { userId, avatarBase64 }  -> lecturer: { avatar }   student: { pending: true }  (409 while one is waiting)
//   GET  /api/avatar-status     ?userId                   -> { avatar, pending: {requestId, newAvatar, requestedAt}|null, last: {status, reason, decidedAt, requestId}|null }
//   GET  /api/avatar-requests   ?lecturerId               -> { requests: [{ requestId, userId, name, studentNumber, program, currentAvatar, newAvatar, requestedAt }] }
//   POST /api/avatar-decide     { photoRequestId, approve, reason?, lecturerId? }   (lecturer-only; the check "this student is in one of my classes" is here,
//                                because a student can have several lecturers, so it cannot be one OWNER_SQL owner; an admin may answer any request)
import { json } from './http.js';
import { callGas } from './gas.js';
import { ensureAvatarRequests } from './schema.js';
import { isAdminRole, isLecturerRole } from './roles.js';

const MAX_AVATAR_B64 = 8000000;   // the app shrinks pictures to about 150 KB before sending
const MAX_REASON = 200;

const sectionOf = (u) => [u.Program_Course, u.Program_Year, u.Program_Section].map(x => String(x || '').trim()).filter(Boolean).join(' ');

// Does this lecturer own a class the student is enrolled in?
const teaches = async (env, lecturerId, studentId) => !!(await env.DB.prepare(
    'SELECT 1 AS ok FROM Enrollments en JOIN Courses c ON c.Course_ID = en.Course_ID WHERE en.Student_ID = ? AND c.Lecturer_ID = ? LIMIT 1'
).bind(studentId, lecturerId).first());

// Waiting requests this lecturer may answer (every request for an admin). Also used for the bell count.
export async function pendingRequestsFor(env, lecturerId, admin = false) {
    await ensureAvatarRequests(env);
    const base = `SELECT r.Request_ID, r.User_ID, r.New_Avatar, r.Requested_At, u.Name, u.Student_Number, u.Avatar, u.Program_Course, u.Program_Year, u.Program_Section
                  FROM Avatar_Requests r JOIN Users u ON u.User_ID = r.User_ID WHERE r.Status = 'Pending'`;
    const sql = admin
        ? `${base} ORDER BY r.Requested_At LIMIT 200`
        : `${base} AND EXISTS (SELECT 1 FROM Enrollments en JOIN Courses c ON c.Course_ID = en.Course_ID WHERE en.Student_ID = r.User_ID AND c.Lecturer_ID = ?) ORDER BY r.Requested_At LIMIT 200`;
    const rows = (admin ? await env.DB.prepare(sql).all() : await env.DB.prepare(sql).bind(lecturerId).all()).results || [];
    return rows.map(r => ({
        requestId: r.Request_ID, userId: r.User_ID, name: r.Name || '', studentNumber: r.Student_Number || '', program: sectionOf(r),
        currentAvatar: r.Avatar || null, newAvatar: r.New_Avatar, requestedAt: r.Requested_At
    }));
}

export async function handleAvatar(request, env, path, url, corsHeaders, user = null) {
    if (!path.startsWith('/api/avatar-')) return null;
    const fail = (status, error) => json(corsHeaders, { error }, status);
    let body = {};
    if (request.method === 'POST') { try { body = (await request.json()) || {}; } catch (e) { return fail(400, 'Invalid request.'); } }

    // ---- A student's own state
    if (request.method === 'GET' && path === '/api/avatar-status') {
        const userId = url.searchParams.get('userId');
        if (!userId) return fail(400, 'userId is required.');
        await ensureAvatarRequests(env);
        const me = await env.DB.prepare('SELECT Avatar FROM Users WHERE User_ID = ?').bind(userId).first();
        if (!me) return fail(404, 'User not found.');
        const pend = await env.DB.prepare("SELECT Request_ID, New_Avatar, Requested_At FROM Avatar_Requests WHERE User_ID = ? AND Status = 'Pending' ORDER BY Requested_At DESC LIMIT 1").bind(userId).first();
        const last = await env.DB.prepare("SELECT Request_ID, Status, Reason, Decided_At FROM Avatar_Requests WHERE User_ID = ? AND Status <> 'Pending' ORDER BY Decided_At DESC LIMIT 1").bind(userId).first();
        return json(corsHeaders, {
            success: true, avatar: me.Avatar || null,
            pending: pend ? { requestId: pend.Request_ID, newAvatar: pend.New_Avatar, requestedAt: pend.Requested_At } : null,
            last: last ? { requestId: last.Request_ID, status: last.Status, reason: last.Reason || '', decidedAt: last.Decided_At } : null
        });
    }

    if (request.method === 'POST' && path === '/api/avatar-update') {
        const userId = String((user && user.id) || body.userId || '');
        if (!userId) return fail(400, 'userId is required.');
        const b64 = body.avatarBase64;
        if (typeof b64 !== 'string' || !b64) return fail(400, 'Choose a photo first.');
        if (b64.length > MAX_AVATAR_B64) return fail(400, 'The profile photo is too large. Choose a smaller photo.');
        await ensureAvatarRequests(env);
        const me = await env.DB.prepare('SELECT User_ID, Name, Student_Number, role, Program_Course, Program_Year, Program_Section FROM Users WHERE User_ID = ?').bind(userId).first();
        if (!me) return fail(404, 'User not found.');
        const lecturer = isLecturerRole(me.role);
        if (!lecturer) {
            const waiting = await env.DB.prepare("SELECT 1 AS ok FROM Avatar_Requests WHERE User_ID = ? AND Status = 'Pending' LIMIT 1").bind(userId).first();
            if (waiting) return fail(409, 'Your new photo is waiting for your lecturer to approve or deny it. You can send another one after that.');
        }
        let fileUrl;
        try {
            const data = await callGas(env, JSON.stringify({
                filename: `${me.Student_Number || 'user'}_${me.Name || ''}_${Date.now()}.jpg`,   // never the same name: the current photo must stay until approval
                mimeType: 'image/jpeg', base64: b64,
                pathParts: [lecturer ? 'Lecturers' : (sectionOf(me) || 'General'), 'Profile Picture']
            }));
            fileUrl = data.fileUrl;
        } catch (e) { return fail(500, e.message || 'Could not save the photo.'); }
        if (!fileUrl) return fail(500, 'Google Drive did not return the photo address.');
        if (lecturer) {
            await env.DB.prepare('UPDATE Users SET Avatar = ? WHERE User_ID = ?').bind(fileUrl, userId).run();
            return json(corsHeaders, { success: true, avatar: fileUrl, pending: false });
        }
        const id = crypto.randomUUID();
        await env.DB.prepare("INSERT INTO Avatar_Requests (Request_ID, User_ID, New_Avatar, Status, Requested_At) VALUES (?, ?, ?, 'Pending', ?)").bind(id, userId, fileUrl, new Date().toISOString()).run();
        return json(corsHeaders, { success: true, pending: true, requestId: id, newAvatar: fileUrl });
    }

    // ---- A lecturer answering
    const lecturerId = String((user && user.id) || url.searchParams.get('lecturerId') || body.lecturerId || '');
    const asker = lecturerId ? await env.DB.prepare('SELECT User_ID, role FROM Users WHERE User_ID = ?').bind(lecturerId).first() : null;
    if (!asker || !isLecturerRole(asker.role)) return fail(403, 'Only a lecturer can do this.');
    const admin = isAdminRole(asker.role);

    if (request.method === 'GET' && path === '/api/avatar-requests') {
        return json(corsHeaders, { success: true, requests: await pendingRequestsFor(env, lecturerId, admin) });
    }

    if (request.method === 'POST' && path === '/api/avatar-decide') {
        const rid = String(body.photoRequestId || '');
        if (!rid) return fail(400, 'photoRequestId is required.');
        await ensureAvatarRequests(env);
        const req = await env.DB.prepare('SELECT Request_ID, User_ID, New_Avatar, Status FROM Avatar_Requests WHERE Request_ID = ?').bind(rid).first();
        if (!req) return fail(404, 'Photo request not found.');
        if (!admin && !(await teaches(env, lecturerId, req.User_ID))) return fail(403, 'This student is not in one of your classes.');
        const approve = body.approve === true || body.approve === 'true' || body.approve === 1;
        const reason = approve ? null : String(body.reason || '').trim().slice(0, MAX_REASON) || null;
        const res = await env.DB.prepare("UPDATE Avatar_Requests SET Status = ?, Decided_By = ?, Decided_At = ?, Reason = ? WHERE Request_ID = ? AND Status = 'Pending'")
            .bind(approve ? 'Approved' : 'Denied', lecturerId, new Date().toISOString(), reason, rid).run();
        if (!res.meta || !res.meta.changes) return fail(409, 'This photo request was already answered.');
        if (approve) await env.DB.prepare('UPDATE Users SET Avatar = ? WHERE User_ID = ?').bind(req.New_Avatar, req.User_ID).run();
        return json(corsHeaders, { success: true, status: approve ? 'Approved' : 'Denied' });
    }
    return null;
}
