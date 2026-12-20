// Worker tests: profile photos (part of tools/tests/worker.test.mjs; run through it, in order).
import { signToken } from '../../../worker/auth.js';

export default async function run(h) {
  const { l2, L1, call, env, ok, sql, U } = h;
  // ---- Profile photos: a lecturer changes at once; a student's photo waits for a lecturer of that student
  {
    const realFetch = globalThis.fetch;
    const sent = [];
    let n = 0, driveFails = false;
    globalThis.fetch = async (u, init) => {
      try { sent.push(JSON.parse(init.body)); } catch (e) { /* not a Drive call */ }
      return new Response(JSON.stringify(driveFails ? { success: false, error: 'Drive is down' } : { success: true, fileUrl: `https://drive.test/photo${++n}` }), { status: 200 });
    };
    env.GAS_WEBHOOK_URL = 'https://gas.test/exec';
    sql.exec("update Users set account_status='Active' where User_ID in ('S1','S2','L1','L2')");
    U('AD1', 'admin1', 'admin'); U('S9', 'stu9', 'student');   // S9 is in no class
    sql.exec("update Users set Avatar = 'https://drive.test/old-s2' where User_ID = 'S2'; update Users set Program_Course='BSIT', Program_Year='1', Program_Section='A' where User_ID='S2'");
    const tok = async (id) => signToken(env, id);
    const T = { S1: await tok('S1'), S2: await tok('S2'), S9: await tok('S9'), AD1: await tok('AD1') };
    const L2 = l2.j.token;
    const B64 = 'QUJD';   // "ABC"
    const avatarOf = (id) => sql.prepare('select Avatar a from Users where User_ID = ?').get(id).a;
    const rows = (id) => sql.prepare('select * from Avatar_Requests where User_ID = ? order by Requested_At').all(id);

    const lec = await call('POST', '/api/avatar-update', { token: L1, body: { userId: 'L1', avatarBase64: B64 } });
    ok('a lecturer changes their own photo at once', lec.s === 200 && lec.j.pending === false && avatarOf('L1') === lec.j.avatar && lec.j.avatar.startsWith('https://drive.test/'), JSON.stringify(lec));
    ok('the lecturer photo goes to the Lecturers folder with its own file name', sent[0].pathParts[0] === 'Lecturers' && sent[0].pathParts[1] === 'Profile Picture' && /\.jpg$/.test(sent[0].filename));
    const other = await call('POST', '/api/avatar-update', { token: T.S2, body: { userId: 'L1', avatarBase64: B64 } });
    ok("nobody can change someone else's photo", other.s === 403, JSON.stringify(other));

    const first = await call('POST', '/api/avatar-update', { token: T.S2, body: { userId: 'S2', avatarBase64: B64 } });
    ok('a student photo is only a request: the current photo stays', first.s === 200 && first.j.pending === true && avatarOf('S2') === 'https://drive.test/old-s2' && rows('S2').length === 1 && rows('S2')[0].Status === 'Pending', JSON.stringify(first));
    ok('the student photo goes to the class folder', sent[1].pathParts[0] === 'BSIT 1 A' && sent[1].filename !== sent[0].filename);
    const again = await call('POST', '/api/avatar-update', { token: T.S2, body: { userId: 'S2', avatarBase64: B64 } });
    ok('a student cannot send another photo while one is waiting', again.s === 409 && /waiting/i.test(again.j.error) && rows('S2').length === 1, JSON.stringify(again));
    const st = await call('GET', '/api/avatar-status?userId=S2', { token: T.S2 });
    ok('the student sees the waiting request', st.s === 200 && st.j.pending && st.j.pending.newAvatar === first.j.newAvatar && st.j.avatar === 'https://drive.test/old-s2' && st.j.last === null, JSON.stringify(st.j));
    ok("a student cannot read someone else's status", (await call('GET', '/api/avatar-status?userId=S2', { token: T.S1 })).s === 403);

    const big = await call('POST', '/api/avatar-update', { token: T.S1, body: { userId: 'S1', avatarBase64: 'A'.repeat(8000001) } });
    ok('a photo that is too large is refused', big.s === 400 || big.s === 413, String(big.s));
    ok('an empty photo is refused', (await call('POST', '/api/avatar-update', { token: T.S1, body: { userId: 'S1', avatarBase64: '' } })).s === 400);
    driveFails = true;
    const down = await call('POST', '/api/avatar-update', { token: T.S1, body: { userId: 'S1', avatarBase64: B64 } });
    driveFails = false;
    ok('when Drive fails no request is created', down.s === 500 && rows('S1').length === 0, JSON.stringify(down));

    const l1list = await call('GET', '/api/avatar-requests?lecturerId=L1', { token: L1 });
    const req = l1list.j.requests && l1list.j.requests[0];
    ok("the student's lecturer sees the request with the old and new photo", l1list.s === 200 && l1list.j.requests.length === 1 && req.userId === 'S2' && req.currentAvatar === 'https://drive.test/old-s2' && req.newAvatar === first.j.newAvatar && req.program === 'BSIT 1 A', JSON.stringify(l1list.j));
    ok('another lecturer does not see it', (await call('GET', '/api/avatar-requests?lecturerId=L2', { token: L2 })).j.requests.length === 0);
    ok('the bell counts it for the right lecturer', (await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 })).j.photoRequests === 1 && (await call('GET', '/api/lecturer-today?lecturerId=L2', { token: L2 })).j.photoRequests === 0);
    ok('a student cannot answer a request', (await call('POST', '/api/avatar-decide', { token: T.S2, body: { photoRequestId: req.requestId, approve: true } })).s === 403);
    const wrong = await call('POST', '/api/avatar-decide', { token: L2, body: { photoRequestId: req.requestId, approve: true, lecturerId: 'L2' } });
    ok("a lecturer who does not teach the student cannot answer", wrong.s === 403 && avatarOf('S2') === 'https://drive.test/old-s2', JSON.stringify(wrong));

    const deny = await call('POST', '/api/avatar-decide', { token: L1, body: { photoRequestId: req.requestId, approve: false, reason: 'Face not clear', lecturerId: 'L1' } });
    ok('denying keeps the old photo and saves the reason', deny.s === 200 && deny.j.status === 'Denied' && avatarOf('S2') === 'https://drive.test/old-s2' && rows('S2')[0].Reason === 'Face not clear' && rows('S2')[0].Decided_By === 'L1', JSON.stringify(deny));
    const afterDeny = await call('GET', '/api/avatar-status?userId=S2', { token: T.S2 });
    ok('the student sees the denial and the reason', afterDeny.j.pending === null && afterDeny.j.last.status === 'Denied' && afterDeny.j.last.reason === 'Face not clear');
    ok('an answered request cannot be answered twice', (await call('POST', '/api/avatar-decide', { token: L1, body: { photoRequestId: req.requestId, approve: true, lecturerId: 'L1' } })).s === 409);

    const second = await call('POST', '/api/avatar-update', { token: T.S2, body: { userId: 'S2', avatarBase64: B64 } });
    ok('after a denial the student may send a new photo', second.s === 200 && second.j.pending === true && rows('S2').length === 2, JSON.stringify(second));
    const list2 = await call('GET', '/api/avatar-requests?lecturerId=L1', { token: L1 });
    const ap = await call('POST', '/api/avatar-decide', { token: L1, body: { photoRequestId: list2.j.requests[0].requestId, approve: true, lecturerId: 'L1' } });
    ok('approving replaces the photo', ap.s === 200 && ap.j.status === 'Approved' && avatarOf('S2') === second.j.newAvatar, JSON.stringify(ap));
    const afterOk = await call('GET', '/api/avatar-status?userId=S2', { token: T.S2 });
    ok('the student sees the approval and the new photo', afterOk.j.pending === null && afterOk.j.last.status === 'Approved' && afterOk.j.avatar === second.j.newAvatar);
    ok('the bell count goes back to zero', (await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 })).j.photoRequests === 0);

    // A student in no class: only an admin can answer.
    const solo = await call('POST', '/api/avatar-update', { token: T.S9, body: { userId: 'S9', avatarBase64: B64 } });
    const soloReq = rows('S9')[0];
    ok('a student without a class can still send a request', solo.s === 200 && solo.j.pending === true);
    ok('a class lecturer cannot answer for a student in no class', (await call('POST', '/api/avatar-decide', { token: L1, body: { photoRequestId: soloReq.Request_ID, approve: true, lecturerId: 'L1' } })).s === 403);
    const adList = await call('GET', '/api/avatar-requests?lecturerId=AD1', { token: T.AD1 });
    ok('an admin sees every waiting request and can approve it', adList.j.requests.some(r => r.userId === 'S9') && (await call('POST', '/api/avatar-decide', { token: T.AD1, body: { photoRequestId: soloReq.Request_ID, approve: true, lecturerId: 'AD1' } })).s === 200 && avatarOf('S9') === solo.j.newAvatar);

    globalThis.fetch = realFetch;
    delete env.GAS_WEBHOOK_URL;
  }
}
