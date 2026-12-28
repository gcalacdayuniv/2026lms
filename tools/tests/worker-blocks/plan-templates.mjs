// Worker tests: Course Plans (part of tools/tests/worker.test.mjs; run through it, in order).
import { signToken } from '../../../worker/auth.js';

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
    const ch = await call('POST', '/api/plan-choose', { token: L1, body: { courseId: 'PT1', templateId: tid } });
    const cp = (await call('GET', '/api/course-plan?courseId=PT1', { token: L1 })).j;
    ok('the class now reads the chosen plan (topics + syllabus)', ch.s === 200 && cp.planId === tid && cp.locked === true && cp.topics.length === 2 && cp.syllabus, JSON.stringify(cp).slice(0, 300));
    ok('a class that chose a plan cannot edit topics or syllabus', (await call('POST', '/api/plan-topic', { token: L1, body: { courseId: 'PT1', contents: 'x' } })).s === 400
      && (await call('POST', '/api/plan-topic-delete', { token: L1, body: { courseId: 'PT1', topicId: cp.topics[0].topicId } })).s === 400
      && (await call('POST', '/api/course-syllabus-delete', { token: L1, body: { courseId: 'PT1' } })).s === 400);
    ok('days link to the plan topics', (await call('POST', '/api/plan-day', { token: L1, body: { courseId: 'PT1', date: '2026-10-15', topicIds: [cp.topics[0].topicId] } })).s === 200
      && (await call('GET', '/api/course-plan?courseId=PT1', { token: L1 })).j.topics.some(t => t.dates.includes('2026-10-15')));
    ok('the list counts the class and a used plan cannot be deleted', (await call('GET', '/api/plan-templates?lecturerId=L1', { token: L1 })).j.templates.find(t => t.templateId === tid).classes === 1
      && (await call('POST', '/api/plan-template-delete', { token: L1, body: { templateId: tid } })).s === 409);
    const ch2 = await call('POST', '/api/plan-choose', { token: L1, body: { courseId: 'PT1', templateId: null } });
    ok('using no plan clears the choice and the day links', ch2.s === 200 && ch2.j.clearedLinks === 1 && (await call('GET', '/api/course-plan?courseId=PT1', { token: L1 })).j.planId === null);
    // sharing: private by default; another lecturer can choose or copy it only when shared
    const l2t = l2.j.token;
    sql.exec(`insert into Courses(Course_ID,CourseCode,CourseTitle,Lecturer_ID) values('PT2','FINMAN 7','Other lecturer class','L2')`);
    const l2id = 'L2';
    ok('a plan is private by default and not listed for others', (await call('GET', '/api/plan-templates?lecturerId=' + l2id, { token: l2t })).j.shared.every(x => x.templateId !== tid)
      && (await call('POST', '/api/plan-choose', { token: l2t, body: { courseId: 'PT2', templateId: tid } })).s === 404
      && (await call('POST', '/api/plan-copy', { token: l2t, body: { templateId: tid } })).s === 404);
    ok('only the owner can share', (await call('POST', '/api/plan-template', { token: l2t, body: { lecturerId: l2id, templateId: tid, name: 'x', shared: true } })).s === 404
      && (await call('POST', '/api/plan-template', { token: L1, body: { lecturerId: 'L1', templateId: tid, name: 'FINMAN 7 plan', courseCode: 'FINMAN 7', shared: true } })).s === 200);
    const sh = (await call('GET', '/api/plan-templates?lecturerId=' + l2id, { token: l2t })).j.shared.find(x => x.templateId === tid);
    ok('a shared plan is listed for other lecturers with owner and counts only', sh && sh.topics === 2 && sh.hasSyllabus && sh.owner !== undefined && !('topicList' in sh)
      && (await call('GET', `/api/course-plan?courseId=${tid}`, { token: l2t })).s === 403);
    ok('another lecturer chooses the shared plan (read-only) and its students read it', (await call('POST', '/api/plan-choose', { token: l2t, body: { courseId: 'PT2', templateId: tid } })).s === 200
      && (await call('GET', '/api/course-plan?courseId=PT2', { token: l2t })).j.topics.length === 2
      && (await call('POST', '/api/plan-topic', { token: l2t, body: { courseId: tid, contents: 'x' } })).s === 403
      && (await call('POST', '/api/plan-topic', { token: l2t, body: { courseId: 'PT2', contents: 'x' } })).s === 400);
    const cpy = await call('POST', '/api/plan-copy', { token: l2t, body: { templateId: tid } });
    const mine2 = (await call('GET', '/api/plan-templates?lecturerId=' + l2id, { token: l2t })).j.templates.find(x => x.templateId === cpy.j.templateId);
    ok('a copy is a private plan of the other lecturer with the topics and syllabus', cpy.s === 201 && mine2 && mine2.topics === 2 && mine2.hasSyllabus && !mine2.shared && mine2.name === 'FINMAN 7 plan (copy)');
    ok('unsharing keeps classes that already use it, but hides it from the list', (await call('POST', '/api/plan-template', { token: L1, body: { lecturerId: 'L1', templateId: tid, name: 'FINMAN 7 plan', courseCode: 'FINMAN 7', shared: false } })).s === 200
      && (await call('GET', '/api/course-plan?courseId=PT2', { token: l2t })).j.topics.length === 2
      && (await call('GET', '/api/plan-templates?lecturerId=' + l2id, { token: l2t })).j.shared.every(x => x.templateId !== tid)
      && (await call('POST', '/api/plan-template-delete', { token: L1, body: { templateId: tid } })).s === 409);
    await call('POST', '/api/plan-choose', { token: l2t, body: { courseId: 'PT2', templateId: null } });
    // share with a named lecturer only
    sql.prepare('insert into Users(User_ID,Username,Password,Name,Email,account_status,role) values(?,?,?,?,?,?,?)').run('LPS3', 'lecps3', 'x', 'Three, Plan', 'lecps3@x.com', 'Active', 'lecturer');
    const l3t = await signToken(h.env, 'LPS3');
    const lecs = (await call('GET', '/api/plan-lecturers', { token: L1 })).j.lecturers;
    ok('the share list holds other lecturers only', lecs.some(x => x.id === 'LPS3') && lecs.some(x => x.id === 'L2') && lecs.every(x => x.id !== 'L1' && x.id !== 'S1'));
    ok('only the owner can set who it is shared with', (await call('POST', '/api/plan-share', { token: l2t, body: { templateId: tid, everyone: false, lecturerIds: ['L2'] } })).s === 404);
    const shr = await call('POST', '/api/plan-share', { token: L1, body: { templateId: tid, everyone: false, lecturerIds: ['LPS3', 'S1', 'L1', 'nobody'] } });
    ok('sharing keeps only real other lecturers', shr.s === 200 && shr.j.lecturerIds.join() === 'LPS3', JSON.stringify(shr.j));
    ok('a named lecturer sees and can copy it, an unnamed one cannot', (await call('GET', '/api/plan-templates?lecturerId=LPS3', { token: l3t })).j.shared.some(x => x.templateId === tid)
      && (await call('GET', '/api/plan-templates?lecturerId=L2', { token: l2t })).j.shared.every(x => x.templateId !== tid)
      && (await call('POST', '/api/plan-copy', { token: l3t, body: { templateId: tid } })).s === 201
      && (await call('POST', '/api/plan-copy', { token: l2t, body: { templateId: tid } })).s === 404);
    ok('the owner sees who it is shared with', (await call('GET', '/api/plan-templates?lecturerId=L1', { token: L1 })).j.templates.find(x => x.templateId === tid).sharedWith.join() === 'LPS3');
    ok('clearing the list makes it private again', (await call('POST', '/api/plan-share', { token: L1, body: { templateId: tid, everyone: false, lecturerIds: [] } })).s === 200
      && (await call('GET', '/api/plan-templates?lecturerId=LPS3', { token: l3t })).j.shared.every(x => x.templateId !== tid));
    // classes cannot hold topics of their own: no plan chosen, no writes
    ok('a class without a plan cannot write topics', (await call('POST', '/api/plan-topic', { token: L1, body: { courseId: 'PT1', contents: 'Mine' } })).s === 400);
    ok('rename works and deleting an unused plan removes topics and syllabus', (await call('POST', '/api/plan-template', { token: L1, body: { lecturerId: 'L1', templateId: tid, name: 'Renamed' } })).s === 200
      && (await call('POST', '/api/plan-template-delete', { token: L1, body: { templateId: tid } })).s === 200
      && sql.prepare("select count(*) n from Plan_Topics where Course_ID=?").get(tid).n === 0
      && sql.prepare("select count(*) n from Course_Syllabus where Course_ID=?").get(tid).n === 0);
  }
}
