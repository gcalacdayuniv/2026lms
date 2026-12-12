// worker/scores.js
// Assessment and score routes: the list of assessments for a class, saving scores, and the per-student and
// whole-class summaries that the Class Summary screen and the Class Grade export read.
// worker.js calls handleScores() after the permission check; it returns a Response for its own paths and null otherwise.

import { ensureScanTables, ensureAccessibleExamTables, ensureAssessmentCarry, ensureAssessmentBonus } from './schema.js';

const MAX_BONUS = 1000;
import { ASSESSMENT_TERMS, ASSESSMENT_CATEGORIES } from './constants.js';

// Record Scores may hold more than the max (extra credit); every grade view reads the score capped at the max.
const MAX_SCORE_ENTRY = 100000;
const CAPPED_SCORE_SQL = "CASE WHEN s.Score > a.Max_Score THEN a.Max_Score ELSE s.Score END";

// What a score counts as in every grade view. Own score counts at most the max; when the lecturer chose a second assessment for the
// extra points (Assessments.Carry_To), the surplus (score minus max) is added to the student's score there, 1 to 1, never above that
// assessment's own max. A target never carries on (no chains). Returns Map "assessmentId|studentId" -> score.
// Bonus points (bonusRows: [{ Assessment_ID, Student_ID, Points }], from bonusRowsOf) are added to a stored score first; the total then
// follows the same cap and carry-over. A bonus never creates a score: a student with no stored score on that assessment gets none.
// Statements that set ONE student's score in an assessment (replacing any earlier row) without touching anyone else.
// A null score only removes the row. Run them with env.DB.batch(). Used by uploads, requirements, activity grades, scans and exams.
export function replaceScoreStatements(env, assessmentId, studentId, score) {
    const st = [env.DB.prepare('DELETE FROM Assessment_Scores WHERE Assessment_ID = ? AND Student_ID = ?').bind(assessmentId, studentId)];
    if (score !== null && score !== undefined) st.push(env.DB.prepare('INSERT INTO Assessment_Scores (Score_ID, Assessment_ID, Student_ID, Score) VALUES (?, ?, ?, ?)').bind(crypto.randomUUID(), assessmentId, studentId, score));
    return st;
}

export function effectiveScores(assessments, scoreRows, bonusRows = []) {
    const info = new Map((assessments || []).map(a => [a.Assessment_ID, { max: Number(a.Max_Score), carry: a.Carry_To || null }]));
    const bonusOf = new Map();
    for (const b of bonusRows) { const k = `${b.Assessment_ID}|${b.Student_ID}`; bonusOf.set(k, (bonusOf.get(k) || 0) + Number(b.Points)); }
    const total = (s) => s.Score + (bonusOf.get(`${s.Assessment_ID}|${s.Student_ID}`) || 0);
    const eff = new Map();
    for (const s of (scoreRows || [])) {
        const a = info.get(s.Assessment_ID); if (!a) continue;
        const t = total(s);
        eff.set(`${s.Assessment_ID}|${s.Student_ID}`, a.max > 0 && t > a.max ? a.max : t);
    }
    for (const s of (scoreRows || [])) {
        const a = info.get(s.Assessment_ID);
        const t0 = total(s);
        if (!a || !a.carry || !(a.max > 0) || !(t0 > a.max)) continue;
        const t = info.get(a.carry); if (!t || t.carry) continue;
        const key = `${a.carry}|${s.Student_ID}`;
        const sum = (eff.has(key) ? eff.get(key) : 0) + (t0 - a.max);
        eff.set(key, t.max > 0 && sum > t.max ? t.max : sum);
    }
    return eff;
}

// Flattened bonus rows for a class (or one student): [{ Assessment_ID, Student_ID, Points }].
async function bonusRowsOf(env, courseId, studentId = null) {
    await ensureAssessmentBonus(env);
    const r = await env.DB.prepare("SELECT b.Assessment_ID, b.Points, b.Students FROM Assessment_Bonus b JOIN Assessments a ON a.Assessment_ID = b.Assessment_ID WHERE a.Course_ID = ?").bind(courseId).all();
    const out = [];
    for (const b of (r.results || [])) {
        let ids = []; try { ids = JSON.parse(b.Students) || []; } catch (e) { ids = []; }
        for (const id of ids) if (!studentId || id === studentId) out.push({ Assessment_ID: b.Assessment_ID, Student_ID: id, Points: b.Points });
    }
    return out;
}

