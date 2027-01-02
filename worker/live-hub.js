// Durable Object "LiveHub": keeps the open WebSockets of signed-in people and pushes small "something changed" events to them
// (worker/live.js decides who and when). ONE hub holds every connection (tagged by User_ID); it uses the WebSocket Hibernation API, so an idle
// connection costs nothing (no running time) on the Cloudflare free plan. Events carry no message text: the phone fetches what changed.
// The client only listens; "ping" gets an automatic "pong" that does not wake the object.
const MAX_PER_USER = 6;

export class LiveHub {
    constructor(ctx) {
        this.ctx = ctx;
        if (globalThis.WebSocketRequestResponsePair) ctx.setWebSocketAutoResponse(new globalThis.WebSocketRequestResponsePair('ping', 'pong'));
    }

    async fetch(request) {
        const url = new URL(request.url);
        if (url.pathname === '/connect') {
            const user = request.headers.get('X-User');
            if (request.headers.get('Upgrade') !== 'websocket' || !user) return new Response('Expected a WebSocket', { status: 426 });
            const mine = this.ctx.getWebSockets(user);
            if (mine.length >= MAX_PER_USER) { try { mine[0].close(1000, 'replaced'); } catch (_) { /* already closed */ } }
            const pair = new globalThis.WebSocketPair();
            const [client, server] = Object.values(pair);
            this.ctx.acceptWebSocket(server, [user]);
            server.send(JSON.stringify({ t: 'hello' }));   // the phone refreshes once on (re)connect, so nothing missed while offline stays missed
            return new Response(null, { status: 101, webSocket: client });
        }
        if (url.pathname === '/notify' && request.method === 'POST') {
            const { users, event } = await request.json().catch(() => ({}));
            const text = JSON.stringify(event || {});
            let sent = 0;
            for (const u of Array.isArray(users) ? users.slice(0, 500) : []) {
                for (const ws of this.ctx.getWebSockets(String(u))) { try { ws.send(text); sent++; } catch (_) { /* closing */ } }
            }
            return new Response(JSON.stringify({ sent }), { headers: { 'Content-Type': 'application/json' } });
        }
        return new Response('Not found', { status: 404 });
    }

    webSocketMessage() { /* the client only listens */ }
    webSocketClose(ws, code) { try { ws.close(code === 1005 || !code ? 1000 : code); } catch (_) { /* already closed */ } }
    webSocketError() { /* the socket is dropped by the runtime */ }
}
