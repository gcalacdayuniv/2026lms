// worker/plan-templates.js
// Course Plans (Admin Tools > Course Plans). A plan is a named list of plan topics kept under the id "TPL-<uuid>" in Plan_Topics
// (edited with the routes of worker/course-plan.js) plus an optional syllabus file (Course_Syllabus under the same id).
// A class does not copy a plan: it CHOOSES one (Course_Plan_Choice) and reads its topics; only the day links are the class's own.
// Routes: GET /api/plan-templates?lecturerId, POST /api/plan-template {lecturerId, name, courseCode, templateId?},
// POST /api/plan-template-delete {templateId} (refused while a class uses it), POST /api/plan-choose {courseId, templateId | null, replace},
// POST /api/plan-save-as-template {courseId, name} (turns a class's own topics into a plan and chooses it).
import { json } from './http.js';
import { ensureCoursePlan } from './schema.js';

const ROUTES = new Set(['/api/plan-templates', '/api/plan-template', '/api/plan-template-delete', '/api/plan-choose', '/api/plan-save-as-template']);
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
    const courseOf = async (id) => {
        const c = await env.DB.prepare("SELECT Course_ID, CourseCode, Lecturer_ID FROM Courses WHERE Course_ID = ?").bind(String(id || '')).first();
        return c && c.Lecturer_ID === me ? c : null;
    };

    if (request.method === 'GET' && path === '/api/plan-templates') {
        const rows = (await env.DB.prepare(
            `SELECT t.Template_ID, t.Name, t.Course_Code, t.Updated_At, (SELECT COUNT(*) FROM Plan_Topics p WHERE p.Course_ID = t.Template_ID) AS N,
                    (SELECT COUNT(*) FROM Course_Syllabus s WHERE s.Course_ID = t.Template_ID) AS Syl,
                    (SELECT COUNT(*) FROM Course_Plan_Choice c WHERE c.Plan_ID = t.Template_ID) AS Used
             FROM Plan_Templates t WHERE t.User_ID = ? ORDER BY t.Name`).bind(me).all()).results || [];
        return json(corsHeaders, { success: true, templates: rows.map(r => ({ templateId: r.Template_ID, name: r.Name, courseCode: r.Course_Code || '', topics: r.N || 0, hasSyllabus: !!r.Syl, classes: r.Used || 0, updatedAt: r.Updated_At || '' })) });
    }

    if (request.method === 'POST' && path === '/api/plan-template') {
        const name = clean(body.name, 120), courseCode = clean(body.courseCode, 60);
        if (!name) return json(corsHeaders, { error: 'Give the plan a name.' }, 400);
        if (body.templateId) {
            if (!(await tplOf(body.templateId))) return json(corsHeaders, { error: 'Plan not found.' }, 404);
            await env.DB.prepare("UPDATE Plan_Templates SET Name = ?, Course_Code = ?, Updated_At = ? WHERE Template_ID = ?").bind(name, courseCode || null, now, String(body.templateId)).run();
            return json(corsHeaders, { success: true, templateId: String(body.templateId) });
        }
        const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM Plan_Templates WHERE User_ID = ?").bind(me).first();
        if (n.n >= 60) return json(corsHeaders, { error: 'You can keep up to 60 Course Plans.' }, 400);
        const templateId = 'TPL-' + crypto.randomUUID();
        await env.DB.prepare("INSERT INTO Plan_Templates (Template_ID, User_ID, Name, Course_Code, Updated_At) VALUES (?, ?, ?, ?, ?)").bind(templateId, me, name, courseCode || null, now).run();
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
            env.DB.prepare("DELETE FROM Plan_Templates WHERE Template_ID = ?").bind(id)
        ]);
        return json(corsHeaders, { success: true });
    }

    // The class chooses a plan (templateId null = no plan). Its own calendar links point at the old plan's topics, so they are cleared when the plan changes.
    // A class that still holds topics of its own needs replace: true (they are deleted).
    if (request.method === 'POST' && path === '/api/plan-choose') {
        const c = await courseOf(body.courseId);
        if (!c) return json(corsHeaders, { error: 'Class not found.' }, 404);
        const cur = await env.DB.prepare("SELECT Plan_ID FROM Course_Plan_Choice WHERE Course_ID = ?").bind(c.Course_ID).first();
        const t = body.templateId ? await tplOf(body.templateId) : null;
        if (body.templateId && !t) return json(corsHeaders, { error: 'Plan not found.' }, 404);
        if ((cur ? cur.Plan_ID : null) === (t ? t.Template_ID : null)) return json(corsHeaders, { success: true, clearedLinks: 0 });
        const own = await env.DB.prepare("SELECT COUNT(*) AS n FROM Plan_Topics WHERE Course_ID = ?").bind(c.Course_ID).first();
        const links = await env.DB.prepare("SELECT COUNT(*) AS n FROM Plan_Day_Links WHERE Course_ID = ?").bind(c.Course_ID).first();
        if (t && own.n > 0 && !body.replace) return json(corsHeaders, { error: 'This class has topics of its own.', hasOwn: true, links: links.n }, 409);
        const ops = [env.DB.prepare("DELETE FROM Plan_Day_Links WHERE Course_ID = ?").bind(c.Course_ID)];
        if (t) {
            ops.push(env.DB.prepare("DELETE FROM Plan_Topics WHERE Course_ID = ?").bind(c.Course_ID), env.DB.prepare("DELETE FROM Course_Syllabus WHERE Course_ID = ?").bind(c.Course_ID),
                env.DB.prepare("INSERT INTO Course_Plan_Choice (Course_ID, Plan_ID, Updated_At) VALUES (?, ?, ?) ON CONFLICT(Course_ID) DO UPDATE SET Plan_ID = excluded.Plan_ID, Updated_At = excluded.Updated_At").bind(c.Course_ID, t.Template_ID, now));
        } else ops.push(env.DB.prepare("DELETE FROM Course_Plan_Choice WHERE Course_ID = ?").bind(c.Course_ID));
        await env.DB.batch(ops);
        return json(corsHeaders, { success: true, clearedLinks: links.n });
    }

    // Turn a class's own topics (and syllabus) into a Course Plan and choose it. The topics keep their ids, so the class's calendar links stay.
    if (request.method === 'POST' && path === '/api/plan-save-as-template') {
        const c = await courseOf(body.courseId);
        if (!c) return json(corsHeaders, { error: 'Class not found.' }, 404);
        const name = clean(body.name, 120);
        if (!name) return json(corsHeaders, { error: 'Give the plan a name.' }, 400);
        const chosen = await env.DB.prepare("SELECT 1 AS x FROM Course_Plan_Choice WHERE Course_ID = ?").bind(c.Course_ID).first();
        if (chosen) return json(corsHeaders, { error: 'This class already uses a Course Plan.' }, 400);
        const has = await env.DB.prepare("SELECT COUNT(*) AS n FROM Plan_Topics WHERE Course_ID = ?").bind(c.Course_ID).first();
        if (!has.n) return json(corsHeaders, { error: 'This class has no plan topics to keep.' }, 400);
        const templateId = 'TPL-' + crypto.randomUUID();
        await env.DB.batch([
            env.DB.prepare("INSERT INTO Plan_Templates (Template_ID, User_ID, Name, Course_Code, Updated_At) VALUES (?, ?, ?, ?, ?)").bind(templateId, me, name, c.CourseCode || null, now),
            env.DB.prepare("UPDATE Plan_Topics SET Course_ID = ? WHERE Course_ID = ?").bind(templateId, c.Course_ID),
            env.DB.prepare("UPDATE Course_Syllabus SET Course_ID = ? WHERE Course_ID = ?").bind(templateId, c.Course_ID),
            env.DB.prepare("INSERT INTO Course_Plan_Choice (Course_ID, Plan_ID, Updated_At) VALUES (?, ?, ?)").bind(c.Course_ID, templateId, now)
        ]);
        return json(corsHeaders, { success: true, templateId }, 201);
    }
    return null;
}
