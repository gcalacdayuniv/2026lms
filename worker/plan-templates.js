// worker/plan-templates.js
// Course Plans (Admin Tools > Course Plans). A plan is a named list of plan topics kept under the id "TPL-<uuid>" in Plan_Topics
// (edited with the routes of worker/course-plan.js) plus an optional syllabus file (Course_Syllabus under the same id).
// A class does not copy a plan: it CHOOSES one (Course_Plan_Choice) and reads its topics; only the day links are the class's own.
// Routes: GET /api/plan-templates?lecturerId, POST /api/plan-template {lecturerId, name, courseCode, templateId?},
// POST /api/plan-template-delete {templateId} (refused while a class uses it), POST /api/plan-choose {courseId, templateId | null},
// Sharing: GET /api/plan-lecturers, POST /api/plan-share {templateId, everyone, lecturerIds} (all lecturers and/or named ones). A plan is private unless its owner sets shared (POST /api/plan-template {shared}). GET /api/plan-templates also returns `shared`:
// the plans other lecturers share (name, code, owner, counts only). Any lecturer may choose a shared plan for a class (the class then reads it,
// read-only) or copy it with POST /api/plan-copy {templateId, name?} into a private plan of their own. Unsharing keeps classes that already use it.
import { json } from './http.js';
import { ensureCoursePlan } from './schema.js';

const ROUTES = new Set(['/api/plan-templates', '/api/plan-template', '/api/plan-template-delete', '/api/plan-choose', '/api/plan-copy', '/api/plan-lecturers', '/api/plan-share']);
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

