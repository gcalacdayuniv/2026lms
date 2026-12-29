// Registration list admin: Manage > Registration List. Only an Admin can rename, hide/show or delete a code.
//   GET  /api/programs-admin                          all codes (hidden too) with how many students and classes use each
//   POST /api/program-update {programId, programCode?, hidden?}   rename (students and classes using it follow) and/or hide/show
//   POST /api/program-delete {programId}              removes the code from the list (people keep the text they already have)
// Adding a code and the public list (hidden codes left out) stay in courses.js (/api/programs).
import { json } from './http.js';
import { ensurePrograms } from './schema.js';

const ROUTES = new Set(['/api/programs-admin', '/api/program-update', '/api/program-delete']);

export async function handlePrograms(request, env, path, url, corsHeaders, user) {
    if (!ROUTES.has(path)) return null;
    if (!user || !user.admin) return json(corsHeaders, { error: 'Only an Admin can change the registration list.' }, 403);
    await ensurePrograms(env);
    const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
    const find = (id) => env.DB.prepare("SELECT Program_ID, ProgramCode, ProgramName, COALESCE(Hidden, 0) AS Hidden FROM Programs WHERE Program_ID = ?").bind(String(id || '')).first();

    if (request.method === 'GET' && path === '/api/programs-admin') {
        const rows = (await env.DB.prepare(
            `SELECT p.Program_ID, p.ProgramCode, p.ProgramName, COALESCE(p.Hidden, 0) AS Hidden,
                    (SELECT COUNT(*) FROM Users u WHERE u.role COLLATE NOCASE = 'student' AND COALESCE(NULLIF(u.Program_Course, ''), u.course) = p.ProgramCode) AS Students,
                    (SELECT COUNT(*) FROM Courses c WHERE c.Target_Course = p.ProgramCode) AS Classes
             FROM Programs p ORDER BY p.ProgramCode`).all()).results || [];
        return json(corsHeaders, { success: true, programs: rows.map(r => ({ programId: r.Program_ID, code: r.ProgramCode, name: r.ProgramName || "", hidden: r.Hidden === 1, students: r.Students || 0, classes: r.Classes || 0 })) });
    }

    if (request.method === 'POST' && path === '/api/program-update') {
        const p = await find(body.programId);
        if (!p) return json(corsHeaders, { error: 'That code is not in the list.' }, 404);
        const code = body.programCode === undefined ? p.ProgramCode : String(body.programCode || '').trim().toUpperCase().slice(0, 40);
        if (!code) return json(corsHeaders, { error: 'Program code is required.' }, 400);
        if (code !== p.ProgramCode && await env.DB.prepare("SELECT 1 AS x FROM Programs WHERE ProgramCode = ? AND Program_ID <> ?").bind(code, p.Program_ID).first()) {
            return json(corsHeaders, { error: 'That code is already in the list.' }, 400);
        }
        const name = body.programName === undefined ? (p.ProgramName || null) : (String(body.programName || '').trim().slice(0, 120) || null);
        const hidden = body.hidden === undefined ? p.Hidden : (body.hidden ? 1 : 0);
        const ops = [env.DB.prepare("UPDATE Programs SET ProgramCode = ?, ProgramName = ?, Hidden = ? WHERE Program_ID = ?").bind(code, name, hidden, p.Program_ID)];
        if (code !== p.ProgramCode) {   // people and classes that carry the old code follow the new one
            ops.push(env.DB.prepare("UPDATE Users SET course = ? WHERE course = ?").bind(code, p.ProgramCode),
                env.DB.prepare("UPDATE Users SET Program_Course = ? WHERE Program_Course = ?").bind(code, p.ProgramCode),
                env.DB.prepare("UPDATE Courses SET Target_Course = ? WHERE Target_Course = ?").bind(code, p.ProgramCode));
        }
        await env.DB.batch(ops);
        return json(corsHeaders, { success: true, code, name: name || "", hidden: hidden === 1 });
    }

    if (request.method === 'POST' && path === '/api/program-delete') {
        const p = await find(body.programId);
        if (!p) return json(corsHeaders, { error: 'That code is not in the list.' }, 404);
        await env.DB.prepare("DELETE FROM Programs WHERE Program_ID = ?").bind(p.Program_ID).run();
        return json(corsHeaders, { success: true });
    }
    return null;
}
