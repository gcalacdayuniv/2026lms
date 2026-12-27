// worker/plan-templates.js
// Reusable course plans (Admin Tools > Course Plans). A template is a named list of plan topics kept under the id
// "TPL-<uuid>" in Plan_Topics, so the topic routes of worker/course-plan.js edit it like a class plan. A class takes a COPY
// of a template (its own topics, which it can change); later changes to the template do not touch the class.
// Routes: GET /api/plan-templates?lecturerId, POST /api/plan-template {lecturerId, name, courseCode, templateId?},
// POST /api/plan-template-delete {templateId}, POST /api/plan-apply {courseId, templateId, replace}, POST /api/plan-save-as-template {courseId, name}.
import { json } from './http.js';
import { ensureCoursePlan } from './schema.js';

const ROUTES = new Set(['/api/plan-templates', '/api/plan-template', '/api/plan-template-delete', '/api/plan-apply', '/api/plan-save-as-template']);
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
const COLS = 'Time_Allot, Contents, Questions, Outcomes, Activities, Assessments, Refs, AR_Task, AR_Output';

const copyTopics = (env, fromId, toId, now) => env.DB.prepare(
    `INSERT INTO Plan_Topics (Topic_ID, Course_ID, Sort_Order, ${COLS}, Updated_At)
     SELECT 'T' || lower(hex(randomblob(16))), ?, Sort_Order, ${COLS}, ? FROM Plan_Topics WHERE Course_ID = ?`
).bind(toId, now, fromId).run();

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
            `SELECT t.Template_ID, t.Name, t.Course_Code, t.Updated_At, (SELECT COUNT(*) FROM Plan_Topics p WHERE p.Course_ID = t.Template_ID) AS N
             FROM Plan_Templates t WHERE t.User_ID = ? ORDER BY t.Name`).bind(me).all()).results || [];
        return json(corsHeaders, { success: true, templates: rows.map(r => ({ templateId: r.Template_ID, name: r.Name, courseCode: r.Course_Code || '', topics: r.N || 0, updatedAt: r.Updated_At || '' })) });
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
        if (n.n >= 60) return json(corsHeaders, { error: 'You can keep up to 60 reusable plans.' }, 400);
        const templateId = 'TPL-' + crypto.randomUUID();
        await env.DB.prepare("INSERT INTO Plan_Templates (Template_ID, User_ID, Name, Course_Code, Updated_At) VALUES (?, ?, ?, ?, ?)").bind(templateId, me, name, courseCode || null, now).run();
        return json(corsHeaders, { success: true, templateId }, 201);
    }

    if (request.method === 'POST' && path === '/api/plan-template-delete') {
        if (!(await tplOf(body.templateId))) return json(corsHeaders, { error: 'Plan not found.' }, 404);
        const id = String(body.templateId);
        await env.DB.batch([env.DB.prepare("DELETE FROM Plan_Topics WHERE Course_ID = ?").bind(id), env.DB.prepare("DELETE FROM Plan_Templates WHERE Template_ID = ?").bind(id)]);
        return json(corsHeaders, { success: true });
    }

    // The class gets its own copy. Without replace it is refused while the class already has topics.
    if (request.method === 'POST' && path === '/api/plan-apply') {
        const c = await courseOf(body.courseId), t = await tplOf(body.templateId);
        if (!c || !t) return json(corsHeaders, { error: 'Class or plan not found.' }, 404);
        const has = await env.DB.prepare("SELECT COUNT(*) AS n FROM Plan_Topics WHERE Course_ID = ?").bind(c.Course_ID).first();
        if (has.n > 0 && !body.replace) return json(corsHeaders, { error: 'This class already has a plan.', hasPlan: true }, 409);
        if (has.n > 0) await env.DB.batch([env.DB.prepare("DELETE FROM Plan_Day_Links WHERE Course_ID = ?").bind(c.Course_ID), env.DB.prepare("DELETE FROM Plan_Topics WHERE Course_ID = ?").bind(c.Course_ID)]);
        await copyTopics(env, t.Template_ID, c.Course_ID, now);
        const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM Plan_Topics WHERE Course_ID = ?").bind(c.Course_ID).first();
        return json(corsHeaders, { success: true, topics: n.n });
    }

    // Keep a class's plan as a new reusable plan.
    if (request.method === 'POST' && path === '/api/plan-save-as-template') {
        const c = await courseOf(body.courseId);
        if (!c) return json(corsHeaders, { error: 'Class not found.' }, 404);
        const name = clean(body.name, 120);
        if (!name) return json(corsHeaders, { error: 'Give the plan a name.' }, 400);
        const has = await env.DB.prepare("SELECT COUNT(*) AS n FROM Plan_Topics WHERE Course_ID = ?").bind(c.Course_ID).first();
        if (!has.n) return json(corsHeaders, { error: 'This class has no plan topics to keep.' }, 400);
        const templateId = 'TPL-' + crypto.randomUUID();
        await env.DB.prepare("INSERT INTO Plan_Templates (Template_ID, User_ID, Name, Course_Code, Updated_At) VALUES (?, ?, ?, ?, ?)").bind(templateId, me, name, c.CourseCode || null, now).run();
        await copyTopics(env, c.Course_ID, templateId, now);
        return json(corsHeaders, { success: true, templateId }, 201);
    }
    return null;
}
