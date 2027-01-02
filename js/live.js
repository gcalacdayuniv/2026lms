// Live updates: one WebSocket to the Worker's LiveHub (worker/live.js). The server only says "this chat changed" / "check your inbox";
// the screens then fetch what changed with the normal API. While connected, the screens slow their own checks right down (they stay as a
// safety net); if live is not set up on the server, or the connection drops, they go back to checking every few seconds.
//   Live.connected   true while the socket is open
//   Live.on(fn)      fn({t:'conv', convId} | {t:'inbox'} | {t:'hello'}) for each event ('hello' = just (re)connected: refresh everything)
//   Live.ensure()    opens the socket when someone is signed in (cheap to call often); closes it after sign-out
import { AppState, CONFIG, apiPost } from './globals.js';

const listeners = [];
let ws = null, opening = false, retryAt = 0, backoff = 2000, lastHeard = 0, pingTimer = null, offUntil = 0;

const stopPing = () => { clearInterval(pingTimer); pingTimer = null; };
const closed = () => { Live.connected = false; ws = null; stopPing(); retryAt = Date.now() + backoff; backoff = Math.min(backoff * 2, 60000); };

export const Live = {
    connected: false,
    on: (fn) => { listeners.push(fn); },
    ensure: async () => {
        if (!AppState.user || !AppState.token) { if (ws) { try { ws.close(); } catch (_) { /* gone */ } } return; }
        if (ws || opening || Date.now() < retryAt || Date.now() < offUntil || typeof WebSocket === 'undefined') return;
        opening = true;
        try {
            const t = await apiPost('/api/live-ticket', {});
            if (!t.enabled) { offUntil = Date.now() + 10 * 60000; return; }   // not set up on the server: check again in 10 minutes
            const socket = new WebSocket(`${CONFIG.API_URL.replace(/^http/, 'ws')}/api/live?t=${encodeURIComponent(t.ticket)}`);
            ws = socket;
            socket.onopen = () => { backoff = 2000; lastHeard = Date.now(); Live.connected = true; stopPing(); pingTimer = setInterval(() => {
                if (Date.now() - lastHeard > 70000) { try { socket.close(); } catch (_) { /* gone */ } return; }   // no answer for 70 s: the link is dead
                try { socket.send('ping'); } catch (_) { /* closing */ }
            }, 25000); };
            socket.onmessage = (e) => {
                lastHeard = Date.now();
                if (e.data === 'pong') return;
                let ev; try { ev = JSON.parse(e.data); } catch (_) { return; }
                listeners.forEach(fn => { try { fn(ev); } catch (_) { /* one screen's error must not stop the others */ } });
            };
            socket.onclose = () => { if (ws === socket) { closed(); listeners.forEach(fn => { try { fn({ t: 'down' }); } catch (_) { /* ignore */ } }); } };
            socket.onerror = () => { try { socket.close(); } catch (_) { /* gone */ } };
        } catch (_) { retryAt = Date.now() + backoff; backoff = Math.min(backoff * 2, 60000); }
        finally { opening = false; }
    }
};
