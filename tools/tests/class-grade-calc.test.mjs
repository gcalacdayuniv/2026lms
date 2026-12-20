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

// Attendance and participation count out of 100 like a quiz, each one item of the performance part (not diluted by raw point totals).
const q = (id, sc) => ({ Assessment_ID: id, Term: 'MidTerm', Category: 'Performance', Title: id, Date: '2026-01-01', Max_Score: 100, Score: sc });
const rows3 = [{ student: { Student_ID: 'S1', Name: 'A' }, assessments: [q('p1', 100)], attendance: { MidTerm: { score: 5, max: 10, points: 25 } } }];
const g3 = computeClassGrades({ Part_Base: 3, Part_Max: 5 }, rows3);
// attendance 50 + participation 50 + quiz 100 = 200 of 300 -> 0.6667*60+40 = 80 (no written/exam activity = full credit)
eq('performance = attendance + participation + quiz, each out of 100', g3[0].midterm, 100 * 0.3 + 80 * 0.3 + 100 * 0.4);
const rows4 = [{ student: { Student_ID: 'S1', Name: 'A' }, assessments: [], attendance: { MidTerm: { score: 10, max: 10, points: 25 } } }];
eq('attendance 100 + participation 50 = 150 of 200', computeClassGrades({ Part_Base: 3, Part_Max: 5 }, rows4)[0].midterm, 40 * 0.3 + 85 * 0.3 + 40 * 0.4);
const rows5 = [{ student: { Student_ID: 'S1', Name: 'A' }, assessments: [q('p1', 100)], attendance: { MidTerm: { score: 10, max: 10, points: 50 } } }];
eq('full marks everywhere: performance 100', computeClassGrades({ Part_Base: 3, Part_Max: 5 }, rows5)[0].midterm, 100);

// A blank score (the student did not submit) counts as 0, like an empty cell in the Excel file: written 0 of 100 -> block 40.
const blank = (id, term, cat, max) => ({ Assessment_ID: id, Term: term, Category: cat, Max_Score: max, Score: null });
const rowsB = [
  { student: { Student_ID: 'S1', Name: 'A' }, assessments: [a('w1', 'MidTerm', 'Written', 100, 100)], attendance: {} },
  { student: { Student_ID: 'S2', Name: 'B' }, assessments: [blank('w1', 'MidTerm', 'Written', 100)], attendance: {} },
  { student: { Student_ID: 'S3', Name: 'C' }, assessments: [], attendance: {} }
];
const gB = computeClassGrades({}, rowsB);
const by = (n) => gB.find(r => r.name === n).midterm;
eq('blank score counts as 0 (not skipped)', by('B'), 40 * 0.3 + 100 * 0.3 + 100 * 0.4);
eq('a student with a score is above a student with a blank', by('A') - by('B'), 60 * 0.3);
eq('no score row at all counts as 0 as well', by('C'), by('B'));

// sorting
const list = g.map((r, i) => ({ ...r, no: i + 1 }));
eq('sort by grade desc puts the best first', sortGrades(list, 'grade', 'desc')[0].name, 'Abad, B');
eq('sort by name asc', sortGrades(list, 'name', 'asc')[0].name, 'Abad, B');
eq('sort by plv asc (1 best)', sortGrades(list, 'plv', 'asc')[0].name, 'Abad, B');
if (bad) process.exit(1);
