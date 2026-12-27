import { groupByUnit, unitLabel, coursesOf, fileName, meetUrl, coveredDates, tightTime, halfMonth, rowFor, buildReport, problems, shortDate } from '../../js/accomplishment-model.js';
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
ok('the usual sentence stays, then the plan output is added (the link is only in the usual sentence)', planned.output.startsWith('Conducted a synchronous class via Google Meet (https://meet.google.com/abc-defg-hij) to cover options. Logged attendance') && planned.output.endsWith('interactive discussion. Conducted a class on options. Evaluated students.'), planned.output);
ok('a plan output without {link} is added as it is; the link is never doubled', rowFor({ ...day, topics: [{ contents: '', task: '', output: 'Delivered the lesson' }] }).output.endsWith('discussion. Delivered the lesson.') && (rowFor({ ...day, topics: [{ contents: '', task: '', output: 'Class {link} done.' }] }).output.match(/meet\.google\.com/g) || []).length === 1
  );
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
if (bad) process.exit(1);
console.log('accomplishment model ok');

{
    const x = rowFor({ ...day, recitation: true, assessments: [{ title: 'Quiz 2: Options', category: 'Quiz' }, { title: 'Role play', category: 'Activity' }] });
    ok('recitation and each quiz / activity of the day are added to the output', x.output.includes('Conducted recitation') && x.output.includes('Administered Quiz 2: Options.') && x.output.includes('Administered activity: Role play.'), x.output);
    ok('no recitation and no quiz adds nothing', !rowFor(day).output.includes('recitation') && !rowFor(day).output.includes('Administered'));
}
