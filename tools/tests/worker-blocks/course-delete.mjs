// Worker tests: delete a class with everything in it (part of tools/tests/worker.test.mjs; run through it, in order).
export default async function run(h) {
  const { l2, L1, call, ok, sql, env } = h;
  // ---- Delete a class (password) with its data
  {
    sql.exec(`insert into Courses(Course_ID,CourseCode,CourseTitle,Lecturer_ID) values('DEL1','TEST 1','Test class','L1'),('KEEP1','KEEP 1','Other class','L1')`);
    for (const c of ['DEL1', 'KEEP1']) {
      sql.exec(`insert into Enrollments(Course_ID,Student_ID) values('${c}','S1');
        insert into Attendance values('A-${c}','${c}','S1','2026-10-15','Present',1);
        insert into Assessments(Assessment_ID,Course_ID,Term,Category,Title,Max_Score,Date) values('AS-${c}','${c}','MidTerm','Quiz','Q',10,'2026-10-15');
        insert into Assessment_Scores values('SC-${c}','AS-${c}','S1',9);
        insert into Submissions(Submission_ID,Course_ID,Student_ID,Term,Title,Type,File_URL) values('SU-${c}','${c}','S1','MidTerm','T','Document','https://drive.google.com/file/d/1234567890abcdefghijklmnopqrstuvwxyz/view')`);
      const pl = (await call('POST', '/api/plan-template', { token: L1, body: { lecturerId: 'L1', name: 'Plan of ' + c } })).j.templateId;
      await call('POST', '/api/plan-topic', { token: L1, body: { courseId: pl, contents: 'Topic of ' + c } });
      await call('POST', '/api/plan-choose', { token: L1, body: { courseId: c, templateId: pl } });
      await call('POST', '/api/plan-day', { token: L1, body: { courseId: c, date: '2026-10-15', topicIds: [(await call('GET', `/api/course-plan?courseId=${c}`, { token: L1 })).j.topics[0].topicId] } });
      await call('POST', '/api/class-mode', { token: L1, body: { courseId: c, date: '2026-10-15', mode: 'online' } });
      sql.exec(`update Class_Modes set Proof_File_ID='proof-${c}' where Course_ID='${c}'`);
    }
    const count = (t, c) => sql.prepare(`select count(*) n from ${t} where Course_ID=?`).get(c).n;
    const trashed = [];
    const realFetch = globalThis.fetch;
    env.GAS_WEBHOOK_URL = 'https://gas.example/exec';
    globalThis.fetch = async (u, init) => { try { const b = JSON.parse(init.body); if (b.action === 'trash') trashed.push(...b.fileIds); } catch (e) { /* not json */ } return new Response(JSON.stringify({ success: true }), { status: 200 }); };
    try {
      ok('no password is refused', (await call('POST', '/api/delete-course', { token: L1, body: { courseId: 'DEL1' } })).s === 400 && sql.prepare("select count(*) n from Courses where Course_ID='DEL1'").get().n === 1);
      ok('a wrong password is refused and nothing is deleted', (await call('POST', '/api/delete-course', { token: L1, body: { courseId: 'DEL1', password: 'wrong' } })).s === 400 && sql.prepare("select count(*) n from Courses where Course_ID='DEL1'").get().n === 1);
      ok('another lecturer cannot delete it', (await call('POST', '/api/delete-course', { token: l2.j.token, body: { courseId: 'DEL1', password: 'pass1234' } })).s === 403);
      const r = await call('POST', '/api/delete-course', { token: L1, body: { courseId: 'DEL1', password: 'pass1234' } });
      ok('the right password deletes the class', r.s === 200 && r.j.success, JSON.stringify(r.j));
      ok('its data is gone (roster, attendance, scores, uploads, plan, online days)', sql.prepare("select count(*) n from Courses where Course_ID='DEL1'").get().n === 0
        && ['Enrollments', 'Attendance', 'Assessments', 'Submissions', 'Plan_Day_Links', 'Course_Plan_Choice', 'Class_Modes'].every(t => count(t, 'DEL1') === 0)
        && sql.prepare("select count(*) n from Assessment_Scores where Assessment_ID='AS-DEL1'").get().n === 0);
      ok('Drive files of the class were sent to the bin', trashed.includes('proof-DEL1') && trashed.includes('1234567890abcdefghijklmnopqrstuvwxyz'), JSON.stringify(trashed));
      ok('another class of the lecturer is untouched', sql.prepare("select count(*) n from Courses where Course_ID='KEEP1'").get().n === 1
        && ['Enrollments', 'Attendance', 'Assessments', 'Submissions', 'Plan_Day_Links', 'Course_Plan_Choice', 'Class_Modes'].every(t => count(t, 'KEEP1') === 1)
        && sql.prepare("select count(*) n from Assessment_Scores where Assessment_ID='AS-KEEP1'").get().n === 1);
      ok('deleting a class that is gone says not found', (await call('POST', '/api/delete-course', { token: L1, body: { courseId: 'DEL1', password: 'pass1234' } })).s === 404);
    } finally { globalThis.fetch = realFetch; }
  }
}
