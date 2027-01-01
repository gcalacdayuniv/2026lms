// Worker tests: bulletin / announcements (part of tools/tests/worker.test.mjs; run through it, in order).
export default async function run(h) {
  const { L1, s1, l2, call, env, ok, sql } = h;
  {
    // ---- Bulletin: lecturer posts, students read, seen counts
    const S = s1.j.token, L2 = l2.j.token;
    const post = (token, b) => call('POST', '/api/announcement-post', { token, body: b });
    ok('a student cannot post', (await post(S, { title: 'Hi', courseId: 'C1' })).s === 403);
    ok('a title is required, a foreign class is refused, bad dates are refused', (await post(L1, { title: ' ', courseId: 'C1' })).s === 400
      && (await post(L1, { title: 'x', courseId: 'C1', expiresOn: '31-03-2027' })).s === 400
      && (await post(L1, { title: 'x', courseId: 'C1', expiresOn: '2020-01-01' })).s === 400
      && (await post(L2, { title: 'x', courseId: 'C1' })).s === 403);
    const a1 = await post(L1, { title: 'Quiz <b>Friday</b>', body: 'Bring a pen', courseId: 'C1' });
    const a2 = await post(L1, { title: 'For all my classes', courseId: null, pinned: true });
    const a3 = await post(L1, { title: 'Gone soon', courseId: 'C1', expiresOn: '2099-12-31' });
    ok('lecturer posts to a class and to all classes', a1.s === 201 && a2.s === 201 && a3.s === 201);
    const sb = await call('GET', '/api/bulletin', { token: S });
    ok('student sees the posts, pinned first, text kept raw', sb.j.role === 'student' && sb.j.posts.length === 3 && sb.j.posts[0].id === a2.j.id && sb.j.posts.some(p => p.title === 'Quiz <b>Friday</b>' && p.classTag === 'C1' && !p.read));
    ok('unread bulletin counts in the badge', (await call('GET', '/api/inbox-unread', { token: S })).j.bulletin === 3 && (await call('GET', '/api/inbox-unread', { token: S })).j.unread >= 3);
    ok('a lecturer with no shared class sees nothing', (await call('GET', '/api/bulletin', { token: L2 })).j.posts.length === 0);
    const r = await call('POST', '/api/announcement-read', { token: S, body: { annIds: [a1.j.id, a2.j.id, 'nope'] } });
    ok('read marks only visible posts', r.j.marked === 2 && (await call('GET', '/api/inbox-unread', { token: S })).j.bulletin === 1);
    ok('each post says which of my classes it belongs to (all-classes posts under every class of that lecturer)', sb.j.posts.find(p => p.id === a2.j.id).appliesTo.length >= 1 && sb.j.posts.find(p => p.id === a1.j.id).appliesTo[0].id === 'C1');
    const lb = await call('GET', '/api/bulletin', { token: L1 });
    const p1 = lb.j.posts.find(p => p.id === a1.j.id);
    ok('lecturer sees seen counts and own classes', lb.j.role === 'lecturer' && p1.seen === 1 && p1.total >= 2 && lb.j.classes.some(c => c.code === 'C1'), JSON.stringify(p1));
    ok('only the author pins or deletes', (await call('POST', '/api/announcement-pin', { token: L2, body: { annId: a1.j.id, pinned: true } })).s === 403
      && (await call('POST', '/api/announcement-delete', { token: S, body: { annId: a1.j.id } })).s === 403
      && (await call('POST', '/api/announcement-pin', { token: L1, body: { annId: a1.j.id, pinned: true } })).s === 200);
    ok('delete hides the post from students', (await call('POST', '/api/announcement-delete', { token: L1, body: { annId: a3.j.id } })).s === 200
      && (await call('GET', '/api/bulletin', { token: S })).j.posts.length === 2);
    sql.prepare("update Announcements set Expires_At='2000-01-01T00:00:00.000Z' where Ann_ID=?").run(a1.j.id);
    ok('an expired post is hidden from students and marked for the lecturer', (await call('GET', '/api/bulletin', { token: S })).j.posts.length === 1
      && (await call('GET', '/api/bulletin', { token: L1 })).j.posts.find(p => p.id === a1.j.id).expired === true);

    // files (Drive mocked)
    const realFetch = globalThis.fetch, oldUrl = env.GAS_WEBHOOK_URL;
    globalThis.fetch = async (u, o) => { const b = JSON.parse(o.body); return new Response(JSON.stringify(b.action === 'read' ? { success: true, base64: 'QUJD' } : { success: true, fileId: 'DRVA' }), { status: 200 }); };
    env.GAS_WEBHOOK_URL = 'https://gas.test/x';
    try {
      ok('a bad file type is refused', (await post(L1, { title: 'x', courseId: 'C1', files: [{ name: 'a.exe', mimeType: 'x', base64: 'QUJD' }] })).s === 400);
      const pf = await post(L1, { title: 'With file', courseId: 'C1', files: [{ name: 'sheet.pdf', mimeType: 'application/pdf', base64: 'QUJDRA==' }] });
      const fid = (await call('GET', '/api/bulletin', { token: S })).j.posts.find(p => p.id === pf.j.id).files[0].fileId;
      ok('a student of the class reads the file; another lecturer cannot', pf.s === 201 && (await call('GET', `/api/announcement-file?fileId=${fid}`, { token: S })).j.base64 === 'QUJD'
        && (await call('GET', `/api/announcement-file?fileId=${fid}`, { token: L2 })).s === 404);
    } finally { globalThis.fetch = realFetch; env.GAS_WEBHOOK_URL = oldUrl; }
    ok('unauthenticated calls are refused', (await call('GET', '/api/bulletin')).s === 401);
  }
}
