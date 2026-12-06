// gas/Mail.gs - the MAIL script of the portal. Paste it into its OWN Apps Script project, signed in with the Google account that
// should send the portal's email (not the account of the Drive script, gas/Code.gs). It sends: password emails, requirement reminders.
//
// Setup (once):
//   1. script.google.com > New project (signed in as the mail account) > paste this file.
//   2. Project Settings > Script properties > add SECRET = a long random text (same value as the Worker secret MAIL_SECRET).
//   3. Deploy > New deployment > Web app > Execute as: Me, Who has access: Anyone > Deploy; authorize the Mail permission.
//   4. Worker: variable MAIL_WEBHOOK_URL = the web app address, secret MAIL_SECRET = the SECRET value.
// Gmail limits (Apps Script counts every recipient): about 100 emails a day on a free Gmail account, 1500 on Workspace.
// The Worker asks "quota" first and refuses a reminder that would not fit. One email goes to one person (no BCC).

function doPost(e) {
  try {
    var secret = PropertiesService.getScriptProperties().getProperty("SECRET");
    if (secret && (!e.parameter || e.parameter.key !== secret)) return out({ success: false, error: "Not allowed." });
    var p = JSON.parse(e.postData.contents);
    if (p.action === "quota") return out({ success: true, remaining: MailApp.getRemainingDailyQuota() });
    if (p.action === "email") return out(sendMail(p));
    if (p.action === "batch") return out(sendBatch(p));
    return out({ success: false, error: "Unknown action." });
  } catch (err) {
    return out({ success: false, error: String(err) });
  }
}

var ADDRESS = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;
var MAX_BATCH = 25;

// One plain-text email to one address.
function sendMail(p) {
  var to = String(p.to || "").trim();
  var subject = String(p.subject || "").slice(0, 150);
  var body = String(p.body || "").slice(0, 3000);
  if (!ADDRESS.test(to)) throw new Error("Invalid email address.");
  if (!subject || !body) throw new Error("Missing subject or body.");
  if (MailApp.getRemainingDailyQuota() < 1) throw new Error("Daily email quota used up.");
  MailApp.sendEmail({ to: to, subject: subject, body: body, name: "Class Portal" });
  return { success: true };
}

// Several emails in one call ({ messages: [{ to, subject, body }] }), each to its own person. Stops at the first failure.
function sendBatch(p) {
  var list = p.messages || [];
  if (!list.length || list.length > MAX_BATCH) throw new Error("A batch holds 1 to " + MAX_BATCH + " emails.");
  if (list.length > MailApp.getRemainingDailyQuota()) throw new Error("Daily email quota used up.");
  for (var i = 0; i < list.length; i++) sendMail(list[i]);
  return { success: true, sent: list.length };
}

function out(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
