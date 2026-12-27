// Worker tests: upload list requirements (part of tools/tests/worker.test.mjs; run through it, in order).
import { signToken } from '../../../worker/auth.js';

export default async function run(h) {
  const { l2, L1, call, env, ok, sql } = h;
  // ---- Uploads to grade: every upload of a class in one list (lecturer only)
  {
    const r = await call('GET', '/api/class-submissions?courseId=TL1', { token: L1 });
    const subs = r.j.submissions || [];
    ok('class submissions: lecturer gets the class uploads with student names and grades', r.s === 200 && subs.length === 3 && subs.some(x => x.Submission_ID === 'TLS2' && x.Grade_Report === 9) && subs.some(x => x.Submission_ID === 'TLS1' && x.Grade_Report === null), JSON.stringify(subs.map(x => [x.Submission_ID, x.Name, x.Grade_Report])));
    sql.exec(`update Enrollments set Group_Name = 'Alpha' where Course_ID = 'TL1' and Student_ID = '${subs[0].Student_ID}'`);
    const r2 = await call('GET', '/api/class-submissions?courseId=TL1', { token: L1 });
    ok('class submissions: the class (code, title, section) and each uploader\'s group come with the list', r2.j.course.code === 'TL1' && r2.j.course.title === 'Bell Class' && typeof r2.j.course.section === 'string' && r2.j.submissions.every(x => 'Group_Name' in x) && r2.j.submissions.some(x => x.Group_Name === 'Alpha'), JSON.stringify([r2.j.course, r2.j.submissions.map(x => x.Group_Name)]));
    ok('class submissions: only this class', !subs.some(x => x.Submission_ID === 'TLX'), '');
    ok('class submissions: another lecturer is refused', (await call('GET', '/api/class-submissions?courseId=TL1', { token: l2.j.token })).s === 403);
    ok('class submissions: a student is refused', (await call('GET', '/api/class-submissions?courseId=TL1', { token: await signToken(env, 'S1') })).s === 403);
    ok('class submissions: missing courseId is refused', (await call('GET', '/api/class-submissions', { token: L1 })).s >= 400);
    // grading from the list uses the existing route and drops it from "waiting"
    const g = await call('POST', '/api/grade-submission', { token: L1, body: { submissionId: 'TLS1', fileUrl: null, gradeNarrative: null, gradeIndividual: null, gradeReport: 7 } });
    const after = await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 });
    // Group upload: a grade by submission touches one member, a grade by file touches every member.
    sql.exec(`insert into Submissions(Submission_ID,Course_ID,Student_ID,Term,Title,Type,File_URL,Timestamp) values
      ('TLG1','TL1','S1','MidTerm','Team doc','file','https://f/group','2026-11-30 03:00:00'),('TLG2','TL1','S2','MidTerm','Team doc','file','https://f/group','2026-11-30 03:00:00');`);
    await call('POST', '/api/grade-submission', { token: L1, body: { submissionId: 'TLG1', fileUrl: null, gradeNarrative: null, gradeIndividual: null, gradeReport: 6 } });
    let gm = (await call('GET', '/api/class-submissions?courseId=TL1', { token: L1 })).j.submissions;
    ok('member grade: only that member changes', gm.find(x => x.Submission_ID === 'TLG1').Grade_Report === 6 && gm.find(x => x.Submission_ID === 'TLG2').Grade_Report === null, JSON.stringify(gm.filter(x => x.Submission_ID.startsWith('TLG')).map(x => [x.Submission_ID, x.Grade_Report])));
    await call('POST', '/api/grade-submission', { token: L1, body: { submissionId: 'TLG1', fileUrl: 'https://f/group', gradeNarrative: null, gradeIndividual: null, gradeReport: 9 } });
    gm = (await call('GET', '/api/class-submissions?courseId=TL1', { token: L1 })).j.submissions;
    ok('grade by file: every member gets it', gm.filter(x => x.Submission_ID.startsWith('TLG')).every(x => x.Grade_Report === 9));
    ok('member grade: another lecturer cannot grade a member', (await call('POST', '/api/grade-submission', { token: l2.j.token, body: { submissionId: 'TLG2', fileUrl: null, gradeNarrative: null, gradeIndividual: null, gradeReport: 1 } })).s === 403);
    ok('grading an upload removes it from the lecturer bell', g.s === 200 && !(after.j.waiting || []).some(x => x.courseId === 'TL1'), JSON.stringify(after.j.waiting));
    // Upload grade -> Record Scores: each grade box goes to its own assessment (a group upload: every member).
    sql.exec(`insert into Assessments(Assessment_ID,Course_ID,Title,Term,Category,Max_Score) values ('TLA1','TL1','Narrative 1','MidTerm','Narrative',20),('TLA2','TL1','Report 1','MidTerm','Report',20),('TLAX','TL2X','Other class','MidTerm','Report',20)`);
    const sc = (a, id) => sql.prepare('select Score from Assessment_Scores where Assessment_ID = ? and Student_ID = ?').all(a, id).map(r => r.Score);
    const gr = (body) => call('POST', '/api/grade-submission', { token: L1, body: { gradeNarrative: null, gradeIndividual: null, gradeReport: null, ...body } });
    const cp = await gr({ submissionId: 'TLG1', fileUrl: 'https://f/group', gradeNarrative: 2, gradeReport: 16, assessments: { Grade_Narrative: 'TLA1', Grade_Individual: '', Grade_Report: 'TLA2' } });
    ok('each grade box copies to its own assessment, for every group member', cp.s === 200 && cp.j.copied === 4 && sc('TLA1', 'S1')[0] === 2 && sc('TLA2', 'S1')[0] === 16 && sc('TLA1', 'S2')[0] === 2 && sc('TLA2', 'S2')[0] === 16, JSON.stringify(cp.j));
    await gr({ submissionId: 'TLG1', fileUrl: 'https://f/group', gradeNarrative: 3, gradeReport: 16, assessments: { Grade_Narrative: 'TLA1', Grade_Individual: '', Grade_Report: 'TLA2' } });
    ok('regrading replaces the copied score (no duplicate rows)', sc('TLA1', 'S1').length === 1 && sc('TLA1', 'S1')[0] === 3);
    await gr({ submissionId: 'TLG2', gradeReport: 11, assessments: { Grade_Narrative: 'TLA1', Grade_Report: 'TLA2' } });
    ok('a member grade copies only that member; an emptied box removes its copied score', sc('TLA2', 'S2')[0] === 11 && sc('TLA2', 'S1')[0] === 16 && sc('TLA1', 'S2').length === 0 && sc('TLA1', 'S1')[0] === 3);
    const lk = (await call('GET', '/api/class-submissions?courseId=TL1', { token: L1 })).j.submissions.find(x => x.Submission_ID === 'TLG1');
    ok('class submissions tell which assessment each box counts for', lk.Assess_Narrative === 'TLA1' && lk.Assess_Report === 'TLA2' && !lk.Assess_Individual);
    await gr({ submissionId: 'TLG1', fileUrl: 'https://f/group', gradeReport: 5 });
    ok('no assessments keeps the links and copies nothing new', sc('TLA2', 'S1')[0] === 16);
    ok('assessment of another class is refused', (await gr({ submissionId: 'TLG1', gradeReport: 1, assessments: { Grade_Report: 'TLAX' } })).s >= 400);
    ok('the same assessment for two boxes is refused', (await gr({ submissionId: 'TLG1', gradeReport: 1, assessments: { Grade_Narrative: 'TLA1', Grade_Report: 'TLA1' } })).s === 400);
    await gr({ submissionId: 'TLG1', fileUrl: 'https://f/group', gradeReport: 5, assessments: { Grade_Report: '' } });
    ok('empty id unlinks that box (scores already copied stay)', sc('TLA2', 'S1')[0] === 16 && (await call('GET', '/api/class-submissions?courseId=TL1', { token: L1 })).j.submissions.find(x => x.Submission_ID === 'TLG1').Assess_Report === null);
    // Requirement -> Record Score: create the assessment and apply it to every linked upload.
    const rq = await call('POST', '/api/requirement-save', { token: L1, body: { courseId: 'TL1', title: 'Case report', term: 'MidTerm', category: 'Report', deadline: '', setId: 'individual' } });
    const rqId = rq.j.requirementId || (await call('GET', '/api/requirements?courseId=TL1', { token: L1 })).j.requirements.find(x => x.Title === 'Case report').Requirement_ID;
    sql.exec(`update Submissions set Requirement_ID = '${rqId}' where Submission_ID in ('TLG1','TLG2')`);
    await gr({ submissionId: 'TLG1', fileUrl: 'https://f/group', gradeReport: 14 });
    const rs1 = await call('POST', '/api/requirement-record-scores', { token: L1, body: { courseId: 'TL1', requirementId: rqId, title: 'Case report', maxScore: 20 } });
    ok('requirement Record Score: created with the requirement term + category', rs1.s === 200 && rs1.j.created && sql.prepare('select Term, Category, Max_Score from Assessments where Assessment_ID = ?').get(rs1.j.assessmentId).Category === 'Report');
    ok('requirement Record Score: linked uploads get the link and existing grades are copied', sql.prepare("select count(*) n from Submissions where Requirement_ID = ? and Assess_Report = ?").get(rqId, rs1.j.assessmentId).n === 2 && sc(rs1.j.assessmentId, 'S1')[0] === 14 && sc(rs1.j.assessmentId, 'S2')[0] === 14, JSON.stringify(rs1.j));
    sql.exec(`insert into Submissions(Submission_ID,Course_ID,Student_ID,Term,Title,Type,File_URL,Timestamp) values ('TLG9','TL1','S1','MidTerm','Later','file','https://f/later','2026-11-30 05:00:00')`);
    await call('POST', '/api/link-submission', { token: L1, body: { courseId: 'TL1', submissionId: 'TLG9', requirementId: rqId, force: true } });
    ok('requirement Record Score: an upload linked later gets the assessment', sql.prepare("select Assess_Report a from Submissions where Submission_ID = 'TLG9'").get().a === rs1.j.assessmentId);
    ok('requirement Record Score: needs a max score for a new one', (await call('POST', '/api/requirement-record-scores', { token: L1, body: { courseId: 'TL1', requirementId: rqId, title: 'X', maxScore: 0 } })).s === 400);
    ok('requirement Record Score: another lecturer is refused', (await call('POST', '/api/requirement-record-scores', { token: l2.j.token, body: { courseId: 'TL1', requirementId: rqId, title: 'X', maxScore: 5 } })).s === 403);
    // A requirement can count all three grade boxes, each in its own Record Score.
    sql.exec(`update Submissions set Grade_Narrative = 4, Grade_Individual = 6, Grade_Report = 14 where Submission_ID in ('TLG1','TLG2')`);
    const rs3 = await call('POST', '/api/requirement-record-scores', { token: L1, body: { courseId: 'TL1', requirementId: rqId, boxes: { Narrative: { title: 'Case narrative', maxScore: 10 }, Individual: { title: 'Case individual', maxScore: 10 }, Report: { assessmentId: rs1.j.assessmentId } } } });
    const l3 = rs3.j.links || {};
    ok('requirement boxes: one Record Score per grade box, each with its own grade', rs3.s === 200 && rs3.j.createdCount === 2 && l3.Report === rs1.j.assessmentId && sc(l3.Narrative, 'S1')[0] === 4 && sc(l3.Individual, 'S2')[0] === 6 && sc(l3.Report, 'S1')[0] === 14, JSON.stringify(rs3.j));
    ok('requirement boxes: new Record Scores take the box as category', sql.prepare('select Category c from Assessments where Assessment_ID = ?').get(l3.Narrative).c === 'Narrative' && sql.prepare('select Category c from Assessments where Assessment_ID = ?').get(l3.Individual).c === 'Individual');
    ok('requirement boxes: uploads got all three links', sql.prepare("select Assess_Narrative n, Assess_Individual i, Assess_Report r from Submissions where Submission_ID = 'TLG1'").get().n === l3.Narrative);
    ok('requirement boxes: same Record Score for two boxes is refused', (await call('POST', '/api/requirement-record-scores', { token: L1, body: { courseId: 'TL1', requirementId: rqId, boxes: { Narrative: { assessmentId: l3.Report } } } })).s === 400);
    await call('POST', '/api/requirement-record-scores', { token: L1, body: { courseId: 'TL1', requirementId: rqId, boxes: { Individual: null } } });
    ok('requirement boxes: null stops counting a box (copied scores stay)', sql.prepare("select Assess_Individual i from Submissions where Submission_ID = 'TLG1'").get().i === null && sc(l3.Individual, 'S2')[0] === 6);
    sql.exec(`insert into Submissions(Submission_ID,Course_ID,Student_ID,Term,Title,Type,File_URL,Timestamp) values ('TLG8','TL1','S1','MidTerm','Later2','file','https://f/later2','2026-11-30 06:00:00')`);
    await call('POST', '/api/link-submission', { token: L1, body: { courseId: 'TL1', submissionId: 'TLG8', requirementId: rqId, force: true } });
    ok('requirement boxes: an upload linked later gets the counted boxes only', sql.prepare("select Assess_Narrative n, Assess_Individual i, Assess_Report r from Submissions where Submission_ID = 'TLG8'").get().n === l3.Narrative);
    // Close a requirement; uploads not meant for grading.
    sql.exec(`update Submissions set Requirement_ID = null where Requirement_ID = '${rqId}'`);   // nobody has submitted: the bell lists it
    const bellOf = async () => (await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 })).j;
    ok('open requirement shows in the lecturer bell', (await bellOf()).notSubmitted.some(n => n.requirementId === rqId));
    const cl = await call('POST', '/api/requirement-close', { token: L1, body: { courseId: 'TL1', requirementId: rqId, closed: true } });
    ok('closed requirement leaves the lecturer bell', cl.s === 200 && cl.j.closed === true && !(await bellOf()).notSubmitted.some(n => n.requirementId === rqId));
    ok('closed requirement stays in the requirements list, marked closed', (await call('GET', '/api/requirements?courseId=TL1', { token: L1 })).j.requirements.find(x => x.Requirement_ID === rqId).Closed === 1);
    ok('closed requirement is left out of the class reminder', !(await call('GET', '/api/class-reminder?courseId=TL1', { token: L1 })).j.requirements.some(x => x.requirementId === rqId));
    ok('another lecturer cannot close it', (await call('POST', '/api/requirement-close', { token: l2.j.token, body: { courseId: 'TL1', requirementId: rqId, closed: false } })).s === 403);
    await call('POST', '/api/requirement-close', { token: L1, body: { courseId: 'TL1', requirementId: rqId, closed: false } });
    ok('reopened requirement is back in the lecturer bell', (await bellOf()).notSubmitted.some(n => n.requirementId === rqId));
    sql.exec(`update Submissions set Requirement_ID = '${rqId}' where Submission_ID in ('TLG1','TLG2')`);

    sql.exec(`insert into Submissions(Submission_ID,Course_ID,Student_ID,Term,Title,Type,File_URL,Timestamp) values ('TLNG','TL1','S1','MidTerm','Photo of the class','file','https://f/photo',datetime('now'))`);
    const waitN = async () => ((await bellOf()).waiting.find(x => x.courseId === 'TL1') || { ungraded: 0 }).ungraded;
    const w0 = await waitN();
    const ng = await call('POST', '/api/submission-no-grade', { token: L1, body: { submissionId: 'TLNG', noGrade: true } });
    ok('upload not for grading is not counted as waiting', ng.s === 200 && w0 >= 1 && (await waitN()) === w0 - 1, w0 + ' -> ' + (await waitN()));
    ok('class submissions tell which uploads are not for grading', (await call('GET', '/api/class-submissions?courseId=TL1', { token: L1 })).j.submissions.find(x => x.Submission_ID === 'TLNG').No_Grade === 1);
    ok('another lecturer cannot mark an upload', (await call('POST', '/api/submission-no-grade', { token: l2.j.token, body: { submissionId: 'TLNG', noGrade: false } })).s === 403);
    await call('POST', '/api/submission-no-grade', { token: L1, body: { submissionId: 'TLNG', noGrade: false } });
    ok('putting it back counts it as waiting again', (await waitN()) === w0);
    sql.exec("delete from Submissions where Submission_ID = 'TLNG'");
    sql.exec(`delete from Submissions where Submission_ID = 'TLG8'; delete from Assessment_Scores where Assessment_ID in ('${l3.Narrative}','${l3.Individual}'); delete from Assessments where Assessment_ID in ('${l3.Narrative}','${l3.Individual}')`);
    sql.exec(`delete from Submissions where Submission_ID = 'TLG9'; update Submissions set Requirement_ID = null where Submission_ID in ('TLG1','TLG2'); delete from Assessment_Scores where Assessment_ID = '${rs1.j.assessmentId}'; delete from Assessments where Assessment_ID = '${rs1.j.assessmentId}'; delete from Submission_Requirements where Requirement_ID = '${rqId}'`);
    sql.exec("delete from Assessment_Scores where Assessment_ID in ('TLA1','TLA2'); delete from Assessments where Assessment_ID in ('TLA1','TLA2','TLAX')");
  }

  // ---- Submission requirements: who has not submitted, late, duplicates, linking
  {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    // two groups in the Reporting set of TL1 (S1 = Alpha, S2 = Beta); a third enrolled student has no group
    sql.exec(`insert into Users(User_ID,Name,role,account_status) values('S3R','Lim, Cy','student','Active') on conflict do nothing;
      insert into Enrollments(Course_ID,Student_ID) select 'TL1','S3R' where not exists (select 1 from Enrollments where Course_ID='TL1' and Student_ID='S3R');
      update Enrollments set Group_Name='Alpha' where Course_ID='TL1' and Student_ID='S1'; update Enrollments set Group_Name='Beta' where Course_ID='TL1' and Student_ID='S2';`);
    const bad = await call('POST', '/api/requirement-save', { token: L1, body: { courseId: 'TL1', title: 'Report 1', term: 'Nope', category: 'Report', deadline: '', setId: 'reporting' } });
    ok('requirement: bad term refused', bad.s === 400);
    const bad2 = await call('POST', '/api/requirement-save', { token: L1, body: { courseId: 'TL1', title: 'Report 1', term: 'MidTerm', category: 'Report', deadline: '2026-13-99', setId: 'reporting' } });
    ok('requirement: bad deadline refused', bad2.s === 400);
    const mk = await call('POST', '/api/requirement-save', { token: L1, body: { courseId: 'TL1', title: 'Report 1', term: 'MidTerm', category: 'Report', deadline: '2026-01-01T09:00', setId: 'reporting' } });
    const rid = mk.j.requirementId;
    ok('requirement: created', mk.s === 200 && !!rid, JSON.stringify(mk.j));
    ok('requirement: another lecturer cannot read it', (await call('GET', '/api/requirements?courseId=TL1', { token: l2.j.token })).s === 403);
    ok('requirement: a student cannot read it', (await call('GET', '/api/requirements?courseId=TL1', { token: await signToken(env, 'S1') })).s === 403);
    let st = (await call('GET', `/api/requirement-status?courseId=TL1&requirementId=${rid}`, { token: L1 })).j;
    ok('requirement: both groups are missing at first', st.parties.length === 2 && st.parties.every(p => p.status === 'missing') && st.counts.missing === 2, JSON.stringify(st.counts));
    // an upload by Alpha (S1) after the deadline, shared by the group file
    sql.exec(`insert into Submissions(Submission_ID,Course_ID,Student_ID,Term,Title,Type,File_URL,Timestamp) values('RQ1','TL1','S1','MidTerm','Alpha report','file','https://f/alpha','${today} 08:00:00'),('RQ2','TL1','S1','MidTerm','Alpha report v2','file','https://f/alpha2','${today} 09:00:00');`);
    const l1 = await call('POST', '/api/link-submission', { token: L1, body: { courseId: 'TL1', submissionId: 'RQ1', requirementId: rid } });
    ok('link: first upload links', l1.s === 200);
    st = (await call('GET', `/api/requirement-status?courseId=TL1&requirementId=${rid}`, { token: L1 })).j;
    const alpha = st.parties.find(p => p.name === 'Alpha'), beta = st.parties.find(p => p.name === 'Beta');
    ok('requirement: Alpha submitted but late (deadline was in January), Beta still missing', alpha.status === 'late' && alpha.uploads.length === 1 && beta.status === 'missing', JSON.stringify(st.parties.map(p => [p.name, p.status])));
    const dup = await call('POST', '/api/link-submission', { token: L1, body: { courseId: 'TL1', submissionId: 'RQ2', requirementId: rid } });
    ok('status lists the addresses of the members (lecturer only), for the reminder email', Array.isArray(beta.emails) && beta.emails.length === 1 && /@/.test(beta.emails[0]), JSON.stringify(st.parties.map(p => [p.name, p.emails])));
    ok('link: a second upload for the same group warns (409 duplicate)', dup.s === 409 && dup.j.duplicate === true && dup.j.existing.length === 1, JSON.stringify(dup.j));
    const forced = await call('POST', '/api/link-submission', { token: L1, body: { courseId: 'TL1', submissionId: 'RQ2', requirementId: rid, force: true } });
    st = (await call('GET', `/api/requirement-status?courseId=TL1&requirementId=${rid}`, { token: L1 })).j;
    ok('link: forced link makes the group a duplicate', forced.s === 200 && st.parties.find(p => p.name === 'Alpha').duplicate === true && st.counts.duplicate === 1);
    const list = (await call('GET', '/api/requirements?courseId=TL1', { token: L1 })).j.requirements.find(r => r.Requirement_ID === rid);
    ok('requirements list: counts and file flags', list.counts.total === 2 && list.counts.missing === 1 && list.dupFiles.length === 2 && list.lateFiles.length === 2 && list.SetName === 'Reporting groups', JSON.stringify(list));
    const un = await call('POST', '/api/link-submission', { token: L1, body: { courseId: 'TL1', submissionId: 'RQ2', requirementId: null } });
    st = (await call('GET', `/api/requirement-status?courseId=TL1&requirementId=${rid}`, { token: L1 })).j;
    ok('unlink: the extra upload leaves, no duplicate', un.s === 200 && !st.parties.find(p => p.name === 'Alpha').duplicate);
    ok('link: a submission of another class is refused', (await call('POST', '/api/link-submission', { token: L1, body: { courseId: 'C1', submissionId: 'RQ1', requirementId: rid } })).s === 404);
    ok('link: another lecturer cannot link', (await call('POST', '/api/link-submission', { token: l2.j.token, body: { courseId: 'TL1', submissionId: 'RQ1', requirementId: rid } })).s === 403);
    // individual requirement: every enrolled student, the group upload counts for the uploader's own row
    const ind = await call('POST', '/api/requirement-save', { token: L1, body: { courseId: 'TL1', title: 'Narrative 1', term: 'MidTerm', category: 'Narrative', deadline: '', setId: 'individual', notify: true } });
    const ist = (await call('GET', `/api/requirement-status?courseId=TL1&requirementId=${ind.j.requirementId}`, { token: L1 })).j;
    ok('individual requirement lists every enrolled student', ist.parties.length >= 3 && ist.parties.every(p => p.status === 'missing'), JSON.stringify(ist.counts));
    // Reminder for the whole class: every requirement with someone missing, one generic BCC email per set of people missing the same things
    const cr = (await call('GET', '/api/class-reminder?courseId=TL1', { token: L1 })).j;
    ok('class reminder lists every requirement that still has people missing', cr.requirements.length === 2 && cr.requirements.some(r => r.title === 'Report 1' && r.who === 'group' && r.missing.length === 1 && r.missing[0].name === 'Beta') && cr.requirements.some(r => r.title === 'Narrative 1' && r.who === 'student'), JSON.stringify(cr.requirements.map(r => [r.title, r.missing.length])));
    ok('class reminder: students missing both are counted apart from those missing one', cr.plan.length === 2 && cr.plan.some(g => g.requirements.length === 2 && g.count >= 1) && cr.plan.some(g => g.requirements.length === 1 && g.requirements[0] === 'Narrative 1') && cr.emails === cr.plan.reduce((t, g) => t + g.count, 0), JSON.stringify([cr.plan, cr.emails]));
    ok('class reminder: another lecturer is refused', (await call('GET', '/api/class-reminder?courseId=TL1', { token: l2.j.token })).s === 403);
    ok('class reminder email: refused while the mail script is not set up', (await call('POST', '/api/class-reminder-email', { token: L1, body: { courseId: 'TL1' } })).s === 400);
    {
      // The ORIGINAL gas/Code.gs in both Google accounts: no quota, no batch (both fall to the Drive handler: "No file data received."),
      // one `email` per request, secret = its SECRET property, which the Worker has as GAS_SECRET.
      const realFetch = globalThis.fetch, sentBy = { a: [], b: [] }, calls = [];
      let capA = 100, capB = 100;
      env.MAIL_WEBHOOK_URL = 'https://mail.test/exec'; env.GAS_SECRET = 'gs';
      const codeGs = async (u, init) => {
        const k = String(u).startsWith('https://mail2.test') ? 'b' : 'a', b = JSON.parse(init.body); calls.push({ u: String(u), ...b });
        const reply = (o) => new Response(JSON.stringify(o), { status: 200 });
        if (!String(u).includes('key=gs')) return reply({ success: false, error: 'Unauthorized.' });
        if (b.action !== 'email') return reply({ success: false, error: 'Error: No file data received.' });
        if (sentBy[k].length >= (k === 'a' ? capA : capB)) return reply({ success: false, error: 'Exception: Service invoked too many times for one day: email.' });
        sentBy[k].push(b); return reply({ success: true });
      };
      globalThis.fetch = codeGs;
      sql.exec('create table if not exists Mail_Log (Account INTEGER NOT NULL, Sent_At INTEGER NOT NULL)'); sql.exec('delete from Mail_Log');
      const q0 = (await call('GET', '/api/class-reminder?courseId=TL1', { token: L1 })).j;
      ok('mail: Code.gs has no quota action, the portal estimates 100 left and uses GAS_SECRET', q0.mailReady === true && q0.quotaLeft === 100 && calls.every(c => c.u.includes('key=gs')), JSON.stringify([q0.quotaLeft, calls.length]));
      const go = await call('POST', '/api/class-reminder-email', { token: L1, body: { courseId: 'TL1' } });
      const msgs = sentBy.a;
      ok('class reminder email: one email per student, one request each, no BCC, no batch', go.s === 200 && go.j.sent === cr.emails && msgs.length === cr.emails && calls.filter(c => c.action === 'email').length === cr.emails && msgs.every(m => /@/.test(m.to) && !m.bcc) && new Set(msgs.map(m => m.to)).size === msgs.length && !calls.some(c => c.action === 'batch'), JSON.stringify([go.j, msgs.map(m => m.to)]));
      ok('class reminder email: fixed no-reply subject and notice, ignore line', msgs.every(m => m.subject === 'No reply: A requirement is not yet submitted' && /no-reply/i.test(m.body) && /do not reply/i.test(m.body) && m.body.includes('If you already did, ignore this message.')), msgs.map(m => m.subject + '|' + m.body).join('\n---\n'));
      ok('class reminder email: a student missing both gets both in one email, the group is named', msgs.some(m => m.body.includes('Report 1 (Group: Beta)') && m.body.includes('Narrative 1')) && msgs.some(m => m.body.includes('Narrative 1') && !m.body.includes('Report 1') && !m.body.includes('Group:')), msgs.map(m => m.to + ': ' + m.body.split('\n').filter(l => l.startsWith('- ')).join(' / ')).join('\n'));
      const q1 = (await call('GET', '/api/class-reminder?courseId=TL1', { token: L1 })).j;
      ok('mail: the estimate counts what was sent in the last 24 hours', q1.quotaLeft === 100 - cr.emails, JSON.stringify([q1.quotaLeft, cr.emails]));
      // two accounts: account 1 has 1 left, so 1 email goes through it and the rest through account 2 (its own address, the same secret)
      {
        sentBy.a.length = 0; sql.exec('delete from Mail_Log'); calls.length = 0;
        for (let i = 0; i < 99; i++) sql.exec(`insert into Mail_Log(Account, Sent_At) values (0, ${Date.now()})`);
        env.MAIL_WEBHOOK_URL_2 = 'https://mail2.test/exec';
        const two = await call('POST', '/api/class-reminder-email', { token: L1, body: { courseId: 'TL1' } });
        ok('class reminder email: account 1 first (1 left), the remainder through account 2', two.s === 200 && sentBy.a.length === 1 && sentBy.b.length === cr.emails - 1 && two.j.sentEmails.length === cr.emails && new Set([...sentBy.a, ...sentBy.b].map(m => m.to)).size === cr.emails && calls.filter(c => c.u.startsWith('https://mail2.test')).every(c => c.u.includes('key=gs')), JSON.stringify([two.j, sentBy.a.length, sentBy.b.length]));
        const again = await call('POST', '/api/class-reminder-email', { token: L1, body: { courseId: 'TL1', done: two.j.sentEmails } });
        ok('class reminder email: a second run with everything in done sends nothing', again.j.sent === 0 && again.j.left === 0, JSON.stringify([again.s, again.j]));
        // the estimate is wrong (account 1 is really out): the "too many times" error is counted, the rest of the run is reported, nothing is lost
        sentBy.a.length = 0; sentBy.b.length = 0; sql.exec('delete from Mail_Log'); capA = 0;
        const out = await call('POST', '/api/class-reminder-email', { token: L1, body: { courseId: 'TL1' } });
        ok('class reminder email: an account that is really out of quota stops, the others are reported as left', out.s === 502 && /too many times/i.test(out.j.error) && out.j.sent === 0 && out.j.left === cr.emails, JSON.stringify(out.j));
        const q2 = (await call('GET', '/api/class-reminder?courseId=TL1', { token: L1 })).j;
        ok('mail: after that account 1 shows 0 left, so the next run uses account 2', q2.quotaLeft === 100, JSON.stringify(q2.quotaLeft));
        const nxt = await call('POST', '/api/class-reminder-email', { token: L1, body: { courseId: 'TL1' } });
        ok('class reminder email: the next run goes through account 2 only', nxt.s === 200 && sentBy.b.length === cr.emails && sentBy.a.length === 0, JSON.stringify([nxt.j, sentBy.b.length]));
        capA = 100;
        delete env.MAIL_WEBHOOK_URL_2;
      }
      globalThis.fetch = realFetch; delete env.MAIL_WEBHOOK_URL; delete env.GAS_SECRET;
    }
    const cls = (await call('GET', '/api/class-submissions?courseId=TL1', { token: L1 })).j.submissions;
    ok('class submissions carry the requirement link', cls.find(x => x.Submission_ID === 'RQ1').Requirement_ID === rid && cls.find(x => x.Submission_ID === 'RQ2').Requirement_ID === null);
    // bell rows: a requirement due soon shows in the lecturer's bell and the group members' bell, each with its class
    const soon = new Date(Date.now() + 2 * 86400000).toLocaleString('sv-SE', { timeZone: 'Asia/Manila' }).slice(0, 16).replace(' ', 'T');
    const bq = await call('POST', '/api/requirement-save', { token: L1, body: { courseId: 'TL1', title: 'Poster', term: 'MidTerm', category: 'Report', deadline: soon, setId: 'reporting', notify: true } });
    sql.exec("update Courses set Target_Course='BSIT', Target_Year='3', Target_Section='A' where Course_ID='TL1'");
    const lb = (await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 })).j;
    const ln = (lb.notSubmitted || []).find(n => n.requirementId === bq.j.requirementId);
    ok('lecturer bell: requirement not submitted, with the class', !!ln && ln.code === 'TL1' && ln.courseTitle === 'Bell Class' && ln.section === 'BSIT 3-A' && ln.missing === 2 && ln.total === 2 && ln.who === 'group' && ln.overdue === false, JSON.stringify(lb.notSubmitted));
    ok('lecturer bell: a requirement past the 30 day window is left out', !(lb.notSubmitted || []).some(n => n.requirementId === rid));
    const sb = (await call('GET', '/api/student-today?studentId=S1', { token: await signToken(env, 'S1') })).j;
    const sr = (sb.alerts.requirements || []).find(r => r.requirementId === bq.j.requirementId);
    ok('student bell: group requirement not submitted, with class and group', !!sr && sr.code === 'TL1' && sr.courseTitle === 'Bell Class' && sr.section === 'BSIT 3-A' && sr.group === 'Alpha', JSON.stringify(sb.alerts.requirements));
    ok('student bell: no reminder for a requirement past the 14 day window', !(sb.alerts.requirements || []).some(r => r.requirementId === rid));
    const s3 = (await call('GET', '/api/student-today?studentId=S3R', { token: await signToken(env, 'S3R') })).j;
    ok('student bell: a student with no group gets no group requirement, but the individual one', !(s3.alerts.requirements || []).some(r => r.requirementId === bq.j.requirementId) && (s3.alerts.requirements || []).some(r => r.requirementId === ind.j.requirementId), JSON.stringify(s3.alerts.requirements));
    sql.exec(`insert into Submissions(Submission_ID,Course_ID,Student_ID,Term,Title,Type,File_URL,Timestamp,Requirement_ID) values('RQB','TL1','S2','MidTerm','Beta poster','file','https://f/beta','${today} 10:00:00','${bq.j.requirementId}');`);
    const sb2 = (await call('GET', '/api/student-today?studentId=S2', { token: await signToken(env, 'S2') })).j;
    const lb2 = (await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 })).j;
    ok('bells update once a group submits', !(sb2.alerts.requirements || []).some(r => r.requirementId === bq.j.requirementId) && (lb2.notSubmitted || []).find(n => n.requirementId === bq.j.requirementId).missing === 1);
    // the lecturer chooses which requirement reminds students; students can still tag an upload to any that applies to them
    const quiet = await call('POST', '/api/requirement-save', { token: L1, body: { courseId: 'TL1', title: 'Quiet', term: 'MidTerm', category: 'Report', deadline: soon, setId: 'reporting' } });
    const s1t = await signToken(env, 'S1');
    const sbq = (await call('GET', '/api/student-today?studentId=S1', { token: s1t })).j;
    ok('bell: a requirement without Notify does not remind students', !(sbq.alerts.requirements || []).some(r => r.requirementId === quiet.j.requirementId));
    ok('requirement list carries the Notify flag', (await call('GET', '/api/requirements?courseId=TL1', { token: L1 })).j.requirements.find(r => r.Requirement_ID === bq.j.requirementId).Notify === 1);
    const ch = await call('GET', '/api/student-requirements?courseId=TL1&studentId=S1', { token: s1t });
    const chIds = (ch.j.requirements || []).map(r => r.requirementId);
    ok('student choices: group requirements of own group, the quiet one too', ch.s === 200 && chIds.includes(bq.j.requirementId) && chIds.includes(quiet.j.requirementId) && chIds.includes(ind.j.requirementId) && ch.j.requirements.find(r => r.requirementId === bq.j.requirementId).group === 'Alpha', JSON.stringify(ch.j));
    const ch3 = (await call('GET', '/api/student-requirements?courseId=TL1&studentId=S3R', { token: await signToken(env, 'S3R') })).j.requirements.map(r => r.requirementId);
    ok('student choices: no group, no group requirements', ch3.includes(ind.j.requirementId) && !ch3.includes(bq.j.requirementId));
    ok('student choices: cannot read another student\'s', (await call('GET', '/api/student-requirements?courseId=TL1&studentId=S2', { token: s1t })).s === 403);
    {
      const realFetch = globalThis.fetch; globalThis.fetch = async () => new Response(JSON.stringify({ success: true, fileUrl: 'https://drive.test/rq' }), { status: 200 }); env.GAS_WEBHOOK_URL = 'https://gas.test/exec';
      sql.exec("update Users set account_status='Active' where User_ID in ('S1','S2','S3R')");
      const meta = (o) => ({ courseId: 'TL1', studentId: 'S1', term: 'MidTerm', title: 'Poster', description: 'My poster', type: 'file', filename: 'poster.pdf', mimeType: 'application/pdf', pathParts: ['General', 'Submitted'], base64: 'QUJD', ...o });
      const up = (tok, o) => call('POST', '/api/upload-submission', { token: tok, body: meta(o) });
      const good = await up(s1t, { requirementId: quiet.j.requirementId });
      ok('upload tagged to a requirement by the student', good.s === 201 && sql.prepare("select count(*) n from Submissions where Student_ID='S1' and Title='Poster' and Requirement_ID = ?").get(quiet.j.requirementId).n === 1, JSON.stringify(good.j));
      const sq = (await call('GET', `/api/requirement-status?courseId=TL1&requirementId=${quiet.j.requirementId}`, { token: L1 })).j;
      ok('tagged upload shows in the requirement status', sq.parties.find(p => p.name === 'Alpha').uploads.length === 1);
      ok('requirement of another class is refused', (await up(s1t, { requirementId: 'nope' })).s === 400);
      ok('no group, no group requirement', (await up(await signToken(env, 'S3R'), { studentId: 'S3R', requirementId: quiet.j.requirementId })).s === 400);
      ok('upload without a requirement still works', (await up(s1t, { title: 'Plain' })).s === 201);
      // A requirement that already has Record Scores: an upload the student tags with it starts linked to them.
      const rsq = await call('POST', '/api/requirement-record-scores', { token: L1, body: { courseId: 'TL1', requirementId: quiet.j.requirementId, boxes: { Report: { title: 'Poster score', maxScore: 20 }, Individual: { title: 'Poster individual', maxScore: 10 } } } });
      const tagged = await up(s1t, { requirementId: quiet.j.requirementId, title: 'Poster 2' });
      const trow = sql.prepare("select Assess_Report r, Assess_Individual i, Assess_Narrative n from Submissions where Student_ID='S1' and Title='Poster 2'").get();
      ok('an upload tagged to a requirement with Record Scores starts linked to them', rsq.s === 200 && tagged.s === 201 && trow.r === rsq.j.links.Report && trow.i === rsq.j.links.Individual && trow.r && trow.i && trow.r !== trow.i && trow.n == null, JSON.stringify([rsq.s, rsq.j, trow]));
      const plain2 = await up(s1t, { title: 'Plain 2' });
      ok('an upload without a requirement gets no links', plain2.s === 201 && sql.prepare("select Assess_Report r from Submissions where Title='Plain 2'").get().r == null);
      const es = (await call('GET', '/api/student-today?studentId=S1', { token: s1t })).j.earlier.submitted;
      ok('seen earlier: a submitted requirement is listed with its class', es.some(r => r.requirementId === quiet.j.requirementId && r.code === 'TL1' && r.group === 'Alpha') && !es.some(r => r.requirementId === bq.j.requirementId), JSON.stringify(es));
      const lateOf = async () => ((await call('GET', '/api/student-today?studentId=S1', { token: s1t })).j.earlier.submitted.find(r => r.requirementId === quiet.j.requirementId) || {}).late;
      const oldDl = sql.prepare('select Deadline d from Submission_Requirements where Requirement_ID = ?').get(quiet.j.requirementId).d;
      sql.prepare('update Submission_Requirements set Deadline = ? where Requirement_ID = ?').run('2099-01-01T08:00', quiet.j.requirementId);
      const onT = await lateOf();
      sql.prepare('update Submission_Requirements set Deadline = ? where Requirement_ID = ?').run('2020-01-01T08:00', quiet.j.requirementId);
      const lateT = await lateOf();
      sql.prepare('update Submission_Requirements set Deadline = ? where Requirement_ID = ?').run(null, quiet.j.requirementId);
      const noneT = await lateOf();
      sql.prepare('update Submission_Requirements set Deadline = ? where Requirement_ID = ?').run(oldDl, quiet.j.requirementId);
      ok('seen earlier: on time / late / no deadline', onT === false && lateT === true && noneT === null, JSON.stringify([onT, lateT, noneT]));
      globalThis.fetch = realFetch;
    }
    // a requirement whose deadline has passed: one group handed in late, the other not at all -> 1 missing, 1 late
    const gone = new Date(Date.now() - 3 * 86400000).toLocaleString('sv-SE', { timeZone: 'Asia/Manila' }).slice(0, 16).replace(' ', 'T');
    const lr = await call('POST', '/api/requirement-save', { token: L1, body: { courseId: 'TL1', title: 'Late one', term: 'MidTerm', category: 'Report', deadline: gone, setId: 'reporting' } });
    sql.exec(`insert into Submissions(Submission_ID,Course_ID,Student_ID,Term,Title,Type,File_URL,Timestamp,Requirement_ID) values('RQL','TL1','S1','MidTerm','Late poster','file','https://f/late',datetime('now'),'${lr.j.requirementId}');`);
    const lb3 = (await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 })).j;
    const ln3 = (lb3.notSubmitted || []).find(n => n.requirementId === lr.j.requirementId);
    ok('lecturer bell: overdue requirement shows missing and late counts', !!ln3 && ln3.missing === 1 && ln3.late === 1 && ln3.overdue === true && ln3.total === 2, JSON.stringify(ln3));
    ok('lecturer bell rows carry a late count', (lb3.notSubmitted || []).every(n => typeof n.late === 'number'));
    sql.exec(`insert into Submissions(Submission_ID,Course_ID,Student_ID,Term,Title,Type,File_URL,Timestamp,Requirement_ID) values('RQL2','TL1','S2','MidTerm','Late beta','file','https://f/late2',datetime('now'),'${lr.j.requirementId}');`);
    const ln4 = ((await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 })).j.notSubmitted || []).find(n => n.requirementId === lr.j.requirementId);
    ok('lecturer bell: all submitted but late still shows (missing 0, late 2)', !!ln4 && ln4.missing === 0 && ln4.late === 2, JSON.stringify(ln4));
    const del = await call('POST', '/api/requirement-delete', { token: L1, body: { courseId: 'TL1', requirementId: rid } });
    const cls2 = (await call('GET', '/api/class-submissions?courseId=TL1', { token: L1 })).j.submissions;
    ok('deleting a requirement unlinks its uploads', del.s === 200 && cls2.find(x => x.Submission_ID === 'RQ1').Requirement_ID === null);
  }

}
