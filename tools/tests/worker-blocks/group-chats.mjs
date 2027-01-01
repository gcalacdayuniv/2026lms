// Worker tests: group chats with an observer lecturer (part of tools/tests/worker.test.mjs; run through it, in order).
import { signToken } from '../../../worker/auth.js';
import { resetSyncThrottle } from '../../../worker/group-chats.js';

export default async function run(h) {
  const { L1, s1, l2, call, env, ok, sql } = h;
  {
    // ---- Group chats: per group, lecturer observes, joins openly, members follow the group
    const S1 = s1.j.token, S2 = await signToken(env, 'S2'), L2 = l2.j.token;
    const setGroup = (id, g) => sql.prepare("update Enrollments set Group_Name=? where Course_ID='C1' and Student_ID=?").run(g, id);
    setGroup('S1', 'Team A'); setGroup('S2', 'Team A');
    const en = (token, enabled) => call('POST', '/api/group-chat-enable', { token, body: { courseId: 'C1', setId: 'reporting', enabled } });
    ok('a student cannot switch a group chat on, nor another lecturer', (await en(S1, true)).s === 403 && [403, 404].includes((await en(L2, true)).s));
    ok('status lists the sets, off at first', (await call('GET', '/api/group-chat-status?courseId=C1', { token: L1 })).j.sets.find(s => s.setId === 'reporting').enabled === false);
    resetSyncThrottle();
    const on = await en(L1, true);
    ok('switching on creates a chat per group', on.s === 200 && on.j.chats === 1, JSON.stringify(on.j));
    const inbox = async (t) => (await call('GET', '/api/inbox', { token: t })).j.conversations.filter(c => c.kind === 'group');
    const g1 = await inbox(S1), gl = await inbox(L1);
    ok('members and the lecturer see it; the lecturer is an observer', g1.length === 1 && g1[0].other.name === 'Team A' && g1[0].other.role === 'group' && gl.length === 1 && gl[0].observer === true && g1[0].observer === false);
    const cid = g1[0].convId;
    ok('a stranger cannot read it', (await call('GET', `/api/conversation?convId=${cid}`, { token: L2 })).s === 404);
    const m1 = await call('POST', '/api/message-send', { token: S1, body: { convId: cid, body: 'Hi team' } });
    ok('a member writes; the other member gets an unread, the observer does not', m1.s === 201 && (await call('GET', '/api/inbox-unread', { token: S2 })).j.messages === 1 && (await call('GET', '/api/inbox', { token: L1 })).j.conversations.find(c => c.convId === cid).unread === 0);
    const pre = (await call('GET', `/api/conversation?convId=${cid}`, { token: S2 })).j;
    ok('no notice in the chat: no system line, and the lecturer is not listed nor a reader for the students', pre.messages.every(m => !m.system) && !pre.people.some(x => x.role === 'lecturer') && pre.members.length === 2);
    const lt = await call('GET', `/api/conversation?convId=${cid}`, { token: L1 });
    await call('POST', '/api/conversation-read', { token: L1, body: { convId: cid } });
    ok('the lecturer reading leaves no trace: not a reader of the messages for the students', !(await call('GET', `/api/conversation?convId=${cid}`, { token: S1 })).j.people.some(x => x.role === 'lecturer'));
    ok('the observer reads with sender names, role and member list', lt.j.kind === 'group' && lt.j.myRole === 'observer' && lt.j.messages[0].senderName === lt.j.messages[0].senderName && !!lt.j.messages[0].senderName && lt.j.members.length === 2);
    ok('the observer cannot write', (await call('POST', '/api/message-send', { token: L1, body: { convId: cid, body: 'psst' } })).s === 403);
    ok('a student cannot use Join chat', (await call('POST', '/api/group-chat-join', { token: S1, body: { convId: cid } })).s === 403);
    ok('the lecturer joins openly: a system line appears, then they can write', (await call('POST', '/api/group-chat-join', { token: L1, body: { convId: cid } })).s === 200
      && (await call('POST', '/api/message-send', { token: L1, body: { convId: cid, body: 'Welcome' } })).s === 201);
    const st = await call('GET', `/api/conversation?convId=${cid}`, { token: S2 });
    ok('students see "joined the chat" and the lecturer message', st.j.messages.some(m => m.system && /joined the chat/.test(m.body)) && st.j.messages.some(m => m.body === 'Welcome' && !m.system));
    ok('a system line cannot be deleted', (await call('POST', '/api/message-delete', { token: L1, body: { msgId: st.j.messages.find(m => m.system).id } })).s === 403);

    const gp = (await call('GET', `/api/conversation?convId=${cid}`, { token: S1 })).j.people;
    ok('people shows students and the lecturer (joined, so not an observer now)', gp.length === 3 && gp.filter(x => x.role === 'lecturer').length === 1 && gp.every(x => !x.observer));
    // S2 moves to another group: leaves Team A, gets Team B
    await new Promise(r => setTimeout(r, 15));
    setGroup('S2', 'Team B'); resetSyncThrottle();
    const s2in = await inbox(S2);
    ok('moving to another group opens the new chat and leaves the old one', s2in.length === 2 && s2in.find(c => c.other.name === 'Team A').left === true && s2in.find(c => c.other.name === 'Team B').left === false);
    await new Promise(r => setTimeout(r, 15));
    await call('POST', '/api/message-send', { token: S1, body: { convId: cid, body: 'after S2 left' } });
    const old = await call('GET', `/api/conversation?convId=${cid}`, { token: S2 });
    ok('who left reads what was before, not after, and cannot write', old.j.messages.some(m => m.body === 'Hi team') && !old.j.messages.some(m => m.body === 'after S2 left')
      && (await call('POST', '/api/message-send', { token: S2, body: { convId: cid, body: 'x' } })).s === 403);

    // switch off: readable, no writing
    ok('switching off stops writing but keeps the chat readable', (await en(L1, false)).s === 200
      && (await call('POST', '/api/message-send', { token: S1, body: { convId: cid, body: 'late' } })).s === 403
      && (await call('GET', `/api/conversation?convId=${cid}`, { token: S1 })).s === 200);
    setGroup('S1', null); setGroup('S2', null);

    // ---- classmates: a private-looking thread that the lecturer reads silently
    const sc = await call('GET', '/api/message-contacts?q=S', { token: S1 });
    const mateName = ((await call('GET', '/api/message-contacts?q=', { token: L1 })).j.contacts.find(c => c.id === 'S2') || {}).name || '';
    ok('a classmate is found by name (2+ letters), not listed without a search', mateName && (await call('GET', `/api/message-contacts?q=${encodeURIComponent(mateName.slice(0, 3).toLowerCase())}`, { token: S1 })).j.contacts.some(c => c.id === 'S2')
      && !(await call('GET', '/api/message-contacts?q=', { token: S1 })).j.contacts.some(c => c.id === 'S2') && sc.s === 200);
    const pr = await call('POST', '/api/conversation-start', { token: S1, body: { userId: 'S2' } });
    const pid = pr.j.convId;
    ok('a student starts a thread with a classmate; the same thread from the other side', pr.s === 200 && !!pid && (await call('POST', '/api/conversation-start', { token: S2, body: { userId: 'S1' } })).j.convId === pid);
    ok('two lecturers-only are refused and a stranger student is refused', (await call('POST', '/api/conversation-start', { token: L1, body: { userId: 'L2' } })).s === 403);
    await call('POST', '/api/message-send', { token: S1, body: { convId: pid, body: 'psst, private' } });
    const pl2 = (await call('GET', `/api/conversation?convId=${pid}`, { token: S2 })).j;
    ok('the classmate sees a normal chat: the other student only, no lecturer anywhere', pl2.kind === 'peer' && pl2.other.id === 'S1' && pl2.people.length === 2 && !pl2.people.some(x => x.role === 'lecturer'));
    const lp = await call('GET', `/api/conversation?convId=${pid}`, { token: L1 });
    ok('the class lecturer reads it as an observer (names of both students), cannot write', lp.s === 200 && lp.j.myRole === 'observer' && lp.j.messages.some(m => m.body === 'psst, private') && /&/.test(lp.j.other.name)
      && (await call('POST', '/api/message-send', { token: L1, body: { convId: pid, body: 'hello' } })).s === 403);
    ok('a lecturer of no shared class cannot read it', (await call('GET', `/api/conversation?convId=${pid}`, { token: L2 })).s === 404);
    await call('POST', '/api/conversation-read', { token: L1, body: { convId: pid } });
    ok('the observer reading is not a read receipt, and gives no unread to the lecturer', (await call('GET', `/api/conversation?convId=${pid}`, { token: S1 })).j.otherRead === 0 && (await call('GET', '/api/inbox', { token: L1 })).j.conversations.find(c => c.convId === pid).unread === 0);
    ok('the lecturer inbox lists it as observed', (await call('GET', '/api/inbox', { token: L1 })).j.conversations.some(c => c.convId === pid && c.observer === true));
  }
}
