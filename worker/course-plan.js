// worker/course-plan.js
// A class's syllabus file and its course learning plan (the table in the syllabus: time allotment, course contents, essential
// questions, intended learning outcomes, teaching-learning activities, assessment tasks, references), and the links from a
// calendar date to the plan topics taught that day. A day can have no topic (a quiz or exam day), one, or several; a topic can
// be taught over several days. Lecturer-only: every route sends the courseId, which the auth gate checks against the lecturer.
import { json } from './http.js';
import { callGas } from './gas.js';
import { ensureCoursePlan } from './schema.js';

const SYLLABUS_MAX_B64 = 6000000;       // about 4.5 MB of file
const SYLLABUS_TYPES = { 'application/pdf': 'pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'image/jpeg': 'jpg', 'image/png': 'png' };
const FIELDS = [['time', 'Time_Allot', 120], ['contents', 'Contents', 4000], ['questions', 'Questions', 4000], ['outcomes', 'Outcomes', 4000], ['activities', 'Activities', 4000], ['assessments', 'Assessments', 2000], ['refs', 'Refs', 6000], ['arTask', 'AR_Task', 2000], ['arOutput', 'AR_Output', 2000]];
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));
const clean = (v, max) => String(v == null ? '' : v).replace(/\r\n/g, '\n').trim().slice(0, max);

const ROUTES = new Set(['/api/course-plan', '/api/plan-topic', '/api/plan-topic-delete', '/api/plan-topic-move', '/api/plan-quick-add', '/api/plan-day', '/api/course-syllabus', '/api/course-syllabus-delete', '/api/plan-copy']);

