// Colleagues: lecturers connect with each other (request, accept, remove, block). First uses: lecturer-to-lecturer chat (worker/messages.js)
// and the Course Plan Share screen ("My colleagues" first). Students are not part of this. Routes are lecturer-only (not listed in RULES).
//   GET  /api/colleagues                  -> {colleagues, incoming, outgoing, blocked}
//   GET  /api/colleague-search?q=         -> lecturers by name (2+ letters) or exact Gmail, each with a relation
//   POST /api/colleague-request {userId}  -> sends a request (accepts at once when they already asked me)
//   POST /api/colleague-respond {userId, accept}
//   POST /api/colleague-remove {userId}   -> removes a colleague or cancels my request
//   POST /api/colleague-block {userId, block}
// An Admin may message any lecturer without being colleagues (see canChat).
import { json } from './http.js';
import { ensureConnections } from './schema.js';
import { isLecturerRole } from './roles.js';
import { sendPush } from './push.js';
import { notifyLive } from './live.js';

const ROUTES = new Set(['/api/colleagues', '/api/colleague-search', '/api/colleague-request', '/api/colleague-respond', '/api/colleague-remove', '/api/colleague-block']);
const MAX_PENDING = 20;
const pairKey = (a, b) => [a, b].sort().join('|');

export const areColleagues = async (env, a, b) => {
    await ensureConnections(env);
    return !!(await env.DB.prepare("SELECT 1 AS x FROM Connections WHERE Pair_Key = ? AND Status = 'accepted'").bind(pairKey(a, b)).first());
};
export const isBlocked = async (env, a, b) => {
    await ensureConnections(env);
    return !!(await env.DB.prepare("SELECT 1 AS x FROM Connections WHERE Pair_Key = ? AND Status = 'blocked'").bind(pairKey(a, b)).first());
};
// Two lecturers may write to each other when they are colleagues, or when one is an Admin (unless the other has blocked that person).
export const canChat = async (env, me, other, meIsAdmin) => {
    if (await isBlocked(env, me.id || me, other)) return false;
    if (meIsAdmin) return true;
    return areColleagues(env, me.id || me, other);
};

