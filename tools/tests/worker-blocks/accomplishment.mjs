// Worker tests: accomplishment report data (part of tools/tests/worker.test.mjs; run through it, in order).
import { signToken } from '../../../worker/auth.js';
import { nextClassDate } from '../../../worker/accomplishment.js';
export default async function run(h) {
  const { l2, L1, call, ok, sql, env } = h;
  const s1 = await signToken(env, 'S1');
  // ---- Accomplishment report: Meet link per online day, saved report details, online days of a period
  {
    sql.exec(`insert into Courses(Course_ID,CourseCode,CourseTitle,Lecturer_ID,TimePeriod,ScheduleDay,Target_Course,Target_Year,Target_Section) values('AR1','FINMAN 7','Capital Market','L1','7:00 AM - 10:00 AM','Thursday','FM','3','10')`);
    const on = (c, d) => call('POST', '/api/class-mode', { token: L1, body: { courseId: c, date: d, mode: 'online' } });
    await on('AR1', '2026-10-15'); await on('AR1', '2026-10-22'); await on('AR1', '2026-09-01');
    const lk = await call('POST', '/api/class-mode-link', { token: L1, body: { courseId: 'AR1', date: '2026-10-15', link: 'VTK-prjc-wgj' } });
    const lkGet = (await call('GET', '/api/class-mode-link?courseId=AR1&date=2026-10-15', { token: L1 })).j;
    ok('lecturer gives only the Meet id; it is saved as a Google Meet link', lk.s === 200 && lkGet.link === 'https://meet.google.com/vtk-prjc-wgj' && lkGet.meetId === 'vtk-prjc-wgj', JSON.stringify(lkGet));
    ok('a pasted Meet link is cut down to its id', (await call('POST', '/api/class-mode-link', { token: L1, body: { courseId: 'AR1', date: '2026-10-22', link: 'https://meet.google.com/abc-defg-hij?authuser=0' } })).s === 200
      && (await call('GET', '/api/class-mode-link?courseId=AR1&date=2026-10-22', { token: L1 })).j.meetId === 'abc-defg-hij');
    ok('only a Meet id is accepted (other sites and scripts are refused)', (await call('POST', '/api/class-mode-link', { token: L1, body: { courseId: 'AR1', date: '2026-10-15', link: 'javascript:alert(1)' } })).s === 400
      && (await call('POST', '/api/class-mode-link', { token: L1, body: { courseId: 'AR1', date: '2026-10-15', link: 'https://zoom.us/j/123456789' } })).s === 400);
    ok('another lecturer cannot set or read the link', (await call('POST', '/api/class-mode-link', { token: l2.j.token, body: { courseId: 'AR1', date: '2026-10-15', link: 'https://x.test/a' } })).s === 403
      && (await call('GET', '/api/class-mode-link?courseId=AR1&date=2026-10-15', { token: l2.j.token })).s === 403);
    { const r = await call('GET', '/api/class-mode-link?courseId=AR1&date=2026-10-15', { token: s1 }); ok('a student cannot read the link, and the day list does not carry it', r.s === 403 && !JSON.stringify((await call('GET', '/api/class-modes?courseId=AR1', { token: L1 })).j).includes('meet.google'), JSON.stringify(r)); }
    // topic of the day from the Course Plan
    const arPl = (await call('POST', '/api/plan-template', { token: L1, body: { lecturerId: 'L1', name: 'Plan of AR1' } })).j.templateId;
    await call('POST', '/api/plan-choose', { token: L1, body: { courseId: 'AR1', templateId: arPl } });
    const tp = await call('POST', '/api/plan-topic', { token: L1, body: { courseId: arPl, contents: 'Option market as a hedging tool', arTask: 'Explain the nature of the option market', arOutput: 'Conducted a class on options {link}' } });
    await call('POST', '/api/plan-day', { token: L1, body: { courseId: 'AR1', date: '2026-10-15', topicIds: [tp.j.topicId] } });
    sql.exec(`insert into Attendance values('ARA1','AR1','S1','2026-10-15','Present',2)`);
    sql.exec(`insert into Assessments(Assessment_ID,Course_ID,Term,Category,Title,Max_Score,Date) values('ARQ1','AR1','MidTerm','Quiz','Quiz 2: Options',10,'2026-10-15')`);
    sql.exec(`insert into Assessments(Assessment_ID,Course_ID,Term,Category,Title,Max_Score,Date) values('ARQ2','AR1','MidTerm','Activity','Case study',10,'2026-10-18'),('ARQ3','AR1','MidTerm','Quiz','Quiz next class',10,'2026-10-22'),('ARQ4','AR1','MidTerm','Quiz','Quiz before',10,'2026-10-14')`);
    const d = await call('GET', '/api/accomplishment-data?lecturerId=L1&from=2026-10-01&to=2026-10-15', { token: L1 });
    const day = (d.j.days || [])[0];
    ok('the period lists only the online days inside it, with section, time, link, topic and attendance',
      d.s === 200 && d.j.days.length === 1 && day.date === '2026-10-15' && day.courseCode === 'FINMAN 7' && day.section === 'FM 3-10' && day.time === '7:00 AM - 10:00 AM'
      && day.meetId === 'vtk-prjc-wgj' && day.topics[0].contents === 'Option market as a hedging tool' && day.topics[0].task === 'Explain the nature of the option market' && day.topics[0].output.includes('{link}') && day.attendanceTaken === true && day.hasProof === false, JSON.stringify(d.j));
    ok('next class date: weekday list, same weekday a week later, unreadable schedule a week later', nextClassDate('2026-10-15', 'Mon/Thu') === '2026-10-19' && nextClassDate('2026-10-15', 'Thursday') === '2026-10-22' && nextClassDate('2026-10-15', '') === '2026-10-22');
    ok('the day carries the quiz / activity from that class up to (not including) the next class', day.assessments.length === 2 && day.assessments[0].title === 'Quiz 2: Options' && day.assessments[1].title === 'Case study', JSON.stringify(day));
    ok('the course list for the form comes back', (d.j.courses || []).some(c => c.code === 'FINMAN 7' && c.section === 'FM 3-10'));
    ok('an online day nobody planned has no topic and no attendance', (await call('GET', '/api/accomplishment-data?lecturerId=L1&from=2026-10-16&to=2026-10-31', { token: L1 })).j.days[0].topics.length === 0);
    ok('a bad or too long period is refused', (await call('GET', '/api/accomplishment-data?lecturerId=L1&from=2026-10-15&to=2026-10-01', { token: L1 })).s === 400
      && (await call('GET', '/api/accomplishment-data?lecturerId=L1&from=2026-01-01&to=2026-12-31', { token: L1 })).s === 400);
    ok('a lecturer cannot read another lecturer\'s report data', (await call('GET', '/api/accomplishment-data?lecturerId=L1&from=2026-10-01&to=2026-10-15', { token: l2.j.token })).s === 403);
    // saved details: name + position once; units = college + department with their own chairperson and dean; courses assigned to a unit
    const pr0 = await call('GET', '/api/report-profile?lecturerId=L1', { token: L1 });
    ok('no saved details yet: empty fields, no units and a suggested name', pr0.s === 200 && pr0.j.profile.facultyName === '' && pr0.j.units.length === 0 && typeof pr0.j.suggestedName === 'string');
    const unit = (college, department, chair) => ({ college, department, chairName: chair, chairTitle: 'Chairperson', deanName: 'Angeleca SJ Villena, DBA', deanTitle: 'Dean, ' + college });
    const sv = await call('POST', '/api/report-profile', { token: L1, body: { lecturerId: 'L1', facultyName: 'GENEROSO T. CALACDAY JR., MBA', position: 'Instructor', units: [unit('CABA', 'FINANCIAL MANAGEMENT DEPARTMENT', 'MARICRIS A. MALTO'), unit('CABA', 'ACCOUNTANCY DEPARTMENT', 'JUAN DELA CRUZ'), unit('CCS', 'IT DEPARTMENT', 'ANA REYES')] } });
    const pr1 = (await call('GET', '/api/report-profile?lecturerId=L1', { token: L1 })).j;
    ok('the same college can have two departments, each with its own chairperson', sv.s === 200 && pr1.units.length === 3 && pr1.units[0].chairName.startsWith('MARICRIS') && pr1.units[1].chairName === 'JUAN DELA CRUZ' && pr1.profile.position === 'Instructor', JSON.stringify(pr1));
    const [uFm, uAcc, uCcs] = pr1.units.map(u => u.unitId);
    const asg = await call('POST', '/api/report-course-unit', { token: L1, body: { courseId: 'AR1', unitId: uFm } });
    ok('the class screen can read the unit of a course', (await call('GET', '/api/report-course-unit?courseId=AR1', { token: L1 })).j.unitId === uFm);
    ok('another lecturer cannot read it', (await call('GET', '/api/report-course-unit?courseId=AR1', { token: l2.j.token })).s === 403);
    const d2 = (await call('GET', '/api/accomplishment-data?lecturerId=L1&from=2026-10-01&to=2026-10-15', { token: L1 })).j;
    ok('a course class is assigned to a unit; days and the course list carry it', asg.s === 200 && d2.days[0].unitId === uFm && d2.courses.find(c => c.courseId === 'AR1').unitId === uFm, JSON.stringify(d2.courses));
    ok('another lecturer cannot assign my course, nor use my unit', (await call('POST', '/api/report-course-unit', { token: l2.j.token, body: { courseId: 'AR1', unitId: uFm } })).s === 403);
    // details change later: edit in place, the unit id and the assignment stay
    await call('POST', '/api/report-profile', { token: L1, body: { lecturerId: 'L1', facultyName: 'X', position: '', units: pr1.units.map(u => u.unitId === uFm ? { ...u, chairName: 'NEW CHAIR', department: 'FINANCE DEPARTMENT' } : u) } });
    const pr2 = (await call('GET', '/api/report-profile?lecturerId=L1', { token: L1 })).j;
    ok('chairperson, dean and department can change; the course keeps its unit', pr2.units.find(u => u.unitId === uFm).chairName === 'NEW CHAIR' && pr2.units.length === 3
      && (await call('GET', '/api/accomplishment-data?lecturerId=L1&from=2026-10-01&to=2026-10-15', { token: L1 })).j.days[0].unitId === uFm);
    await call('POST', '/api/report-profile', { token: L1, body: { lecturerId: 'L1', facultyName: 'X', position: '', units: pr2.units.filter(u => u.unitId !== uFm) } });
    ok('removing a unit also clears it from the courses', (await call('GET', '/api/accomplishment-data?lecturerId=L1&from=2026-10-01&to=2026-10-15', { token: L1 })).j.days[0].unitId === ''
      && (await call('GET', '/api/report-profile?lecturerId=L1', { token: L1 })).j.units.length === 2);
    ok('the other lecturer cannot read the details', (await call('GET', '/api/report-profile?lecturerId=L1', { token: l2.j.token })).s === 403);
    { const r = await call('GET', '/api/report-profile?lecturerId=L1', { token: s1 }); ok('a student cannot open the report details', r.s === 403, JSON.stringify(r)); }
  }
}
