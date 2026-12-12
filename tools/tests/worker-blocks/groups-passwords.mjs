// Worker tests: groups passwords (part of tools/tests/worker.test.mjs; run through it, in order).
import { signToken } from '../../../worker/auth.js';

export default async function run(h) {
  const { L1, call, env, ok, sql } = h;
  // ---- Group sets: several sets of groups per class; Reporting stays on the roster; uploads and students use them
  {
    const t1 = await signToken(env, 'S1'), t2 = await signToken(env, 'S2');
    const sets0 = await call('GET', '/api/group-sets?courseId=C1', { token: L1 });
    ok('Reporting set always exists', sets0.j.sets[0].Set_ID === 'reporting');
    const mk = await call('POST', '/api/group-set-create', { token: L1, body: { courseId: 'C1', name: 'Lab 1' } });
    ok('create a set', mk.s === 201 && !!mk.j.setId);
    ok('duplicate set name refused', (await call('POST', '/api/group-set-create', { token: L1, body: { courseId: 'C1', name: 'lab 1' } })).s === 400);
    ok('the name Reporting is reserved', (await call('POST', '/api/group-set-create', { token: L1, body: { courseId: 'C1', name: 'Reporting' } })).s === 400);
    const sv = (setId, groups) => call('POST', '/api/group-set-save', { token: L1, body: { courseId: 'C1', setId, groups } });
    ok('save a set with topic', (await sv(mk.j.setId, [{ name: 'Team A', topic: 'Circuits', memberIds: ['S1', 'S2'] }])).s === 200);
    const g = await call('GET', `/api/group-set?courseId=C1&setId=${mk.j.setId}`, { token: L1 });
    ok('set returns groups with topic and members', g.j.groups.length === 1 && g.j.groups[0].topic === 'Circuits' && g.j.groups[0].members.length === 2, JSON.stringify(g.j));
    ok('a student in two groups of one set is refused', (await sv(mk.j.setId, [{ name: 'A', memberIds: ['S1'] }, { name: 'B', memberIds: ['S1'] }])).s === 400);
    ok('a non-enrolled student is refused', (await sv(mk.j.setId, [{ name: 'A', memberIds: ['NOPE'] }])).s === 400);
    ok('two groups with the same name are refused', (await sv(mk.j.setId, [{ name: 'A', memberIds: ['S1'] }, { name: 'a', memberIds: ['S2'] }])).s === 400);
    await sv(mk.j.setId, [{ name: 'Team A', topic: 'Circuits', memberIds: ['S1', 'S2'] }]);
    // Reporting is separate from Lab 1
    ok('save the Reporting set writes the roster fields', (await sv('reporting', [{ name: 'R1', topic: 'Topic X', memberIds: ['S1'] }, { name: 'R2', memberIds: ['S2'] }])).s === 200
      && sql.prepare("select Group_Name, Assigned_Topic from Enrollments where Student_ID='S1' and Course_ID='C1'").get().Assigned_Topic === 'Topic X');
    ok('Lab 1 unchanged by Reporting save', (await call('GET', `/api/group-set?courseId=C1&setId=${mk.j.setId}`, { token: L1 })).j.groups[0].members.length === 2);
    const sg = await call('GET', '/api/student-groups?courseId=C1&studentId=S1', { token: t1 });
    ok('student sees groups of every set with teammates', sg.s === 200 && sg.j.groups.length === 2 && sg.j.groups.find(x => x.setName === 'Lab 1').mates[0] !== undefined, JSON.stringify(sg.j));
    ok('a student cannot read another student\'s groups', (await call('GET', '/api/student-groups?courseId=C1&studentId=S1', { token: t2 })).s === 403);
    ok('a student cannot edit sets', (await call('POST', '/api/group-set-save', { token: t1, body: { courseId: 'C1', setId: 'reporting', groups: [] } })).s === 403);
    const gm = await call('GET', `/api/group-members?courseId=C1&studentId=S1&setId=${mk.j.setId}`, { token: t1 });
    ok('group-members honours the set', gm.j.groupName === 'Team A' && gm.j.members.length === 1);
    const gr = await call('GET', '/api/group-members?courseId=C1&studentId=S1', { token: t1 });
    ok('group-members defaults to Reporting', gr.j.groupName === 'R1' && gr.j.members.length === 0);
    ok('rename a set', (await call('POST', '/api/group-set-rename', { token: L1, body: { courseId: 'C1', setId: mk.j.setId, name: 'Lab 2' } })).s === 200);
    ok('Reporting cannot be deleted', (await call('POST', '/api/group-set-delete', { token: L1, body: { courseId: 'C1', setId: 'reporting' } })).s === 400);
    ok('delete a set', (await call('POST', '/api/group-set-delete', { token: L1, body: { courseId: 'C1', setId: mk.j.setId } })).s === 200
      && (await call('GET', '/api/group-sets?courseId=C1', { token: L1 })).j.sets.length === 1);
  }

  // ---- Password reset emails the new password through the Apps Script; it is shown only when the email cannot be sent
  {
    const realFetch = globalThis.fetch;
    const sent = [];
    globalThis.fetch = async (u, init) => { sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ success: true }), { status: 200 }); };
    env.GAS_WEBHOOK_URL = 'https://gas.test/exec';
    const r = await call('POST', '/api/reset-student-password', { token: L1, body: { studentId: 'S2' } });
    ok('reset emails the password and does not return it', r.s === 200 && r.j.emailed === true && !r.j.tempPassword && /^t\*\*\*@/.test(r.j.email), JSON.stringify(r.j));
    const mail = sent.find(x => x.action === 'email');
    ok('the email goes to the student with the password in it', !!mail && mail.to === 'two@x.com' && /Temporary password: \S{10}/.test(mail.body), JSON.stringify(mail));
    const login = await call('POST', '/api/login', { body: { identifier: 'stu2', password: /Temporary password: (\S{10})/.exec(mail.body)[1] } });
    ok('the emailed password works', login.s === 200);
    globalThis.fetch = async () => new Response(JSON.stringify({ success: false, error: 'Mail off' }), { status: 200 });
    const r2 = await call('POST', '/api/reset-student-password', { token: L1, body: { studentId: 'S2' } });
    ok('if the email fails the lecturer gets the password', r2.j.emailed === false && !!r2.j.tempPassword);
    sql.exec("update Users set Email='' where User_ID='S2'");
    const r3 = await call('POST', '/api/reset-student-password', { token: L1, body: { studentId: 'S2' } });
    ok('no email on file: the lecturer gets the password', r3.j.emailed === false && !!r3.j.tempPassword);
    sql.exec("update Users set Email='two@x.com' where User_ID='S2'");
    globalThis.fetch = realFetch;
    delete env.GAS_WEBHOOK_URL;
  }

  // ---- Forgot password: four matching details email a new password directly
  {
    const realFetch = globalThis.fetch;
    const sent = [];
    globalThis.fetch = async (u, init) => { sent.push(JSON.parse(init.body)); return new Response(JSON.stringify({ success: true }), { status: 200 }); };
    env.GAS_WEBHOOK_URL = 'https://gas.test/exec';
    sql.exec("update Users set Name='Dela Cruz, Ana', Student_Number='25-1111', Email='ana@x.com', Contact_Number='0917 123 4567' where User_ID='S2'");
    sql.exec("delete from Login_Attempts where Attempt_Key like 'fp:%'");
    const fp = (o = {}) => call('POST', '/api/forgot-password', { body: { lastName: 'dela cruz', studentNumber: '25-1111', email: 'ANA@x.com', contact: '+63 917-123-4567', ...o } });
    const before = sql.prepare("select Password p from Users where User_ID='S2'").get().p;
    const bad = await fp({ email: 'other@x.com' });
    ok('wrong email: same answer, nothing sent, password unchanged', bad.s === 200 && !sent.length && sql.prepare("select Password p from Users where User_ID='S2'").get().p === before);
    ok('wrong last name: nothing sent', (await fp({ lastName: 'Santos' })).s === 200 && !sent.length);
    ok('wrong contact: nothing sent', (await fp({ contact: '09170000000' })).s === 200 && !sent.length);
    ok('missing detail is refused', (await fp({ contact: '' })).s === 400);
    sql.exec("delete from Login_Attempts where Attempt_Key like 'fp:%'");
    const good = await fp();
    const mail = sent.find(x => x.action === 'email');
    ok('all four details match: same answer and an email is sent', good.s === 200 && !!mail && mail.to === 'ana@x.com', JSON.stringify(good));
    ok('the answer never contains the password', !JSON.stringify(good.j).includes(/Temporary password: (\S{10})/.exec(mail.body)[1]));
    const pw = /Temporary password: (\S{10})/.exec(mail.body)[1];
    ok('the emailed password works', (await call('POST', '/api/login', { body: { identifier: 'stu2', password: pw } })).s === 200);
    // email failure: the password must stay as it was
    sql.exec("delete from Login_Attempts where Attempt_Key like 'fp:%'");
    const keep = sql.prepare("select Password p from Users where User_ID='S2'").get().p;
    globalThis.fetch = async () => new Response(JSON.stringify({ success: false, error: 'Mail off' }), { status: 200 });
    await fp();
    ok('if the email fails the password is not changed', sql.prepare("select Password p from Users where User_ID='S2'").get().p === keep);
    // not a student / unknown number
    ok('unknown student number: same answer', (await fp({ studentNumber: '99-9999' })).s === 200);
    // rate limit: 3 per student number per hour
    sql.exec("delete from Login_Attempts where Attempt_Key like 'fp:%'");
    await fp(); await fp(); await fp();
    ok('4th request for the same student number is limited', (await fp()).s === 429);
    sql.exec("delete from Login_Attempts where Attempt_Key like 'fp:%'");
    sql.exec("update Users set Name='Two', Student_Number=NULL, Email='two@x.com', Contact_Number=NULL where User_ID='S2'");
    globalThis.fetch = realFetch;
    delete env.GAS_WEBHOOK_URL;
  }

}
