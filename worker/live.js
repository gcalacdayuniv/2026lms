// Live updates over WebSocket (replaces most polling). Off (and harmless) unless the Worker has the Durable Object binding LIVE (see wrangler.toml).
//   POST /api/live-ticket  (signed in)  -> {enabled, ticket, url}: a 60-second ticket signed with SESSION_SECRET; the phone opens the socket with it
//   GET  /api/live?t=ticket (WebSocket) -> connects to the hub. Browsers cannot send an Authorization header on a WebSocket, hence the ticket.
// notifyLive(env, userIds, {t, convId}) is called after a change (message, reaction, read, delete, colleague request). It never throws.
import { json } from './http.js';

const enc = new TextEncoder();
const TICKET_SECONDS = 60;
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const key = (env, usage) => crypto.subtle.importKey('raw', enc.encode(String(env.SESSION_SECRET)), { name: 'HMAC', hash: 'SHA-256' }, false, usage);

export const liveEnabled = (env) => !!(env && env.LIVE && typeof env.LIVE.idFromName === 'function');
const hub = (env) => env.LIVE.get(env.LIVE.idFromName('hub'));

export const signTicket = async (env, userId, now = Date.now()) => {
    const body = `live|${userId}|${Math.floor(now / 1000) + TICKET_SECONDS}`;
    return `${b64u(enc.encode(body))}.${b64u(await crypto.subtle.sign('HMAC', await key(env, ['sign']), enc.encode(body)))}`;
};
export const verifyTicket = async (env, ticket, now = Date.now()) => {
    try {
        const [a, s] = String(ticket || '').split('.');
        if (!a || !s) return null;
        const pad = (x) => x.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - x.length % 4) % 4);
        const body = atob(pad(a));
        const ok = await crypto.subtle.verify('HMAC', await key(env, ['verify']), Uint8Array.from(atob(pad(s)), c => c.charCodeAt(0)), enc.encode(body));
        const [tag, user, exp] = body.split('|');
        return ok && tag === 'live' && user && Number(exp) * 1000 >= now ? user : null;
    } catch (_) { return null; }
};

export const notifyLive = async (env, userIds, event) => {
    try {
        const users = [...new Set((userIds || []).filter(Boolean))];
        if (!liveEnabled(env) || !users.length) return;
        await hub(env).fetch('https://hub/notify', { method: 'POST', body: JSON.stringify({ users, event }) });
    } catch (_) { /* live updates are a bonus: the slow check still finds the change */ }
};

export async function handleLive(request, env, path, url, corsHeaders, user) {
    if (path === '/api/live-ticket' && request.method === 'POST') {
        if (!user || !liveEnabled(env) || !env.SESSION_SECRET) return json(corsHeaders, { success: true, enabled: false });
        return json(corsHeaders, { success: true, enabled: true, ticket: await signTicket(env, user.id) });
    }
    if (path === '/api/live' && request.method === 'GET') {
        if (!liveEnabled(env)) return json(corsHeaders, { error: 'Live updates are not set up.' }, 404);
        if (request.headers.get('Upgrade') !== 'websocket') return json(corsHeaders, { error: 'Expected a WebSocket.' }, 426);
        const allowed = corsHeaders['Access-Control-Allow-Origin'], origin = request.headers.get('Origin');
        if (origin && allowed && allowed !== '*' && origin !== allowed) return json(corsHeaders, { error: 'Not allowed.' }, 403);
        const userId = await verifyTicket(env, url.searchParams.get('t'));
        if (!userId) return json(corsHeaders, { error: 'Your session has expired. Please sign in again.' }, 401);
        return hub(env).fetch(new Request('https://hub/connect', { headers: { Upgrade: 'websocket', 'X-User': userId } }));
    }
    return null;
}
