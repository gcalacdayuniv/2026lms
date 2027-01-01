// worker/group-chats.js
// Group chats (phase 3 of docs/MESSAGING-DESIGN.md): one chat per group of a group set, switched on by the class lecturer.
//   GET  /api/group-chat-status?courseId        lecturer: the class's group sets with the chat switch (Reporting + others)
//   POST /api/group-chat-enable {courseId, setId, enabled}   lecturer: switch on (creates the chats, adds members) or off (chats stay readable, sending stops)
//   POST /api/group-chat-join {convId}          lecturer: from silent observer to a member who can write; everyone sees "<name> joined the chat"
// Members follow the group: students of the group are `member`, the class lecturer is `observer` (reads, cannot write, and students are told).
// A student who leaves the group gets Left_At: they keep what they were in, see nothing newer, cannot write. Sync runs when a chat is
// switched on and (throttled) whenever someone opens the inbox, so changes in the Groups screen are picked up without touching groups.js.
import { json } from './http.js';
import { ensureMessaging, ensureGroupTables, ensureCourseRoom } from './schema.js';
import { setRows, setBelongs, REPORTING } from './groups.js';

const lastSync = new Map();
export const resetSyncThrottle = () => lastSync.clear();   // tests
const THROTTLE_MS = 10000;

export async function syncSet(env, courseId, setId) {
    const key = `${courseId}|${setId}`;
    if (Date.now() - (lastSync.get(key) || 0) < THROTTLE_MS) return;
    lastSync.set(key, Date.now());
    const course = await env.DB.prepare("SELECT Lecturer_ID, CourseCode FROM Courses WHERE Course_ID = ?").bind(courseId).first();
    if (!course) return;
    const setName = setId === REPORTING ? 'Reporting' : ((await env.DB.prepare("SELECT Name FROM Group_Sets WHERE Set_ID = ? AND Course_ID = ?").bind(setId, courseId).first()) || {}).Name;
    if (!setName) return;
    const now = new Date().toISOString();
    const groups = new Map();
    for (const r of await setRows(env, courseId, setId)) { if (!groups.has(r.Group_Name)) groups.set(r.Group_Name, []); groups.get(r.Group_Name).push(r.Student_ID); }
    const ops = [];
    for (const [gname, ids] of groups) {
        const gkey = `${courseId}|${setId}|${gname}`;
        let conv = await env.DB.prepare("SELECT Conv_ID FROM Conversations WHERE Group_Key = ?").bind(gkey).first();
        if (!conv) {
            const convId = crypto.randomUUID();
            await env.DB.prepare("INSERT INTO Conversations (Conv_ID, Kind, Group_Key, Class_Tag, Title, Set_ID, Group_Name, Grp_Course, Created_By, Created_At) VALUES (?, 'group', ?, ?, ?, ?, ?, ?, ?, ?)")
                .bind(convId, gkey, `${course.CourseCode} - ${setName}`, gname, setId, gname, courseId, course.Lecturer_ID, now).run();
            // the first line of every group chat says openly that the lecturer can read it (no banner in the thread; this is part of its history)
            const start = await env.DB.prepare("INSERT INTO Messages (Conv_ID, Sender_ID, Body, Created_At, Kind) VALUES (?, ?, ?, ?, 'system') RETURNING Msg_ID")
                .bind(convId, course.Lecturer_ID, 'Group chat started. Your lecturer can read this chat.', now).first();
            await env.DB.prepare("UPDATE Conversations SET Last_Message_At = ? WHERE Conv_ID = ?").bind(now, convId).run();
            conv = { Conv_ID: convId, startMsg: start.Msg_ID };
        }
        const have = new Map(((await env.DB.prepare("SELECT User_ID, Role, Left_At FROM Conv_Members WHERE Conv_ID = ?").bind(conv.Conv_ID).all()).results || []).map(m => [m.User_ID, m]));
        for (const id of ids) {
            const m = have.get(id);
            if (!m) ops.push(env.DB.prepare("INSERT INTO Conv_Members (Conv_ID, User_ID, Role, Joined_At, Last_Read_Msg_ID) VALUES (?, ?, 'member', ?, ?)").bind(conv.Conv_ID, id, now, conv.startMsg || 0));
            else if (m.Left_At) ops.push(env.DB.prepare("UPDATE Conv_Members SET Left_At = NULL WHERE Conv_ID = ? AND User_ID = ?").bind(conv.Conv_ID, id));
        }
        if (!have.has(course.Lecturer_ID)) ops.push(env.DB.prepare("INSERT INTO Conv_Members (Conv_ID, User_ID, Role, Joined_At, Last_Read_Msg_ID) VALUES (?, ?, 'observer', ?, ?)").bind(conv.Conv_ID, course.Lecturer_ID, now, conv.startMsg || 0));
        for (const [uid, m] of have) if (uid !== course.Lecturer_ID && !m.Left_At && !ids.includes(uid)) ops.push(env.DB.prepare("UPDATE Conv_Members SET Left_At = ? WHERE Conv_ID = ? AND User_ID = ?").bind(now, conv.Conv_ID, uid));
    }
    // groups that no longer exist: everyone but the lecturer has left
    const stale = (await env.DB.prepare("SELECT Conv_ID, Group_Name FROM Conversations WHERE Grp_Course = ? AND Set_ID = ?").bind(courseId, setId).all()).results || [];
    for (const c of stale) if (!groups.has(c.Group_Name)) ops.push(env.DB.prepare("UPDATE Conv_Members SET Left_At = ? WHERE Conv_ID = ? AND User_ID <> ? AND Left_At IS NULL").bind(now, c.Conv_ID, course.Lecturer_ID));
    for (let i = 0; i < ops.length; i += 50) await env.DB.batch(ops.slice(i, i + 50));
}

