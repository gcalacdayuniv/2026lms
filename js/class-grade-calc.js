// js/class-grade-calc.js
// The Summary block of the CLASS GRADE workbook (columns BQ..BU) worked out in the app, with the same rules as the Excel file
// (js/class-grade-export.js): every output counts out of 100 (participation too, so it is not diluted), each block =
// (sum / perfect) x 60 + 40, term grade = 30% written + 30% performance + 40% major exam, final grade = (midterm + final term) / 2.
// Inside the performance part attendance is 10% (its own block) and the rest, 90%, is participation + Performance and Report outputs.
// Also the PLV 1-5 conversion of the final grade.
import { onBase, GRADE_BASE } from './grade-base.js';
import { ruleOf } from './participation.js';

export const SLOTS = 9;
export const WRITTEN_CATEGORIES = ['Written', 'Narrative', 'Individual'];
export const PERFORMANCE_CATEGORIES = ['Performance', 'Report'];
const WEIGHTS = { written: 0.3, perf: 0.3, exam: 0.4 };
export const ATT_SHARE = 0.1;   // attendance's share of the performance part
export const TERM_KEYS = ['MidTerm', 'FinalTerm'];
// Participation points out of 100 (the most the class could give in the term = 100).
// Attendance out of 100 (score / the class days of the term x 100).
export const attOn100 = (score, days) => (days > 0 ? Math.min(GRADE_BASE, (Number(score) || 0) / days * GRADE_BASE) : 0);
export const partOn100 = (points, partMax) => (partMax > 0 ? Math.min(GRADE_BASE, (Number(points) || 0) / partMax * GRADE_BASE) : 0);

export const num = (v) => {
    if (v === null || v === undefined || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
};
export const byDate = (a, b) => String(a.Date || '').localeCompare(String(b.Date || ''));

// Which assessments go in which block, per term, in date order.
export function planTerm(rows, term) {
    const seen = new Map();
    for (const row of rows) {
        for (const a of row.assessments || []) {
            if (a.Term === term && !seen.has(a.Assessment_ID)) seen.set(a.Assessment_ID, a);
        }
    }
    const all = [...seen.values()].sort(byDate);
    return {
        written: all.filter(a => WRITTEN_CATEGORIES.includes(a.Category)),
        perf: all.filter(a => PERFORMANCE_CATEGORIES.includes(a.Category)),
        exams: all.filter(a => a.Category === 'MajorExam')
    };
}

// PLV 1-5 scale, the same IF chain as the spreadsheet; null (blank) when there is no grade.
export function plvScale(g) {
    if (g === null || g === undefined || g === '' || !Number.isFinite(Number(g))) return null;
    const v = Number(g);
    if (v >= 97) return 1;
    if (v >= 94) return 1.25;
    if (v >= 91) return 1.5;
    if (v >= 88) return 1.75;
    if (v >= 85) return 2;
    if (v >= 82) return 2.25;
    if (v >= 79) return 2.5;
    if (v >= 76) return 2.75;
    if (v >= 75) return 3;
    return 5;
}

const block = (sum, perfect) => (perfect > 0 ? sum / perfect : 0) * 60 + 40;

// rows = the Class Summary rows with `attendance` per term ({ score, max, points }), as given to the export.
// Returns [{ id, name, status, remark, midterm, finalTerm, grade, plv }] (one per student, sorted by name).
export function computeClassGrades(course, rows) {
    const rule = ruleOf(course);
    const plans = {}, perfect = {};
    for (const term of TERM_KEYS) {
        const plan = planTerm(rows, term);
        const att = rows.map(r => (r.attendance && r.attendance[term]) || { score: 0, max: 0, points: 0 });
        const attMax = Math.max(0, ...att.map(a => a.max));
        const topPoints = Math.max(0, ...att.map(a => a.points));
        const hasAtt = attMax > 0;
        const partMax = hasAtt ? attMax * rule.max : topPoints;
        const hasPart = partMax > 0;
        const extras = (hasAtt ? 1 : 0) + (hasPart ? 1 : 0);
        const written = plan.written.slice(0, SLOTS), perf = plan.perf.slice(0, SLOTS - extras);
        const any = plan.written.length + plan.perf.length + plan.exams.length > 0;
        // A group with no activity is given full credit (a bonus, so it does not pull the grade down).
        const fcW = any && !plan.written.length, fcP = any && !plan.perf.length && !hasPart, fcE = any && !plan.exams.length;
        plans[term] = { written, perf, exams: plan.exams, hasAtt, hasPart, fcW, fcP, fcE, attMax, partMax };
        perfect[term] = {
            written: written.length * GRADE_BASE + (fcW ? GRADE_BASE : 0),
            perf: (hasPart ? GRADE_BASE : 0) + perf.length * GRADE_BASE + (fcP ? GRADE_BASE : 0),
            exam: plan.exams.length ? plan.exams.length * GRADE_BASE : (fcE ? GRADE_BASE : 0)
        };
    }

    const students = [...rows].sort((a, b) => String(a.student.Name || '').localeCompare(String(b.student.Name || '')));
    return students.map((row) => {
        const scoreOf = new Map();
        for (const a of row.assessments || []) scoreOf.set(a.Assessment_ID, num(a.Score) === null ? null : onBase(a.Score, a.Max_Score));
        const val = (a) => { const v = scoreOf.get(a.Assessment_ID); return v === undefined || v === null ? 0 : v; };
        const termGrade = (term) => {
            const p = plans[term], att = (row.attendance && row.attendance[term]) || { score: 0, max: 0, points: 0 };
            const w = p.written.reduce((s, a) => s + val(a), 0) + (p.fcW ? GRADE_BASE : 0);
            const pf = (p.hasPart ? partOn100(att.points, p.partMax) : 0) + p.perf.reduce((s, a) => s + val(a), 0) + (p.fcP ? GRADE_BASE : 0);
            const perfBlock = p.hasAtt ? block(pf, perfect[term].perf) * (1 - ATT_SHARE) + block(attOn100(att.score, p.attMax), GRADE_BASE) * ATT_SHARE : block(pf, perfect[term].perf);
            const ex = p.exams.reduce((s, a) => s + val(a), 0) + (p.fcE ? GRADE_BASE : 0);
            return block(w, perfect[term].written) * WEIGHTS.written + perfBlock * WEIGHTS.perf + block(ex, perfect[term].exam) * WEIGHTS.exam;
        };
        const midterm = termGrade('MidTerm'), finalTerm = termGrade('FinalTerm'), grade = (midterm + finalTerm) / 2;
        const status = String((row.student && row.student.account_status) || '');
        return {
            id: row.student.Student_ID || row.student.Name, name: row.student.Name || '', status,
            remark: status && status.toLowerCase() !== 'active' ? status : '',
            midterm, finalTerm, grade, plv: plvScale(grade)
        };
    });
}

// Sorting for the Class Grade screen. Keys: name, grade, plv (no PLV last), midterm, final, no.
const sortVal = {
    name: (r) => String(r.name).toLowerCase(), no: (r) => r.no, grade: (r) => r.grade, plv: (r) => (r.plv === null ? 99 : r.plv),
    midterm: (r) => r.midterm, final: (r) => r.finalTerm
};

export function sortGrades(list, key, dir) {
    const f = sortVal[key] || sortVal.name, m = dir === 'desc' ? -1 : 1;
    return [...list].sort((a, b) => {
        const x = f(a), y = f(b);
        const c = typeof x === 'string' ? x.localeCompare(y) : x - y;
        return (c || a.no - b.no) * m;
    });
}

