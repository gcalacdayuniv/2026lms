// Worker tests: classes uploads (part of tools/tests/worker.test.mjs; run through it, in order).
import { signToken } from '../../../worker/auth.js';

export default async function run(h) {
  const { l2, L1, U, call, env, ok, sql } = h;
  // ---- Participation rule per class (Edit Class Details)
  {
    const body = (o = {}) => ({ courseId: 'C1', lecturerId: 'L1', courseCode: 'C1', courseTitle: 'Course One', scheduleDay: 'Monday', timePeriod: '9:00 AM - 10:00 AM', ...o });
    const good = await call('POST', '/api/update-course', { token: L1, body: body({ partBase: 3, partMax: 5 }) });
    const row = sql.prepare("select Part_Base b, Part_Max m from Courses where Course_ID = 'C1'").get();
    ok('participation rule saved for the class', good.s === 200 && row.b === 3 && row.m === 5 && good.j.course.Part_Base === 3, JSON.stringify([good.s, row, good.j]));
    const keep = await call('POST', '/api/update-course', { token: L1, body: body() });
    ok('saving without the rule keeps it', keep.s === 200 && sql.prepare("select Part_Base b from Courses where Course_ID = 'C1'").get().b === 3, JSON.stringify(keep));
    ok('max below base refused', (await call('POST', '/api/update-course', { token: L1, body: body({ partBase: 4, partMax: 2 }) })).s === 400);
    ok('non-whole or huge numbers refused', (await call('POST', '/api/update-course', { token: L1, body: body({ partBase: 1.5, partMax: 4 }) })).s === 400 && (await call('POST', '/api/update-course', { token: L1, body: body({ partBase: 2, partMax: 99 }) })).s === 400);
    ok('another lecturer cannot change the rule', (await call('POST', '/api/update-course', { token: l2.j.token, body: body({ partBase: 1, partMax: 1 }) })).s !== 200 && sql.prepare("select Part_Base b from Courses where Course_ID = 'C1'").get().b === 3);
    const cl = (await call('GET', '/api/courses?lecturerId=L1', { token: L1 })).j;
    sql.exec("update Courses set Part_Base = NULL, Part_Max = NULL where Course_ID = 'C1'");
  }

  // ---- Uploads: a lecturer may upload for a student of their own class (with group members); a student only for themselves
  {
    const realFetch = globalThis.fetch;
    let fileN = 0;
    globalThis.fetch = async () => new Response(JSON.stringify({ success: true, fileUrl: 'https://drive.test/f' + (++fileN) }), { status: 200 });
    env.GAS_WEBHOOK_URL = 'https://gas.test/exec';
    sql.exec("update Users set account_status='Active' where User_ID in ('S1','S2')");   // earlier tests left them Inactive
    U('S3', 'stu3', 'student');   // not enrolled in C1
    sql.exec("update Enrollments set Group_Name='G1' where Course_ID='C1'");
    const meta = (o = {}) => ({ courseId: 'C1', studentId: 'S1', term: 'MidTerm', title: 'Report', description: 'Final report', type: 'file', filename: 'report.pdf', mimeType: 'application/pdf', pathParts: ['General', 'Submitted'], base64: 'QUJD', ...o });
    const up = (token, o) => call('POST', '/api/upload-submission', { token, body: meta(o) });
    const rows = (id) => sql.prepare('select Description d from Submissions where Student_ID = ? and Title = ?').all(id, 'Report');

    const g = await up(L1, { isGroup: true, includedMembers: ['S2'] });
    ok('lecturer uploads for a student with a group member', g.s === 201, JSON.stringify(g));
    ok('group upload saved for the student and the member', rows('S1').length === 1 && rows('S2').length === 1);
    ok('lecturer upload is not marked as such in the description', !rows('S1')[0].d.includes('lecturer') && rows('S2')[0].d.includes('[Included Members:'));
    for (const [fn, mt] of [['sheet.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'], ['old.xls', 'application/vnd.ms-excel'], ['data.csv', 'text/csv']])
      ok('spreadsheet upload allowed: ' + fn, (await up(L1, { filename: fn, mimeType: mt, title: 'Sheet ' + fn })).s === 201);
    ok('an unknown file type is still refused', (await up(L1, { filename: 'run.exe', mimeType: 'application/octet-stream', title: 'Bad' })).s === 400);
    ok('another lecturer cannot upload for this class', (await up(l2.j.token, {})).s === 403);
    ok('lecturer cannot upload for a student not enrolled', (await up(L1, { studentId: 'S3' })).s === 403);
    sql.exec("update Enrollments set Group_Name='G2' where Student_ID='S2'");
    ok('group member from another group is refused', (await up(L1, { isGroup: true, includedMembers: ['S2'] })).s === 403);
    sql.exec("update Enrollments set Group_Name='G1' where Student_ID='S2'");
    sql.exec('update Users set Password_Changed_At = NULL, Sessions_Valid_From = NULL where User_ID = \'S1\'');
    const stuTok = await signToken(env, 'S1');
    ok('student uploads for themselves', (await up(stuTok, {})).s === 201);
    ok('student cannot upload for another student', (await up(stuTok, { studentId: 'S2' })).s === 403);
    ok('student can upload for own group', (await up(stuTok, { isGroup: true, includedMembers: ['S2'] })).s === 201);
    globalThis.fetch = realFetch;
  }

  // ---- Lecturer edits a student's upload; default upload term follows the date
  {
    const lecRow = sql.prepare("select Submission_ID id from Submissions where Student_ID='S1' and Title='Report' order by rowid limit 1").get();
    const stuRow = sql.prepare("select Submission_ID id from Submissions where Student_ID='S1' and Title='Report' order by rowid desc limit 1").get();
    const ed = (token, o) => call('POST', '/api/update-submission', { token, body: { submissionId: lecRow.id, term: 'FinalTerm', title: 'Report v2', description: 'Revised text', ...o } });
    const r = await ed(L1, {});
    ok('lecturer edits their uploaded file', r.s === 200 && r.j.updated >= 2, JSON.stringify(r.j));
    const after = sql.prepare("select Student_ID s, Term t, Title ti, Description d from Submissions where Title = 'Report v2'").all();
    ok('group copies all updated, term/title changed', after.length === 2 && after.every(x => x.t === 'FinalTerm'));
    ok('description text changed and tags kept', after.every(x => x.d.startsWith('Revised text')) && after.some(x => x.d.includes('[Included Members:')));
    ok('a different upload of the same student is not touched', (await call('POST', '/api/update-submission', { token: L1, body: { submissionId: stuRow.id, term: 'MidTerm', title: 'Own', description: '' } })).s === 200 && sql.prepare("select count(*) n from Submissions where Title='Report v2'").get().n === 2);
    ok('another lecturer cannot edit', (await ed(l2.j.token, {})).s === 403);
    ok('a student cannot edit', (await ed(await signToken(env, 'S1'), {})).s === 403);
    ok('bad term refused', (await ed(L1, { term: 'Other' })).s === 400);
    ok('title with a dot refused', (await ed(L1, { title: 'a.b' })).s === 400);
    const { defaultUploadTerm } = await import('../../../worker/uploads.js');
    const c = { Midterm_End: '2026-10-10', Final_Start: '2026-12-01' };
    ok('before the midterm ends: MidTerm', defaultUploadTerm(c, new Date('2026-10-01T00:00:00Z')) === 'MidTerm');
    ok('between midterm and finals: FinalTerm', defaultUploadTerm(c, new Date('2026-10-20T00:00:00Z')) === 'FinalTerm');
    ok('after the final starts: FinalTerm', defaultUploadTerm(c, new Date('2026-12-05T00:00:00Z')) === 'FinalTerm');
    ok('no dates: MidTerm', defaultUploadTerm({}, new Date('2026-12-05T00:00:00Z')) === 'MidTerm');
    ok('GMT+8 day is used', defaultUploadTerm({ Final_Start: '2026-12-01' }, new Date('2026-11-30T17:00:00Z')) === 'FinalTerm');
    const dt = await call('GET', '/api/default-upload-term?courseId=C1', { token: await signToken(env, 'S1') });
    ok('default-upload-term route answers', dt.s === 200 && ['MidTerm', 'FinalTerm'].includes(dt.j.term), JSON.stringify(dt));
  }

}
