// Class Grade screen numbers: same rules as the Excel file (BS, BT, BU) and the PLV 1-5 conversion.
import { computeClassGrades, plvScale, sortGrades } from '../../js/class-grade-calc.js';
let bad = 0;
const eq = (n, a, b) => { const ok = Math.abs(a - b) < 1e-9 || a === b; console.log(`${ok ? 'PASS' : 'FAIL'} ${n}${ok ? '' : ` (${a} vs ${b})`}`); if (!ok) bad++; };

// PLV chart (the IF chain of the spreadsheet)
[[100, 1], [97, 1], [96.99, 1.25], [94, 1.25], [91, 1.5], [88, 1.75], [85, 2], [82, 2.25], [79, 2.5], [76, 2.75], [75, 3], [74.99, 5], [40, 5]].forEach(([g, p]) => eq('plv ' + g, plvScale(g), p));
eq('plv blank', plvScale(null), null);

// One midterm written (60/100) and one major exam (80/100); no attendance, no performance, final term empty.
const a = (id, term, cat, max, score) => ({ Assessment_ID: id, Term: term, Category: cat, Title: id, Max_Score: max, Date: '2026-01-01', Score: score });
const rows = [
  { student: { Student_ID: 'S1', Name: 'Cruz, A' }, assessments: [a('w1', 'MidTerm', 'Written', 50, 30), a('e1', 'MidTerm', 'MajorExam', 100, 80)], attendance: {} },
  { student: { Student_ID: 'S2', Name: 'Abad, B', account_status: 'Dropped' }, assessments: [a('w1', 'MidTerm', 'Written', 50, 50), a('e1', 'MidTerm', 'MajorExam', 100, 100)], attendance: {} }
];
const g = computeClassGrades({}, rows);
// midterm S1: written (60/100*60+40)=76 x .3 = 22.8; performance: none -> full credit 100 (block 100) x .3 = 30; exam (80/100*60+40)=88 x .4 = 35.2 -> 88
eq('sorted by name', g[0].name, 'Abad, B');
eq('midterm S1', g[1].midterm, 22.8 + 30 + 35.2);
eq('midterm S2 full marks', g[0].midterm, 100);
// final term has no assessment at all: every block is 40 (as in the Excel file) -> 40
eq('final term not started is 40', g[1].finalTerm, 40);
eq('final grade is the average', g[1].grade, (88 + 40) / 2);
eq('plv from the average', g[1].plv, 5);
eq('remark for a dropped student', g[0].remark, 'Dropped');

// With attendance + participation (class rule 3 per day, 5 most): max attendance 10, participation max 50.
const rows2 = [{ student: { Student_ID: 'S1', Name: 'A' }, assessments: [], attendance: { MidTerm: { score: 10, max: 10, points: 50 } } }, { student: { Student_ID: 'S2', Name: 'B' }, assessments: [], attendance: { MidTerm: { score: 5, max: 10, points: 25 } } }];
const g2 = computeClassGrades({ Part_Base: 3, Part_Max: 5 }, rows2);
eq('perfect attendance: perf block 100, written 40 (no written outputs)', g2[0].midterm, 40 * 0.3 + 100 * 0.3 + 40 * 0.4);
eq('half attendance', g2[1].midterm, 40 * 0.3 + 70 * 0.3 + 40 * 0.4);

// sorting
const list = g.map((r, i) => ({ ...r, no: i + 1 }));
eq('sort by grade desc puts the best first', sortGrades(list, 'grade', 'desc')[0].name, 'Abad, B');
eq('sort by name asc', sortGrades(list, 'name', 'asc')[0].name, 'Abad, B');
eq('sort by plv asc (1 best)', sortGrades(list, 'plv', 'asc')[0].name, 'Abad, B');
if (bad) process.exit(1);
