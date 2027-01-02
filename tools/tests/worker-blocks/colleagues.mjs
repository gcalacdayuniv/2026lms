// Worker tests: colleagues (lecturer requests) and lecturer-to-lecturer chat (part of tools/tests/worker.test.mjs; run through it, in order).
import { signToken } from '../../../worker/auth.js';

export default async function run(h) {
  const { L1, s1, l2, call, env, ok, sql } = h;
  {
    const S1 = s1.j.token, L2 = l2.j.token, AD = await signToken(env, 'AD1');
    sql.exec("delete from Connections");
    const name2 = sql.prepare("select Name from Users where User_ID='L2'").get().Name;
    const post = (t, path, b) => call('POST', path, { token: t, body: b });
    ok('a student cannot use colleagues', (await call('GET', '/api/colleagues', { token: S1 })).s === 403 && (await post(S1, '/api/colleague-request', { userId: 'L2' })).s === 403);
    ok('search needs 2 letters and finds a lecturer by name', (await call('GET', '/api/colleague-search?q=' + name2.slice(0, 1), { token: L1 })).j.people.length === 0
      && (await call('GET', '/api/colleague-search?q=' + encodeURIComponent(name2), { token: L1 })).j.people.some(p => p.id === 'L2' && p.relation === 'none'));
    ok('search by exact Gmail works, a part of it does not', (await call('GET', `/api/colleague-search?q=${name2.toLowerCase()}@x.com`, { token: L1 })).j.people.some(p => p.id === 'L2')
      && !(await call('GET', `/api/colleague-search?q=${name2.toLowerCase()}@x`, { token: L1 })).j.people.some(p => p.id === 'L2'));
    ok('a student is never offered, nor yourself', !(await call('GET', '/api/colleague-search?q=' + encodeURIComponent(name2), { token: L2 })).j.people.some(p => p.id === 'L2') && (await post(L1, '/api/colleague-request', { userId: 'S1' })).s === 400 && (await post(L1, '/api/colleague-request', { userId: 'L1' })).s === 400);
    ok('before accepting, lecturers cannot chat', (await post(L1, '/api/conversation-start', { userId: 'L2' })).s === 403);
    const rq = await post(L1, '/api/colleague-request', { userId: 'L2' });
    ok('a request is sent once', rq.s === 201 && (await post(L1, '/api/colleague-request', { userId: 'L2' })).j.status === 'pending');
    const c2 = (await call('GET', '/api/colleagues', { token: L2 })).j, c1 = (await call('GET', '/api/colleagues', { token: L1 })).j;
    ok('the other sees it as incoming, the sender as outgoing', c2.incoming.length === 1 && c2.incoming[0].id === 'L1' && c1.outgoing.length === 1 && c1.colleagues.length === 0);
    ok('the request counts in the envelope badge of the receiver only', (await call('GET', '/api/inbox-unread', { token: L2 })).j.requests === 1 && (await call('GET', '/api/inbox-unread', { token: L1 })).j.requests === 0);
    ok('the sender cannot accept their own request', (await post(L1, '/api/colleague-respond', { userId: 'L2', accept: true })).s === 404);
    ok('accepting makes them colleagues', (await post(L2, '/api/colleague-respond', { userId: 'L1', accept: true })).j.status === 'accepted' && (await call('GET', '/api/colleagues', { token: L1 })).j.colleagues.some(c => c.id === 'L2'));
    // chat
    const st = await post(L1, '/api/conversation-start', { userId: 'L2' });
    ok('colleagues can start a chat (same thread from both sides)', st.s === 200 && (await post(L2, '/api/conversation-start', { userId: 'L1' })).j.convId === st.j.convId);
    ok('a colleague shows in contacts when searching', (await call('GET', '/api/message-contacts?q=' + encodeURIComponent(name2), { token: L1 })).j.contacts.some(c => c.id === 'L2' && c.role === 'lecturer'));
    const m = await post(L1, '/api/message-send', { convId: st.j.convId, body: 'Hello colleague' });
    ok('they can write and the other gets it unread', m.s === 201 && (await call('GET', '/api/inbox-unread', { token: L2 })).j.messages === 1);
    const ib = (await call('GET', '/api/inbox', { token: L2 })).j.conversations.find(c => c.convId === st.j.convId);
    ok('the inbox shows the colleague with no class tag', ib && ib.other.id === 'L1' && ib.other.role === 'lecturer' && ib.classTag === '');
    // admin
    ok('an Admin can message any lecturer without a request', (await post(AD, '/api/conversation-start', { userId: 'L2' })).s === 200);
    // remove
    ok('removing ends sending but not reading', (await post(L2, '/api/colleague-remove', { userId: 'L1' })).s === 200
      && (await post(L1, '/api/message-send', { convId: st.j.convId, body: 'again' })).s === 403 && (await call('GET', `/api/conversation?convId=${st.j.convId}`, { token: L1 })).s === 200);
    // block
    await post(L1, '/api/colleague-request', { userId: 'L2' });
    ok('declining leaves no trace for the sender', (await post(L2, '/api/colleague-respond', { userId: 'L1', accept: false })).j.status === 'none' && (await call('GET', '/api/colleagues', { token: L1 })).j.outgoing.length === 0);
    ok('blocking hides both ways and stops requests and messages', (await post(L2, '/api/colleague-block', { userId: 'L1', block: true })).s === 200
      && (await post(L1, '/api/colleague-request', { userId: 'L2' })).s === 403
      && !(await call('GET', '/api/colleague-search?q=' + encodeURIComponent(name2), { token: L1 })).j.people.some(p => p.id === 'L2')
      && (await post(AD, '/api/message-send', { convId: st.j.convId, body: 'x' })).s === 404
      && (await call('GET', '/api/colleagues', { token: L2 })).j.blocked.some(b => b.id === 'L1')
      && (await call('GET', '/api/colleagues', { token: L1 })).j.blocked.length === 0);
    ok('an Admin cannot write to a lecturer who blocked them', (await post(L2, '/api/colleague-block', { userId: 'AD1', block: true })).s === 200 && (await post(AD, '/api/conversation-start', { userId: 'L2' })).s === 403);
    await post(L2, '/api/colleague-block', { userId: 'AD1', block: false });
    ok('unblocking lets them start over', (await post(L2, '/api/colleague-block', { userId: 'L1', block: false })).s === 200 && (await post(L1, '/api/colleague-request', { userId: 'L2' })).s === 201);
    ok('asking each other at the same time connects them', (await post(L2, '/api/colleague-request', { userId: 'L1' })).j.status === 'accepted');

    // ---- search, reactions, plan cards (phase 5)
    const hits = (await call('GET', '/api/message-search?q=Hello%20coll', { token: L1 })).j.hits;
    ok('search finds a word inside my chat, with a snippet, and only for members', hits.length === 1 && hits[0].convId === st.j.convId && hits[0].snippet.includes('Hello colleague') && hits[0].mine === true
      && (await call('GET', '/api/message-search?q=Hello%20coll', { token: S1 })).j.hits.length === 0 && (await call('GET', '/api/message-search?q=H', { token: L1 })).j.hits.length === 0
      && (await call('GET', '/api/message-search?q=%25', { token: L1 })).j.hits.length === 0);
    const mid = hits[0].msgId;
    const react = (t, e) => post(t, '/api/message-react', { msgId: mid, emoji: e });
    ok('a member reacts; a stranger and a bad emoji are refused', (await react(L2, '👍')).s === 200 && (await react(S1, '👍')).s === 404 && (await react(L2, 'x')).s === 400);
    const cv = async (t) => (await call('GET', `/api/conversation?convId=${st.j.convId}`, { token: t })).j;
    ok('the reaction shows for both, "mine" only for the reactor', (await cv(L1)).reactions[mid][0].emoji === '👍' && (await cv(L1)).reactions[mid][0].mine === false && (await cv(L2)).reactions[mid][0].mine === true);
    await react(L1, '❤️'); await react(L2, '❤️');
    const r3 = (await cv(L1)).reactions[mid];
    ok('another emoji replaces mine, the same one removes it', r3.length === 1 && r3[0].emoji === '❤️' && r3[0].count === 2 && (await react(L2, '❤️')).s === 200 && (await cv(L1)).reactions[mid][0].count === 1);
    // plan card
    sql.prepare("insert or replace into Plan_Templates (Template_ID, User_ID, Name, Course_Code, Updated_At, Shared) values ('TPL-T1','L1','Algo Plan','IT101','2027-01-01',0)").run();
    sql.prepare("insert or replace into Plan_Templates (Template_ID, User_ID, Name, Course_Code, Updated_At, Shared) values ('TPL-T2','L2','Other Plan','IT102','2027-01-01',0)").run();
    ok('a plan card needs a plan I wrote, in a lecturer chat', (await post(L1, '/api/message-send', { convId: st.j.convId, planId: 'TPL-T2' })).s === 403);
    const pm = await post(L1, '/api/message-send', { convId: st.j.convId, planId: 'TPL-T1' });
    ok('sending a plan card works without text and shares the plan with the colleague', pm.s === 201 && sql.prepare("select 1 x from Plan_Shares where Template_ID='TPL-T1' and Lecturer_ID='L2'").get());
    const last = (await cv(L2)).messages.pop();
    ok('the card carries the plan name', last.plan && last.plan.name === 'Algo Plan' && last.plan.code === 'IT101' && !last.body);
    const cp = await post(L2, '/api/plan-copy', { templateId: 'TPL-T1' });
    ok('the colleague can copy it', cp.s === 200 || cp.s === 201, JSON.stringify(cp));
    ok('the inbox line says a plan was shared', (await call('GET', '/api/inbox', { token: L2 })).j.conversations.find(c => c.convId === st.j.convId).last.body === 'Shared a Course Plan');
    ok('a student chat cannot carry a plan card', (await post(L1, '/api/conversation-start', { userId: 'S1' })).s === 200 && (await post(L1, '/api/message-send', { convId: (await post(L1, '/api/conversation-start', { userId: 'S1' })).j.convId, planId: 'TPL-T1' })).s === 400);
  }
}