// The same effective scores for one student across several classes (the student bell): Map "assessmentId|studentId" -> score.
// A failure returns an empty map, so the caller keeps its plain capped scores.
export async function effectiveForStudent(env, courseIds, studentId) {
    if (!courseIds.length) return new Map();
    try {
        await ensureAssessmentCarry(env); await ensureAssessmentBonus(env);
        const marks = courseIds.map(() => '?').join(',');
        const a = await env.DB.prepare(`SELECT Assessment_ID, Max_Score, Carry_To FROM Assessments WHERE Course_ID IN (${marks})`).bind(...courseIds).all();
        const sc = await env.DB.prepare(`SELECT s.Assessment_ID, s.Student_ID, s.Score FROM Assessment_Scores s JOIN Assessments x ON x.Assessment_ID = s.Assessment_ID WHERE x.Course_ID IN (${marks}) AND s.Student_ID = ? AND s.Score IS NOT NULL`).bind(...courseIds, studentId).all();
        const bz = await env.DB.prepare(`SELECT b.Assessment_ID, b.Points, b.Students FROM Assessment_Bonus b JOIN Assessments x ON x.Assessment_ID = b.Assessment_ID WHERE x.Course_ID IN (${marks})`).bind(...courseIds).all();
        const bonus = [];
        for (const b of (bz.results || [])) { let ids = []; try { ids = JSON.parse(b.Students) || []; } catch (e) { ids = []; } if (ids.includes(studentId)) bonus.push({ Assessment_ID: b.Assessment_ID, Student_ID: studentId, Points: b.Points }); }
        return effectiveScores(a.results, sc.results, bonus);
    } catch (e) { return new Map(); }
}

// The same effective scores for a whole class: { eff: Map "assessmentId|studentId" -> score, max: Map assessmentId -> max }.
// Used by Exam Results to show the score that reaches the class record. A failure returns empty maps.
export async function effectiveForCourse(env, courseId) {
    try {
        await ensureAssessmentCarry(env);
        const a = await env.DB.prepare("SELECT Assessment_ID, Max_Score, Carry_To FROM Assessments WHERE Course_ID = ?").bind(courseId).all();
        const sc = await env.DB.prepare("SELECT s.Assessment_ID, s.Student_ID, s.Score FROM Assessment_Scores s JOIN Assessments x ON x.Assessment_ID = s.Assessment_ID WHERE x.Course_ID = ? AND s.Score IS NOT NULL").bind(courseId).all();
        const bonus = await bonusRowsOf(env, courseId);
        return { eff: effectiveScores(a.results, sc.results, bonus), max: new Map((a.results || []).map(x => [x.Assessment_ID, Number(x.Max_Score)])) };
    } catch (e) { return { eff: new Map(), max: new Map() }; }
}