// Called from the inbox: bring the chats of the user's own classes up to date.
export async function syncGroupChatsFor(env, user) {
    await ensureMessaging(env); await ensureCourseRoom(env); await ensureGroupTables(env);
    const rows = user.role === 'lecturer'
        ? (await env.DB.prepare("SELECT g.Course_ID, g.Set_ID FROM Group_Chats_On g JOIN Courses c ON c.Course_ID = g.Course_ID WHERE c.Lecturer_ID = ? AND COALESCE(c.Archived, 0) = 0").bind(user.id).all()).results
        : (await env.DB.prepare("SELECT g.Course_ID, g.Set_ID FROM Group_Chats_On g JOIN Enrollments e ON e.Course_ID = g.Course_ID AND e.Student_ID = ? JOIN Courses c ON c.Course_ID = g.Course_ID WHERE COALESCE(c.Archived, 0) = 0").bind(user.id).all()).results;
    for (const r of rows || []) await syncSet(env, r.Course_ID, r.Set_ID);
}

export async function handleGroupChats(request, env, path, url, corsHeaders, user) {
    if (!['/api/group-chat-status', '/api/group-chat-enable', '/api/group-chat-join'].includes(path) || !user) return null;
    await ensureMessaging(env); await ensureCourseRoom(env); await ensureGroupTables(env);
    if (user.role !== 'lecturer') return json(corsHeaders, { error: 'Only a lecturer can do this.' }, 403);
    const me = user.id;
    const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};

    if (request.method === 'GET' && path === '/api/group-chat-status') {
        const courseId = url.searchParams.get('courseId');
        const own = await env.DB.prepare("SELECT 1 AS x FROM Courses WHERE Course_ID = ? AND Lecturer_ID = ?").bind(courseId || '', me).first();
        if (!own) return json(corsHeaders, { error: 'Class not found.' }, 404);
        const on = new Set(((await env.DB.prepare("SELECT Set_ID FROM Group_Chats_On WHERE Course_ID = ?").bind(courseId).all()).results || []).map(r => r.Set_ID));
        const sets = [{ Set_ID: REPORTING, Name: 'Reporting' }, ...((await env.DB.prepare("SELECT Set_ID, Name FROM Group_Sets WHERE Course_ID = ? ORDER BY Created_At, Name").bind(courseId).all()).results || [])];
        return json(corsHeaders, { success: true, sets: sets.map(s => ({ setId: s.Set_ID, name: s.Name, enabled: on.has(s.Set_ID) })) });
    }

    if (request.method === 'POST' && path === '/api/group-chat-enable') {
        const courseId = String(body.courseId || ''), setId = String(body.setId || '');
        const own = await env.DB.prepare("SELECT 1 AS x FROM Courses WHERE Course_ID = ? AND Lecturer_ID = ? AND COALESCE(Archived, 0) = 0").bind(courseId, me).first();
        if (!own || !(await setBelongs(env, courseId, setId))) return json(corsHeaders, { error: 'Group set not found.' }, 404);
        if (body.enabled) {
            await env.DB.prepare("INSERT OR IGNORE INTO Group_Chats_On (Course_ID, Set_ID, Enabled_At) VALUES (?, ?, ?)").bind(courseId, setId, new Date().toISOString()).run();
            lastSync.delete(`${courseId}|${setId}`);
            await syncSet(env, courseId, setId);
        } else await env.DB.prepare("DELETE FROM Group_Chats_On WHERE Course_ID = ? AND Set_ID = ?").bind(courseId, setId).run();
        const n = (await env.DB.prepare("SELECT COUNT(*) AS n FROM Conversations WHERE Grp_Course = ? AND Set_ID = ?").bind(courseId, setId).first()).n;
        return json(corsHeaders, { success: true, enabled: !!body.enabled, chats: n });
    }

    if (request.method === 'POST' && path === '/api/group-chat-join') {
        const m = await env.DB.prepare("SELECT m.Role, c.Conv_ID, c.Grp_Course, c.Set_ID, c.Title FROM Conv_Members m JOIN Conversations c ON c.Conv_ID = m.Conv_ID WHERE m.Conv_ID = ? AND m.User_ID = ? AND c.Kind = 'group'").bind(String(body.convId || ''), me).first();
        if (!m) return json(corsHeaders, { error: 'Chat not found.' }, 404);
        if (m.Role === 'member') return json(corsHeaders, { success: true, already: true });
        const on = await env.DB.prepare("SELECT 1 AS x FROM Group_Chats_On WHERE Course_ID = ? AND Set_ID = ?").bind(m.Grp_Course, m.Set_ID).first();
        if (!on) return json(corsHeaders, { error: 'This group chat is switched off.' }, 403);
        const name = ((await env.DB.prepare("SELECT Name FROM Users WHERE User_ID = ?").bind(me).first()) || {}).Name || 'The lecturer';
        const now = new Date().toISOString();
        const shown = name.includes(',') ? `${name.split(',')[1].trim()} ${name.split(',')[0].trim()}` : name;
        const ins = await env.DB.prepare("INSERT INTO Messages (Conv_ID, Sender_ID, Body, Created_At, Kind) VALUES (?, ?, ?, ?, 'system') RETURNING Msg_ID").bind(m.Conv_ID, me, `${shown} (lecturer) joined the chat`, now).first();
        await env.DB.batch([
            env.DB.prepare("UPDATE Conv_Members SET Role = 'member', Last_Read_Msg_ID = ? WHERE Conv_ID = ? AND User_ID = ?").bind(ins.Msg_ID, m.Conv_ID, me),
            env.DB.prepare("UPDATE Conversations SET Last_Message_At = ? WHERE Conv_ID = ?").bind(now, m.Conv_ID)
        ]);
        return json(corsHeaders, { success: true });
    }
    return null;
}
