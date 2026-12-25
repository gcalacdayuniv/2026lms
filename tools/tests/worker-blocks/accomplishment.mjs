// Worker tests: accomplishment report data (part of tools/tests/worker.test.mjs; run through it, in order).
import { signToken } from '../../../worker/auth.js';
export default async function run(h) {
  const { l2, L1, call, ok, sql, env } = h;
  const s1 = await signToken(env, 'S1');
  // ---- Accomplishment report: Meet link per online day, saved report details, online days of a period
  {
    sql.exec(`insert into Courses(Course_ID,CourseCode,CourseTitle,Lecturer_ID,TimePeriod,Target_Course,Target_Year,Target_Section) values('AR1','FINMAN 7','Capital Market','L1','7:00 AM - 10:00 AM','FM','3','10')`);
    const on = (c, d) => call('POST', '/api/class-mode', { token: L1, body: { courseId: c, date: d, mode: 'online' } });
    await on('AR1', '2026-10-15'); await on('AR1', '2026-10-22'); await on('AR1', '2026-09-01');
    const lk = await call('POST', '/api/class-mode-link', { token: L1, body: { courseId: 'AR1', date: '2026-10-15', link: 'https://meet.google.com/vtk-prjc-wgj' } });
    ok('lecturer saves the meeting link of an online day', lk.s === 200 && (await call('GET', '/api/class-mode-link?courseId=AR1&date=2026-10-15', { token: L1 })).j.link === 'https://meet.google.com/vtk-prjc-wgj');
    ok('a link must start with https://', (await call('POST', '/api/class-mode-link', { token: L1, body: { courseId: 'AR1', date: '2026-10-15', link: 'javascript:alert(1)' } })).s === 400);
    ok('another lecturer cannot set or read the link', (await call('POST', '/api/class-mode-link', { token: l2.j.token, body: { courseId: 'AR1', date: '2026-10-15', link: 'https://x.test/a' } })).s === 403
      && (await call('GET', '/api/class-mode-link?courseId=AR1&date=2026-10-15', { token: l2.j.token })).s === 403);
    { const r = await call('GET', '/api/class-mode-link?courseId=AR1&date=2026-10-15', { token: s1 }); ok('a student cannot read the link, and the day list does not carry it', r.s === 403 && !JSON.stringify((await call('GET', '/api/class-modes?courseId=AR1', { token: L1 })).j).includes('meet.google'), JSON.stringify(r)); }
    // topic of the day from the Course Plan
    const tp = await call('POST', '/api/plan-topic', { token: L1, body: { courseId: 'AR1', contents: 'Option market as a hedging tool' } });
    await call('POST', '/api/plan-day', { token: L1, body: { courseId: 'AR1', date: '2026-10-15', topicIds: [tp.j.topicId] } });
    sql.exec(`insert into Attendance values('ARA1','AR1','S1','2026-10-15','Present',0)`);
    const d = await call('GET', '/api/accomplishment-data?lecturerId=L1&from=2026-10-01&to=2026-10-15', { token: L1 });
    const day = (d.j.days || [])[0];
    ok('the period lists only the online days inside it, with section, time, link, topic and attendance',
      d.s === 200 && d.j.days.length === 1 && day.date === '2026-10-15' && day.courseCode === 'FINMAN 7' && day.section === 'FM 3-10' && day.time === '7:00 AM - 10:00 AM'
      && day.meetLink.startsWith('https://meet.google.com') && day.topics[0] === 'Option market as a hedging tool' && day.attendanceTaken === true && day.hasProof === false, JSON.stringify(d.j));
    ok('the course list for the form comes back', (d.j.courses || []).some(c => c.code === 'FINMAN 7'));
    ok('an online day nobody planned has no topic and no attendance', (await call('GET', '/api/accomplishment-data?lecturerId=L1&from=2026-10-16&to=2026-10-31', { token: L1 })).j.days[0].topics.length === 0);
    ok('a bad or too long period is refused', (await call('GET', '/api/accomplishment-data?lecturerId=L1&from=2026-10-15&to=2026-10-01', { token: L1 })).s === 400
      && (await call('GET', '/api/accomplishment-data?lecturerId=L1&from=2026-01-01&to=2026-12-31', { token: L1 })).s === 400);
    ok('a lecturer cannot read another lecturer\'s report data', (await call('GET', '/api/accomplishment-data?lecturerId=L1&from=2026-10-01&to=2026-10-15', { token: l2.j.token })).s === 403);
    // saved details
    const pr0 = await call('GET', '/api/report-profile?lecturerId=L1', { token: L1 });
    ok('no saved details yet: empty fields and a suggested name', pr0.s === 200 && pr0.j.profile.college === '' && typeof pr0.j.suggestedName === 'string');
    const sv = await call('POST', '/api/report-profile', { token: L1, body: { lecturerId: 'L1', facultyName: 'GENEROSO T. CALACDAY JR., MBA', college: 'ACCOUNTANCY AND BUSINESS ADMINISTRATION', department: 'FINANCIAL MANAGEMENT DEPARTMENT', chairName: 'MARICRIS A. MALTO, MBA, CFMS', chairTitle: 'Chairperson, Financial Mgmt. Dept.', deanName: 'Angeleca SJ Villena, DBA', deanTitle: 'Dean, CABA', position: 'Instructor' } });
    const pr1 = (await call('GET', '/api/report-profile?lecturerId=L1', { token: L1 })).j.profile;
    ok('the details are saved and read back', sv.s === 200 && pr1.college.startsWith('ACCOUNTANCY') && pr1.chairName.startsWith('MARICRIS') && pr1.position === 'Instructor');
    ok('saving again replaces, and the other lecturer sees none of it', (await call('POST', '/api/report-profile', { token: L1, body: { lecturerId: 'L1', college: 'CABA' } })).s === 200
      && (await call('GET', '/api/report-profile?lecturerId=L1', { token: L1 })).j.profile.college === 'CABA'
      && (await call('GET', '/api/report-profile?lecturerId=L1', { token: l2.j.token })).s === 403);
    { const r = await call('GET', '/api/report-profile?lecturerId=L1', { token: s1 }); ok('a student cannot open the report details', r.s === 403, JSON.stringify(r)); }
  }
}
