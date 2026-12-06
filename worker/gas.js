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

// The mail script: a separate Apps Script (gas/Mail.gs) deployed under its own Google account, used only for email (password
// emails, reminders). MAIL_WEBHOOK_URL + MAIL_SECRET. Without MAIL_WEBHOOK_URL a plain one-address email falls back to the Drive script.
export const mailConfigured = (env) => !!env.MAIL_WEBHOOK_URL;
export async function callMail(env, payload) {
    if (!env.MAIL_WEBHOOK_URL) {
        if (payload.action === 'email' && payload.to && !payload.bcc) return callGas(env, JSON.stringify(payload));   // older setup
        throw new Error("Server Configuration Error: MAIL_WEBHOOK_URL is missing.");
    }
    const u = new URL(env.MAIL_WEBHOOK_URL);
    if (env.MAIL_SECRET) u.searchParams.set('key', env.MAIL_SECRET);
    return postScript(u.toString(), JSON.stringify(payload), "Email Error");
}
