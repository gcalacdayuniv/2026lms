// Worker tests: web push (encryption round trip, VAPID signature, who gets notified). Part of tools/tests/worker.test.mjs; run through it, in order.
import { generateKeyPairSync } from 'node:crypto';

export default async function run(h) {
  const { L1, l2, s1, call, env, ok, sql } = h;
  {
    const L2 = l2.j.token, S1 = s1.j.token;
    const b64u = (buf) => Buffer.from(buf).toString('base64url');
    const un = (s) => new Uint8Array(Buffer.from(s, 'base64url'));
    const cat = (...a) => new Uint8Array(Buffer.concat(a.map(x => Buffer.from(x))));
    const te = new TextEncoder();
    const post = (t, path, b) => call('POST', path, { token: t, body: b });
    sql.exec("delete from Push_Subscriptions");
    // server keys
    const kp = generateKeyPairSync('ec', { namedCurve: 'prime256v1' }).privateKey.export({ format: 'jwk' });
    const pubBytes = Buffer.concat([Buffer.from([4]), Buffer.from(kp.x, 'base64url'), Buffer.from(kp.y, 'base64url')]);
    // a device (subscriber) key pair + auth secret
    const dev = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const devPub = new Uint8Array(await crypto.subtle.exportKey('raw', dev.publicKey));
    const authSecret = crypto.getRandomValues(new Uint8Array(16));
    const sub = (ep) => ({ endpoint: ep, keys: { p256dh: b64u(devPub), auth: b64u(authSecret) } });

    ok('push is off without keys, and subscribing says so', (await call('GET', '/api/push-key', { token: L2 })).j.enabled === false && (await post(L2, '/api/push-subscribe', sub('https://push.test/e1'))).s === 503);
    env.VAPID_PRIVATE_KEY = kp.d; env.VAPID_PUBLIC_KEY = b64u(pubBytes);
    const pk = (await call('GET', '/api/push-key', { token: L2 })).j;
    ok('with keys it is on and hands out the public key', pk.enabled === true && pk.key === b64u(pubBytes));
    ok('a bad subscription is refused', (await post(L2, '/api/push-subscribe', { endpoint: 'http://x', keys: { p256dh: 'a', auth: 'b' } })).s === 400);
    ok('a device subscribes', (await post(L2, '/api/push-subscribe', sub('https://push.test/e1'))).s === 200 && (await post(L2, '/api/push-subscribe', sub('https://push.test/e1'))).s === 200
      && sql.prepare("select count(*) n from Push_Subscriptions").get().n === 1);
    await post(L1, '/api/push-subscribe', sub('https://push.test/own'));

    const calls = []; const realFetch = globalThis.fetch; let status = 201;
    globalThis.fetch = async (u, init) => { if (String(u).startsWith('https://push.test/')) { calls.push({ u: String(u), init }); return new Response('', { status }); } return realFetch(u, init); };
    try {
      const st = await post(L1, '/api/conversation-start', { userId: 'L2' });
      const secret = 'top secret words 4242';
      const m = await post(L1, '/api/message-send', { convId: st.j.convId, body: secret });
      ok('a message pushes to the other person only (not the sender)', m.s === 201 && calls.length === 1 && calls[0].u === 'https://push.test/e1');
      const c = calls[0], hd = c.init.headers, body = new Uint8Array(c.init.body);
      ok('headers follow Web Push', hd['Content-Encoding'] === 'aes128gcm' && hd.TTL === '86400' && /^vapid t=[\w-]+\.[\w-]+\.[\w-]+, k=/.test(hd.Authorization));
      // VAPID signature
      const [t1, t2, t3] = hd.Authorization.split('t=')[1].split(',')[0].split('.');
      const vk = await crypto.subtle.importKey('raw', pubBytes, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      const claims = JSON.parse(Buffer.from(t2, 'base64url').toString());
      ok('the VAPID token is signed by our key and names the push service', await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, vk, un(t3), te.encode(`${t1}.${t2}`)) && claims.aud === 'https://push.test' && claims.exp > Date.now() / 1000);
      // decrypt like a browser would (RFC 8291)
      const salt = body.slice(0, 16), idlen = body[20], asPub = body.slice(21, 21 + idlen), ct = body.slice(21 + idlen);
      const asKey = await crypto.subtle.importKey('raw', asPub, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
      const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, dev.privateKey, 256));
      const hk = async (ikm, s, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt: s, info }, await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
      const ikm = await hk(shared, authSecret, cat(te.encode('WebPush: info\0'), devPub, asPub), 32);
      const cek = await hk(ikm, salt, te.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await hk(ikm, salt, te.encode('Content-Encoding: nonce\0'), 12);
      let plain;
      try { plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']), ct)); } catch (e) { plain = null; }
      const note = plain && JSON.parse(Buffer.from(plain.slice(0, plain.length - 1)).toString());
      ok('the device can decrypt it; the text of the message is not in it', note && plain[plain.length - 1] === 2 && note.body === 'Sent you a message' && !JSON.stringify(note).includes(secret) && note.title.length > 0, JSON.stringify(note));
      // not for a muted person, not for the silent observer
      calls.length = 0;
      sql.prepare("update Conv_Members set Muted=1 where Conv_ID=? and User_ID='L2'").run(st.j.convId);
      await post(L1, '/api/message-send', { convId: st.j.convId, body: 'again' });
      ok('a muted person is not notified', calls.length === 0);
      sql.prepare("update Conv_Members set Muted=0 where Conv_ID=? and User_ID='L2'").run(st.j.convId);
      // dead device is forgotten
      status = 410; calls.length = 0;
      await post(L1, '/api/message-send', { convId: st.j.convId, body: 'once more' });
      ok('a gone device (410) is removed', calls.length === 1 && sql.prepare("select count(*) n from Push_Subscriptions where Endpoint='https://push.test/e1'").get().n === 0);
      // a push failure never fails the message
      await post(L2, '/api/push-subscribe', sub('https://push.test/e2')); status = 500;
      ok('a push error does not fail sending', (await post(L1, '/api/message-send', { convId: st.j.convId, body: 'third' })).s === 201);
      // colleague request pushes
      status = 201; calls.length = 0;
      sql.exec("delete from Connections");
      await post(L1, '/api/colleague-request', { userId: 'L2' });
      ok('a colleague request pushes to the lecturer asked', calls.length === 1 && calls[0].u === 'https://push.test/e2');
    } finally { globalThis.fetch = realFetch; }
    ok('unsubscribing removes the device', (await post(L2, '/api/push-unsubscribe', { endpoint: 'https://push.test/e2' })).s === 200 && sql.prepare("select count(*) n from Push_Subscriptions where Endpoint='https://push.test/e2'").get().n === 0);
    ok('a student can subscribe their own device', (await post(S1, '/api/push-subscribe', sub('https://push.test/s1'))).s === 200);
    delete env.VAPID_PRIVATE_KEY; delete env.VAPID_PUBLIC_KEY;
  }
}
