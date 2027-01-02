// Worker tests: live updates over WebSocket (ticket, hub, who is notified). Part of tools/tests/worker.test.mjs; run through it, in order.
import { handleLive, signTicket, verifyTicket, liveEnabled } from '../../../worker/live.js';
import { LiveHub } from '../../../worker/live-hub.js';

export default async function run(h) {
  const { L1, s1, call, env, ok } = h;
  {
    const S1 = s1.j.token;
    const post = (t, path, b) => call('POST', path, { token: t, body: b });
    ok('without the Durable Object binding live is off and harmless', !liveEnabled(env) && (await post(L1, '/api/live-ticket', {})).j.enabled === false
      && (await post(L1, '/api/conversation-start', { userId: 'S1' })).s === 200);
    const notes = []; const hubCalls = [];
    env.LIVE = { idFromName: (n) => n, get: () => ({ fetch: async (u, init) => { const r = init && init.body ? JSON.parse(init.body) : null; if (String(u).endsWith('/notify')) notes.push(r); else hubCalls.push({ u: String(u), user: (u.headers && u.headers.get('X-User')) || '' }); return new Response('{}', { status: 200 }); } }) };
    try {
      ok('live is on with the binding', liveEnabled(env));
      const t1 = (await post(L1, '/api/live-ticket', {})).j;
      ok('a signed-in person gets a ticket that names them', t1.enabled === true && (await verifyTicket(env, t1.ticket)) === 'L1');
      ok('a student gets their own ticket; no ticket without signing in', (await verifyTicket(env, (await post(S1, '/api/live-ticket', {})).j.ticket)) === 'S1' && (await call('POST', '/api/live-ticket', { body: {} })).s === 401);
      const bad = t1.ticket.slice(0, -3) + (t1.ticket.endsWith('AAA') ? 'BBB' : 'AAA');
      ok('a changed, expired or made-up ticket is refused', (await verifyTicket(env, bad)) === null && (await verifyTicket(env, await signTicket(env, 'L1', Date.now() - 120000))) === null && (await verifyTicket(env, 'x.y')) === null && (await verifyTicket(env, '')) === null);
      const cors = { 'Access-Control-Allow-Origin': 'https://school.example' };
      const open = (ticket, headers = { Upgrade: 'websocket' }) => handleLive(new Request('https://api.test/api/live?t=' + encodeURIComponent(ticket || ''), { headers }), env, '/api/live', new URL('https://api.test/api/live?t=' + encodeURIComponent(ticket || '')), cors, null);
      ok('the socket needs an upgrade request', (await open(t1.ticket, {})).status === 426);
      ok('the socket needs a valid ticket', (await open('nope')).status === 401 && hubCalls.length === 0);
      ok('a page from another site cannot open it', (await open(t1.ticket, { Upgrade: 'websocket', Origin: 'https://evil.example' })).status === 403);
      ok('a good ticket reaches the hub', (await open(t1.ticket, { Upgrade: 'websocket', Origin: 'https://school.example' })).status === 200 && hubCalls.length === 1);
      // who is told
      const st = await post(L1, '/api/conversation-start', { userId: 'S1' });
      notes.length = 0;
      const m = await post(L1, '/api/message-send', { convId: st.j.convId, body: 'live hello' });
      const n = notes[0];
      ok('a message tells both people in the chat which chat changed, with no text', m.s === 201 && notes.length >= 1 && n.event.t === 'conv' && n.event.convId === st.j.convId && n.users.includes('L1') && n.users.includes('S1') && !JSON.stringify(n).includes('live hello'));
      notes.length = 0; await post(S1, '/api/conversation-read', { convId: st.j.convId });
      ok('reading, reacting and deleting also tell the chat', notes.length === 1);
      notes.length = 0; await post(S1, '/api/message-react', { msgId: m.j.id, emoji: '👍' });
      await post(L1, '/api/message-delete', { msgId: m.j.id });
      ok('a reaction and a delete each tell the chat', notes.length === 2 && notes.every(x => x.event.t === 'conv'));
      // a chat the person left is not told
      // the hub itself
      const sockets = { S1: [], L1: [] }; const mk = (u) => { const w = { sent: [], send(x) { this.sent.push(x); } }; sockets[u].push(w); return w; };
      mk('S1'); mk('S1'); mk('L1');
      const hub = new LiveHub({ getWebSockets: (tag) => sockets[tag] || [], acceptWebSocket() {}, setWebSocketAutoResponse() {} });
      const r = await (await hub.fetch(new Request('https://hub/notify', { method: 'POST', body: JSON.stringify({ users: ['S1', 'nobody'], event: { t: 'inbox' } }) }))).json();
      ok('the hub sends only to the named people, on every device', r.sent === 2 && sockets.S1.every(w => w.sent[0] === '{"t":"inbox"}') && sockets.L1[0].sent.length === 0);
      ok('the hub refuses a plain request to connect and unknown paths', (await hub.fetch(new Request('https://hub/connect'))).status === 426 && (await hub.fetch(new Request('https://hub/x'))).status === 404);
    } finally { delete env.LIVE; }
  }
}