export async function handlePlanTemplates(request, env, path, url, corsHeaders, user) {
    if (!ROUTES.has(path)) return null;
    await ensureCoursePlan(env);
    const q = url.searchParams;
    const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
    const me = user && user.id;
    const now = new Date().toISOString();
    const tplOf = async (id) => {
        const t = await env.DB.prepare("SELECT * FROM Plan_Templates WHERE Template_ID = ?").bind(String(id || '')).first();
        return t && t.User_ID === me ? t : null;
    };
    const usableOf = async (id) => {   // my plan, or a plan another lecturer shares
        const t = await env.DB.prepare("SELECT * FROM Plan_Templates WHERE Template_ID = ?").bind(String(id || '')).first();
        if (!t) return null;
        if (t.User_ID === me || t.Shared === 1) return t;
        return (await env.DB.prepare("SELECT 1 AS x FROM Plan_Shares WHERE Template_ID = ? AND Lecturer_ID = ?").bind(t.Template_ID, me).first()) ? t : null;
    };
    const courseOf = async (id) => {
        const c = await env.DB.prepare("SELECT Course_ID, CourseCode, Lecturer_ID FROM Courses WHERE Course_ID = ?").bind(String(id || '')).first();
        return c && c.Lecturer_ID === me ? c : null;
    };

    if (request.method === 'GET' && path === '/api/plan-templates') {
        const rows = (await env.DB.prepare(
            `SELECT t.Template_ID, t.Name, t.Course_Code, t.Updated_At, t.Shared, (SELECT COUNT(*) FROM Plan_Topics p WHERE p.Course_ID = t.Template_ID) AS N,
                    (SELECT COUNT(*) FROM Course_Syllabus s WHERE s.Course_ID = t.Template_ID) AS Syl,
                    (SELECT COUNT(*) FROM Course_Plan_Choice c WHERE c.Plan_ID = t.Template_ID) AS Used
             FROM Plan_Templates t WHERE t.User_ID = ? ORDER BY t.Name`).bind(me).all()).results || [];
        const mineShares = (await env.DB.prepare("SELECT s.Template_ID, s.Lecturer_ID FROM Plan_Shares s JOIN Plan_Templates t ON t.Template_ID = s.Template_ID WHERE t.User_ID = ?").bind(me).all()).results || [];
        const withIds = (id) => mineShares.filter(s => s.Template_ID === id).map(s => s.Lecturer_ID);
        const shape = (r) => ({ templateId: r.Template_ID, name: r.Name, courseCode: r.Course_Code || '', topics: r.N || 0, hasSyllabus: !!r.Syl, classes: r.Used || 0, shared: r.Shared === 1, sharedWith: withIds(r.Template_ID), updatedAt: r.Updated_At || '' });
        const others = (await env.DB.prepare(
            `SELECT t.Template_ID, t.Name, t.Course_Code, t.Updated_At, t.Shared, u.Name AS Owner, (SELECT COUNT(*) FROM Plan_Topics p WHERE p.Course_ID = t.Template_ID) AS N,
                    (SELECT COUNT(*) FROM Course_Syllabus s WHERE s.Course_ID = t.Template_ID) AS Syl
             FROM Plan_Templates t LEFT JOIN Users u ON u.User_ID = t.User_ID WHERE t.User_ID <> ? AND (t.Shared = 1 OR EXISTS (SELECT 1 FROM Plan_Shares s WHERE s.Template_ID = t.Template_ID AND s.Lecturer_ID = ?)) ORDER BY t.Name LIMIT 200`).bind(me, me).all()).results || [];
        return json(corsHeaders, { success: true, templates: rows.map(shape), shared: others.map(r => ({ ...shape(r), owner: r.Owner || '' })) });
    }

    // Lecturers a plan can be shared with.
    if (request.method === 'GET' && path === '/api/plan-lecturers') {
        const rows = (await env.DB.prepare("SELECT User_ID, Name FROM Users WHERE LOWER(role) = 'lecturer' AND User_ID <> ? AND COALESCE(account_status, 'Active') = 'Active' ORDER BY Name LIMIT 500").bind(me).all()).results || [];
        return json(corsHeaders, { success: true, lecturers: rows.map(r => ({ id: r.User_ID, name: r.Name || '' })) });
    }

    // Who may use a plan: nobody (private), everyone (all lecturers) and/or the named lecturers. Owner only.
    if (request.method === 'POST' && path === '/api/plan-share') {
        const t = await tplOf(body.templateId);
        if (!t) return json(corsHeaders, { error: 'Plan not found.' }, 404);
        const ids = [...new Set((Array.isArray(body.lecturerIds) ? body.lecturerIds : []).map(String))].filter(id => id !== me).slice(0, 200);
        let valid = [];
        if (ids.length) {
            const found = (await env.DB.prepare(`SELECT User_ID FROM Users WHERE LOWER(role) = 'lecturer' AND User_ID IN (${ids.map(() => '?').join(',')})`).bind(...ids).all()).results || [];
            valid = found.map(r => r.User_ID);
        }
        await env.DB.batch([
            env.DB.prepare("UPDATE Plan_Templates SET Shared = ? WHERE Template_ID = ?").bind(body.everyone ? 1 : 0, t.Template_ID),
            env.DB.prepare("DELETE FROM Plan_Shares WHERE Template_ID = ?").bind(t.Template_ID),
            ...valid.map(id => env.DB.prepare("INSERT INTO Plan_Shares (Template_ID, Lecturer_ID) VALUES (?, ?)").bind(t.Template_ID, id))
        ]);
        return json(corsHeaders, { success: true, everyone: !!body.everyone, lecturerIds: valid });
    }

    if (request.method === 'POST' && path === '/api/plan-template') {
        const name = clean(body.name, 120), courseCode = clean(body.courseCode, 60);
        if (!name) return json(corsHeaders, { error: 'Give the plan a name.' }, 400);
        if (body.templateId) {
            if (!(await tplOf(body.templateId))) return json(corsHeaders, { error: 'Plan not found.' }, 404);
            await env.DB.prepare("UPDATE Plan_Templates SET Name = ?, Course_Code = ?, Updated_At = ?, Shared = CASE WHEN ? IS NULL THEN Shared ELSE ? END WHERE Template_ID = ?")
                .bind(name, courseCode || null, now, body.shared === undefined ? null : (body.shared ? 1 : 0), body.shared ? 1 : 0, String(body.templateId)).run();
            return json(corsHeaders, { success: true, templateId: String(body.templateId) });
        }
        const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM Plan_Templates WHERE User_ID = ?").bind(me).first();
        if (n.n >= 60) return json(corsHeaders, { error: 'You can keep up to 60 Course Plans.' }, 400);
        const templateId = 'TPL-' + crypto.randomUUID();
        await env.DB.prepare("INSERT INTO Plan_Templates (Template_ID, User_ID, Name, Course_Code, Updated_At, Shared) VALUES (?, ?, ?, ?, ?, ?)").bind(templateId, me, name, courseCode || null, now, body.shared ? 1 : 0).run();
        return json(corsHeaders, { success: true, templateId }, 201);
    }

    if (request.method === 'POST' && path === '/api/plan-template-delete') {
        if (!(await tplOf(body.templateId))) return json(corsHeaders, { error: 'Plan not found.' }, 404);
        const id = String(body.templateId);
        const used = await env.DB.prepare("SELECT COUNT(*) AS n FROM Course_Plan_Choice WHERE Plan_ID = ?").bind(id).first();
        if (used.n > 0) return json(corsHeaders, { error: `${used.n} class${used.n === 1 ? ' uses' : 'es use'} this plan. Choose another plan in ${used.n === 1 ? 'that class' : 'those classes'} first.`, classes: used.n }, 409);
        await env.DB.batch([
            env.DB.prepare("DELETE FROM Plan_Topics WHERE Course_ID = ?").bind(id),
            env.DB.prepare("DELETE FROM Course_Syllabus WHERE Course_ID = ?").bind(id),
            env.DB.prepare("DELETE FROM Plan_Shares WHERE Template_ID = ?").bind(id),
            env.DB.prepare("DELETE FROM Plan_Templates WHERE Template_ID = ?").bind(id)
        ]);
        return json(corsHeaders, { success: true });
    }

    // The class chooses a plan (templateId null = no plan). Its own calendar links point at the old plan's topics, so they are cleared when the plan changes.
        if (request.method === 'POST' && path === '/api/plan-choose') {
        const c = await courseOf(body.courseId);
        if (!c) return json(corsHeaders, { error: 'Class not found.' }, 404);
        const cur = await env.DB.prepare("SELECT Plan_ID FROM Course_Plan_Choice WHERE Course_ID = ?").bind(c.Course_ID).first();
        const t = body.templateId ? await usableOf(body.templateId) : null;
        if (body.templateId && !t) return json(corsHeaders, { error: 'Plan not found.' }, 404);
        if ((cur ? cur.Plan_ID : null) === (t ? t.Template_ID : null)) return json(corsHeaders, { success: true, clearedLinks: 0 });
        const links = await env.DB.prepare("SELECT COUNT(*) AS n FROM Plan_Day_Links WHERE Course_ID = ?").bind(c.Course_ID).first();
        const ops = [env.DB.prepare("DELETE FROM Plan_Day_Links WHERE Course_ID = ?").bind(c.Course_ID)];
        if (t) {
            ops.push(env.DB.prepare("INSERT INTO Course_Plan_Choice (Course_ID, Plan_ID, Updated_At) VALUES (?, ?, ?) ON CONFLICT(Course_ID) DO UPDATE SET Plan_ID = excluded.Plan_ID, Updated_At = excluded.Updated_At").bind(c.Course_ID, t.Template_ID, now));
        } else ops.push(env.DB.prepare("DELETE FROM Course_Plan_Choice WHERE Course_ID = ?").bind(c.Course_ID));
        await env.DB.batch(ops);
        return json(corsHeaders, { success: true, clearedLinks: links.n });
    }

    // Copy a plan (mine or a shared one) into a new private plan of mine: topics get new ids; the syllabus row points at the same Drive file.
    if (request.method === 'POST' && path === '/api/plan-copy') {
        const src = await usableOf(body.templateId);
        if (!src) return json(corsHeaders, { error: 'Plan not found.' }, 404);
        const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM Plan_Templates WHERE User_ID = ?").bind(me).first();
        if (n.n >= 60) return json(corsHeaders, { error: 'You can keep up to 60 Course Plans.' }, 400);
        const name = clean(body.name, 120) || clean(src.Name + ' (copy)', 120);
        const templateId = 'TPL-' + crypto.randomUUID();
        const topics = (await env.DB.prepare("SELECT * FROM Plan_Topics WHERE Course_ID = ? ORDER BY Sort_Order, Topic_ID").bind(src.Template_ID).all()).results || [];
        const ops = [env.DB.prepare("INSERT INTO Plan_Templates (Template_ID, User_ID, Name, Course_Code, Updated_At, Shared) VALUES (?, ?, ?, ?, ?, 0)").bind(templateId, me, name, src.Course_Code || null, now)];
        topics.forEach((t, i) => ops.push(env.DB.prepare("INSERT INTO Plan_Topics (Topic_ID, Course_ID, Sort_Order, Time_Allot, Contents, Questions, Outcomes, Activities, Assessments, Refs, AR_Task, AR_Output) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .bind(crypto.randomUUID(), templateId, i + 1, t.Time_Allot ?? null, t.Contents ?? null, t.Questions ?? null, t.Outcomes ?? null, t.Activities ?? null, t.Assessments ?? null, t.Refs ?? null, t.AR_Task ?? null, t.AR_Output ?? null)));
        ops.push(env.DB.prepare("INSERT INTO Course_Syllabus (Course_ID, File_ID, File_Name, Mime_Type, Updated_At) SELECT ?, File_ID, File_Name, Mime_Type, ? FROM Course_Syllabus WHERE Course_ID = ?").bind(templateId, now, src.Template_ID));
        await env.DB.batch(ops);
        return json(corsHeaders, { success: true, templateId, topics: topics.length }, 201);
    }
    return null;
}
