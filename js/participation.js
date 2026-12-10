// js/participation.js
// Participation points, one rule for every screen and for the class grade export. The rule is set for each class
// (Edit Class Details): `base` points for a Present or Late day (default 2) and at most `max` points in one day (default 4).
//  - a student who is Present or Late gets `base` points for that day by default;
//  - points the lecturer adds on top count too, but a day is worth at most `max`;
//  - Absent days give nothing;
//  - the term total can never be more than `max` points for each class day.
export const DAY_BASE = 2;
export const DAY_MAX = 4;
export const DEFAULT_RULE = { base: DAY_BASE, max: DAY_MAX };

// The rule of a class (Courses.Part_Base / Part_Max); anything missing or invalid falls back to 2 and 4.
export const ruleOf = (course) => {
    const c = course || {};
    const n = (v, d) => { const x = Number(v); return v !== null && v !== undefined && v !== '' && Number.isInteger(x) && x >= 0 && x <= 20 ? x : d; };
    const base = n(c.Part_Base, DAY_BASE);
    return { base, max: Math.max(base, n(c.Part_Max, DAY_MAX)) };
};

export const dayPoints = (status, recorded, rule = DEFAULT_RULE) => {
    if (status === 'Absent') return 0;
    const base = (status === 'Present' || status === 'Late') ? rule.base : 0;
    return Math.min(rule.max, base + Math.max(0, Number(recorded) || 0));
};

// classDays = scheduled class days in the term (no-class days left out). Unknown (0) means no cap.
export const termPoints = (records, classDays, rule = DEFAULT_RULE) => {
    const sum = (records || []).reduce((t, r) => t + dayPoints(r.Status, r.Performance_Points, rule), 0);
    return classDays > 0 ? Math.min(sum, rule.max * classDays) : sum;
};
