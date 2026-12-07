// worker/gas.js
// Talking to the Google Apps Script web app (Drive uploads, scan photos, avatars).

// The Apps Script address, with the shared secret (the GAS_SECRET Secret) added when one is set.
// The Apps Script refuses requests without it, so knowing the address alone is not enough to use the Drive folder.
export function gasUrl(env) {
    if (!env.GAS_SECRET) return env.GAS_WEBHOOK_URL;
    const u = new URL(env.GAS_WEBHOOK_URL);
    u.searchParams.set('key', env.GAS_SECRET);
    return u.toString();
}

// Posts to an Apps Script web app and returns its parsed JSON answer; throws an Error with a readable message on failure.
async function postScript(url, body, label) {
    let res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body, redirect: 'manual' });
    if (res.status === 302 || res.status === 303) res = await fetch(res.headers.get('Location'));
    const text = await res.text();
    let data;
    try { data = JSON.parse(text); }
    catch (parseError) { throw new Error(`Google created the file, but intercepted the JSON response. Raw Google Output: ${text.substring(0, 150)}...`); }
    if (!data.success) throw new Error(`${label}: ${data.error}`);
    return data;
}

// Sends a body to the Google Apps Script web app (Drive) and returns its parsed JSON answer.
export async function callGas(env, body) {
    if (!env.GAS_WEBHOOK_URL) throw new Error("Server Configuration Error: GAS_WEBHOOK_URL is missing.");
    return postScript(gasUrl(env), body, "Google Drive Error");
}

// The mail scripts: Apps Scripts deployed under their own Google accounts (about 100 emails a day each), used only for email
// (password emails, reminders). The original gas/Code.gs works as it is (its `email` action); gas/Mail.gs is optional and adds `quota`.
// Account 1: MAIL_WEBHOOK_URL. Account 2 (optional, more daily quota): MAIL_WEBHOOK_URL_2.
// Secrets (all optional): account 1 = MAIL_SECRET, else GAS_SECRET; account 2 = MAIL_SECRET_2, else MAIL_SECRET, else GAS_SECRET.
// Without MAIL_WEBHOOK_URL a plain one-address email falls back to the Drive script.
export const mailConfigured = (env) => !!env.MAIL_WEBHOOK_URL;
export const mailAccounts = (env) => [
    env.MAIL_WEBHOOK_URL ? { url: env.MAIL_WEBHOOK_URL, secret: env.MAIL_SECRET || env.GAS_SECRET || '' } : null,
    env.MAIL_WEBHOOK_URL_2 ? { url: env.MAIL_WEBHOOK_URL_2, secret: env.MAIL_SECRET_2 || env.MAIL_SECRET || env.GAS_SECRET || '' } : null
].filter(Boolean);

const DAY_MS = 24 * 3600 * 1000;
const dailyLimit = (env) => Math.max(1, Number(env.MAIL_DAILY_LIMIT) || 100);

// The portal's own count of emails sent per account in the last 24 hours (Mail_Log). Used when the script cannot tell its quota.
async function ensureMailLog(env) {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Mail_Log (Account INTEGER NOT NULL, Sent_At INTEGER NOT NULL)").run();
}
async function logMail(env, index, n) {
    if (!env.DB || !(n > 0)) return;
    try {
        await ensureMailLog(env);
        const now = Date.now();
        await env.DB.batch([
            ...Array.from({ length: n }, () => env.DB.prepare("INSERT INTO Mail_Log (Account, Sent_At) VALUES (?, ?)").bind(index, now)),
            env.DB.prepare("DELETE FROM Mail_Log WHERE Sent_At < ?").bind(now - 2 * DAY_MS)
        ]);
    } catch (e) { /* the count is only an estimate: never fail a send because of it */ }
}
async function usedToday(env, index) {
    if (!env.DB) return 0;
    try {
        await ensureMailLog(env);
        const r = await env.DB.prepare("SELECT COUNT(*) AS n FROM Mail_Log WHERE Account = ? AND Sent_At > ?").bind(index, Date.now() - DAY_MS).first();
        return Number(r && r.n) || 0;
    } catch (e) { return 0; }
}
export const isQuotaError = (e) => /quota|too many times|limit/i.test(String((e && e.message) || e));

const callAccount = (acct, payload) => {
    const u = new URL(acct.url);
    if (acct.secret) u.searchParams.set('key', acct.secret);
    return postScript(u.toString(), JSON.stringify(payload), "Email Error");
};

// Emails left today in one account. Asks the script (`quota`, only gas/Mail.gs knows it); the original Code.gs does not, so then
// the limit (MAIL_DAILY_LIMIT, default 100) minus what this portal sent in the last 24 hours.
export async function mailQuota(env, index) {
    const acct = mailAccounts(env)[index];
    if (!acct) return null;
    try { const n = Number((await callAccount(acct, { action: 'quota' })).remaining); if (Number.isFinite(n)) return n; } catch (e) { /* not supported: estimate */ }
    return Math.max(0, dailyLimit(env) - await usedToday(env, index));
}

async function sendVia(env, index, acct, payload) {
    try {
        const out = await callAccount(acct, payload);
        await logMail(env, index, payload.action === 'email' ? 1 : (payload.messages || []).length);
        return out;
    } catch (e) {
        // Out of quota: remember it, so the estimate shows 0 left until the 24 hours pass.
        if (isQuotaError(e)) await logMail(env, index, Math.max(0, dailyLimit(env) - await usedToday(env, index)));
        throw e;
    }
}

// Sends through one account (`index`), or, when `index` is not given, through account 1 and then account 2 when account 1 is out of quota.
export async function callMail(env, payload, index) {
    const accts = mailAccounts(env);
    if (!accts.length) {
        if (payload.action === 'email' && payload.to && !payload.bcc) return callGas(env, JSON.stringify(payload));   // older setup
        throw new Error("Server Configuration Error: MAIL_WEBHOOK_URL is missing.");
    }
    if (index != null) return sendVia(env, index, accts[index], payload);
    try { return await sendVia(env, 0, accts[0], payload); }
    catch (e) { if (accts[1] && isQuotaError(e)) return sendVia(env, 1, accts[1], payload); throw e; }
}