export async function handleConnections(request, env, path, url, corsHeaders, user) {
    if (!ROUTES.has(path) || !user) return null;
    if (user.role !== 'lecturer') return json(corsHeaders, { error: 'Colleagues are for lecturers.' }, 403);
    await ensureConnections(env);
    const me = user.id;
    const now = new Date().toISOString();
    const body = request.method === 'POST' ? await request.json().catch(() => ({})) : {};
    const shape = (r) => ({ id: r.User_ID, name: r.Name || '', avatar: r.Avatar || '' });
    const lecturer = async (id) => {
        const r = await env.DB.prepare("SELECT User_ID, Name, Avatar, role FROM Users WHERE User_ID = ? AND COALESCE(account_status, 'Active') = 'Active'").bind(String(id || '')).first();
        return r && isLecturerRole(r.role) ? r : null;
    };
    const rowWith = (id) => env.DB.prepare("SELECT * FROM Connections WHERE Pair_Key = ?").bind(pairKey(me, id)).first();

    if (request.method === 'GET' && path === '/api/colleagues') {
        const rows = (await env.DB.prepare(
            `SELECT c.*, u.User_ID, u.Name, u.Avatar FROM Connections c JOIN Users u ON u.User_ID = CASE WHEN c.Requester_ID = ? THEN c.Addressee_ID ELSE c.Requester_ID END
             WHERE (c.Requester_ID = ? OR c.Addressee_ID = ?) ORDER BY u.Name`).bind(me, me, me).all()).results || [];
        const out = { success: true, colleagues: [], incoming: [], outgoing: [], blocked: [] };
        for (const r of rows) {
            if (r.Status === 'accepted') out.colleagues.push(shape(r));
            else if (r.Status === 'pending') (r.Requester_ID === me ? out.outgoing : out.incoming).push(shape(r));
            else if (r.Status === 'blocked' && r.Blocked_By === me) out.blocked.push(shape(r));   // whoever was blocked is never told
        }
        return json(corsHeaders, out);
    }

    if (request.method === 'GET' && path === '/api/colleague-search') {
        const raw = String(url.searchParams.get('q') || '').trim().slice(0, 80).toLowerCase();
        if (raw.length < 2) return json(corsHeaders, { success: true, people: [] });
        const rows = (await env.DB.prepare(
            `SELECT User_ID, Name, Avatar FROM Users WHERE LOWER(role) = 'lecturer' AND User_ID <> ? AND COALESCE(account_status, 'Active') = 'Active'
             AND (LOWER(Name) LIKE ? OR LOWER(COALESCE(Email, '')) = ?) ORDER BY Name LIMIT 30`).bind(me, `%${raw}%`, raw).all()).results || [];
        const people = [];
        for (const r of rows) {
            const c = await rowWith(r.User_ID);
            if (c && c.Status === 'blocked') continue;   // a lecturer who blocked me does not show up; one I blocked is managed under Blocked
            const relation = !c ? 'none' : c.Status === 'accepted' ? 'colleague' : c.Requester_ID === me ? 'sent' : 'received';
            people.push({ ...shape(r), relation });
        }
        return json(corsHeaders, { success: true, people });
    }

    if (request.method !== 'POST') return null;
    const other = await lecturer(body.userId);
    if (!other || other.User_ID === me) return json(corsHeaders, { error: 'Choose a lecturer.' }, 400);
    const c = await rowWith(other.User_ID);
    const key = pairKey(me, other.User_ID);

    if (path === '/api/colleague-request') {
        if (c && c.Status === 'blocked') return json(corsHeaders, { error: 'You cannot send a request to this lecturer.' }, 403);
        if (c && c.Status === 'accepted') return json(corsHeaders, { success: true, status: 'accepted' });
        if (c && c.Status === 'pending') {
            if (c.Requester_ID === me) return json(corsHeaders, { success: true, status: 'pending' });
            await env.DB.prepare("UPDATE Connections SET Status = 'accepted', Responded_At = ? WHERE Pair_Key = ?").bind(now, key).run();   // they already asked me
            return json(corsHeaders, { success: true, status: 'accepted' });
        }
        const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM Connections WHERE Requester_ID = ? AND Status = 'pending'").bind(me).first();
        if (n.n >= MAX_PENDING) return json(corsHeaders, { error: `You can have up to ${MAX_PENDING} requests waiting. Wait for answers or cancel some.` }, 429);
        await env.DB.prepare("INSERT INTO Connections (Pair_Key, Requester_ID, Addressee_ID, Status, Created_At) VALUES (?, ?, ?, 'pending', ?)").bind(key, me, other.User_ID, now).run();
        const me2 = await env.DB.prepare("SELECT Name FROM Users WHERE User_ID = ?").bind(me).first();
        await notifyLive(env, [other.User_ID], { t: 'inbox' });
        await sendPush(env, [other.User_ID], { title: String(me2 && me2.Name || 'A lecturer').split(',').reverse().map(x => x.trim()).filter(Boolean).join(' '), body: 'Wants to be your colleague', url: './', tag: 'colleague-' + me });
        return json(corsHeaders, { success: true, status: 'pending' }, 201);
    }
    if (path === '/api/colleague-respond') {
        if (!c || c.Status !== 'pending' || c.Addressee_ID !== me) return json(corsHeaders, { error: 'There is no request from this lecturer.' }, 404);
        if (body.accept) await env.DB.prepare("UPDATE Connections SET Status = 'accepted', Responded_At = ? WHERE Pair_Key = ?").bind(now, key).run();
        else await env.DB.prepare("DELETE FROM Connections WHERE Pair_Key = ?").bind(key).run();   // declined: gone, the sender is not told
        if (body.accept) await notifyLive(env, [other.User_ID], { t: 'inbox' });
        return json(corsHeaders, { success: true, status: body.accept ? 'accepted' : 'none' });
    }
    if (path === '/api/colleague-remove') {
        if (c && c.Status !== 'blocked') await env.DB.prepare("DELETE FROM Connections WHERE Pair_Key = ?").bind(key).run();
        return json(corsHeaders, { success: true });
    }
    if (path === '/api/colleague-block') {
        if (body.block === false) { if (c && c.Status === 'blocked' && c.Blocked_By === me) await env.DB.prepare("DELETE FROM Connections WHERE Pair_Key = ?").bind(key).run(); return json(corsHeaders, { success: true }); }
        if (c && c.Status === 'blocked') return json(corsHeaders, { success: true });
        await env.DB.prepare("INSERT OR REPLACE INTO Connections (Pair_Key, Requester_ID, Addressee_ID, Status, Blocked_By, Created_At, Responded_At) VALUES (?, ?, ?, 'blocked', ?, ?, ?)").bind(key, me, other.User_ID, me, now, now).run();
        return json(corsHeaders, { success: true });
    }
    return null;
}
