// Web Push (phone/desktop notifications when the app is closed). Switched on only when the Worker has VAPID_PRIVATE_KEY (secret) and
// VAPID_PUBLIC_KEY (variable); without them every function here does nothing and the app works as before. Keys: `node tools/make-vapid.cjs`.
//   GET  /api/push-key          -> {enabled, key}
//   POST /api/push-subscribe    {endpoint, keys:{p256dh, auth}}
//   POST /api/push-unsubscribe  {endpoint}
// Messages never put their text in a notification (it shows on a locked screen): only "<name> sent you a message".
import { json } from './http.js';
import { ensurePush } from './schema.js';

const ROUTES = new Set(['/api/push-key', '/api/push-subscribe', '/api/push-unsubscribe']);
const enc = new TextEncoder();
const b64u = (buf) => { let s = ''; for (const b of new Uint8Array(buf)) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = (str) => { const s = String(str).replace(/-/g, '+').replace(/_/g, '/'); const bin = atob(s + '='.repeat((4 - s.length % 4) % 4)); return Uint8Array.from(bin, c => c.charCodeAt(0)); };
const cat = (...arrs) => { const out = new Uint8Array(arrs.reduce((n, a) => n + a.length, 0)); let o = 0; for (const a of arrs) { out.set(a, o); o += a.length; } return out; };

export const pushEnabled = (env) => !!(env.VAPID_PRIVATE_KEY && env.VAPID_PUBLIC_KEY);

const hkdf = async (ikm, salt, info, bytes) => {
    const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
};

// RFC 8291 (aes128gcm) encryption of `payload` (string) for one subscription. Returns the request body bytes.
export const encryptPayload = async (payload, p256dhB64, authB64, fixed) => {
    const uaPublic = unb64u(p256dhB64), authSecret = unb64u(authB64);
    const eph = fixed || await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', eph.publicKey));
    const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, eph.privateKey, 256));
    const ikm = await hkdf(secret, authSecret, cat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const cek = await hkdf(ikm, salt, enc.encode('Content-Encoding: aes128gcm\0'), 16);
    const nonce = await hkdf(ikm, salt, enc.encode('Content-Encoding: nonce\0'), 12);
    const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
    const plain = cat(enc.encode(payload), new Uint8Array([2]));   // 0x02 = last (only) record
    const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, plain));
    const rs = new Uint8Array([0, 0, 0x10, 0]);   // record size 4096
    return cat(salt, rs, new Uint8Array([asPublic.length]), asPublic, body);
};

// VAPID (RFC 8292): a signed token that says which server is sending
export const vapidHeader = async (env, endpoint) => {
    const pub = unb64u(env.VAPID_PUBLIC_KEY);
    const jwk = { kty: 'EC', crv: 'P-256', x: b64u(pub.slice(1, 33)), y: b64u(pub.slice(33, 65)), d: String(env.VAPID_PRIVATE_KEY).trim(), ext: true };
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const head = b64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
    const claims = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: env.VAPID_SUBJECT || 'mailto:admin@plv.edu.ph' })));
    const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc.encode(`${head}.${claims}`)));
    return `vapid t=${head}.${claims}.${b64u(sig)}, k=${String(env.VAPID_PUBLIC_KEY).trim()}`;
};

// Sends {title, body, url} to every device of the given users. Never throws: a failed push must not fail the message. Dead endpoints are removed.
export const sendPush = async (env, userIds, note) => {
    try {
        if (!pushEnabled(env) || !userIds.length) return 0;
        await ensurePush(env);
        const ids = [...new Set(userIds)].slice(0, 60);
        const subs = (await env.DB.prepare(`SELECT Endpoint, P256dh, Auth FROM Push_Subscriptions WHERE User_ID IN (${ids.map(() => '?').join(',')}) LIMIT 150`).bind(...ids).all()).results || [];
        const payload = JSON.stringify({ title: String(note.title || 'Portal').slice(0, 80), body: String(note.body || '').slice(0, 140), url: note.url || './', tag: note.tag || undefined });
        let sent = 0;
        await Promise.allSettled(subs.map(async (s) => {
            try {
                const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 4000);
                const res = await fetch(s.Endpoint, {
                    method: 'POST', signal: ac.signal,
                    headers: { Authorization: await vapidHeader(env, s.Endpoint), 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Urgency: 'normal' },
                    body: await encryptPayload(payload, s.P256dh, s.Auth)
                }).finally(() => clearTimeout(timer));
                if (res.status === 404 || res.status === 410) await env.DB.prepare("DELETE FROM Push_Subscriptions WHERE Endpoint = ?").bind(s.Endpoint).run();
                else if (res.ok) sent++;
            } catch (_) { /* this device is unreachable now */ }
        }));
        return sent;
    } catch (_) { return 0; }
};

export async function handlePush(request, env, path, url, corsHeaders, user) {
    if (!ROUTES.has(path) || !user) return null;
    if (request.method === 'GET' && path === '/api/push-key') return json(corsHeaders, { success: true, enabled: pushEnabled(env), key: pushEnabled(env) ? String(env.VAPID_PUBLIC_KEY).trim() : '' });
    if (request.method !== 'POST') return null;
    await ensurePush(env);
    const body = await request.json().catch(() => ({}));
    const endpoint = String(body.endpoint || '').slice(0, 1000);
    if (path === '/api/push-unsubscribe') {
        await env.DB.prepare("DELETE FROM Push_Subscriptions WHERE Endpoint = ? AND User_ID = ?").bind(endpoint, user.id).run();
        return json(corsHeaders, { success: true });
    }
    if (!pushEnabled(env)) return json(corsHeaders, { error: 'Notifications are not set up on this server.' }, 503);
    const p256dh = String(body.keys && body.keys.p256dh || ''), auth = String(body.keys && body.keys.auth || '');
    if (!/^https:\/\//.test(endpoint) || !/^[\w-]{80,100}$/.test(p256dh) || !/^[\w-]{16,30}$/.test(auth)) return json(corsHeaders, { error: 'That device cannot receive notifications.' }, 400);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM Push_Subscriptions WHERE User_ID = ? AND Endpoint <> ?").bind(user.id, endpoint).first();
    if (n.n >= 8) return json(corsHeaders, { error: 'You can get notifications on up to 8 devices. Turn them off on another device first.' }, 400);
    await env.DB.prepare("INSERT OR REPLACE INTO Push_Subscriptions (Endpoint, User_ID, P256dh, Auth, Created_At) VALUES (?, ?, ?, ?, ?)").bind(endpoint, user.id, p256dh, auth, new Date().toISOString()).run();
    return json(corsHeaders, { success: true });
}
