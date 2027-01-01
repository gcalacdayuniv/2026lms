// Worker tests: inbox and direct messages (part of tools/tests/worker.test.mjs; run through it, in order).
import { signToken } from '../../../worker/auth.js';

export default async function run(h) {
  const { L1, s1, l2, call, env, ok, sql } = h;
  {
    // ---- Messages phase 1: student <-> lecturer threads
    const S = s1.j.token, L2 = l2.j.token;
    const S2 = await signToken(env, 'S2');
    ok('contacts: student sees the lecturer of their class, not other lecturers', (await call('GET', '/api/message-contacts', { token: S })).j.contacts.some(c => c.id === 'L1' && c.classes.includes('C1'))
      && !(await call('GET', '/api/message-contacts', { token: S })).j.contacts.some(c => c.id === 'L2'));
    ok('contacts: lecturer sees their students', (await call('GET', '/api/message-contacts?q=', { token: L1 })).j.contacts.some(c => c.id === 'S1'));
    ok('a student cannot start a thread with a lecturer of no shared class', (await call('POST', '/api/conversation-start', { token: S, body: { userId: 'L2' } })).s === 403);
    ok('student to student is refused', (await call('POST', '/api/conversation-start', { token: S, body: { userId: 'S2' } })).s === 403);
    const st = await call('POST', '/api/conversation-start', { token: S, body: { userId: 'L1' } });
    const cid = st.j.convId;
    ok('student starts a thread; starting again returns the same one (also from the lecturer side)', st.s === 200 && !!cid
      && (await call('POST', '/api/conversation-start', { token: L1, body: { userId: 'S1' } })).j.convId === cid);
    ok('empty message refused, too long refused', (await call('POST', '/api/message-send', { token: S, body: { convId: cid, body: '  ' } })).s === 400
      && (await call('POST', '/api/message-send', { token: S, body: { convId: cid, body: 'x'.repeat(4001) } })).s === 400);
    const sent = await call('POST', '/api/message-send', { token: S, body: { convId: cid, body: 'Hello <b>sir</b>' } });
    ok('student sends a message', sent.s === 201 && sent.j.id > 0);
    ok('lecturer sees 1 unread and the thread in the inbox', (await call('GET', '/api/inbox-unread', { token: L1 })).j.unread === 1
      && (await call('GET', '/api/inbox', { token: L1 })).j.conversations[0].unread === 1);
    ok('the sender has no unread of their own message', (await call('GET', '/api/inbox-unread', { token: S })).j.unread === 0);
    ok('a stranger cannot read or send in the thread', (await call('GET', `/api/conversation?convId=${cid}`, { token: L2 })).s === 404
      && (await call('GET', `/api/conversation?convId=${cid}`, { token: S2 })).s === 404
      && (await call('POST', '/api/message-send', { token: S2, body: { convId: cid, body: 'hi' } })).s === 404);
    const th = await call('GET', `/api/conversation?convId=${cid}`, { token: L1 });
    ok('lecturer reads the thread (text kept raw for the page to escape, not mine)', th.j.messages.length === 1 && th.j.messages[0].body === 'Hello <b>sir</b>' && th.j.messages[0].mine === false && th.j.other.id === 'S1');
    await call('POST', '/api/conversation-read', { token: L1, body: { convId: cid } });
    ok('marking read clears unread and the student sees the read pointer', (await call('GET', '/api/inbox-unread', { token: L1 })).j.unread === 0
      && (await call('GET', `/api/conversation?convId=${cid}`, { token: S })).j.otherRead === sent.j.id);
    const rep = await call('POST', '/api/message-send', { token: L1, body: { convId: cid, body: 'Reply' } });
    ok('lecturer replies; `after` returns only newer messages', rep.s === 201 && (await call('GET', `/api/conversation?convId=${cid}&after=${sent.j.id}`, { token: S })).j.messages.length === 1);

    // files: Drive mocked
    const realFetch = globalThis.fetch, oldUrl = env.GAS_WEBHOOK_URL;
    globalThis.fetch = async (u, o) => { const b = JSON.parse(o.body); return new Response(JSON.stringify(b.action === 'read' ? { success: true, base64: 'QUJD' } : { success: true, fileId: 'DRV1' }), { status: 200 }); };
    env.GAS_WEBHOOK_URL = 'https://gas.test/x';
    try {
      ok('bad file type refused', (await call('POST', '/api/message-send', { token: S, body: { convId: cid, body: '', files: [{ name: 'a.exe', mimeType: 'x', base64: 'QUJD' }] } })).s === 400);
      ok('more than 3 files refused', (await call('POST', '/api/message-send', { token: S, body: { convId: cid, files: Array.from({ length: 4 }, () => ({ name: 'a.pdf', mimeType: 'application/pdf', base64: 'QUJD' })) } })).s === 400);
      const f = await call('POST', '/api/message-send', { token: S, body: { convId: cid, body: '', files: [{ name: 'work.pdf', mimeType: 'application/pdf', base64: 'QUJDRA==' }] } });
      ok('a file alone can be sent', f.s === 201 && f.j.files.length === 1 && f.j.files[0].name === 'work.pdf', JSON.stringify(f.j));
      const fid = f.j.files[0].fileId;
      ok('a member reads the file; a stranger cannot', (await call('GET', `/api/message-file?fileId=${fid}`, { token: L1 })).j.base64 === 'QUJD'
        && (await call('GET', `/api/message-file?fileId=${fid}`, { token: L2 })).s === 404);
      const cf = await call('GET', `/api/conversation-files?convId=${cid}`, { token: S });
      ok('the files of a conversation are listed for members only', cf.j.files.length === 1 && cf.j.files[0].name === 'work.pdf' && (await call('GET', `/api/conversation-files?convId=${cid}`, { token: L2 })).s === 404);
      const del0 = await call('POST', '/api/message-delete', { token: S, body: { msgId: f.j.id } });
      ok('deleting a message hides its text and files', del0.s === 200 && (await call('GET', `/api/message-file?fileId=${fid}`, { token: L1 })).s === 404);
    } finally { globalThis.fetch = realFetch; env.GAS_WEBHOOK_URL = oldUrl; }
    ok('only the sender can delete a message', (await call('POST', '/api/message-delete', { token: S, body: { msgId: rep.j.id } })).s === 403
      && (await call('POST', '/api/message-delete', { token: L1, body: { msgId: rep.j.id } })).s === 200
      && (await call('GET', `/api/conversation?convId=${cid}`, { token: S })).j.messages.find(m => m.id === rep.j.id).deleted === true);

    // reports: members only, reason required, admin reviews
    const AD = await signToken(env, 'AD1');
    ok('a report needs a valid reason and a membership', (await call('POST', '/api/message-report', { token: S, body: { convId: cid, reason: 'nope' } })).s === 400
      && (await call('POST', '/api/message-report', { token: L2, body: { convId: cid, reason: 'Spam' } })).s === 404);
    ok('a member reports a message', (await call('POST', '/api/message-report', { token: S, body: { convId: cid, msgId: rep.j.id, reason: 'Spam', note: 'test' } })).s === 201);
    ok('only an Admin lists reports (with context) and marks them handled', (await call('GET', '/api/message-reports', { token: L1 })).s === 403
      && (await call('GET', '/api/message-reports', { token: S })).s === 403);
    const lr = await call('GET', '/api/message-reports', { token: AD });
    ok('the admin sees the report and the messages around it', lr.s === 200 && lr.j.reports.length === 1 && lr.j.reports[0].reason === 'Spam' && lr.j.reports[0].context.length >= 1, JSON.stringify(lr.j).slice(0, 200));
    await call('POST', '/api/message-report-handle', { token: AD, body: { reportId: lr.j.reports[0].id } });
    ok('handled reports are marked', (await call('GET', '/api/message-reports', { token: AD })).j.reports[0].handled === true);
    const pl = (await call('GET', `/api/conversation?convId=${cid}`, { token: S })).j.people;
    ok('the conversation lists its people with read positions', pl.length === 2 && pl.some(x => x.me) && pl.every(x => typeof x.read === 'number'));

    // class left: reading stays, sending stops
    const kept = sql.prepare("select Course_ID, Student_ID from Enrollments where Student_ID='S1' and Course_ID in (select Course_ID from Courses where Lecturer_ID='L1')").all();
    sql.exec("delete from Enrollments where Student_ID='S1' and Course_ID in (select Course_ID from Courses where Lecturer_ID='L1')");
    const ga = await call('GET', `/api/conversation?convId=${cid}`, { token: S }), gb = await call('POST', '/api/message-send', { token: S, body: { convId: cid, body: 'late' } });
    ok('after leaving the class: still readable, sending refused', ga.s === 200 && gb.s === 403, ga.s + ' ' + gb.s + JSON.stringify(gb.j));
    for (const k of kept) sql.prepare('insert into Enrollments(Course_ID,Student_ID) values(?,?)').run(k.Course_ID, k.Student_ID);
    ok('unauthenticated calls are refused', (await call('GET', '/api/inbox')).s === 401);
  }
}
