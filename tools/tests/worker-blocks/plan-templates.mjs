// Worker tests: Course Plans (part of tools/tests/worker.test.mjs; run through it, in order).
export default async function run(h) {
  const { l2, L1, call, ok, sql } = h;
  // ---- Course Plans: made in Admin Tools, a class only chooses one
  {
    sql.exec(`insert into Courses(Course_ID,CourseCode,CourseTitle,Lecturer_ID) values('PT1','FINMAN 7','Capital Market','L1')`);
    const mk = await call('POST', '/api/plan-template', { token: L1, body: { lecturerId: 'L1', name: 'FINMAN 7 plan', courseCode: 'FINMAN 7' } });
    const tid = mk.j.templateId;
    ok('a Course Plan is created', mk.s === 201 && /^TPL-/.test(tid), JSON.stringify(mk.j));
    ok('a nameless plan is refused', (await call('POST', '/api/plan-template', { token: L1, body: { lecturerId: 'L1', name: ' ' } })).s === 400);
    const t1 = await call('POST', '/api/plan-topic', { token: L1, body: { courseId: tid, contents: 'Options', arTask: 'Explain options', arOutput: 'Class {link}' } });
    await call('POST', '/api/plan-topic', { token: L1, body: { courseId: tid, contents: 'Futures' } });
    ok('topics are added to the plan with the plan routes', t1.s === 201 && (await call('GET', `/api/course-plan?courseId=${tid}`, { token: L1 })).j.topics.length === 2);
    ok('another lecturer cannot read or edit it', (await call('GET', `/api/course-plan?courseId=${tid}`, { token: l2.j.token })).s === 403
      && (await call('POST', '/api/plan-topic', { token: l2.j.token, body: { courseId: tid, contents: 'x' } })).s === 403
      && (await call('POST', '/api/plan-choose', { token: l2.j.token, body: { courseId: 'PT1', templateId: tid } })).s === 403);
    ok('the list shows the plan with its topic count', (await call('GET', '/api/plan-templates?lecturerId=L1', { token: L1 })).j.templates.some(t => t.templateId === tid && t.topics === 2 && t.courseCode === 'FINMAN 7'));
    ok('a plan has no calendar days', (await call('POST', '/api/plan-day', { token: L1, body: { courseId: tid, date: '2026-10-15', topicIds: [] } })).s === 400);
    // a plan takes a syllabus
    const realFetch = globalThis.fetch; globalThis.fetch = async () => new Response(JSON.stringify({ success: true, fileId: 'F1' }), { status: 200 });
    h.env.GAS_WEBHOOK_URL = 'https://gas.test/x';
    const sy = await call('POST', '/api/course-syllabus', { token: L1, body: { courseId: tid, base64: 'A'.repeat(300), fileName: 'p.pdf', mimeType: 'application/pdf' } });
    globalThis.fetch = realFetch; delete h.env.GAS_WEBHOOK_URL;
    ok('a Course Plan takes a syllabus file', sy.s === 201, JSON.stringify(sy.j));
    ok('the list shows syllabus and no class yet', (await call('GET', '/api/plan-templates?lecturerId=L1', { token: L1 })).j.templates.some(t => t.templateId === tid && t.hasSyllabus && t.classes === 0));
    // the class has its own topics first
    await call('POST', '/api/plan-topic', { token: L1, body: { courseId: 'PT1', contents: 'Own topic' } });
    ok('own topics are not replaced unless asked', (await call('POST', '/api/plan-choose', { token: L1, body: { courseId: 'PT1', templateId: tid } })).s === 409);
    const ch = await call('POST', '/api/plan-choose', { token: L1, body: { courseId: 'PT1', templateId: tid, replace: true } });
    const cp = (await call('GET', '/api/course-plan?courseId=PT1', { token: L1 })).j;
    ok('the class now reads the chosen plan (topics + syllabus), own topics gone', ch.s === 200 && cp.planId === tid && cp.locked === true && cp.topics.length === 2 && cp.syllabus && sql.prepare("select count(*) n from Plan_Topics where Course_ID='PT1'").get().n === 0, JSON.stringify(cp).slice(0, 300));
    ok('a class that chose a plan cannot edit topics or syllabus', (await call('POST', '/api/plan-topic', { token: L1, body: { courseId: 'PT1', contents: 'x' } })).s === 400
      && (await call('POST', '/api/plan-topic-delete', { token: L1, body: { courseId: 'PT1', topicId: cp.topics[0].topicId } })).s === 400
      && (await call('POST', '/api/course-syllabus-delete', { token: L1, body: { courseId: 'PT1' } })).s === 400);
    ok('days link to the plan topics', (await call('POST', '/api/plan-day', { token: L1, body: { courseId: 'PT1', date: '2026-10-15', topicIds: [cp.topics[0].topicId] } })).s === 200
      && (await call('GET', '/api/course-plan?courseId=PT1', { token: L1 })).j.topics.some(t => t.dates.includes('2026-10-15')));
    ok('the list counts the class and a used plan cannot be deleted', (await call('GET', '/api/plan-templates?lecturerId=L1', { token: L1 })).j.templates.find(t => t.templateId === tid).classes === 1
      && (await call('POST', '/api/plan-template-delete', { token: L1, body: { templateId: tid } })).s === 409);
    const ch2 = await call('POST', '/api/plan-choose', { token: L1, body: { courseId: 'PT1', templateId: null } });
    ok('using no plan clears the choice and the day links', ch2.s === 200 && ch2.j.clearedLinks === 1 && (await call('GET', '/api/course-plan?courseId=PT1', { token: L1 })).j.planId === null);
    // a class plan can be turned into a Course Plan (topics move, plan chosen)
    await call('POST', '/api/plan-topic', { token: L1, body: { courseId: 'PT1', contents: 'Mine A' } });
    await call('POST', '/api/plan-topic', { token: L1, body: { courseId: 'PT1', contents: 'Mine B' } });
    const sv = await call('POST', '/api/plan-save-as-template', { token: L1, body: { courseId: 'PT1', name: 'From class' } });
    const after = (await call('GET', '/api/course-plan?courseId=PT1', { token: L1 })).j;
    ok('turn a class plan into a Course Plan: topics move and it is chosen', sv.s === 201 && after.planId === sv.j.templateId && after.topics.length === 2 && sql.prepare("select count(*) n from Plan_Topics where Course_ID='PT1'").get().n === 0, JSON.stringify(sv.j));
    ok('a class using a plan cannot be turned again', (await call('POST', '/api/plan-save-as-template', { token: L1, body: { courseId: 'PT1', name: 'Again' } })).s === 400);
    await call('POST', '/api/plan-choose', { token: L1, body: { courseId: 'PT1', templateId: null } });
    ok('rename works and deleting an unused plan removes topics and syllabus', (await call('POST', '/api/plan-template', { token: L1, body: { lecturerId: 'L1', templateId: tid, name: 'Renamed' } })).s === 200
      && (await call('POST', '/api/plan-template-delete', { token: L1, body: { templateId: tid } })).s === 200
      && sql.prepare("select count(*) n from Plan_Topics where Course_ID=?").get(tid).n === 0
      && sql.prepare("select count(*) n from Course_Syllabus where Course_ID=?").get(tid).n === 0);
  }
}