export async function handleScores(request, env, path, url, corsHeaders) {
    if (path === "/api/assessments" || path === "/api/assessment-carry" || path === "/api/assessment-bonus" || path === "/api/student-summary" || path === "/api/class-summary") await ensureAssessmentCarry(env);

    // Bonus points of an assessment: two sets at most. GET ?assessmentId -> { bonuses: [{ slot, label, points, students }] };
    // POST { assessmentId, slot: 1|2, label, points, students: [ids] } saves one set; points 0 or no students removes it.
    if (path === "/api/assessment-bonus") {
        await ensureAssessmentBonus(env);
        const err = (m, st = 400) => new Response(JSON.stringify({ error: m }), { status: st, headers: corsHeaders });
        if (request.method === "GET") {
            const assessmentId = url.searchParams.get("assessmentId");
            if (!assessmentId) return err("Missing assessmentId");
            const r = await env.DB.prepare("SELECT Slot, Label, Points, Students FROM Assessment_Bonus WHERE Assessment_ID = ? ORDER BY Slot").bind(assessmentId).all();
            const bonuses = (r.results || []).map(b => { let students = []; try { students = JSON.parse(b.Students) || []; } catch (e) { students = []; } return { slot: b.Slot, label: b.Label || "", points: b.Points, students }; });
            return new Response(JSON.stringify({ success: true, bonuses }), { status: 200, headers: corsHeaders });
        }
        if (request.method === "POST") {
            const body = await request.json();
            const slot = Number(body.slot), points = Number(body.points);
            if (!body.assessmentId) return err("Missing assessmentId");
            if (slot !== 1 && slot !== 2) return err("Bonus set must be 1 or 2.");
            const a = await env.DB.prepare("SELECT Assessment_ID, Course_ID FROM Assessments WHERE Assessment_ID = ?").bind(body.assessmentId).first();
            if (!a) return err("Assessment not found.", 404);
            // only students enrolled in this class can qualify
            const enrolled = new Set(((await env.DB.prepare("SELECT Student_ID FROM Enrollments WHERE Course_ID = ?").bind(a.Course_ID).all()).results || []).map(e => e.Student_ID));
            const students = [...new Set((Array.isArray(body.students) ? body.students : []).map(String))].filter(id => enrolled.has(id));
            if (!Number.isFinite(points) || points < 0 || points > MAX_BONUS) return err(`Bonus points must be a number from 0 to ${MAX_BONUS}.`);
            if (points === 0 || !students.length) {
                await env.DB.prepare("DELETE FROM Assessment_Bonus WHERE Assessment_ID = ? AND Slot = ?").bind(body.assessmentId, slot).run();
                return new Response(JSON.stringify({ success: true, removed: true }), { status: 200, headers: corsHeaders });
            }
            const label = String(body.label || "").trim().slice(0, 80);
            await env.DB.prepare(`INSERT INTO Assessment_Bonus (Assessment_ID, Slot, Label, Points, Students) VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(Assessment_ID, Slot) DO UPDATE SET Label = excluded.Label, Points = excluded.Points, Students = excluded.Students, Updated_At = CURRENT_TIMESTAMP`)
                .bind(body.assessmentId, slot, label || null, points, JSON.stringify(students)).run();
            return new Response(JSON.stringify({ success: true, slot, label, points, students }), { status: 200, headers: corsHeaders });
        }
    }

    // Where the extra points of an assessment go: { courseId, assessmentId, carryTo } (carryTo '' or null = nowhere).
    if (request.method === "POST" && path === "/api/assessment-carry") {
        const { courseId, assessmentId, carryTo } = await request.json();
        const err = (m, st = 400) => new Response(JSON.stringify({ error: m }), { status: st, headers: corsHeaders });
        if (!courseId || !assessmentId) return err("Missing courseId or assessmentId");
        const src = await env.DB.prepare("SELECT Assessment_ID FROM Assessments WHERE Assessment_ID = ? AND Course_ID = ?").bind(assessmentId, courseId).first();
        if (!src) return err("Assessment not found.", 404);
        const to = carryTo ? String(carryTo) : null;
        if (to) {
            if (to === assessmentId) return err("Pick a different assessment for the extra points.");
            const t = await env.DB.prepare("SELECT Assessment_ID, Carry_To FROM Assessments WHERE Assessment_ID = ? AND Course_ID = ?").bind(to, courseId).first();
            if (!t) return err("That assessment is not in this class.");
            if (t.Carry_To) return err("That assessment sends its own extra points on. Pick another one.");
            const feeds = await env.DB.prepare("SELECT 1 AS x FROM Assessments WHERE Carry_To = ? AND Course_ID = ? LIMIT 1").bind(assessmentId, courseId).first();
            if (feeds) return err("Other assessments send their extra points here, so this one cannot send them on.");
        }
        await env.DB.prepare("UPDATE Assessments SET Carry_To = ? WHERE Assessment_ID = ?").bind(to, assessmentId).run();
        return new Response(JSON.stringify({ success: true, assessmentId, carryTo: to }), { status: 200, headers: corsHeaders });
    }

    if (request.method === "GET" && path === "/api/assessments") {
        const courseId = url.searchParams.get("courseId");
        if (!courseId) {
            return new Response(JSON.stringify({ error: "Missing courseId" }), { status: 400, headers: corsHeaders });
        }

        const list = await env.DB.prepare(
            `SELECT Assessment_ID, Course_ID, Term, Category, Title, Max_Score, Date, Carry_To
             FROM Assessments WHERE Course_ID = ? ORDER BY Date DESC, Created_At DESC`
        ).bind(courseId).all();

        return new Response(JSON.stringify({ success: true, assessments: list.results }), { status: 200, headers: corsHeaders });
    }

    if (request.method === "POST" && path === "/api/assessments") {
        const body = await request.json();
        const { assessmentId, courseId, term, category, title, maxScore, date } = body;

        const cleanTitle = title ? String(title).trim() : "";
        const max = parseFloat(maxScore);

        if (!courseId || !cleanTitle) {
            return new Response(JSON.stringify({ error: "Course and title are required." }), { status: 400, headers: corsHeaders });
        }
        if (!ASSESSMENT_TERMS.includes(term)) {
            return new Response(JSON.stringify({ error: "Invalid term." }), { status: 400, headers: corsHeaders });
        }
        if (!ASSESSMENT_CATEGORIES.includes(category)) {
            return new Response(JSON.stringify({ error: "Invalid category." }), { status: 400, headers: corsHeaders });
        }
        if (!(max > 0)) {
            return new Response(JSON.stringify({ error: "Maximum score must be greater than 0." }), { status: 400, headers: corsHeaders });
        }

        if (assessmentId) {
            const existing = await env.DB.prepare(
                "SELECT Assessment_ID FROM Assessments WHERE Assessment_ID = ? AND Course_ID = ?"
            ).bind(assessmentId, courseId).first();
            if (!existing) {
                return new Response(JSON.stringify({ error: "Assessment not found." }), { status: 404, headers: corsHeaders });
            }

            await env.DB.prepare(
                `UPDATE Assessments SET Term = ?, Category = ?, Title = ?, Max_Score = ?, Date = ? WHERE Assessment_ID = ?`
            ).bind(term, category, cleanTitle, max, date || null, assessmentId).run();

            return new Response(JSON.stringify({ success: true, assessmentId }), { status: 200, headers: corsHeaders });
        }

        const newId = crypto.randomUUID();
        await env.DB.prepare(
            `INSERT INTO Assessments (Assessment_ID, Course_ID, Term, Category, Title, Max_Score, Date) VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).bind(newId, courseId, term, category, cleanTitle, max, date || null).run();

        return new Response(JSON.stringify({ success: true, assessmentId: newId }), { status: 201, headers: corsHeaders });
    }

    if (request.method === "DELETE" && path === "/api/assessments") {
        const body = await request.json();
        const { assessmentId } = body;

        if (!assessmentId) {
            return new Response(JSON.stringify({ error: "Missing assessmentId" }), { status: 400, headers: corsHeaders });
        }

        await ensureScanTables(env); await ensureAssessmentCarry(env); await ensureAssessmentBonus(env);
        await env.DB.batch([
            env.DB.prepare("DELETE FROM Assessment_Bonus WHERE Assessment_ID = ?").bind(assessmentId),
            env.DB.prepare("UPDATE Assessments SET Carry_To = NULL WHERE Carry_To = ?").bind(assessmentId),
            env.DB.prepare("DELETE FROM Scan_Sheets WHERE Session_ID IN (SELECT Session_ID FROM Scan_Sessions WHERE Assessment_ID = ?)").bind(assessmentId),
            env.DB.prepare("DELETE FROM Scan_Sessions WHERE Assessment_ID = ?").bind(assessmentId),
            env.DB.prepare("DELETE FROM Assessment_Scores WHERE Assessment_ID = ?").bind(assessmentId),
            env.DB.prepare("DELETE FROM Assessments WHERE Assessment_ID = ?").bind(assessmentId)
        ]);

        return new Response(JSON.stringify({ success: true }), { status: 200, headers: corsHeaders });
    }

    if (request.method === "GET" && path === "/api/assessment-scores") {
        const assessmentId = url.searchParams.get("assessmentId");
        if (!assessmentId) {
            return new Response(JSON.stringify({ error: "Missing assessmentId" }), { status: 400, headers: corsHeaders });
        }

        const scores = await env.DB.prepare(
            "SELECT Student_ID, Score FROM Assessment_Scores WHERE Assessment_ID = ?"
        ).bind(assessmentId).all();

        return new Response(JSON.stringify({ success: true, scores: scores.results }), { status: 200, headers: corsHeaders });
    }

    if (request.method === "POST" && path === "/api/assessment-scores") {
        const body = await request.json();
        const { assessmentId, scores, clear, partial } = body;

        if (!assessmentId || !Array.isArray(scores)) {
            return new Response(JSON.stringify({ error: "Invalid payload" }), { status: 400, headers: corsHeaders });
        }

        const assessment = await env.DB.prepare(
            "SELECT Max_Score FROM Assessments WHERE Assessment_ID = ?"
        ).bind(assessmentId).first();   // a score may be above Max_Score (extra credit); the class grade caps it
        if (!assessment) {
            return new Response(JSON.stringify({ error: "Assessment not found." }), { status: 404, headers: corsHeaders });
        }

        // partial: only the listed students change; everyone else (e.g. scan corrections) is kept.
        const statements = partial ? [] : [
            env.DB.prepare("DELETE FROM Assessment_Scores WHERE Assessment_ID = ?").bind(assessmentId)
        ];
        if (partial) {
            for (const sid of (Array.isArray(clear) ? clear : [])) {
                statements.push(env.DB.prepare("DELETE FROM Assessment_Scores WHERE Assessment_ID = ? AND Student_ID = ?").bind(assessmentId, sid));
            }
        }

        for (const entry of scores) {
            const value = parseFloat(entry.score);
            if (!entry.studentId || !Number.isFinite(value) || value < 0 || value > MAX_SCORE_ENTRY) {
                return new Response(JSON.stringify({ error: `Invalid score. Scores must be 0 or more (up to ${MAX_SCORE_ENTRY}).` }), { status: 400, headers: corsHeaders });
            }
            if (partial) statements.push(env.DB.prepare("DELETE FROM Assessment_Scores WHERE Assessment_ID = ? AND Student_ID = ?").bind(assessmentId, entry.studentId));
            statements.push(
                env.DB.prepare(
                    "INSERT INTO Assessment_Scores (Score_ID, Assessment_ID, Student_ID, Score) VALUES (?, ?, ?, ?)"
                ).bind(crypto.randomUUID(), assessmentId, entry.studentId, value)
            );
        }

        if (statements.length) await env.DB.batch(statements);

        return new Response(JSON.stringify({ success: true, saved: scores.length }), { status: 200, headers: corsHeaders });
    }

    if (request.method === "GET" && path === "/api/student-summary") {
        const courseId = url.searchParams.get("courseId");
        const studentId = url.searchParams.get("studentId");

        if (!courseId || !studentId) {
            return new Response(JSON.stringify({ error: "Missing parameters" }), { status: 400, headers: corsHeaders });
        }

        const course = await env.DB.prepare("SELECT Midterm_Start, Midterm_End, Final_Start, Final_End, ScheduleDay FROM Courses WHERE Course_ID = ?").bind(courseId).first();
        if (!course) {
            return new Response(JSON.stringify({ error: "Course not found" }), { status: 404, headers: corsHeaders });
        }

        const sessions = await env.DB.prepare("SELECT Date, Is_No_Class FROM Course_Sessions WHERE Course_ID = ?").bind(courseId).all();

        const records = await env.DB.prepare(
            "SELECT Date, Status, Performance_Points FROM Attendance WHERE Course_ID = ? AND Student_ID = ? ORDER BY Date ASC"
        ).bind(courseId, studentId).all();

        const enrollment = await env.DB.prepare(
            "SELECT Seat_Number, Group_Name, Assigned_Topic FROM Enrollments WHERE Course_ID = ? AND Student_ID = ?"
        ).bind(courseId, studentId).first();

        const submissions = await env.DB.prepare(
            "SELECT * FROM Submissions WHERE Course_ID = ? AND Student_ID = ? ORDER BY Timestamp DESC"
        ).bind(courseId, studentId).all();

        let assessments = [];
        try {
            // Sheet_ID = this student's scanned answer sheet (with a stored photo) for the assessment, if any.
            await ensureScanTables(env);
            await ensureAccessibleExamTables(env);
            // Review_Sheet_ID = the student's scanned paper, once the lecturer released the answers of the linked exam.
            const assessmentRes = await env.DB.prepare(
                `SELECT a.Assessment_ID, a.Term, a.Category, a.Title, a.Max_Score, a.Date, ${CAPPED_SCORE_SQL} AS Score,
                        (SELECT h.Sheet_ID FROM Scan_Sheets h JOIN Scan_Sessions ss ON ss.Session_ID = h.Session_ID
                          WHERE ss.Assessment_ID = a.Assessment_ID AND h.Student_ID = ? AND h.Photo_File_ID IS NOT NULL LIMIT 1) AS Sheet_ID,
                        (SELECT h.Scan_ID FROM Scan_Sheets h JOIN Scan_Sessions ss ON ss.Session_ID = h.Session_ID
                          WHERE ss.Assessment_ID = a.Assessment_ID AND h.Student_ID = ? AND h.Photo_File_ID IS NOT NULL LIMIT 1) AS Sheet_Version,
                        (SELECT h.Sheet_ID FROM Scan_Sheets h JOIN Scan_Sessions ss ON ss.Session_ID = h.Session_ID
                          WHERE ss.Assessment_ID = a.Assessment_ID AND h.Student_ID = ?
                            AND EXISTS (SELECT 1 FROM Class_Exams ce WHERE ce.Course_ID = ss.Course_ID AND ce.Assessment_ID = a.Assessment_ID AND ce.Release = 1) LIMIT 1) AS Review_Sheet_ID
                 FROM Assessments a
                 LEFT JOIN Assessment_Scores s ON s.Assessment_ID = a.Assessment_ID AND s.Student_ID = ?
                 WHERE a.Course_ID = ?
                 ORDER BY a.Date ASC, a.Created_At ASC`
            ).bind(studentId, studentId, studentId, studentId, courseId).all();
            assessments = assessmentRes.results;
        } catch (err) {
            try {
                const assessmentRes = await env.DB.prepare(
                    `SELECT a.Assessment_ID, a.Term, a.Category, a.Title, a.Max_Score, a.Date, ${CAPPED_SCORE_SQL} AS Score
                     FROM Assessments a
                     LEFT JOIN Assessment_Scores s ON s.Assessment_ID = a.Assessment_ID AND s.Student_ID = ?
                     WHERE a.Course_ID = ?
                     ORDER BY a.Date ASC, a.Created_At ASC`
                ).bind(studentId, courseId).all();
                assessments = assessmentRes.results;
            } catch (err2) {
                assessments = [];
            }
        }

        // Bonus points and extra points carried over from another assessment (see effectiveScores).
        try {
            const all = await env.DB.prepare("SELECT Assessment_ID, Title, Max_Score, Carry_To FROM Assessments WHERE Course_ID = ?").bind(courseId).all();
            const bonus = await bonusRowsOf(env, courseId, studentId);
            if (bonus.length || (all.results || []).some(a => a.Carry_To)) {
                const rows = await env.DB.prepare("SELECT s.Assessment_ID, s.Student_ID, s.Score FROM Assessment_Scores s JOIN Assessments a ON a.Assessment_ID = s.Assessment_ID WHERE a.Course_ID = ? AND s.Student_ID = ?").bind(courseId, studentId).all();
                const eff = effectiveScores(all.results, rows.results, bonus);
                const bonusOf = {}; bonus.forEach(b => { bonusOf[b.Assessment_ID] = (bonusOf[b.Assessment_ID] || 0) + Number(b.Points); });
                // Extra points: what each assessment sends on (ExtraOut + ExtraTo) and what the receiving one gets (ExtraIn + ExtraFrom).
                const bonusSum = (id) => bonusOf[id] || 0, byId = new Map(all.results.map(a => [a.Assessment_ID, a])), extra = {};
                for (const r of rows.results) {
                    const a = byId.get(r.Assessment_ID), t = a && a.Carry_To ? byId.get(a.Carry_To) : null;
                    const surplus = a ? Number(r.Score) + bonusSum(a.Assessment_ID) - Number(a.Max_Score) : 0;
                    if (!t || !(surplus > 0)) continue;
                    (extra[a.Assessment_ID] = extra[a.Assessment_ID] || {}).out = { points: surplus, to: t.Title };
                    const e = (extra[t.Assessment_ID] = extra[t.Assessment_ID] || {}); e.inPts = (e.inPts || 0) + surplus; (e.from = e.from || []).push(a.Title);
                }
                assessments = assessments.map(a => { const e = extra[a.Assessment_ID]; return e ? { ...(a), ...(e.out ? { ExtraOut: e.out.points, ExtraTo: e.out.to } : {}), ...(e.inPts ? { ExtraIn: e.inPts, ExtraFrom: e.from.join(', ') } : {}) } : a; });
                assessments = assessments.map(a => ({ ...(eff.has(`${a.Assessment_ID}|${studentId}`) ? { ...a, Score: eff.get(`${a.Assessment_ID}|${studentId}`) } : a), ...(bonusOf[a.Assessment_ID] && a.Score !== null && a.Score !== undefined ? { Bonus: bonusOf[a.Assessment_ID] } : {}) }));
            }
        } catch (e) { /* the plain capped scores stand */ }

        return new Response(JSON.stringify({
            success: true,
            studentId: studentId,
            course: course,
            sessions: sessions.results,
            records: records.results,
            enrollment: enrollment || {},
            submissions: submissions.results,
            assessments: assessments
        }), { status: 200, headers: corsHeaders });
    }

    // One call for the whole class (lecturer only): replaces one /api/student-summary call per student.
    if (request.method === "GET" && path === "/api/class-summary") {
        const courseId = url.searchParams.get("courseId");
        if (!courseId) {
            return new Response(JSON.stringify({ error: "Missing courseId" }), { status: 400, headers: corsHeaders });
        }

        const course = await env.DB.prepare("SELECT Midterm_Start, Midterm_End, Final_Start, Final_End, ScheduleDay FROM Courses WHERE Course_ID = ?").bind(courseId).first();
        if (!course) {
            return new Response(JSON.stringify({ error: "Course not found" }), { status: 404, headers: corsHeaders });
        }

        const sessions = await env.DB.prepare("SELECT Date, Is_No_Class FROM Course_Sessions WHERE Course_ID = ?").bind(courseId).all();
        const enrolled = await env.DB.prepare("SELECT Student_ID FROM Enrollments WHERE Course_ID = ?").bind(courseId).all();
        const attendance = await env.DB.prepare(
            "SELECT Student_ID, Date, Status, Performance_Points FROM Attendance WHERE Course_ID = ? ORDER BY Date ASC"
        ).bind(courseId).all();
        const assessmentRows = await env.DB.prepare(
            "SELECT Assessment_ID, Term, Category, Title, Max_Score, Date, Carry_To FROM Assessments WHERE Course_ID = ? ORDER BY Date ASC, Created_At ASC"
        ).bind(courseId).all();
        const scoreRows = await env.DB.prepare(
            `SELECT s.Assessment_ID, s.Student_ID, s.Score
             FROM Assessment_Scores s JOIN Assessments a ON a.Assessment_ID = s.Assessment_ID
             WHERE a.Course_ID = ?`
        ).bind(courseId).all();

        const bonusRows = await bonusRowsOf(env, courseId);
        const scoreOf = effectiveScores(assessmentRows.results, scoreRows.results, bonusRows);   // extra credit counts up to the max; surplus may carry to a second assessment

        const recordsOf = new Map();
        for (const r of (attendance.results || [])) {
            if (!recordsOf.has(r.Student_ID)) recordsOf.set(r.Student_ID, []);
            recordsOf.get(r.Student_ID).push({ Date: r.Date, Status: r.Status, Performance_Points: r.Performance_Points });
        }

        const students = {};
        for (const e of (enrolled.results || [])) {
            students[e.Student_ID] = {
                records: recordsOf.get(e.Student_ID) || [],
                assessments: (assessmentRows.results || []).map(a => ({
                    ...a,
                    Score: scoreOf.has(`${a.Assessment_ID}|${e.Student_ID}`) ? scoreOf.get(`${a.Assessment_ID}|${e.Student_ID}`) : null
                }))
            };
        }

        return new Response(JSON.stringify({ success: true, course, sessions: sessions.results, students }), { status: 200, headers: corsHeaders });
    }

    return null;
}
