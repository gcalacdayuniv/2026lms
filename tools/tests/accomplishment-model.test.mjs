import { groupByUnit, unitLabel, coursesOf, fileName, meetUrl, coveredDates, tightTime, halfMonth, rowFor, shiftHalf, mergeSimilar, combineDays, buildReport, problems, shortDate, isNstp } from '../../js/accomplishment-model.js';
let bad = 0;
const ok = (n, c, d) => { if (!c) { bad++; console.log('FAIL ' + n, d || ''); } };
ok('covered dates', coveredDates('2026-10-01', '2026-10-15') === 'October 1-15, 2026' && coveredDates('2026-09-28', '2026-10-03') === 'September 28 - October 3, 2026' && coveredDates('2026-12-20', '2027-01-05') === 'December 20, 2026 - January 5, 2027' && coveredDates('2026-10-15', '2026-10-15') === 'October 15, 2026');
ok('time like the form', tightTime('7:00 AM - 10:00 AM') === '7:00AM - 10:00AM' && tightTime('9:00 AM-6:00 PM') === '9:00AM - 6:00PM');
ok('half month', halfMonth('2026-10-20').from === '2026-10-16' && halfMonth('2026-10-20').to === '2026-10-31' && halfMonth('2026-02-03').to === '2026-02-15' && halfMonth('2028-02-29').to === '2028-02-29');
ok('short date', shortDate('2026-10-05') === 'Oct 5, 2026');
ok('meet url from the id only', meetUrl('abc-defg-hij') === 'https://meet.google.com/abc-defg-hij' && meetUrl('') === '');
const day = { courseId: 'C', unitId: 'U1', date: '2026-10-15', time: '7:00 AM - 10:00 AM', courseCode: 'FINMAN 7', section: 'FM 3-10', meetId: 'abc-defg-hij', topics: [{ contents: 'The nature of the option market.\nSecond line', task: '', output: '' }], attendanceTaken: true, hasProof: true };
const r = rowFor(day);
ok('task: attendance is always there, then the topic when no task was set', r.tasks[0] === 'Conduct online class for FM 3-10' && r.tasks[1] === 'Log attendance during the session' && r.tasks[2] === 'The nature of the option market' && r.tasks[3] === 'Second line', JSON.stringify(r.tasks));
ok('output without a plan output: sentence with the Meet link', r.output.includes('(https://meet.google.com/abc-defg-hij)') && r.output.includes('to cover the nature of the option market; second line') && r.output.includes('Logged attendance'), r.output);
const planned = rowFor({ ...day, attendanceTaken: false, topics: [{ contents: 'Options', task: 'Explain the nature of options\nCompare options and forwards', output: 'Conducted a class on options {link}. Evaluated students.' }] });
ok('plan task lines replace the contents, attendance stays', planned.tasks.join('|') === 'Conduct online class for FM 3-10|Log attendance during the session|Explain the nature of options|Compare options and forwards', planned.tasks.join('|'));
ok('order: Meet sentence, plan output, attendance + recitation sentence', planned.output === 'Conducted a synchronous class via Google Meet (https://meet.google.com/abc-defg-hij) to cover options. Conducted a class on options and evaluated students. Logged attendance in the class attendance record and screenshots, and evaluated students through recitation.', planned.output);
ok('a plan output without {link} is kept; the link is never doubled', rowFor({ ...day, topics: [{ contents: '', task: '', output: 'Delivered the lesson' }] }).output.includes('. Delivered the lesson. Logged attendance') && (rowFor({ ...day, topics: [{ contents: '', task: '', output: 'Class {link} done.' }] }).output.match(/meet\.google\.com/g) || []).length === 1);
const two = rowFor({ ...day, topics: [{ contents: 'A', task: '', output: 'Explained A.' }, { contents: 'B', task: '', output: 'Solved B' }, { contents: 'C', task: '', output: 'Reported C' }] });
ok('outputs of several topics of one day are joined with commas and "and"', two.output.includes('. Explained A, solved B and reported C. Logged attendance'), two.output);
ok('two topics are joined with "and"', rowFor({ ...day, topics: [{ contents: '', task: '', output: 'X' }, { contents: '', task: '', output: 'Y' }] }).output.includes('. X and Y. Logged'));
const r2 = rowFor({ ...day, topics: [], attendanceTaken: false, meetId: '' });
ok('a day with no plan topic and no id still has both tasks', r2.tasks.length === 2 && r2.tasks[1] === 'Log attendance during the session' && r2.output.startsWith('Conducted a synchronous class via Google Meet.'), JSON.stringify(r2));
const rep = buildReport({ from: '2026-10-01', to: '2026-10-15', days: [day], courses: [{ code: 'FINMAN 7', title: 'Capital Market' }], profile: { college: 'CABA', department: 'FM', facultyName: 'A B', chairName: 'C', deanName: 'D' } });
ok('report model', rep.covered === 'October 1-15, 2026' && rep.rows.length === 1 && rep.shots[0].title === 'Screen Shot of Online Class held on October 15, 2026' && rep.sign.prepared.title === 'Instructor' && rep.sign.approved.title === 'Dean');
ok('problems listed', problems([{ ...day, meetId: '', hasProof: false, topics: [] }], {}).length === 5 && problems([day], { department: 'b', chairName: 'c', deanName: 'd' }).length === 0);
const units = [{ unitId: 'U1', college: 'CABA', department: 'FM' }, { unitId: 'U2', college: 'CABA', department: 'ACC' }, { unitId: 'U3', college: 'CAS', department: '' }];
const g = groupByUnit([{ ...day, unitId: 'U1' }, { ...day, date: '2026-10-16', unitId: 'U2' }, { ...day, date: '2026-10-17', unitId: '' }, { ...day, date: '2026-10-18', unitId: 'gone' }], units);
ok('days grouped per unit (same college, two departments = two documents); unassigned and unknown units kept apart', g.groups.length === 2 && g.groups[0].label === 'CABA - FM' && g.groups[1].label === 'CABA - ACC' && g.none.length === 2, JSON.stringify(g.groups.map(x => x.label)));
ok('unit label', unitLabel(units[2]) === 'CAS');
ok('courses of a unit, a repeated course code once', coursesOf([{ code: 'A', title: 'a', unitId: 'U1' }, { code: 'A', title: 'a', unitId: 'U1' }, { code: 'B', title: 'b', unitId: 'U2' }], 'U1').length === 1);
ok('file name per unit', fileName('CABA - FM', '2026-10-01', '2026-10-15', 'docx') === 'AR_CABA_-_FM_October_1-15,_2026.docx', fileName('CABA - FM', '2026-10-01', '2026-10-15', 'docx'));
{
    const x = rowFor({ ...day, assessments: [{ title: 'Quiz 2: Options', category: 'Quiz' }, { title: 'Role play', category: 'Activity' }] });
    ok('each quiz / activity comes last, after the attendance + recitation sentence', x.output.endsWith('through recitation. Administered Quiz 2: Options. Administered activity: Role play.'), x.output);
    ok('no quiz adds nothing', !rowFor(day).output.includes('Administered'));
}
{
    ok('exact repeats are dropped and lines with the same first word are merged', mergeSimilar(['Discuss the nature of credit', 'Discuss the functions of credit', 'Present slides', 'Discuss the nature of credit']).join('|') === 'Discuss the nature of credit and functions of credit|Present slides');
    ok('shared opening words are said once', mergeSimilar(['Facilitate an interactive discussion on how credit affects welfare', 'Facilitate an interactive discussion on how borrowers use credit']).join('|') === 'Facilitate an interactive discussion on how credit affects welfare and borrowers use credit');
    ok('one line stays as it is', mergeSimilar(['Explain the Lending Act']).join() === 'Explain the Lending Act');
    const wk = rowFor({ ...day, topics: [{ contents: '', task: 'Discuss the definition of credit\nFacilitate an interactive discussion on credit', output: 'Explained credit and its role. Students recited.' }, { contents: '', task: 'Discuss the sources of credit\nFacilitate an interactive discussion on lending', output: 'Explained credit sources. Students recited.' }] });
    ok('two weeks in one day: tasks and output are combined, not repeated', wk.tasks.filter(t => /^Discuss/.test(t)).length === 1 && wk.tasks.filter(t => /^Facilitate/.test(t)).length === 1 && (wk.output.match(/recited/g) || []).length === 1 && wk.output.includes('Explained credit and its role'), JSON.stringify(wk));
}
{
    const tp = [{ contents: 'Credit', task: 'Discuss credit', output: 'Explained credit' }];
    const dd = [
        { courseId: 'C2', date: '2026-12-11', time: '9:00 PM - 12:00 AM', section: 'BSA 1-101', courseCode: 'FINMAN 6', meetId: 'bbb-bbbb-bbb', topics: tp },
        { courseId: 'C1', date: '2026-12-04', time: '9:00 PM - 3:00 AM', section: 'BSA 1-100', courseCode: 'FINMAN 6', meetId: 'aaa-aaaa-aaa', topics: tp },
        { courseId: 'C3', date: '2026-12-05', time: '8:00 AM - 11:00 AM', section: 'BSA 1-102', courseCode: 'FINMAN 6', meetId: 'ccc-cccc-ccc', topics: [{ contents: 'Other', task: '', output: '' }] }
    ];
    const g = combineDays(dd);
    ok('same course + same topics = one group, oldest first; other topic stays apart', g.length === 2 && g[0].map(d => d.section).join() === 'BSA 1-100,BSA 1-101' && g[1][0].section === 'BSA 1-102', JSON.stringify(g.map(x => x.map(d => d.date))));
    const rep = buildReport({ from: '2026-12-01', to: '2026-12-15', days: dd, courses: [], profile: {}, combine: true });
    const r0 = rep.rows[0];
    ok('combined row: sections in the first task line, every schedule in the dates cell (oldest first)', r0.tasks[0] === 'Conduct online class for BSA 1-100 and BSA 1-101' && r0.dateLines.join('|') === 'Dec 4, 2026|9:00PM - 3:00AM|BSA 1-100||Dec 11, 2026|9:00PM - 12:00AM|BSA 1-101', JSON.stringify(r0));
    ok('combined row names each Meet link followed by its section and the plan text once', r0.output.includes('via Google Meet https://meet.google.com/aaa-aaaa-aaa (BSA 1-100), https://meet.google.com/bbb-bbbb-bbb (BSA 1-101) to cover') && (r0.output.match(/Explained credit/g) || []).length === 1);
    ok('not combined: one row per day', buildReport({ from: '2026-12-01', to: '2026-12-15', days: dd, courses: [], profile: {} }).rows.length === 3);
}
{
    const j = (iso, d) => JSON.stringify(shiftHalf(iso, d));
    ok('next half month: 1st-15th -> 16th-end -> 1st-15th of next month, over the year end', j('2026-10-05', 1) === JSON.stringify({ from: '2026-10-16', to: '2026-10-31' }) && j('2026-10-20', 1) === JSON.stringify({ from: '2026-11-01', to: '2026-11-15' }) && j('2026-12-20', 1) === JSON.stringify({ from: '2027-01-01', to: '2027-01-15' }));
    ok('previous half month, February end and year start', j('2026-10-05', -1) === JSON.stringify({ from: '2026-09-16', to: '2026-09-30' }) && j('2026-10-20', -1) === JSON.stringify({ from: '2026-10-01', to: '2026-10-15' }) && j('2026-03-02', -1) === JSON.stringify({ from: '2026-02-16', to: '2026-02-28' }) && j('2027-01-03', -1) === JSON.stringify({ from: '2026-12-16', to: '2026-12-31' }));
    ok('a custom period moves from the half month of its start date', j('2026-10-09', 1) === JSON.stringify({ from: '2026-10-16', to: '2026-10-31' }));
}
if (bad) process.exit(1);
ok('NSTP is recognised, other colleges are not', isNstp('NSTP') && isNstp(' National Service Training Program') && !isNstp('CABA') && !isNstp(''));
ok('an NSTP report has no college box', buildReport({ from: '2026-10-01', to: '2026-10-15', days: [], courses: [], profile: { college: 'NSTP', department: 'NSTP OFFICE' } }).nstp === true && buildReport({ from: '2026-10-01', to: '2026-10-15', days: [], courses: [], profile: { college: 'CABA' } }).nstp === false);
console.log('accomplishment model ok');
