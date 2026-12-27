// Worker tests: reusable course plans (part of tools/tests/worker.test.mjs; run through it, in order).
export default async function run(h) {
  const { l2, L1, call, ok, sql } = h;
  // ---- Reusable plans: made in Admin Tools, edited with the plan routes, copied into a class
  {
    sql.exec(`insert into Courses(Course_ID,CourseCode,CourseTitle,Lecturer_ID) values('PT1','FINMAN 7','Capital Market','L1')`);
    const mk = await call('POST', '/api/plan-template', { token: L1, body: { lecturerId: 'L1', name: 'FINMAN 7 plan', courseCode: 'FINMAN 7' } });
    const tid = mk.j.templateId;
    ok('a reusable plan is created', mk.s === 201 && /^TPL-/.test(tid), JSON.stringify(mk.j));
    ok('a nameless plan is refused', (await call('POST', '/api/plan-template', { token: L1, body: { lecturerId: 'L1', name: ' ' } })).s === 400);
    const t1 = await call('POST', '/api/plan-topic', { token: L1, body: { courseId: tid, contents: 'Options', arTask: 'Explain options', arOutput: 'Class {link}' } });
    await call('POST', '/api/plan-topic', { token: L1, body: { courseId: tid, contents: 'Futures' } });
    ok('topics are added to the plan with the plan routes', t1.s === 201 && (await call('GET', `/api/course-plan?courseId=${tid}`, { token: L1 })).j.topics.length === 2);
    ok('another lecturer cannot read or edit it', (await call('GET', `/api/course-plan?courseId=${tid}`, { token: l2.j.token })).s === 403
      && (await call('POST', '/api/plan-topic', { token: l2.j.token, body: { courseId: tid, contents: 'x' } })).s === 403
      && (await call('POST', '/api/plan-apply', { token: l2.j.token, body: { courseId: 'PT1', templateId: tid } })).s === 403);
    ok('the list shows the plan with its topic count', (await call('GET', '/api/plan-templates?lecturerId=L1', { token: L1 })).j.templates.some(t => t.templateId === tid && t.topics === 2 && t.courseCode === 'FINMAN 7'));
    ok('a plan has no calendar days', (await call('POST', '/api/plan-day', { token: L1, body: { courseId: tid, date: '2026-10-15', topicIds: [] } })).s === 400);
    const ap = await call('POST', '/api/plan-apply', { token: L1, body: { courseId: 'PT1', templateId: tid } });
    const cls = (await call('GET', '/api/course-plan?courseId=PT1', { token: L1 })).j.topics;
    ok('the class gets its own copy (new ids, report task and output kept)', ap.s === 200 && cls.length === 2 && cls[0].arTask === 'Explain options' && cls[0].topicId !== t1.j.topicId, JSON.stringify(ap.j));
    ok('a class that has a plan is not overwritten unless asked', (await call('POST', '/api/plan-apply', { token: L1, body: { courseId: 'PT1', templateId: tid } })).s === 409);
    await call('POST', '/api/plan-topic-delete', { token: L1, body: { courseId: 'PT1', topicId: cls[1].topicId } });
    ok('editing the class copy leaves the plan alone', (await call('GET', `/api/course-plan?courseId=${tid}`, { token: L1 })).j.topics.length === 2);
    ok('replace swaps the class plan for the template', (await call('POST', '/api/plan-apply', { token: L1, body: { courseId: 'PT1', templateId: tid, replace: true } })).j.topics === 2);
    const sv = await call('POST', '/api/plan-save-as-template', { token: L1, body: { courseId: 'PT1', name: 'Copy of it' } });
    ok('a class plan can be kept as a new reusable plan', sv.s === 201 && (await call('GET', `/api/course-plan?courseId=${sv.j.templateId}`, { token: L1 })).j.topics.length === 2);
    ok('rename works and deleting removes the topics', (await call('POST', '/api/plan-template', { token: L1, body: { lecturerId: 'L1', templateId: tid, name: 'Renamed' } })).s === 200
      && (await call('POST', '/api/plan-template-delete', { token: L1, body: { templateId: tid } })).s === 200
      && sql.prepare("select count(*) n from Plan_Topics where Course_ID=?").get(tid).n === 0
      && (await call('GET', '/api/course-plan?courseId=PT1', { token: L1 })).j.topics.length === 2);
  }
}