export async function handleCoursePlan(request, env, path, url, corsHeaders, user) {
    if (!ROUTES.has(path)) return null;
    await ensureCoursePlan(env);
    const q = url.searchParams;
    const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
    const courseId = String(body.courseId || q.get('courseId') || '');
    if (!courseId) return json(corsHeaders, { error: 'Missing parameters' }, 400);
    // A reusable plan template (Admin Tools) is stored as plan topics under the id "TPL-..." (see worker/plan-templates.js).
    // The auth gate only reads bodies up to 2 MB, so the owner is checked here as well (the syllabus file can be larger).
    const isTemplate = courseId.startsWith('TPL-');
    let course;
    if (isTemplate) {
        const tpl = await env.DB.prepare("SELECT User_ID FROM Plan_Templates WHERE Template_ID = ?").bind(courseId).first();
        if (!tpl) return json(corsHeaders, { error: 'Plan not found.' }, 404);
        course = { Lecturer_ID: tpl.User_ID };
        if (['/api/plan-day', '/api/course-syllabus', '/api/course-syllabus-delete', '/api/plan-copy'].includes(path)) return json(corsHeaders, { error: 'A reusable plan has no calendar days or syllabus file.' }, 400);
    } else {
        course = await env.DB.prepare("SELECT Lecturer_ID FROM Courses WHERE Course_ID = ?").bind(courseId).first();
        if (!course) return json(corsHeaders, { error: 'Class not found.' }, 404);
    }
    if (user && course.Lecturer_ID !== user.id) return json(corsHeaders, { error: 'This belongs to another lecturer.' }, 403);

    const topicOk = async (topicId) => !!(await env.DB.prepare("SELECT 1 AS ok FROM Plan_Topics WHERE Topic_ID = ? AND Course_ID = ?").bind(String(topicId || ''), courseId).first());

    if (request.method === 'GET' && path === '/api/course-plan') {
        const topics = await env.DB.prepare("SELECT * FROM Plan_Topics WHERE Course_ID = ? ORDER BY Sort_Order, Topic_ID").bind(courseId).all();
        const links = await env.DB.prepare("SELECT Topic_ID, Date FROM Plan_Day_Links WHERE Course_ID = ? ORDER BY Date").bind(courseId).all();
        const syl = await env.DB.prepare("SELECT File_Name, Mime_Type, Updated_At FROM Course_Syllabus WHERE Course_ID = ?").bind(courseId).first();
        const byTopic = new Map();
        (links.results || []).forEach(l => { if (!byTopic.has(l.Topic_ID)) byTopic.set(l.Topic_ID, []); byTopic.get(l.Topic_ID).push(l.Date); });
        // The lecturer's other classes with the same course code (a syllabus and plan are usually shared by them).
        const others = await env.DB.prepare(`SELECT c.Course_ID, c.CourseTitle, c.ScheduleDay, c.TimePeriod,
                (SELECT COUNT(*) FROM Course_Syllabus s WHERE s.Course_ID = c.Course_ID) AS Has_Syl,
                (SELECT COUNT(*) FROM Plan_Topics t WHERE t.Course_ID = c.Course_ID) AS Topic_Count
            FROM Courses c WHERE c.CourseCode = (SELECT CourseCode FROM Courses WHERE Course_ID = ?) AND c.Lecturer_ID = ? AND c.Course_ID != ? ORDER BY c.CourseTitle, c.ScheduleDay`)
            .bind(courseId, course.Lecturer_ID, courseId).all();
        return json(corsHeaders, {
            success: true,
            sameCode: (others.results || []).map(o => ({ courseId: o.Course_ID, title: o.CourseTitle || '', day: o.ScheduleDay || '', time: o.TimePeriod || '', hasSyllabus: !!o.Has_Syl, topics: o.Topic_Count || 0 })),
            syllabus: syl ? { name: syl.File_Name, mimeType: syl.Mime_Type, updatedAt: syl.Updated_At } : null,
            topics: (topics.results || []).map(t => ({
                topicId: t.Topic_ID, time: t.Time_Allot || '', contents: t.Contents || '', questions: t.Questions || '', outcomes: t.Outcomes || '',
                activities: t.Activities || '', assessments: t.Assessments || '', refs: t.Refs || '', arTask: t.AR_Task || '', arOutput: t.AR_Output || '', dates: byTopic.get(t.Topic_ID) || []
            }))
        });
    }

    if (request.method === 'POST' && path === '/api/plan-topic') {
        const values = FIELDS.map(([key, , max]) => clean(body[key], max));
        if (!values[0] && !values[1]) return json(corsHeaders, { error: 'Give the topic a time allotment or course contents.' }, 400);
        const now = new Date().toISOString();
        if (body.topicId) {
            if (!(await topicOk(body.topicId))) return json(corsHeaders, { error: 'Topic not found.' }, 404);
            await env.DB.prepare(`UPDATE Plan_Topics SET ${FIELDS.map(([, col]) => col + ' = ?').join(', ')}, Updated_At = ? WHERE Topic_ID = ? AND Course_ID = ?`)
                .bind(...values, now, String(body.topicId), courseId).run();
            return json(corsHeaders, { success: true, topicId: String(body.topicId) });
        }
        const next = await env.DB.prepare("SELECT COALESCE(MAX(Sort_Order), 0) + 1 AS n FROM Plan_Topics WHERE Course_ID = ?").bind(courseId).first();
        const topicId = crypto.randomUUID();
        await env.DB.prepare(`INSERT INTO Plan_Topics (Topic_ID, Course_ID, Sort_Order, ${FIELDS.map(([, col]) => col).join(', ')}, Updated_At) VALUES (?, ?, ?, ${FIELDS.map(() => '?').join(', ')}, ?)`)
            .bind(topicId, courseId, next.n, ...values, now).run();
        return json(corsHeaders, { success: true, topicId }, 201);
    }

    if (request.method === 'POST' && path === '/api/plan-quick-add') {
        // One topic per line: "Week 3 & 4 | Financial Intermediaries" (the part before | is the time allotment).
        const lines = (Array.isArray(body.lines) ? body.lines : []).slice(0, 80)
            .map(l => ({ time: clean(l && l.time, 120), contents: clean(l && l.contents, 4000), questions: clean(l && l.questions, 4000), outcomes: clean(l && l.outcomes, 4000),
                activities: clean(l && l.activities, 4000), assessments: clean(l && l.assessments, 4000), refs: clean(l && l.refs, 4000), arTask: clean(l && l.arTask, 2000), arOutput: clean(l && l.arOutput, 2000) }))
            .filter(l => l.time || l.contents);
        if (!lines.length) return json(corsHeaders, { error: 'Nothing to add.' }, 400);
        const first = await env.DB.prepare("SELECT COALESCE(MAX(Sort_Order), 0) AS n FROM Plan_Topics WHERE Course_ID = ?").bind(courseId).first();
        const now = new Date().toISOString();
        await env.DB.batch(lines.map((l, i) => env.DB.prepare("INSERT INTO Plan_Topics (Topic_ID, Course_ID, Sort_Order, Time_Allot, Contents, Questions, Outcomes, Activities, Assessments, Refs, AR_Task, AR_Output, Updated_At) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
            .bind(crypto.randomUUID(), courseId, first.n + i + 1, l.time, l.contents, l.questions, l.outcomes, l.activities, l.assessments, l.refs, l.arTask, l.arOutput, now)));
        return json(corsHeaders, { success: true, added: lines.length }, 201);
    }

    if (request.method === 'POST' && path === '/api/plan-topic-delete') {
        if (!(await topicOk(body.topicId))) return json(corsHeaders, { error: 'Topic not found.' }, 404);
        await env.DB.batch([
            env.DB.prepare("DELETE FROM Plan_Day_Links WHERE Course_ID = ? AND Topic_ID = ?").bind(courseId, String(body.topicId)),
            env.DB.prepare("DELETE FROM Plan_Topics WHERE Course_ID = ? AND Topic_ID = ?").bind(courseId, String(body.topicId))
        ]);
        return json(corsHeaders, { success: true });
    }

    if (request.method === 'POST' && path === '/api/plan-topic-move') {
        const dir = Number(body.dir) < 0 ? -1 : 1;
        const rows = (await env.DB.prepare("SELECT Topic_ID FROM Plan_Topics WHERE Course_ID = ? ORDER BY Sort_Order, Topic_ID").bind(courseId).all()).results || [];
        const i = rows.findIndex(r => r.Topic_ID === String(body.topicId));
        if (i < 0) return json(corsHeaders, { error: 'Topic not found.' }, 404);
        const j = i + dir;
        if (j >= 0 && j < rows.length) { const t = rows[i]; rows[i] = rows[j]; rows[j] = t; }
        await env.DB.batch(rows.map((r, n) => env.DB.prepare("UPDATE Plan_Topics SET Sort_Order = ? WHERE Topic_ID = ? AND Course_ID = ?").bind(n + 1, r.Topic_ID, courseId)));
        return json(corsHeaders, { success: true });
    }

    // Replaces the topics linked to one date (an empty list = a day with no plan topic, for example a quiz or exam day).
    if (request.method === 'POST' && path === '/api/plan-day') {
        if (!isDate(body.date)) return json(corsHeaders, { error: 'Missing or invalid date.' }, 400);
        const ids = [...new Set((Array.isArray(body.topicIds) ? body.topicIds : []).map(String))].slice(0, 20);
        for (const id of ids) if (!(await topicOk(id))) return json(corsHeaders, { error: 'Topic not found.' }, 404);
        await env.DB.batch([
            env.DB.prepare("DELETE FROM Plan_Day_Links WHERE Course_ID = ? AND Date = ?").bind(courseId, body.date),
            ...ids.map(id => env.DB.prepare("INSERT INTO Plan_Day_Links (Course_ID, Date, Topic_ID) VALUES (?, ?, ?)").bind(courseId, body.date, id))
        ]);
        return json(corsHeaders, { success: true, linked: ids.length });
    }

    // Copies this class's syllabus and learning plan to other classes of the same lecturer with the same course code.
    // The syllabus file is shared (same Drive file); plan topics are copied without their calendar links, and only into a class that has no topics yet.
    if (request.method === 'POST' && path === '/api/plan-copy') {
        const targets = [...new Set((Array.isArray(body.toCourseIds) ? body.toCourseIds : []).map(String))].filter(id => id !== courseId).slice(0, 30);
        if (!targets.length) return json(corsHeaders, { error: 'Pick a class to copy to.' }, 400);
        const src = await env.DB.prepare("SELECT CourseCode FROM Courses WHERE Course_ID = ?").bind(courseId).first();
        const syl = await env.DB.prepare("SELECT File_ID, File_Name, Mime_Type FROM Course_Syllabus WHERE Course_ID = ?").bind(courseId).first();
        const topics = (await env.DB.prepare("SELECT * FROM Plan_Topics WHERE Course_ID = ? ORDER BY Sort_Order, Topic_ID").bind(courseId).all()).results || [];
        if (!syl && !topics.length) return json(corsHeaders, { error: 'This class has no syllabus or plan to copy yet.' }, 400);
        const now = new Date().toISOString();
        let syllabusCopied = 0, planCopied = 0, planSkipped = 0;
        for (const to of targets) {
            const t = await env.DB.prepare("SELECT CourseCode, Lecturer_ID FROM Courses WHERE Course_ID = ?").bind(to).first();
            if (!t || t.Lecturer_ID !== course.Lecturer_ID || t.CourseCode !== src.CourseCode) return json(corsHeaders, { error: 'You can only copy to your own classes with the same course code.' }, 403);
            if (syl) {
                await env.DB.prepare("INSERT INTO Course_Syllabus (Course_ID, File_ID, File_Name, Mime_Type, Updated_At) VALUES (?, ?, ?, ?, ?) ON CONFLICT(Course_ID) DO UPDATE SET File_ID = excluded.File_ID, File_Name = excluded.File_Name, Mime_Type = excluded.Mime_Type, Updated_At = excluded.Updated_At")
                    .bind(to, syl.File_ID, syl.File_Name, syl.Mime_Type, now).run();
                syllabusCopied++;
            }
            if (topics.length) {
                const has = await env.DB.prepare("SELECT COUNT(*) AS n FROM Plan_Topics WHERE Course_ID = ?").bind(to).first();
                if (has.n > 0) { planSkipped++; continue; }
                await env.DB.batch(topics.map((x, i) => env.DB.prepare("INSERT INTO Plan_Topics (Topic_ID, Course_ID, Sort_Order, Time_Allot, Contents, Questions, Outcomes, Activities, Assessments, Refs, AR_Task, AR_Output, Updated_At) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)")
                    .bind(crypto.randomUUID(), to, i + 1, x.Time_Allot, x.Contents, x.Questions, x.Outcomes, x.Activities, x.Assessments, x.Refs, x.AR_Task || null, x.AR_Output || null, now)));
                planCopied++;
            }
        }
        return json(corsHeaders, { success: true, syllabusCopied, planCopied, planSkipped });
    }

    if (request.method === 'POST' && path === '/api/course-syllabus') {
        const { base64, fileName, mimeType } = body;
        const ext = SYLLABUS_TYPES[String(mimeType || '')];
        if (!ext) return json(corsHeaders, { error: 'Attach a PDF, Word (.docx) or picture file.' }, 400);
        if (typeof base64 !== 'string' || base64.length < 100 || base64.length > SYLLABUS_MAX_B64) return json(corsHeaders, { error: 'The file is missing or larger than 4 MB.' }, 400);
        const name = clean(fileName, 120).replace(/[\\/:*?"<>|]/g, '_') || `syllabus.${ext}`;
        const gas = await callGas(env, JSON.stringify({ filename: `${Date.now()}_${name}`, mimeType, base64, pathParts: ['Syllabus', courseId] }));
        if (!gas.fileId) throw new Error('Google Drive did not return a file id.');
        await env.DB.prepare("INSERT INTO Course_Syllabus (Course_ID, File_ID, File_Name, Mime_Type, Updated_At) VALUES (?, ?, ?, ?, ?) ON CONFLICT(Course_ID) DO UPDATE SET File_ID = excluded.File_ID, File_Name = excluded.File_Name, Mime_Type = excluded.Mime_Type, Updated_At = excluded.Updated_At")
            .bind(courseId, gas.fileId, name, mimeType, new Date().toISOString()).run();
        return json(corsHeaders, { success: true }, 201);
    }

    if (request.method === 'GET' && path === '/api/course-syllabus') {
        const row = await env.DB.prepare("SELECT File_ID, File_Name, Mime_Type FROM Course_Syllabus WHERE Course_ID = ?").bind(courseId).first();
        if (!row) return json(corsHeaders, { error: 'No syllabus is attached to this class.' }, 404);
        const gas = await callGas(env, JSON.stringify({ action: 'read', fileId: row.File_ID, anyType: true }));
        if (!gas.base64) throw new Error('Google Drive did not return the file.');
        return json(corsHeaders, { success: true, name: row.File_Name, mimeType: row.Mime_Type, base64: gas.base64 });
    }

    if (request.method === 'POST' && path === '/api/course-syllabus-delete') {
        await env.DB.prepare("DELETE FROM Course_Syllabus WHERE Course_ID = ?").bind(courseId).run();
        return json(corsHeaders, { success: true });
    }

    return json(corsHeaders, { error: 'Not Found' }, 404);
}
