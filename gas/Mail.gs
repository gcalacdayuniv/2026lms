// gas/Mail.gs - the MAIL script of the portal. Paste it into its OWN Apps Script project, signed in with the Google account that
// should send the portal's email (not the account of the Drive script, gas/Code.gs). It sends: password emails, requirement reminders.
//
// Setup (once):
//   1. script.google.com > New project (signed in as the mail account) > paste this file.
//   2. Project Settings > Script properties > add SECRET = a long random text (same value as the Worker secret MAIL_SECRET).
//   3. Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone > Deploy; authorize the Mail permission.
//   4. Worker: variable MAIL_WEBHOOK_URL = the web app address, secret MAIL_SECRET = the SECRET value.
// Gmail limits (Apps Script counts every recipient, BCC included): about 100 recipients a day on a free Gmail account, 1500 on Workspace.
// The Worker asks "quota" first and refuses a reminder that would not fit.

function doPost(e) {
  try {
    var secret = PropertiesService.getScriptProperties().getProperty("SECRET");
    if (secret && (!e.parameter || e.parameter.key !== secret)) return out({ success: false, error: "Not allowed." });
    var p = JSON.parse(e.postData.contents);
    if (p.action === "quota") return out({ success: true, remaining: MailApp.getRemainingDailyQuota() });
    if (p.action === "email") return out(sendMail(p));
    return out({ success: false, error: "Unknown action." });
  } catch (err) {
    return out({ success: false, error: String(err) });
  }
}

var ADDRESS = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
var MAX_BCC = 50;

// One plain-text email: to one address, or to nobody visible with everybody in BCC (the message then goes to the sender's own address).
function sendMail(p) {
  var subject = String(p.subject || "").slice(0, 150);
  var body = String(p.body || "").slice(0, 3000);
  if (!subject || !body) throw new Error("Missing subject or body.");
  var bcc = (p.bcc || []).map(function (a) { return String(a).trim(); });
  var to = String(p.to || "").trim();
  if (!to && !bcc.length) throw new Error("No recipient.");
  if (bcc.length > MAX_BCC) throw new Error("Too many BCC addresses in one email.");
  var all = bcc.concat(to ? [to] : []);
  for (var i = 0; i < all.length; i++) if (!ADDRESS.test(all[i])) throw new Error("Invalid email address.");
  if (all.length > MailApp.getRemainingDailyQuota()) throw new Error("Daily email quota used up.");
  var opts = { subject: subject, body: body, name: "Class Portal" };
  opts.to = to || Session.getEffectiveUser().getEmail();
  if (bcc.length) opts.bcc = bcc.join(",");
  MailApp.sendEmail(opts);
  return { success: true };
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
