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

// The mail scripts: separate Apps Scripts (gas/Mail.gs), each deployed under its own Google account (about 100 emails a day each),
// used only for email (password emails, reminders). Account 1: MAIL_WEBHOOK_URL + MAIL_SECRET. Account 2 (optional, more daily quota):
// MAIL_WEBHOOK_URL_2 + MAIL_SECRET_2 (MAIL_SECRET is used when MAIL_SECRET_2 is not set). Without MAIL_WEBHOOK_URL a plain one-address
// email falls back to the Drive script.
export const mailConfigured = (env) => !!env.MAIL_WEBHOOK_URL;
export const mailAccounts = (env) => [
    env.MAIL_WEBHOOK_URL ? { url: env.MAIL_WEBHOOK_URL, secret: env.MAIL_SECRET || '' } : null,
    env.MAIL_WEBHOOK_URL_2 ? { url: env.MAIL_WEBHOOK_URL_2, secret: env.MAIL_SECRET_2 || env.MAIL_SECRET || '' } : null
].filter(Boolean);

const callAccount = (acct, payload) => {
    const u = new URL(acct.url);
    if (acct.secret) u.searchParams.set('key', acct.secret);
    return postScript(u.toString(), JSON.stringify(payload), "Email Error");
};

// Emails left today in one account (null when its script does not answer).
export async function mailQuota(env, index) {
    const acct = mailAccounts(env)[index];
    if (!acct) return null;
    try { const n = Number((await callAccount(acct, { action: 'quota' })).remaining); return Number.isFinite(n) ? n : null; } catch (e) { return null; }
}

// Sends through one account (`index`), or, when `index` is not given, through account 1 and then account 2 when account 1 is out of quota.
export async function callMail(env, payload, index) {
    const accts = mailAccounts(env);
    if (!accts.length) {
        if (payload.action === 'email' && payload.to && !payload.bcc) return callGas(env, JSON.stringify(payload));   // older setup
        throw new Error("Server Configuration Error: MAIL_WEBHOOK_URL is missing.");
    }
    if (index != null) return callAccount(accts[index], payload);
    try { return await callAccount(accts[0], payload); }
    catch (e) { if (accts[1] && /quota/i.test(String(e.message || e))) return callAccount(accts[1], payload); throw e; }
}
