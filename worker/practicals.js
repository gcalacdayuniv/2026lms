// worker/practicals.js
// Practical / major-term activity grading (Student Caller > Grade). Lecturer-only: not listed in auth.js RULES, so
// courseId and assessmentId in the body must belong to the signed-in lecturer. Notes never leave these routes (README privacy rules).
//   GET  /api/practical-grades?courseId=&activity=   saved grades of a class (one activity, or all)
//   GET  /api/practical-templates?courseId=          criteria templates shared by this lecturer's classes with the same course title
//   POST /api/practical-template-save | -delete     { courseId, name[, criteria] }; both return the new list
//   POST /api/practical-grade-save                   one student or a whole group, each with a score and a note; optionally copied to an assessment
import { ensurePracticals } from './schema.js';

const MAX_SCORE_ENTRY = 100000;
const reply = (corsHeaders, status, body) => new Response(JSON.stringify(body), { status, headers: corsHeaders });
const clean = (v, max) => (v == null ? '' : String(v)).trim().slice(0, max);
const keyOf = (v) => String(v == null ? '' : v).toLowerCase().replace(/\s+/g, ' ').trim();   // same title/name ignoring capitals and extra spaces
const secs = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 0 && n <= 86400 ? n : null; };

export async function handlePracticals(request, env, path, url, corsHeaders) {
    const TEMPLATE_PATHS = ['/api/practical-templates', '/api/practical-template-save', '/api/practical-template-delete'];
    if (!['/api/practical-grades', '/api/practical-grade-save', '/api/practical-copy-scores', '/api/practical-grade-delete'].includes(path) && !TEMPLATE_PATHS.includes(path)) return null;
    await ensurePracticals(env);

    if (TEMPLATE_PATHS.includes(path)) {
        const body = request.method === 'POST' ? await request.json() : {};
        const courseId = clean(request.method === 'POST' ? body.courseId : url.searchParams.get('courseId'), 80);
        if (!courseId) return reply(corsHeaders, 400, { error: 'Missing courseId' });
        const course = await env.DB.prepare('SELECT Lecturer_ID, CourseTitle FROM Courses WHERE Course_ID = ?').bind(courseId).first();
        if (!course) return reply(corsHeaders, 404, { error: 'Class not found.' });
        const titleKey = keyOf(course.CourseTitle);
        const list = async () => {
            const r = await env.DB.prepare('SELECT Name, Criteria FROM Practical_Templates WHERE Lecturer_ID = ? AND Title_Key = ? ORDER BY Name_Key').bind(course.Lecturer_ID, titleKey).all();
            return (r.results || []).map(t => { let criteria = []; try { criteria = JSON.parse(t.Criteria); } catch (e) { /* skip */ } return { name: t.Name, criteria }; });
        };
        if (request.method === 'GET') return reply(corsHeaders, 200, { success: true, templates: await list() });
        const name = clean(body.name, 40);
        if (!name) return reply(corsHeaders, 400, { error: 'Give the template a name.' });
        if (path === '/api/practical-template-delete') {
            await env.DB.prepare('DELETE FROM Practical_Templates WHERE Lecturer_ID = ? AND Title_Key = ? AND Name_Key = ?').bind(course.Lecturer_ID, titleKey, keyOf(name)).run();
            return reply(corsHeaders, 200, { success: true, templates: await list() });
        }
        const crit = Array.isArray(body.criteria) ? body.criteria : [];
        if (!crit.length || crit.length > 20) return reply(corsHeaders, 400, { error: 'A template needs 1 to 20 criteria.' });
        const clean20 = [];
        for (const c of crit) {
            const m = Number(c.max), n = clean(c.name, 60);
            if (!n || !Number.isFinite(m) || m <= 0 || m > MAX_SCORE_ENTRY) return reply(corsHeaders, 400, { error: 'Every criterion needs a name and points above 0.' });
            clean20.push({ name: n, max: m });
        }
        const count = await env.DB.prepare('SELECT COUNT(*) AS n FROM Practical_Templates WHERE Lecturer_ID = ? AND Title_Key = ?').bind(course.Lecturer_ID, titleKey).first();
        const exists = await env.DB.prepare('SELECT 1 AS x FROM Practical_Templates WHERE Lecturer_ID = ? AND Title_Key = ? AND Name_Key = ?').bind(course.Lecturer_ID, titleKey, keyOf(name)).first();
        if (!exists && (count && count.n >= 30)) return reply(corsHeaders, 400, { error: 'Up to 30 templates per course title. Delete one first.' });
        await env.DB.prepare(
            `INSERT INTO Practical_Templates (Lecturer_ID, Title_Key, Name_Key, Name, Criteria, Updated_At) VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
             ON CONFLICT (Lecturer_ID, Title_Key, Name_Key) DO UPDATE SET Name = excluded.Name, Criteria = excluded.Criteria, Updated_At = CURRENT_TIMESTAMP`
        ).bind(course.Lecturer_ID, titleKey, keyOf(name), name, JSON.stringify(clean20)).run();
        return reply(corsHeaders, 200, { success: true, templates: await list() });
    }

    if (request.method === 'GET' && path === '/api/practical-grades') {
        const courseId = url.searchParams.get('courseId');
        if (!courseId) return reply(corsHeaders, 400, { error: 'Missing courseId' });
        const activity = clean(url.searchParams.get('activity'), 80);
        const rows = await env.DB.prepare(
            `SELECT p.Activity, p.Student_ID, u.Name, p.Score, p.Max_Score, p.Notes, p.Criteria, p.Set_ID, p.Group_Name, p.Timer_Seconds, p.Elapsed_Seconds, p.Assessment_ID, p.Updated_At
             FROM Practical_Grades p LEFT JOIN Users u ON u.User_ID = p.Student_ID
             WHERE p.Course_ID = ? ${activity ? 'AND p.Activity = ?' : ''} ORDER BY p.Updated_At DESC LIMIT 500`
        ).bind(...(activity ? [courseId, activity] : [courseId])).all();
        const grades = (rows.results || []).map(g => { let criteria = []; try { criteria = JSON.parse(g.Criteria || '[]'); } catch (e) { /* none */ } return { ...g, Criteria: criteria }; });
        return reply(corsHeaders, 200, { success: true, grades });
    }

    if (request.method === 'POST' && path === '/api/practical-grade-save') {
        const b = await request.json();
        const courseId = clean(b.courseId, 80), activity = clean(b.activity, 80);
        const entries = Array.isArray(b.entries) ? b.entries : [];
        if (!courseId || !activity) return reply(corsHeaders, 400, { error: 'Give the activity a name.' });
        if (!entries.length || entries.length > 200) return reply(corsHeaders, 400, { error: 'Choose at least one student to grade.' });

        const max = b.maxScore === '' || b.maxScore == null ? null : Number(b.maxScore);
        if (max !== null && (!Number.isFinite(max) || max < 0 || max > MAX_SCORE_ENTRY)) return reply(corsHeaders, 400, { error: 'Invalid maximum score.' });

        // Students must be enrolled in this class.
        const ids = [...new Set(entries.map(e => String(e.studentId || '')))];
        const enrolled = new Set(((await env.DB.prepare(`SELECT Student_ID FROM Enrollments WHERE Course_ID = ? AND Student_ID IN (${ids.map(() => '?').join(',')})`).bind(courseId, ...ids).all()).results || []).map(r => r.Student_ID));
        const rows = [];
        for (const e of entries) {
            const score = e.score === '' || e.score == null ? null : Number(e.score);
            if (!enrolled.has(String(e.studentId))) return reply(corsHeaders, 400, { error: 'A student is not in this class.' });
            if (score !== null && (!Number.isFinite(score) || score < 0 || score > MAX_SCORE_ENTRY)) return reply(corsHeaders, 400, { error: `Invalid score. Scores must be 0 or more (up to ${MAX_SCORE_ENTRY}).` });
            // Criteria breakdown: [{ name, max, score }], each score 0..max; the total is checked against the score.
            let parts = null;
            if (Array.isArray(e.parts) && e.parts.length) {
                if (e.parts.length > 20) return reply(corsHeaders, 400, { error: 'Up to 20 criteria.' });
                parts = [];
                for (const x of e.parts) {
                    const pm = Number(x.max), ps = x.score === '' || x.score == null ? 0 : Number(x.score);
                    if (!Number.isFinite(pm) || pm <= 0 || pm > MAX_SCORE_ENTRY || !Number.isFinite(ps) || ps < 0 || ps > pm) return reply(corsHeaders, 400, { error: 'A criterion score is outside its points.' });
                    parts.push({ name: clean(x.name, 60), max: pm, score: ps });
                }
                const sum = parts.reduce((a, x) => a + x.score, 0);
                if (score !== null && Math.abs(sum - score) > 0.01) return reply(corsHeaders, 400, { error: 'The grade does not match the criteria total.' });
            }
            rows.push({ id: String(e.studentId), score, notes: clean(e.notes, 2000), criteria: parts ? JSON.stringify(parts) : null });
        }

        const setId = clean(b.setId, 80) || null;
        if (setId && setId !== 'reporting') {
            const ok = await env.DB.prepare('SELECT 1 AS ok FROM Group_Sets WHERE Set_ID = ? AND Course_ID = ?').bind(setId, courseId).first();
            if (!ok) return reply(corsHeaders, 400, { error: 'That group set is not in this class.' });
        }
        const assessmentId = clean(b.assessmentId, 80) || null;
        if (assessmentId) {
            const ok = await env.DB.prepare('SELECT 1 AS ok FROM Assessments WHERE Assessment_ID = ? AND Course_ID = ?').bind(assessmentId, courseId).first();
            if (!ok) return reply(corsHeaders, 400, { error: 'That assessment is not in this class.' });
        }

        const groupName = clean(b.groupName, 80) || null, timer = secs(b.timerSeconds), elapsed = secs(b.elapsedSeconds);
        const st = [];
        for (const r of rows) {
            st.push(env.DB.prepare(
                `INSERT INTO Practical_Grades (Grade_ID, Course_ID, Activity, Student_ID, Score, Max_Score, Notes, Criteria, Set_ID, Group_Name, Timer_Seconds, Elapsed_Seconds, Assessment_ID, Updated_At)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
                 ON CONFLICT (Course_ID, Activity, Student_ID) DO UPDATE SET Score = excluded.Score, Max_Score = excluded.Max_Score, Notes = excluded.Notes, Criteria = excluded.Criteria, Set_ID = excluded.Set_ID,
                   Group_Name = excluded.Group_Name, Timer_Seconds = excluded.Timer_Seconds, Elapsed_Seconds = excluded.Elapsed_Seconds, Assessment_ID = excluded.Assessment_ID, Updated_At = CURRENT_TIMESTAMP`
            ).bind(crypto.randomUUID(), courseId, activity, r.id, r.score, max, r.notes, r.criteria, setId, groupName, timer, elapsed, assessmentId));
            // Copy to the chosen assessment: only these students change, like Record Scores with "partial".
            if (assessmentId && r.score !== null) {
                st.push(env.DB.prepare('DELETE FROM Assessment_Scores WHERE Assessment_ID = ? AND Student_ID = ?').bind(assessmentId, r.id));
                st.push(env.DB.prepare('INSERT INTO Assessment_Scores (Score_ID, Assessment_ID, Student_ID, Score) VALUES (?, ?, ?, ?)').bind(crypto.randomUUID(), assessmentId, r.id, r.score));
            }
        }
        await env.DB.batch(st);
        return reply(corsHeaders, 200, { success: true, saved: rows.length, copied: assessmentId ? rows.filter(r => r.score !== null).length : 0 });
    }

    // Send the saved grades of one activity to an assessment in Record Scores (for grades saved without the link).
    if (request.method === 'POST' && path === '/api/practical-copy-scores') {
        const b = await request.json();
        const courseId = clean(b.courseId, 80), activity = clean(b.activity, 80), assessmentId = clean(b.assessmentId, 80);
        if (!courseId || !activity || !assessmentId) return reply(corsHeaders, 400, { error: 'Choose the activity and the assessment.' });
        const ok = await env.DB.prepare('SELECT 1 AS ok FROM Assessments WHERE Assessment_ID = ? AND Course_ID = ?').bind(assessmentId, courseId).first();
        if (!ok) return reply(corsHeaders, 400, { error: 'That assessment is not in this class.' });
        const rows = ((await env.DB.prepare('SELECT Student_ID, Score FROM Practical_Grades WHERE Course_ID = ? AND Activity = ? AND Score IS NOT NULL').bind(courseId, activity).all()).results) || [];
        if (!rows.length) return reply(corsHeaders, 400, { error: 'This activity has no grades to copy.' });
        const st = [];
        for (const r of rows) {
            st.push(env.DB.prepare('DELETE FROM Assessment_Scores WHERE Assessment_ID = ? AND Student_ID = ?').bind(assessmentId, r.Student_ID));
            st.push(env.DB.prepare('INSERT INTO Assessment_Scores (Score_ID, Assessment_ID, Student_ID, Score) VALUES (?, ?, ?, ?)').bind(crypto.randomUUID(), assessmentId, r.Student_ID, r.Score));
        }
        st.push(env.DB.prepare('UPDATE Practical_Grades SET Assessment_ID = ? WHERE Course_ID = ? AND Activity = ?').bind(assessmentId, courseId, activity));
        await env.DB.batch(st);
        return reply(corsHeaders, 200, { success: true, copied: rows.length });
    }

    // Delete the saved grade of some students of an activity, or the whole activity (no studentIds). removeScores also takes the
    // copied score out of Record Scores, but only where it still equals the activity's grade (a score changed by hand stays).
    if (request.method === 'POST' && path === '/api/practical-grade-delete') {
        const b = await request.json();
        const courseId = clean(b.courseId, 80), activity = clean(b.activity, 80);
        if (!courseId || !activity) return reply(corsHeaders, 400, { error: 'Choose the activity to delete.' });
        const ids = Array.isArray(b.studentIds) ? [...new Set(b.studentIds.map(x => String(x)))].slice(0, 500) : null;
        if (ids && !ids.length) return reply(corsHeaders, 400, { error: 'Choose who to delete.' });
        const where = `Course_ID = ? AND Activity = ?${ids ? ` AND Student_ID IN (${ids.map(() => '?').join(',')})` : ''}`;
        const args = ids ? [courseId, activity, ...ids] : [courseId, activity];
        const rows = ((await env.DB.prepare(`SELECT Student_ID, Score, Assessment_ID FROM Practical_Grades WHERE ${where}`).bind(...args).all()).results) || [];
        if (!rows.length) return reply(corsHeaders, 404, { error: 'That grade was not found.' });
        const st = [];
        let removed = 0;
        if (b.removeScores) {
            for (const r of rows) {
                if (!r.Assessment_ID || r.Score === null || r.Score === undefined) continue;
                st.push(env.DB.prepare('DELETE FROM Assessment_Scores WHERE Assessment_ID = ? AND Student_ID = ? AND Score = ?').bind(r.Assessment_ID, r.Student_ID, r.Score));
                removed++;
            }
        }
        st.push(env.DB.prepare(`DELETE FROM Practical_Grades WHERE ${where}`).bind(...args));
        await env.DB.batch(st);
        return reply(corsHeaders, 200, { success: true, deleted: rows.length, scoresRemoved: removed });
    }
    return null;
}
