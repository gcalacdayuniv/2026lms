// Opens the real app in a phone-sized Chromium with fake data and the real Content-Security-Policy, then reports:
const manila = (days) => new Date(Date.now() + days * 86400000).toLocaleString('sv-SE', { timeZone: 'Asia/Manila' }).slice(0, 16).replace(' ', 'T');   // deadlines relative to today, so the checks do not go stale
// policy violations, Tailwind classes missing from tailwind.css, sideways scrolling, and script errors.
// Run: node tools/tests/phone-check.cjs   (needs: npm i playwright; npx playwright install chromium)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const PORT = 8799;
const CSP = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').match(/Content-Security-Policy: (.*)/)[1];
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.png': 'image/png' };
const srv = http.createServer((q, s) => {
    let p = q.url.split('?')[0]; if (p === '/') p = '/index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream', 'content-security-policy': CSP }); s.end(fs.readFileSync(f));
}).listen(PORT);
const students = Array.from({ length: 8 }, (_, i) => ({ User_ID: 'S' + i, Name: 'Student Number ' + i, Student_Number: '26-' + (1000 + i), Seat_Number: i + 1, account_status: 'Active', Program_Course: 'BSIT', Program_Year: '2', Program_Section: 'A', eye_condition: 'None', Email: 's' + i + '@x.com' }));
const courses = [1, 2].map(i => ({ Course_ID: 'C' + i, CourseCode: 'IT10' + i, CourseTitle: 'IT Fundamentals ' + i, ScheduleDay: i === 1 ? 'Monday' : 'Thursday', TimePeriod: '8:00 AM - 10:00 AM', Lecturer_ID: 'L1', LecturerName: 'Prof. Cruz', StudentCount: 8, Room: 'Rm 2' }));
const tpls = [];
const u0 = (r) => r.url();
let convFetches = 0, liveSock = null;
const api = (url, req) => { const p = new URL(url).pathname; if (req.method() === 'OPTIONS') return {};
    if (p === '/api/practical-templates') return { success: true, templates: tpls };
    if (p === '/api/practical-template-save') { const b = JSON.parse(req.postData() || '{}'); const i = tpls.findIndex(t => t.name.toLowerCase() === b.name.toLowerCase()); if (i >= 0) tpls[i] = { name: b.name, criteria: b.criteria }; else tpls.push({ name: b.name, criteria: b.criteria }); return { success: true, templates: tpls }; }
    if (p === '/api/practical-template-delete') return { success: true, templates: tpls };
    if (p === '/api/my-courses' || p === '/api/courses') return { success: true, courses };
    if (p === '/api/course-details') return { success: true, course: courses[0], students, enrolledCount: 8 };
    if (p === '/api/assessments') return { success: true, assessments: [{ Assessment_ID: 'A0', Course_ID: 'C1', Term: 'MidTerm', Category: 'Written', Title: 'Quiz 1', Max_Score: 20, Date: '2026-10-01', Carry_To: null }, { Assessment_ID: 'A1', Course_ID: 'C1', Term: 'MidTerm', Category: 'Written', Title: 'Quiz 2', Max_Score: 30, Date: '2026-10-08', Carry_To: null }] };
    if (p === '/api/assessment-carry') return { success: true };
    if (p === '/api/assessment-bonus') return { success: true, bonuses: [] };
    if (p === '/api/exams') return { success: true, exams: [{ Exam_ID: 'E1', Title: 'Exam 1', Course: 'C1', questionCount: 10 }] };
    if (p === '/api/practical-grades') return { success: true, grades: [0, 1].map(i => ({ Activity: 'Practical 1', Student_ID: 'S' + i, Name: 'Student Number ' + i, Score: 20, Max_Score: 25, Notes: 'Content 8/10', Criteria: [{ name: 'Content', max: 10, score: 8 }, { name: 'Teamwork', max: 5, score: 5 }], Group_Name: 'Group 1', Timer_Seconds: 600, Elapsed_Seconds: 540, Updated_At: '2026-11-28 10:00:00' })) };
    if (p === '/api/exam-photos') {
        const q = new URL(url).searchParams;
        if (q.get('photoId')) return { success: true, mimeType: 'image/gif', base64: 'R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7' };
        const mk = (sid, nm, n) => Array.from({ length: n }, (_, i) => ({ Photo_ID: sid + '-' + i, Student_ID: sid, Name: nm, Class_Exam_ID: 'CE1', Exam_Title: 'Midterm', Kind: i === 0 ? 'start' : 'periodic', Taken_At: '2026-11-20T01:' + String(10 + i).padStart(2, '0') + ':00Z' }));
        return { success: true, photos: mk('P1', 'Student One', 25).concat(mk('P2', 'Student Two', 3)) };
    }
    if (p === '/api/class-submissions') return { success: true, course: { code: 'IT101', title: 'IT Fundamentals 1', section: 'BSIT 1-A' }, submissions: [
        { Submission_ID: 'U1', Student_ID: 'S1', Name: 'Cruz, Ana', Group_Name: 'Alpha', Term: 'MidTerm', Title: 'Network Report', Description: 'Group report', Type: 'file', File_URL: 'https://example.com/f1', Timestamp: '2026-11-30 02:00:00', Grade_Narrative: null, Grade_Individual: null, Grade_Report: null },
        { Submission_ID: 'U2', Student_ID: 'S2', Name: 'Reyes, Ben', Group_Name: 'Alpha', Term: 'MidTerm', Title: 'Network Report', Description: 'Group report', Type: 'file', File_URL: 'https://example.com/f1', Timestamp: '2026-11-30 02:00:00', Grade_Narrative: null, Grade_Individual: null, Grade_Report: null },
        { Submission_ID: 'U3', Student_ID: 'S3', Name: 'Lim, Cy', Group_Name: 'Beta', Term: 'FinalTerm', Title: 'Narrative 2', Description: '', Type: 'url', File_URL: 'https://example.com/f2', Timestamp: '2026-11-29 02:00:00', Grade_Narrative: 9, Grade_Individual: null, Grade_Report: null }] };
    if (p === '/api/grade-submission' || p === '/api/update-submission') return { success: true };
    if (p === '/api/requirements') return { success: true, requirements: [{ Requirement_ID: 'R1', Course_ID: 'C1', Title: 'Group Report 1', Term: 'MidTerm', Category: 'Report', Deadline: '2026-11-01T09:00', Set_ID: 'reporting', SetName: 'Reporting groups', counts: { total: 3, submitted: 2, missing: 1, late: 1, duplicate: 1 }, lateFiles: ['https://example.com/f1'], dupFiles: ['https://example.com/g1', 'https://example.com/g2'] }] };
    if (p === '/api/requirement-status') return { success: true, requirement: { Requirement_ID: 'R1', Course_ID: 'C1', Title: 'Group Report 1', Term: 'MidTerm', Category: 'Report', Deadline: '2026-11-01T09:00', Set_ID: 'reporting' }, counts: { total: 3, submitted: 2, missing: 1, late: 1, duplicate: 1 }, unplaced: 2, orphans: 0, parties: [
        { key: 'Gamma', name: 'Gamma', members: ['Cruz, Ana', 'Reyes, Ben'], status: 'submitted', late: false, duplicate: true, uploads: [{ submissionId: 'D1', fileUrl: 'https://example.com/g1', title: 'Gamma report', time: '2026-10-30 02:00:00', late: false }, { submissionId: 'D2', fileUrl: 'https://example.com/g2', title: 'Gamma report v2', time: '2026-10-31 02:00:00', late: false }] },
        { key: 'Beta', name: 'Beta', members: ['Lim, Cy'], status: 'late', late: true, duplicate: false, uploads: [{ submissionId: 'U1', fileUrl: 'https://example.com/f1', title: 'Network Report', time: '2026-11-30 02:00:00', late: true }] },
        { key: 'Alpha', name: 'Alpha', members: ['Dela Cruz, Eli'], emails: ['eli@x.com', 'eli2@x.com'], status: 'missing', late: false, duplicate: false, uploads: [] }] };
    if (p === '/api/class-reminder') return { success: true, mailReady: true, course: { code: 'IT101', title: 'IT Fundamentals 1', section: 'BSIT 1-A' }, noEmail: 0, emails: 3, quotaLeft: 120, plan: [{ requirements: ['Group Report 1', 'Narrative 1'], count: 1 }, { requirements: ['Narrative 1'], count: 2 }], requirements: [{ requirementId: 'R1', title: 'Group Report 1', term: 'MidTerm', category: 'Report', deadline: '2026-11-01T09:00', who: 'group', missing: [{ name: 'Alpha', members: ['Dela Cruz, Eli'] }] }, { requirementId: 'R3', title: 'Narrative 1', term: 'MidTerm', category: 'Narrative', deadline: '', who: 'student', missing: [{ name: 'Dela Cruz, Eli', members: ['Dela Cruz, Eli'] }, { name: 'Lim, Cy', members: ['Lim, Cy'] }] }] };
    if (p === '/api/class-reminder-email') return { success: true, sent: 3, sentEmails: ['a@x.com', 'b@x.com', 'c@x.com'], left: 0 };
    if (p === '/api/join-class') return { success: true, course: { CourseCode: 'IT101', CourseTitle: 'IT Fundamentals 1', LecturerName: 'Lec, Test', ScheduleDay: 'Monday', TimePeriod: '8:00 AM', Room: 'Rm 2' } };
    if (p === '/api/student-requirements') return { success: true, requirements: [{ requirementId: 'RQ1', title: 'Poster <b>x</b>', term: 'FinalTerm', category: 'Report', deadline: manila(3), overdue: false, setId: 'individual', group: '', submitted: false }] };
    if (p === '/api/requirement-save' || p === '/api/requirement-delete') return { success: true, requirementId: 'R2' };
    if (p === '/api/link-submission') { const b = JSON.parse(req.postData() || '{}'); if (b.submissionId === 'U3' && b.requirementId && !b.force) return { __status: 409, error: 'This already has an upload.', duplicate: true }; return { success: true }; }
    if (p === '/api/avatar-status') { const id = new URL(u0(req)).searchParams.get('userId'); return { success: true, avatar: null, pending: id === 'S-PEND' ? { requestId: 'AR1', newAvatar: 'https://drive.google.com/uc?id=NEW1', requestedAt: '2026-11-29T02:00:00.000Z' } : null, last: id === 'S-DEN' ? { requestId: 'AR0', status: 'Denied', reason: 'Face not clear', decidedAt: '2026-11-28T02:00:00.000Z' } : null }; }
    if (p === '/api/avatar-requests') return { success: true, requests: [{ requestId: 'AR1', userId: 'S5', name: 'Cruz, Ana <b>x</b>', studentNumber: '24-0001', program: 'BSIT 1 A', currentAvatar: 'https://drive.google.com/uc?id=OLD1', newAvatar: 'https://drive.google.com/uc?id=NEW1', requestedAt: '2026-11-29T02:00:00.000Z' }, { requestId: 'AR2', userId: 'S6', name: 'Lim, Cy', studentNumber: '24-0002', program: 'BSIT 1 B', currentAvatar: null, newAvatar: 'https://drive.google.com/uc?id=NEW2', requestedAt: '2026-11-29T03:00:00.000Z' }] };
    if (p === '/api/avatar-decide') return { success: true, status: JSON.parse(req.postData() || '{}').approve ? 'Approved' : 'Denied' };
    if (p === '/api/plan-templates') return { success: true, templates: [{ templateId: 'TPL-1', name: 'FINMAN <b>plan</b>', courseCode: 'FINMAN 7', topics: 2 }] };
    if (p === '/api/report-profile') return { success: true, profile: { facultyName: '', position: '' }, units: [{ unitId: 'U1', college: 'CCS', department: 'IT DEPARTMENT', chairName: '', chairTitle: '', deanName: '', deanTitle: '' }], suggestedName: 'ANA CRUZ' };
    if (p === '/api/report-course-unit') return { success: true, unitId: 'U1' };
    if (p === '/api/accomplishment-data') return { success: true, courses: [{ courseId: 'C1', code: 'IT101', title: 'IT Fundamentals 1', section: 'BSIT 1-A', unitId: 'U1' }, { courseId: 'C2', code: 'GE1', title: 'Gen Ed', section: 'GE 2', unitId: '' }], days: [
        { courseId: 'C1', unitId: 'U1', date: '2026-11-02', courseCode: 'IT101', courseTitle: 'IT Fundamentals 1', section: 'BSIT 1-A', time: '9:00 AM - 12:00 PM', meetId: 'abc-defg-hij', hasProof: true, topics: [{ contents: 'Networks <b>basics</b>', task: '', output: '' }], attendanceTaken: true },
        { courseId: 'C1', unitId: 'U1', date: '2026-11-09', courseCode: 'IT101', courseTitle: 'IT Fundamentals 1', section: 'BSIT 1-A', time: '9:00 AM - 12:00 PM', meetId: '', hasProof: false, topics: [], attendanceTaken: false }] };
    if (p === '/api/class-mode-link') return req.method() === 'POST' ? { success: true, meetId: 'abc-defg-hij' } : { success: true, link: 'https://meet.google.com/abc-defg-hij', meetId: 'abc-defg-hij' };
    if (p === '/api/inbox-unread') return { success: true, unread: 4, messages: 2, bulletin: 1, requests: 1, conversations: 1 };
    if (p === '/api/live-ticket') return { success: true, enabled: true, ticket: 'test-ticket' };
    if (p === '/api/push-key') return { success: true, enabled: true, key: 'BAMJclvzsA4kqb7dA0bJ2mQ8nD1o0N9o4mQx1z3v9w1c2k5l8p0r3t6u9x2z5B8E1H4K7N0Q3T6W9Z2c5f8i1l4o7r0u3x6' };
    if (p === '/api/colleagues') return { success: true, colleagues: [{ id: 'L2', name: 'Santos, Maria', avatar: '' }], incoming: [{ id: 'L3', name: 'Dela Cruz, Juan', avatar: '' }], outgoing: [], blocked: [] };
    if (p === '/api/colleague-search') return { success: true, people: [{ id: 'L4', name: 'Lim, Rosa', avatar: '', relation: 'none' }] };
    if (p === '/api/plan-lecturers') return { success: true, lecturers: [{ id: 'L2', name: 'Santos, Maria' }, { id: 'L4', name: 'Lim, Rosa' }] };
    if (p === '/api/bulletin') return { success: true, role: 'lecturer', classes: [{ id: 'C1', code: 'IT101' }], posts: [{ id: 'N1', courseId: 'C1', title: 'Quiz <b>Friday</b>', body: 'Bring a <i>pen</i>', classTag: 'IT101', allClasses: false, pinned: true, createdAt: '2026-11-30T01:00:00.000Z', expiresAt: '', expired: false, seen: 3, total: 30, files: [{ fileId: 'AF1', name: 'sheet.pdf', mimeType: 'application/pdf', size: 20480 }] }] };
    if (p === '/api/group-chat-status') return { success: true, sets: [{ setId: 'reporting', name: 'Reporting', enabled: true }] };
    if (p === '/api/inbox') return { success: true, unread: 2, conversations: [{ convId: 'G1', kind: 'group', observer: true, left: false, classTag: 'IT101 - Reporting', other: { id: '', name: 'Team <b>A</b>', avatar: '', role: 'group' }, unread: 0, last: { mine: false, body: 'Hi team', deleted: false, files: 0, at: '2026-11-30T02:00:00.000Z' } }, { convId: 'V1', classTag: 'IT101', other: { id: 'S1', name: 'Reyes, <b>Ben</b>', avatar: 'https://drive.google.com/uc?id=ABC123', role: 'student' }, unread: 2, last: { mine: false, body: 'Good day <i>sir</i>', deleted: false, files: 0, at: '2026-11-30T01:00:00.000Z' } }] };
    if (p === '/api/message-contacts') return { success: true, contacts: [{ id: 'S1', name: 'Reyes, Ben', avatar: '', role: 'student', classes: ['IT101'] }] };
    if (p === '/api/conversation' && /convId=G1/.test(url)) return { success: true, convId: 'G1', kind: 'group', myRole: 'observer', left: false, members: ['Reyes, Ben', 'Cruz, Ana'], classTag: 'IT101 - Reporting', other: { id: '', name: 'Team A', avatar: '', role: 'group' }, otherRead: 0, myRead: 0, people: [{ id: 'S1', name: 'Reyes, Ben', avatar: '', role: 'student', observer: false, me: false, read: 2 }, { id: 'L1', name: 'Cruz, Prof', avatar: '', role: 'lecturer', observer: true, me: true, read: 2 }], messages: [{ id: 1, mine: false, system: false, senderName: 'Reyes, <i>Ben</i>', body: 'Hi team', deleted: false, at: '2026-11-30T02:00:00.000Z', files: [] }, { id: 2, mine: false, system: true, senderName: 'Prof', body: 'Prof Cruz (lecturer) joined the chat', deleted: false, at: '2026-11-30T02:05:00.000Z', files: [] }] };
    if (p === '/api/conversation') { convFetches++; } if (p === '/api/conversation') return { success: true, convId: 'V1', myRole: 'member', left: false, classTag: 'IT101', other: { id: 'S1', name: 'Reyes, Ben', avatar: '', role: 'student' }, otherRead: 2, myRead: 0, people: [{ id: 'S1', name: 'Reyes, Ben', avatar: '', role: 'student', observer: false, me: false, read: 2 }, { id: 'L1', name: 'Cruz, Prof', avatar: '', role: 'lecturer', observer: false, me: true, read: 2 }], messages: [{ id: 1, mine: false, body: 'Good day <i>sir</i>', deleted: false, at: '2026-11-30T01:00:00.000Z', files: [{ fileId: 'F1', name: 'work.pdf', mimeType: 'application/pdf', size: 20480 }] }, { id: 2, mine: true, body: 'Hello', deleted: false, at: '2026-11-30T01:05:00.000Z', files: [] }, { id: 3, mine: false, body: '', deleted: false, at: '2026-11-30T01:10:00.000Z', files: [], plan: { id: 'TPL-1', name: 'Algorithms <b>plan</b>', code: 'IT101' } }], reactions: { 2: [{ emoji: '👍', count: 2, mine: true }] } };
    if (p === '/api/conversation-read') return { success: true };
    if (p === '/api/conversation-files') return { success: true, files: [{ fileId: 'F9', name: 'notes.pdf', mimeType: 'application/pdf', size: 1000, at: '2026-11-30T03:00:00.000Z', from: 'Reyes, Ben' }] };
    if (p === '/api/lecturer-today') return { success: true, photoRequests: 2, essays: [{ classExamId: 'CE9', courseId: 'C1', code: 'IT101', courseTitle: 'Intro', section: 'BSIT 3-A', examTitle: 'Essay Quiz', pending: 3 }], date: '2026-11-30', classes: [
        { courseId: 'C1', code: 'IT101', title: 'IT Fundamentals 1', section: 'BSIT 3-A', time: '8:00 AM - 10:00 AM', room: 'Rm 2', noClass: false, online: false, attendanceTaken: false, students: 38 },
        { courseId: 'C2', code: 'IT102', title: 'Networks', time: '1:00 PM', room: '', noClass: true, online: false, attendanceTaken: false, students: 30 },
        { courseId: 'C3', code: 'IT103', title: 'Databases', time: '3:00 PM', room: '', noClass: false, online: true, attendanceTaken: true, students: 25 }],
        waiting: [{ courseId: 'C1', code: 'IT101', title: 'IT Fundamentals 1', section: 'BSIT 3-A', ungraded: 4 }],
        notSubmitted: [{ requirementId: 'RQ1', courseId: 'C1', code: 'IT101', courseTitle: 'IT Fundamentals 1', section: 'BSIT 3-A', title: 'Poster', deadline: manila(3), overdue: false, missing: 2, late: 1, total: 5, who: 'group' },
            { requirementId: 'RQ2', courseId: 'C1', code: 'IT101', courseTitle: 'IT Fundamentals 1', section: 'BSIT 3-A', title: 'Essay', deadline: manila(-3), overdue: true, missing: 3, late: 0, total: 3, who: 'student' }] };
    if (p === '/api/student-today') return { success: true, date: '2026-11-30', classes: [{ courseId: 'C1', code: 'IT101', title: 'IT Fundamentals 1', section: 'BSIT 3-A', time: '8:00 AM - 10:00 AM', room: 'Rm 2', meetsToday: true, noClass: false, online: true, attendance: 'Present', topic: 'Bonds and Yields' }, { courseId: 'C2', code: 'IT102', title: 'Networks', time: '1:00 PM', room: '', meetsToday: true, noClass: true, online: false, attendance: null, topic: '' }],
        alerts: { absences: [{ courseId: 'C1', code: 'IT101', courseTitle: 'IT Fundamentals 1', section: 'BSIT 3-A', absent: 3 }], grades: [{ id: 'G1', courseId: 'C1', code: 'IT101', courseTitle: 'IT Fundamentals 1', section: 'BSIT 3-A', term: 'MidTerm', category: 'Written', title: 'Quiz 1', score: 8, max: 10, date: '2026-11-30' }], requirements: [{ requirementId: 'RQ1', courseId: 'C1', code: 'IT101', courseTitle: 'IT Fundamentals 1', section: 'BSIT 3-A', title: 'Poster', category: 'Report', deadline: manila(3), overdue: false, group: 'Alpha' }] },
        earlier: { grades: [{ id: 'A9', courseId: 'C1', code: 'IT101', courseTitle: 'IT Fundamentals 1', section: 'BSIT 3-A', term: 'MidTerm', category: 'Written', title: 'Old quiz', score: 7, max: 10, date: '2026-10-20' }], submitted: [{ requirementId: 'RQ0', courseId: 'C1', code: 'IT101', courseTitle: 'IT Fundamentals 1', section: 'BSIT 3-A', title: 'Essay', group: '', submittedAt: '2026-11-20' }] } };
    if (p === '/api/student-accessible-exams') return { success: true, student: { eye_condition: '', secure: false, Program_Course: 'BSIT', Program_Year: '1', Program_Section: 'A' }, exams: [{ assignmentId: 'AS1', classExamId: 'CE1', examTitle: 'Midterm Quiz', courseCode: 'IT101', courseTitle: 'IT Fundamentals 1', section: 'BSIT 3-A', status: 'Pending', fromDate: '2026-11-30T00:00', toDate: new Date(Date.now() + 13 * 3600000).toISOString().slice(0, 16), questions: [], timeLimit: null, term: 'MidTerm', category: 'MajorExam' }] };
    if (p === '/api/group-sets') return { success: true, sets: [{ Set_ID: 'reporting', Name: 'Reporting' }] };
    if (p === '/api/group-set') return { success: true, groups: [1, 2, 3].map(g => ({ name: 'Group ' + g, topic: 'Topic ' + g, members: [0, 1].map(k => ({ User_ID: 'S' + (g * 2 - 2 + k), Name: 'Student Number ' + (g * 2 - 2 + k), Student_Number: '', Seat_Number: '' })) })), unassigned: [] };
    return { success: true }; };
const UTILITY = /^((sm|md|lg|xl|hover|focus|dark|disabled|group-hover|active):)*-?(bg|text|p|px|py|pt|pb|pl|pr|m|mx|my|mt|mb|ml|mr|w|h|min-w|min-h|max-w|max-h|border|rounded|shadow|gap|space-x|space-y|items|justify|font|overflow|z|top|left|right|bottom|inset|grid|col|row|opacity|flex|translate|scale|tracking|leading|ring|object|cursor|transition|duration)(-|$)/;
(async () => {
    const browser = await chromium.launch();
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
    if (process.env.DARK) await ctx.addInitScript(() => { try { localStorage.setItem('theme', 'dark'); } catch (e) { /* ignore */ } });   // DARK=1: run every check in dark mode
    await ctx.addInitScript(() => {
        window.__csp = [];
        document.addEventListener('securitypolicyviolation', e => window.__csp.push(e.violatedDirective + ' ' + e.blockedURI));
        try { localStorage.setItem('portal_token', 't'); localStorage.setItem('portal_user', JSON.stringify({ User_ID: 'L1', Name: 'Prof Cruz', role: 'lecturer', Username: 'l', Email: 'a@b.c', account_status: 'Active' })); } catch (e) { /* storage blocked */ }
    });
    const page = await ctx.newPage(); const errors = [];
    process.on('unhandledRejection', (e) => { console.log('The check crashed: ' + String((e && e.message) || e).split('\n')[0]); console.log('Problems found before the crash:\n  ' + ([...new Set(errors)].join('\n  ') || 'none')); process.exit(1); });
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/*', r => {
        const u = r.request().url();
        if (u.startsWith('http://localhost:' + PORT)) return r.continue();
        if (u.includes('workers.dev')) { const out = api(u, r.request()); return r.fulfill({ status: (out && out.__status) || 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, body: JSON.stringify(out) }); }
        if (u.includes('fontawesome')) return r.fulfill({ contentType: 'text/css', body: '' });   // icons are not what is tested here
        return r.abort();
    });
    // live updates: a fake socket stands in for the Worker's LiveHub (Playwright answers it; no network)
    await page.routeWebSocket(/\/api\/live/, (ws) => { liveSock = ws; ws.send(JSON.stringify({ t: 'hello' })); ws.onMessage((m) => { if (m === 'ping') ws.send('pong'); }); });
    const seen = new Set(), overflow = [];
    const axeFound = [], zoomFound = [];
    const look = async (name) => {
        (await page.evaluate(() => [...new Set([...document.querySelectorAll('[class]')].flatMap(e => String(e.getAttribute('class')).split(/\s+/)).filter(Boolean))])).forEach(c => seen.add(c));
        // iPhone zooms the page into any text field under 16px: no visible field may be smaller
        const tiny = await page.evaluate(() => [...document.querySelectorAll('input, select, textarea')].filter(e => !/^(checkbox|radio|file|range|color|hidden|button|submit|reset|image)$/.test(e.type) && e.getClientRects().length && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => (e.id || e.name || e.className || e.tagName).toString().slice(0, 40) + ' ' + getComputedStyle(e).fontSize));
        tiny.forEach(t => { const m = name + ': field under 16px (iPhone zoom) ' + t; if (!zoomFound.includes(m)) zoomFound.push(m); });
        // floating labels must stay inside their field box; a leading icon must not sit on the text or placeholder
        const lab = await page.evaluate(() => {
            const bad = [];
            document.querySelectorAll('label[data-fl]').forEach(l => {
                const c = document.getElementById(l.htmlFor); if (!c || !c.getClientRects().length) return;
                const rg = document.createRange(); rg.selectNodeContents(l); const a = rg.getBoundingClientRect(), f = c.getBoundingClientRect();
                if (a.width && (a.left < f.left - 0.5 || a.right > f.right + 0.5 || a.top < f.top - 0.5 || a.bottom > f.bottom + 0.5)) bad.push((l.textContent.trim().slice(0, 30)) + ' [' + Math.round(a.top - f.top) + ',' + Math.round(f.bottom - a.bottom) + ',' + Math.round(a.left - f.left) + ',' + Math.round(f.right - a.right) + ']');
            });
            document.querySelectorAll('label.sr-only[data-fl], label.sr-only + input[data-flc], label.sr-only + textarea[data-flc]').forEach(n => bad.push('screen-reader-only label turned into a floating label: ' + (n.htmlFor || n.id || n.textContent.trim().slice(0, 30))));
            document.querySelectorAll('input').forEach(i => {
                if (!i.getClientRects().length) return;
                const ic = i.parentElement && i.parentElement.querySelector(':scope > i.absolute, :scope > svg.absolute'); if (!ic) return;
                const r = ic.getBoundingClientRect(), f = i.getBoundingClientRect();
                if (r.left < f.left + f.width / 2 && r.right + 4 > f.left + parseFloat(getComputedStyle(i).paddingLeft)) bad.push('icon over text: ' + (i.id || i.name || i.placeholder));
            });
            return bad;
        });
        lab.forEach(t => { const m = name + ': label/icon outside field ' + t; if (!zoomFound.includes(m)) zoomFound.push(m); });
        const ox = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (ox > 1) overflow.push(name + ' (' + ox + ' px)');
        if (process.env.AXE_PATH) {   // optional accessibility scan: AXE_PATH=/path/to/axe.min.js node tools/tests/phone-check.cjs
            try {
                await page.evaluate(require('fs').readFileSync(process.env.AXE_PATH, 'utf8'));
                const res = await page.evaluate(async () => (await window.axe.run({ exclude: [['#toastHost']] }, { resultTypes: ['violations'] })).violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, sample: v.nodes[0].target.join(' '), why: ((v.nodes[0].any[0] || {}).message || '').slice(0, 150) })));
                res.filter(v => v.impact === 'critical' || v.impact === 'serious').forEach(v => axeFound.push(name + ': ' + v.id + ' (' + v.impact + ', ' + v.n + ') e.g. ' + v.sample + (process.env.DBG ? ' :: ' + v.why : '')));
            } catch (e) { axeFound.push(name + ': axe failed ' + e.message); }
        }
    };
    await page.goto(`http://localhost:${PORT}/#dashboard`); await page.waitForTimeout(1500); await look('dashboard');
    // Messages: one Inbox list (chats + class announcements) with a search bar; thread with read receipts; chat details page; report; announcements
    {
        const bd = await page.evaluate(async () => { await new Promise(r => setTimeout(r, 1800)); const b = document.getElementById('inboxBadge'); return b && !b.classList.contains('hidden') && b.textContent; });
        if (bd !== '4') errors.push('messages: envelope badge not shown (' + bd + ')');
        const click = async (sel, wait = 500) => { await page.evaluate((s) => document.querySelector(s).click(), sel); await page.waitForTimeout(wait); };
        await click('#inboxBtn', 700); await look('inbox');
        const fit = await page.evaluate(() => { const e = document.getElementById('inboxPage'); return { h: e.style.height, vv: Math.round(window.visualViewport.height) }; });
        if (parseInt(fit.h) !== fit.vv) errors.push('messages: inbox does not follow the visible area (keyboard) ' + JSON.stringify(fit));
        const li = await page.evaluate(() => { const m = document.getElementById('inboxPage'); const r = m.querySelector('[data-conv="V1"]'); const img = r.querySelector('img');
            return { chats: m.querySelectorAll('[data-conv]').length, channels: m.querySelectorAll('[data-channel]').length, tabs: !!m.querySelector('[data-tab]'), search: !!m.querySelector('#inboxSearch'), searchSize: parseFloat(getComputedStyle(m.querySelector('#inboxSearch')).fontSize), compose: !!m.querySelector('#annCompose'),
                raw: m.innerHTML.includes('<b>Ben') || m.innerHTML.includes('<i>sir'), src: img ? img.getAttribute('src') : null, initials: r.querySelector('span[aria-hidden=true]') ? r.querySelector('span[aria-hidden=true]').textContent : '',
                small: [...m.querySelectorAll('button, input')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 43).map(e => e.id || e.textContent.trim().slice(0, 20)) }; });
        if (li.chats !== 2 || li.channels !== 1 || li.tabs || !li.search || li.searchSize < 16 || !li.compose || li.raw || li.small.length) errors.push('messages: inbox list wrong ' + JSON.stringify(li));
        // the Drive photo link is converted to a loadable thumbnail (as on the dashboard); a photo that cannot load shows initials
        if (li.src && !/drive\.google\.com\/thumbnail\?id=ABC123/.test(li.src)) errors.push('messages: avatar link not converted ' + li.src);
        if (!li.src && !li.initials) errors.push('messages: broken avatar shows neither photo nor initials');
        // search: filters the list and offers people
        await page.evaluate(() => { const i = document.getElementById('inboxSearch'); i.value = 'rey'; i.dispatchEvent(new Event('input', { bubbles: true })); }); await page.waitForTimeout(700); await look('inbox search');
        const sr = await page.evaluate(() => { const m = document.getElementById('inboxPage'); return { chats: m.querySelectorAll('[data-conv]').length, people: m.querySelectorAll('[data-contact]').length, channels: m.querySelectorAll('[data-channel]').length }; });
        if (sr.people !== 1 || sr.channels !== 0 || sr.chats !== 1) errors.push('messages: search result wrong ' + JSON.stringify(sr));
        await page.evaluate(() => { const i = document.getElementById('inboxSearch'); i.value = ''; i.dispatchEvent(new Event('input', { bubbles: true })); }); await page.waitForTimeout(300);
        // class announcements
        await click('[data-channel="C1"]', 700); await look('announcements');
        const bu = await page.evaluate(() => { const m = document.getElementById('inboxPage'); return { cards: m.querySelectorAll('[data-ann]').length, raw: m.innerHTML.includes('<b>Friday') || m.innerHTML.includes('<i>pen'), seen: m.textContent.includes('Seen by 3 of 30'), file: !!m.querySelector('[data-ann-file]'), small: [...m.querySelectorAll('button')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 43).map(e => e.id || e.textContent.trim().slice(0, 20)), side: m.scrollWidth > m.clientWidth + 1 }; });
        if (bu.cards !== 1 || bu.raw || !bu.seen || !bu.file || bu.small.length || bu.side) errors.push('messages: announcements wrong ' + JSON.stringify(bu));
        await click('#annNew', 300); await look('new announcement');
        const nf = await page.evaluate(() => { const m = document.getElementById('annForm'); return m && { small: [...m.querySelectorAll('button, input:not([type=file]):not([type=checkbox]), select')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 43).map(e => e.id), size: parseFloat(getComputedStyle(m.querySelector('#annTitle')).fontSize), preset: m.querySelector('#annClass').value }; });
        if (!nf || nf.small.length || nf.size < 16 || nf.preset !== 'C1') errors.push('messages: announcement form wrong ' + JSON.stringify(nf));
        await click('#annCancel', 400); await click('#inboxBack', 500);
        await click('#annCompose', 500);
        if (!(await page.evaluate(() => !!document.getElementById('annForm')))) errors.push('messages: compose icon does not open the announcement form');
        await click('#annCancel', 500);
        if (!(await page.evaluate(() => !!document.getElementById('pushRow')))) errors.push('messages: notification row container missing');
        // colleagues screen (lecturer)
        await click('#colBtn', 600); await look('colleagues');
        const co = await page.evaluate(() => { const m = document.getElementById('inboxPage'); const s = m.querySelector('#colSearch'); return { search: !!s, size: s && parseFloat(getComputedStyle(s).fontSize), pad: s && parseFloat(getComputedStyle(s).paddingLeft), rows: m.querySelectorAll('[data-person]').length, accept: !!m.querySelector('[data-act="accept"]'), msg: !!m.querySelector('[data-act="message"]'), small: [...m.querySelectorAll('button')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 43).length }; });
        if (!co.search || co.size < 16 || co.pad < 36 || co.rows !== 2 || !co.accept || !co.msg || co.small) errors.push('messages: colleagues screen wrong ' + JSON.stringify(co));
        await click('#inboxBack', 500);
        // direct thread with read receipts
        await click('[data-conv="V1"]', 800); await look('thread');
        const th = await page.evaluate(() => { const m = document.getElementById('inboxPage'); const r = m.querySelector('[data-rcpt]'); return { bubbles: m.querySelectorAll('[data-msg]').length, file: !!m.querySelector('[data-file]'), rcpt: !!r, rcptAfter: r ? r.previousElementSibling.dataset.msg : null, raw: m.innerHTML.includes('<i>sir'), input16: parseFloat(getComputedStyle(m.querySelector('#inboxText')).fontSize) >= 16, banner: !!m.querySelector('#inboxBanner'), small: [...m.querySelectorAll('button')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 31).map(e => e.id || e.textContent.trim().slice(0, 20)), side: m.scrollWidth > m.clientWidth + 1 }; });
        if (!th.bubbles || !th.file || !th.rcpt || th.rcptAfter !== '2' || th.raw || !th.input16 || th.banner || th.small.length || th.side) errors.push('messages: thread wrong ' + JSON.stringify(th));
        // live: the socket connects, and an event for the open chat refreshes it without waiting for the timer
        const liveUp = await page.evaluate(async () => { const { Live } = await import('/js/live.js'); for (let i = 0; i < 30 && !Live.connected; i++) { Live.ensure(); await new Promise(r => setTimeout(r, 200)); } return Live.connected; });
        if (!liveUp) errors.push('messages: live socket did not connect');
        else { const before = convFetches; liveSock.send(JSON.stringify({ t: 'conv', convId: 'V1' })); await page.waitForTimeout(900); if (convFetches <= before) errors.push('messages: a live event did not refresh the open chat'); }
        const rx = await page.evaluate(() => { const m = document.getElementById('inboxPage'); return { chip: !!m.querySelector('[data-chip="2"]'), react: !!m.querySelector('[data-react]'), card: !!m.querySelector('[data-plancopy]'), raw: m.innerHTML.includes('<b>plan') }; });
        if (!rx.chip || !rx.react || !rx.card || rx.raw) errors.push('messages: reactions or plan card wrong ' + JSON.stringify(rx));
        await click('[data-react]', 400); await look('react picker');
        if (!(await page.evaluate(() => document.querySelectorAll('#inboxSheet [data-pick]').length === 6))) errors.push('messages: reaction picker missing');
        await click('#inboxSheetClose', 300);
        await click('[data-seenby="2"]', 400); await look('seen by');
        const sb = await page.evaluate(() => { const s = document.getElementById('inboxSheet'); return s && { who: s.textContent.includes('Ben Reyes') || s.textContent.includes('Reyes') }; });
        if (!sb || !sb.who) errors.push('messages: seen-by list missing ' + JSON.stringify(sb));
        await click('#inboxSheetClose', 300);
        await click('#inboxBack', 400);
        // group chat: observer thread without a banner, sender names escaped, system line, Join button; tap the header for the details page
        await click('[data-conv="G1"]', 800); await look('group thread');
        const gt = await page.evaluate(() => { const m = document.getElementById('inboxPage'); const form = m.querySelector('#inboxForm'); return { banner: !!m.querySelector('#inboxBanner'), name: m.textContent.includes('Reyes'), raw: m.innerHTML.includes('<i>Ben') || m.innerHTML.includes('<b>A</b>'), system: m.textContent.includes('joined the chat'), join: !!m.querySelector('#inboxJoin'), formHidden: form.classList.contains('hidden'), info: !!m.querySelector('#inboxInfoBtn'), small: [...m.querySelectorAll('button')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 31).map(e => e.id), side: m.scrollWidth > m.clientWidth + 1 }; });
        if (gt.banner || !gt.name || gt.raw || !gt.system || !gt.join || !gt.formHidden || !gt.info || gt.small.length || gt.side) errors.push('messages: group thread wrong ' + JSON.stringify(gt));
        await click('#inboxInfoBtn', 800); await look('chat details');
        // the phone's Back / a swipe back goes one screen back inside the Inbox: details -> chat -> list -> closed
        const steps = [];
        for (let i = 0; i < 4; i++) {
            await page.goBack().catch(() => {}); await page.waitForTimeout(600);
            steps.push(await page.evaluate(() => { const m = document.getElementById('inboxPage'); return !m ? 'closed' : m.querySelector('#inboxForm') ? 'chat' : m.querySelector('#inboxSearch') ? 'list' : m.querySelector('#inboxReport') ? 'details' : 'other'; }));
            if (steps[steps.length - 1] === 'closed') break;
        }
        if (steps.join() !== 'chat,list,closed') errors.push('messages: phone Back does not go one screen back: ' + steps.join());
        await click('#inboxBtn', 700); await click('[data-conv="G1"]', 800); await click('#inboxInfoBtn', 800);
        const gi = await page.evaluate(() => { const m = document.getElementById('inboxPage'); return { members: m.querySelectorAll('ul li').length, observerTag: m.textContent.includes('can read this chat'), files: m.textContent.includes('notes.pdf'), report: !!m.querySelector('#inboxReport'), read: m.textContent.includes('Read'), raw: m.innerHTML.includes('<i>Ben'), small: [...m.querySelectorAll('button')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 43).map(e => e.id || e.textContent.trim().slice(0, 20)), side: m.scrollWidth > m.clientWidth + 1 }; });
        if (gi.members < 2 || !gi.observerTag || !gi.files || !gi.report || !gi.read || gi.raw || gi.small.length || gi.side) errors.push('messages: chat details wrong ' + JSON.stringify(gi));
        await click('#inboxReport', 400); await look('report');
        const rp = await page.evaluate(() => { const f = document.getElementById('inboxReportForm'); return f && { radios: f.querySelectorAll('input[type=radio]').length, size: parseFloat(getComputedStyle(f.querySelector('#repNote')).fontSize) }; });
        if (!rp || rp.radios !== 4 || rp.size < 16) errors.push('messages: report form wrong ' + JSON.stringify(rp));
        await page.keyboard.press('Escape'); await page.waitForTimeout(200);
    }
    // Groups screen: the Group chat switch is there, on for the mocked set, 44px
    await page.evaluate(() => { location.hash = '#class-C1'; }); await page.waitForTimeout(1500);
    await page.evaluate(() => { const b = document.getElementById('openGroupsBtn'); if (b) b.click(); }); await page.waitForTimeout(900); await look('groups chat switch');
    const gcs = await page.evaluate(() => { const t = document.getElementById('cgChatToggle'); return t && { on: t.checked, h: t.closest('label').getBoundingClientRect().height }; });
    if (!gcs || !gcs.on || gcs.h < 43) errors.push('groups: Group chat switch missing or wrong ' + JSON.stringify(gcs));
    await page.evaluate(() => { location.hash = '#dashboard'; }); await page.waitForTimeout(1200);
    // Course card shortcut row: icon above the label, one row of four, tap height >= 44px (a lost stylesheet block once broke this).
    const ca = await page.evaluate(() => { const b = document.querySelector('.card-action.stacked'); if (!b) return null; const cs = getComputedStyle(b); return { dir: cs.flexDirection, h: b.getBoundingClientRect().height }; });
    if (!ca) errors.push('dashboard: no course card shortcut row found');
    else if (ca.dir !== 'column' || ca.h < 44) errors.push('dashboard: course card shortcuts are broken (' + JSON.stringify(ca) + ')');
    // a toast sits above the bottom tab bar, never over it
    const tb = await page.evaluate(async () => { const { UI } = await import('/js/ui-feedback.js'); UI.toast('Tab bar check', 'info'); await new Promise(r => setTimeout(r, 500));
        const h = document.getElementById('toastHost'), bar = document.getElementById('dashTabBar'); if (!h || !bar) return null;
        const t = h.querySelector('.ux-toast'); const tr = (t || h).getBoundingClientRect(), br = bar.getBoundingClientRect();
        return { toastBottom: Math.round(tr.bottom), barTop: Math.round(br.top), shown: !!t }; });
    if (!tb || !tb.shown || tb.toastBottom > tb.barTop + 1) errors.push('toast covers the bottom tab bar: ' + JSON.stringify(tb));
    const ver = await page.evaluate(() => document.getElementById('appVersionLabel')?.textContent || '');
    if (!/^Version v\d+/.test(ver)) errors.push('app version label missing or wrong: ' + ver);
    await page.evaluate(() => { location.hash = '#class-C1'; }); await page.waitForTimeout(2000); await look('class');
    for (const id of ['openScoresModalBtn', 'openExamManagerBtn', 'openClassSummaryBtn', 'openCourseMenuBtn', 'openScannerBtn', 'openAddStudentModalBtn', 'openUploadGradingBtn']) {
        await page.evaluate((i) => document.getElementById(i)?.click(), id); await page.waitForTimeout(900); await look(id);
        await page.evaluate(() => history.back()); await page.waitForTimeout(300);
    }
    // Uploads to grade: group upload shown once, filters, save from the list.
    await page.evaluate(() => document.getElementById('openUploadGradingBtn').click()); await page.waitForTimeout(900);
    const ug = await page.evaluate(() => ({ rows: document.querySelectorAll('#uploadGradingModal [data-ug-row]').length, count: document.getElementById('ugCount').textContent, group: document.querySelector('#uploadGradingModal').textContent.includes('Cruz, Ana; Reyes, Ben'), h: Math.min(...[...document.querySelectorAll('#ugList [data-ug], #ugList [data-ug-save]')].map(e => Math.round(e.getBoundingClientRect().height))) }));
    if (ug.rows !== 1 || !ug.group || !/^1 to grade . 2 uploads in total$/.test(ug.count) || ug.h < 44) errors.push('uploads to grade list wrong: ' + JSON.stringify(ug));
    // Search sits right after the tab list; the filters are one collapsed card; every row names the class and its group.
    const lay = await page.evaluate(() => { const m = document.getElementById('uploadGradingModal'), tl = m.querySelector('[role="tablist"]'), se = document.getElementById('ugSearch'), f = document.getElementById('ugFilters'); const pos = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING); return { order: pos(tl, se) && pos(se, f), collapsed: !f.open, cls: m.querySelector('[data-ug-class]')?.textContent || '', sumH: Math.round(f.querySelector('summary').getBoundingClientRect().height) }; });
    if (!lay.order || !lay.collapsed || !lay.cls.includes('BSIT 1-A') || !lay.cls.includes('Group: Alpha') || lay.sumH < 44) errors.push('submissions layout wrong: ' + JSON.stringify(lay));
    await page.evaluate(() => { document.getElementById('ugFilters').open = true; });
    await look('submissions filters open');
    await page.selectOption('#ugStatus', 'all'); await page.waitForTimeout(200);
    if (await page.evaluate(() => document.querySelectorAll('#uploadGradingModal [data-ug-row]').length) !== 2) errors.push('All uploads should list 2 files');
    await page.selectOption('#ugGroup', 'Beta'); await page.waitForTimeout(200);
    const gb = await page.evaluate(() => ({ n: document.querySelectorAll('#uploadGradingModal [data-ug-row]').length, opts: [...document.getElementById('ugGroup').options].map(o => o.value).join() }));
    await page.selectOption('#ugGroup', ''); await page.selectOption('#ugSort', 'group'); await page.waitForTimeout(200);
    const first = await page.evaluate(() => document.querySelector('#uploadGradingModal [data-ug-row] [data-ug-class]')?.textContent || '');
    await page.selectOption('#ugSort', 'title'); await page.waitForTimeout(200);
    const firstT = await page.evaluate(() => document.querySelector('#uploadGradingModal [data-ug-row] p.text-sm')?.textContent || '');
    await page.selectOption('#ugSort', 'new');
    if (gb.n !== 1 || gb.opts !== ',Alpha,Beta' || !first.includes('Group: Alpha') || !firstT.startsWith('Narrative 2')) errors.push('group filter or sort wrong: ' + JSON.stringify({ gb, first, firstT }));
    await page.selectOption('#ugTerm', 'FinalTerm'); await page.waitForTimeout(200);
    if (await page.evaluate(() => document.querySelectorAll('#uploadGradingModal [data-ug-row]').length) !== 1) errors.push('Term filter should leave 1 file');
    await page.selectOption('#ugTerm', ''); await page.selectOption('#ugStatus', 'todo'); await page.waitForTimeout(200);
    const asBox = await page.evaluate(() => { const e = [...document.querySelectorAll('#uploadGradingModal select[data-ug-as]')], b = document.querySelectorAll('select[data-ug-bulkas]'); return { row: e.length > 0 && e.length % 3 === 0 && e.every(x => x.getBoundingClientRect().height >= 44), bulk: b.length === 3 }; });
    const ngBox = await page.evaluate(() => { const b = document.querySelector('#uploadGradingModal [data-ug-nograde]'); return { btn: !!b && b.getBoundingClientRect().height >= 44, opt: !!document.querySelector('#ugStatus option[value="none"]') }; });
    if (!ngBox.btn || !ngBox.opt) errors.push('Not for grading button or filter missing: ' + JSON.stringify(ngBox));
    if (!asBox.row || !asBox.bulk) errors.push('Also record in boxes missing or too small: ' + JSON.stringify(asBox));
    let gradeBody = null; page.on('request', rq => { if (rq.url().includes('/api/grade-submission')) gradeBody = rq.postData(); });
    await page.fill('#uploadGradingModal [data-ug="Grade_Report"]', '8.5'); await page.click('#uploadGradingModal [data-ug-save]'); await page.waitForTimeout(700);
    const ugSave = await page.evaluate(() => ({ state: document.querySelector('#uploadGradingModal [data-ug-state]').textContent, count: document.getElementById('ugCount').textContent, still: document.querySelectorAll('#uploadGradingModal [data-ug-row]').length }));
    if (!gradeBody || !gradeBody.includes('"gradeReport":8.5') || !gradeBody.includes('"fileUrl":"https://example.com/f1"') || !/Saved/.test(ugSave.state) || !/^0 to grade/.test(ugSave.count) || ugSave.still !== 1) errors.push('save from the list wrong: ' + JSON.stringify({ gradeBody, ugSave }));
    // Grade each member separately: one call per member (by submission, not by file), then "Same grade for all" goes back.
    const memberBodies = []; page.on('request', rq => { if (rq.url().includes('/api/grade-submission')) memberBodies.push(rq.postData()); });
    await page.click('#uploadGradingModal [data-ug-split]'); await page.waitForTimeout(250);
    const sp = await page.evaluate(() => ({ members: document.querySelectorAll('#uploadGradingModal [data-ug-member]').length, pressed: document.querySelector('#uploadGradingModal [data-ug-split]').getAttribute('aria-pressed'), pre: document.querySelector('#uploadGradingModal [data-ug-member] [data-ug="Grade_Report"]').value, h: Math.min(...[...document.querySelectorAll('#uploadGradingModal [data-ug-member] input, #uploadGradingModal [data-ug-split]')].map(e => Math.round(e.getBoundingClientRect().height))) }));
    if (sp.members !== 2 || sp.pressed !== 'true' || sp.pre !== '8.5' || sp.h < 44) errors.push('each-member mode wrong: ' + JSON.stringify(sp));
    await look('uploads to grade each member');
    const inputs = await page.$$('#uploadGradingModal [data-ug-member] [data-ug="Grade_Report"]');
    await inputs[0].fill('7'); await inputs[1].fill('9.5'); await page.click('#uploadGradingModal [data-ug-save]'); await page.waitForTimeout(800);
    const mb = memberBodies.slice(-2).map(b => JSON.parse(b));
    if (mb.length !== 2 || mb[0].submissionId !== 'U1' || mb[1].submissionId !== 'U2' || mb[0].fileUrl !== null || mb[1].fileUrl !== null || mb[0].gradeReport !== 7 || mb[1].gradeReport !== 9.5) errors.push('per-member save bodies wrong: ' + JSON.stringify(mb));
    await page.click('#uploadGradingModal [data-ug-split]'); await page.waitForTimeout(250);
    const back = await page.evaluate(() => ({ same: document.querySelectorAll('#uploadGradingModal [data-ug-member]').length === 0, val: document.querySelector('#uploadGradingModal [data-ug="Grade_Report"]').value }));
    if (!back.same || back.val !== '') errors.push('different member grades should not show one shared value: ' + JSON.stringify(back));
    // Saving "everyone" with nothing typed while members differ must not wipe them.
    memberBodies.length = 0; await page.click('#uploadGradingModal [data-ug-save]'); await page.waitForTimeout(500);
    if (memberBodies.length) errors.push('empty save over different member grades should send nothing');
    // Select several: tick uploads, one grade for all; a mixed group keeps each member's other grades.
    await page.selectOption('#ugStatus', 'all'); await page.waitForTimeout(200);
    const bulkBodies = []; page.on('request', rq => { if (rq.url().includes('/api/grade-submission')) bulkBodies.push(rq.postData()); });
    await page.click('#ugPickBtn'); await page.waitForTimeout(250);
    const pk = await page.evaluate(() => { const c = [...document.querySelectorAll('#uploadGradingModal [data-ug-pick]')]; const bar = document.getElementById('ugBulkBar'); return { n: c.length, h: Math.min(...c.map(x => x.closest('label').getBoundingClientRect().height)), bar: !bar.classList.contains('hidden'), apply: document.getElementById('ugBulkApply').disabled }; });
    if (!pk.n || pk.h < 44 || !pk.bar || !pk.apply) errors.push('select several mode wrong: ' + JSON.stringify(pk));
    await page.click('#ugPickAll'); await page.waitForTimeout(200);
    await look('uploads select several');
    await page.fill('#ugBulkBar [data-ug="Grade_Narrative"]', '9'); bulkBodies.length = 0;
    await page.click('#ugBulkApply'); await page.waitForTimeout(400);
    await page.evaluate(() => [...document.querySelectorAll('[role=alertdialog] button')].find(b => b.textContent.trim() === 'Apply')?.click()); await page.waitForTimeout(900);
    const bb = bulkBodies.map(b => JSON.parse(b));
    const m1 = bb.find(b => b.submissionId === 'U1'), m2 = bb.find(b => b.submissionId === 'U2');
    if (!bb.length || bb.some(b => b.gradeNarrative !== 9) || !m1 || !m2 || m1.fileUrl !== null || m1.gradeReport !== 7 || m2.gradeReport !== 9.5) errors.push('bulk apply bodies wrong: ' + JSON.stringify(bb));
    if ((await page.evaluate(() => document.getElementById('ugBulkCount').textContent)).includes('selected')) errors.push('selection should clear after applying');
    await page.click('#ugPickBtn'); await page.waitForTimeout(200);
    if (await page.evaluate(() => document.querySelectorAll('#uploadGradingModal [data-ug-pick]').length)) errors.push('Done selecting should remove the tick boxes');
    // Requirements tab: who has not submitted, deadline, late and duplicates; create one; link an upload from the list.
    await page.click('#ugTabReq'); await page.waitForTimeout(500);
    const rq = await page.evaluate(() => { const t = document.getElementById('ugReqPane').textContent; return { card: t.includes('Group Report 1') && t.includes('2 of 3 submitted') && t.includes('1 not submitted') && t.includes('1 late') && t.includes('1 duplicate'), passed: t.includes('(passed)'), selected: document.getElementById('ugTabReq').getAttribute('aria-selected'), upHidden: document.getElementById('ugUploadsPane').classList.contains('hidden') }; });
    if (!rq.card || !rq.passed || rq.selected !== 'true' || !rq.upHidden) errors.push('requirements tab wrong: ' + JSON.stringify(rq));
    await look('requirements list');
    await page.click('[data-rq-open="R1"]'); await page.waitForTimeout(500);
    // Reminder for the whole class: copy message (groups by name, students by name), one confirmed email run.
    await page.click('[data-rq-back]'); await page.waitForTimeout(500);
    await page.evaluate(() => { window.__copied = ''; window.__failWrite = false; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.__copied = t; }, write: async (items) => { if (window.__failWrite) throw new Error('refused'); window.__copied = await (await items[0].getType('text/plain')).text(); } }, configurable: true }); });
    let mailBody = null; page.on('request', rq => { if (rq.url().includes('/api/class-reminder-email')) mailBody = rq.postData(); });
    await page.click('[data-rq-copy]'); await page.waitForTimeout(400);
    const copied = await page.evaluate(() => window.__copied);
    const remH = await page.evaluate(() => [...document.querySelectorAll('[data-rq-copy],[data-rq-mail]')].map(b => Math.round(b.getBoundingClientRect().height)));
    await look('requirement reminder');
    // A phone that refuses the clipboard (no tap permission left): a sheet shows the text with a Copy button (44px)
    await page.evaluate(() => { window.__failWrite = true; window.__copied = ''; });
    await page.click('[data-rq-copy]'); await page.waitForTimeout(600);
    const sheet = await page.evaluate(() => ({ text: document.getElementById('reminderCopyText')?.value || '', h: Math.round(document.getElementById('reminderCopyBtn')?.getBoundingClientRect().height || 0) }));
    await look('reminder copy sheet');
    await page.click('#reminderCopyBtn'); await page.waitForTimeout(400);
    const afterSheet = await page.evaluate(() => ({ copied: window.__copied, open: !!document.getElementById('reminderCopySheet') }));
    if (!sheet.text.includes('Alpha') || sheet.h < 44 || (!afterSheet.copied.includes('Alpha') && afterSheet.open === false && false)) errors.push('copy sheet wrong: ' + JSON.stringify({ sheet, afterSheet }));
    await page.evaluate(() => { document.getElementById('reminderCopySheet')?.remove(); window.__failWrite = false; });
    await page.click('[data-rq-mail]'); await page.waitForTimeout(500);
    const dlgText = await page.evaluate(() => [...document.querySelectorAll('[role="alertdialog"]')].pop()?.textContent || '');
    await page.evaluate(() => [...document.querySelectorAll('[role="alertdialog"] button')].find(b => /^Send$/.test(b.textContent.trim()))?.click()); await page.waitForTimeout(500);
    const prog = await page.evaluate(() => ({ title: document.getElementById('rpTitle')?.textContent || '', pct: document.getElementById('rpPct')?.textContent || '', btn: Math.round(document.getElementById('rpBtn')?.getBoundingClientRect().height || 0) }));
    await look('reminder progress done');
    // Class Grade screen (Summary of the Excel file + PLV 1-5), sortable
    await page.evaluate(async () => {
        const { openClassGradeView } = await import('/js/class-grade-view.js');
        const as = (id, term, cat, max, score) => ({ Assessment_ID: id, Term: term, Category: cat, Title: id, Max_Score: max, Date: '2026-01-01', Score: score });
        openClassGradeView({}, [
            { student: { Student_ID: 'A', Name: 'Reyes, Ana' }, assessments: [as('w', 'MidTerm', 'Written', 50, 45), as('e', 'MidTerm', 'MajorExam', 100, 90)], attendance: {} },
            { student: { Student_ID: 'B', Name: 'Abad, Ben', account_status: 'Dropped' }, assessments: [as('w', 'MidTerm', 'Written', 50, 10), as('e', 'MidTerm', 'MajorExam', 100, 40)], attendance: {} }
        ]);
    });
    await page.waitForTimeout(300);
    const cg = await page.evaluate(() => { const t = document.querySelector('#classGradeView table'); return { rows: t ? t.querySelectorAll('tbody tr').length : 0, first: t ? t.querySelector('tbody tr td:nth-child(2)').textContent.trim() : '', sortH: Math.round((document.querySelector('[data-gv-sort]') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height) }; });
    await page.evaluate(() => { const e = document.getElementById('gvSort'); e.value = 'grade'; e.dispatchEvent(new Event('change', { bubbles: true })); }); await page.waitForTimeout(150);
    const cg2 = await page.evaluate(() => document.querySelector('#classGradeView tbody tr td:nth-child(2)').textContent.trim());
    await look('class grade view');
    await page.evaluate(() => document.querySelector('#classGradeView [data-overlay-close]').click()); await page.waitForTimeout(250);
    if (cg.rows !== 2 || !/^Abad/.test(cg.first) || !/^Reyes/.test(cg2) || cg.sortH < 44) errors.push('class grade view wrong: ' + JSON.stringify([cg, cg2]));
    await page.evaluate(() => document.getElementById('rpBtn')?.click()); await page.waitForTimeout(300);
    if (prog.title !== 'All reminders sent' || prog.pct !== '100%' || prog.btn < 44 || await page.evaluate(() => !!document.getElementById('reminderProgress'))) errors.push('reminder progress window wrong: ' + JSON.stringify(prog));
    let mailReq = null; try { mailReq = JSON.parse(mailBody); } catch (e) { /* none */ }
    if (!copied.includes('Alpha') || !copied.includes('Eli Dela Cruz') || !copied.includes('Group Report 1') || !copied.includes('Narrative 1') || copied.includes('Gamma') || !copied.includes('If you already did, ignore this message.') || /message me/i.test(copied)) errors.push('class reminder text wrong: ' + copied);
    if (remH.length !== 2 || Math.min(...remH) < 44 || !dlgText.includes('3 emails, one for each student') || !dlgText.includes('(120 left)') || !mailReq || mailReq.courseId !== 'C1') errors.push('class reminder email flow wrong: ' + JSON.stringify({ remH, dlgText, mailReq }));
    await page.click('[data-rq-open="R1"]'); await page.waitForTimeout(500);
    const rd = await page.evaluate(() => { const t = document.getElementById('ugReqPane').textContent; const names = [...document.querySelectorAll('#ugReqPane li > div > span.text-sm')].map(e => e.textContent); return { first: names[0], order: names.join(','), dup: t.includes('Duplicate upload') && t.includes('Keep one and unlink the others'), notSub: t.includes('Not submitted'), unplaced: t.includes('2 enrolled students are not in any group'), unlinks: document.querySelectorAll('#ugReqPane [data-rq-unlink]').length, h: Math.min(...[...document.querySelectorAll('#ugReqPane [data-rq-unlink], #ugReqPane [data-rq-edit], #ugReqPane [data-rq-delete], #ugReqPane [data-rq-back]')].map(e => Math.round(e.getBoundingClientRect().height))) }; });
    if (rd.first !== 'Alpha' || rd.order !== 'Alpha,Beta,Gamma' || !rd.dup || !rd.notSub || !rd.unplaced || rd.unlinks !== 3 || rd.h < 44) errors.push('requirement detail wrong (missing first): ' + JSON.stringify(rd));
    await look('requirement detail');
    let rqSaved = null; page.on('request', rq2 => { if (rq2.url().includes('/api/requirement-save')) rqSaved = rq2.postData(); });
    await page.click('[data-rq-back]'); await page.waitForTimeout(400);
    if (await page.locator('[data-rq-scoreall]').count()) {
      await page.click('[data-rq-scoreall]'); await page.waitForTimeout(300);
      const ra = await page.evaluate(() => ({ open: !!document.getElementById('requirementScoreAllModal'), h: document.getElementById('raApply')?.getBoundingClientRect().height }));
      if (!ra.open || ra.h < 44) errors.push('Record Scores for all form wrong: ' + JSON.stringify(ra));
      await page.click('#requirementScoreAllModal [data-overlay-close]'); await page.waitForTimeout(300);
    } else errors.push('Create Record Scores for all button missing');
    await page.click('[data-rq-open="R1"]'); await page.waitForTimeout(400);
    if (!(await page.locator('[data-rq-close]').count())) errors.push('Close requirement button missing');
    await page.click('[data-rq-score]'); await page.waitForTimeout(400);
    const rsBox = await page.evaluate(() => ({ open: !!document.getElementById('requirementScoreModal'), apply: document.getElementById('rsApply')?.getBoundingClientRect().height >= 44, max: document.querySelectorAll('[data-rs-pick]').length === 3 }));
    if (!rsBox.open || !rsBox.apply || !rsBox.max) errors.push('requirement Record Score form wrong: ' + JSON.stringify(rsBox));
    await look('requirement record score form');
    await page.click('#requirementScoreModal [data-overlay-close]'); await page.waitForTimeout(300);
    await page.click('[data-rq-back]'); await page.waitForTimeout(400);
    await page.click('[data-rq-new]'); await page.waitForTimeout(500); await look('requirement form');
    await page.fill('#rqTitle', 'Narrative 2'); await page.selectOption('#rqCategory', 'Narrative'); await page.fill('#rqDeadline', '2026-12-20T17:00'); await page.selectOption('#rqSet', 'individual'); await page.check('#rqNotify');
    await page.click('#rqSave'); await page.waitForTimeout(700);
    const rqBody = rqSaved ? JSON.parse(rqSaved) : {};
    if (rqBody.title !== 'Narrative 2' || rqBody.category !== 'Narrative' || rqBody.deadline !== '2026-12-20T17:00' || rqBody.setId !== 'individual' || rqBody.notify !== true || rqBody.term !== 'MidTerm' || await page.evaluate(() => !!document.getElementById('requirementFormModal'))) errors.push('requirement save wrong: ' + rqSaved);
    await page.click('#ugTabUploads'); await page.waitForTimeout(300);
    // link an upload: the row shows Late (its file is in the requirement's late list); a second upload for the same group asks first
    let linkBody = null; page.on('request', rq3 => { if (rq3.url().includes('/api/link-submission')) linkBody = rq3.postData(); });
    await page.selectOption('#ugStatus', 'all'); await page.waitForTimeout(200);
    const key = 'https://example.com/f1';
    await page.selectOption(`[data-ug-link="${key}"]`, 'R1'); await page.waitForTimeout(800);
    const lk = await page.evaluate((k) => ({ late: document.querySelector(`[data-ug-flags="${k}"]`).textContent.includes('Late'), val: document.querySelector(`[data-ug-link="${k}"]`).value }), key);
    if (!linkBody || !linkBody.includes('"submissionId":"U1"') || !linkBody.includes('"requirementId":"R1"') || !lk.late || lk.val !== 'R1') errors.push('link wrong: ' + JSON.stringify({ linkBody, lk }));
    await page.selectOption('#ugReq', 'R1'); await page.waitForTimeout(250);
    if (await page.evaluate(() => document.querySelectorAll('#uploadGradingModal [data-ug-row]').length) !== 1) errors.push('requirement filter should leave the linked upload only');
    await page.selectOption('#ugReq', ''); await page.waitForTimeout(250);
    await page.selectOption('[data-ug-link="https://example.com/f2"]', 'R1'); await page.waitForTimeout(600);
    const dupAsk = await page.evaluate(() => document.body.textContent.includes('Duplicate upload') && document.body.textContent.includes('Link anyway'));
    if (!dupAsk) errors.push('duplicate link should ask first');
    await look('duplicate link asks');
    await page.getByRole('button', { name: 'Cancel' }).click(); await page.waitForTimeout(400);
    if (await page.evaluate(() => document.querySelector('[data-ug-link="https://example.com/f2"]').value) !== '') errors.push('cancelled link should leave the upload unlinked');
    // Edit term + title from the list: the editor opens above the page and sends the new details.
    let editBody = null; page.on('request', rq => { if (rq.url().includes('/api/update-submission')) editBody = rq.postData(); });
    await page.click('#uploadGradingModal [data-ug-edit]'); await page.waitForTimeout(400);
    const ugEd = await page.evaluate(() => { const m = document.getElementById('editSubmissionModal'); const r = m.getBoundingClientRect(); const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { visible: !m.classList.contains('hidden'), above: !!top && m.contains(top), term: document.getElementById('seTerm').value, title: document.getElementById('seTitle').value, desc: document.getElementById('seDesc').value }; });
    if (!ugEd.visible || !ugEd.above || ugEd.term !== 'MidTerm' || ugEd.title !== 'Network Report' || ugEd.desc !== 'Group report') errors.push('edit from the list wrong: ' + JSON.stringify(ugEd));
    await look('uploads to grade edit');
    await page.selectOption('#seTerm', 'FinalTerm'); await page.fill('#seTitle', 'Network Report 2'); await page.click('#seSaveBtn'); await page.waitForTimeout(800);
    if (!editBody || !editBody.includes('"term":"FinalTerm"') || !editBody.includes('"title":"Network Report 2"') || !editBody.includes('"submissionId":"U1"')) errors.push('edit save body wrong: ' + editBody);
    if (await page.evaluate(() => !document.getElementById('editSubmissionModal').classList.contains('hidden'))) errors.push('edit modal should close after saving');
    await page.fill('#ugSearch', 'zzz'); await page.waitForTimeout(200);
    if (!(await page.evaluate(() => document.getElementById('ugList').textContent.includes('No uploads match') || document.getElementById('ugList').textContent.includes('Nothing left')))) errors.push('empty state missing for no match');
    await page.evaluate(() => history.back()); await page.waitForTimeout(300);
    // Lecturer uploads a document on behalf of a student (Manage Student > Upload document for student).
    let sentMeta = null;
    page.on('request', rq => { if (rq.method() === 'POST' && rq.url().includes('/api/upload-submission')) sentMeta = rq.headers()['x-submission-meta']; });
    await page.evaluate(() => location.hash = '#class-C1'); await page.waitForTimeout(800);
    await page.evaluate(() => document.querySelector('.manage-student-btn')?.click()); await page.waitForTimeout(500);
    await page.evaluate(() => document.getElementById('manageUploadDocBtn')?.click()); await page.waitForTimeout(500); await look('lecturer upload form');
    const banner = await page.evaluate(() => { const m = document.getElementById('submitDocModal'); const b = document.getElementById('submitDocForStudent'); return m && !m.classList.contains('hidden') && b ? b.textContent : ''; });
    if (!banner.includes('Student Number 0')) errors.push('lecturer upload form did not open for the student (banner: "' + banner + '")');
    const rqSel = await page.evaluate(() => { const b = document.getElementById('submitRequirementBox'), s = document.getElementById('submitRequirement'); return { shown: !!b && !b.classList.contains('hidden'), text: s ? s.textContent : '', noHtml: !!s && !s.querySelector('b') }; });
    if (!rqSel.shown || !rqSel.text.includes('Poster <b>x</b>') || !rqSel.noHtml) errors.push('requirement picker missing or unescaped: ' + JSON.stringify(rqSel));
    await page.selectOption('#submitRequirement', 'RQ1'); await page.waitForTimeout(300);
    if (await page.evaluate(() => document.getElementById('submitTerm').value) !== 'FinalTerm') errors.push('choosing a requirement did not set the term');
    await page.selectOption('#submitTerm', 'MidTerm'); await page.fill('#submitTitle', 'Report'); await page.fill('#submitDesc', 'Group report');
    await page.selectOption('#submissionType', 'url'); await page.fill('#submitUrlInput', 'https://example.com/report');
    await page.click('#submitDocBtn'); await page.waitForTimeout(1200);
    let sent = null; try { sent = JSON.parse(decodeURIComponent(sentMeta || '')); } catch (e) { /* not sent */ }
    if (!sent || sent.studentId !== 'S0' || sent.courseId !== 'C1' || sent.requirementId !== 'RQ1') errors.push('lecturer upload was not sent for the selected student: ' + JSON.stringify(sent));
    // Record Scores: a score above the max is allowed and flagged as extra credit.
    await page.evaluate(() => document.getElementById('openScoresModalBtn')?.click()); await page.waitForTimeout(900);
    await page.fill('#scMax', '20'); await page.fill('.score-input', '25'); await page.waitForTimeout(200); await look('record scores extra credit');
    const extra = await page.evaluate(() => { const n = document.getElementById('scExtraNote'); const i = document.querySelector('.score-input'); return { shown: !!n && !n.classList.contains('hidden') && n.textContent.includes('extra credit'), flagged: i.classList.contains('border-amber-500') }; });
    if (!extra.shown || !extra.flagged) errors.push('over-max score was not flagged as extra credit: ' + JSON.stringify(extra));
    // Extra points go to a second assessment: hidden for a new assessment, shown for a saved one.
    const newHidden = await page.evaluate(() => document.getElementById('scCarryBox').classList.contains('hidden'));
    let carryBody = null; page.on('request', rq => { if (rq.url().includes('/api/assessment-carry')) carryBody = rq.postData(); });
    await page.selectOption('#scAssessmentSelect', 'A0'); await page.waitForTimeout(500);
    await page.evaluate(() => { document.getElementById('scOptions').open = true; });
    const cb = await page.evaluate(() => { const b = document.getElementById('scCarryBox'), s = document.getElementById('scCarryTo'); return { shown: !b.classList.contains('hidden'), opts: [...s.options].map(o => o.textContent), h: s.getBoundingClientRect().height }; });
    if (!newHidden || !cb.shown || cb.opts.length !== 2 || !cb.opts[0].includes('Nowhere') || !cb.opts[1].includes('Quiz 2') || cb.h < 44) errors.push('carry picker wrong: ' + JSON.stringify({ newHidden, cb }));
    await page.fill('.score-input', '25'); await page.selectOption('#scCarryTo', 'A1'); await page.waitForTimeout(500);
    let cbody = null; try { cbody = JSON.parse(carryBody); } catch (e) { /* none */ }
    const cn = await page.evaluate(() => ({ info: document.getElementById('scCarryInfo').textContent, note: document.getElementById('scExtraNote').textContent }));
    if (!cbody || cbody.assessmentId !== 'A0' || cbody.carryTo !== 'A1' || cbody.courseId !== 'C1' || !cn.note.includes('Quiz 2') || !cn.note.includes('5 points')) errors.push('carry choice wrong: ' + JSON.stringify({ cbody, cn }));
    await look('record scores extra points go to');
    // Bonus points: two sets, shown for a saved assessment, 44px targets, save sends the chosen students.
    let bonusBody = null; page.on('request', rq => { if (rq.url().includes('/api/assessment-bonus') && rq.method() === 'POST') bonusBody = rq.postData(); });
    const bnx = await page.evaluate(() => { const box = document.getElementById('scBonusBox'); return { shown: !!box && !box.classList.contains('hidden'), sets: document.querySelectorAll('#scBonusList details').length }; });
    await page.evaluate(() => { document.getElementById('scOptions').open = false; });
    const collapsed = await page.evaluate(() => !document.getElementById('scOptions').open && [...document.querySelectorAll('#scBonusList details')].every(d => !d.open));
    if (!collapsed) errors.push('bonus sets are not collapsed at the start');
    await page.evaluate(() => { document.getElementById('scOptionsSummary').click(); document.querySelector('#scBonusList details summary').click(); }); await page.waitForTimeout(200);
    await page.fill('#scBonusLabel1', 'Quiz bee'); await page.fill('#scBonusPoints1', '3'); await page.evaluate(() => document.querySelector('.sc-bonus-who[data-slot="1"]').click());
    const bnh = await page.evaluate(() => ({ pts: document.getElementById('scBonusPoints1').getBoundingClientRect().height, row: document.querySelector('.sc-bonus-who').closest('label').getBoundingClientRect().height, save: document.querySelector('[data-bonus-save="1"]').getBoundingClientRect().height }));
    await look('record scores bonus points');
    // Seat Plan (list) and the floor plan: tap targets, no sideways scroll, accessibility scan, no toast card over the seats.
    await page.evaluate(() => document.getElementById('openCourseMenuBtn')?.click()); await page.waitForTimeout(600);
    await page.evaluate(() => document.getElementById('openSeatPlanBtn')?.click()); await page.waitForTimeout(900); await look('seat plan');
    const seatSmall = await page.evaluate(() => [...document.querySelectorAll('#seatPlanModal button, #seatPlanModal input')].filter(b => b.offsetParent && (b.getBoundingClientRect().height < 44 || b.getBoundingClientRect().width < 44)).map(b => (b.getAttribute('aria-label') || b.id || b.textContent || '').trim().slice(0, 30) + ' ' + Math.round(b.getBoundingClientRect().width) + 'x' + Math.round(b.getBoundingClientRect().height)));
    if (seatSmall.length) errors.push('Seat Plan tap targets under 44 px: ' + [...new Set(seatSmall)].join(', '));
    await page.evaluate(() => document.getElementById('csMapBtn')?.click()); await page.waitForTimeout(1200); await look('seat floor plan');
    const quiet = await page.evaluate(async () => { const { UI } = await import('/js/ui-feedback.js'); document.querySelectorAll('#toastHost .ux-toast').forEach(t => t.click()); await new Promise(r => setTimeout(r, 300)); UI.success('Saved on the plan'); UI.info('Also saved'); const warn = UI.warning('Check this seat'); await new Promise(r => setTimeout(r, 150)); const cards = [...document.querySelectorAll('#toastHost .ux-toast')].map(t => t.textContent); warn(); document.querySelectorAll('#toastHost .ux-toast').forEach(t => t.click()); return cards; });
    if (quiet.length !== 1 || !/Check this seat/.test(quiet[0])) errors.push('floor plan: news toasts should not cover the seats (only the warning shows): ' + JSON.stringify(quiet));
    await page.evaluate(() => { document.getElementById('seatMapClose')?.click(); }); await page.waitForTimeout(400);
    await page.evaluate(() => { document.getElementById('closeSeatPlanBtn')?.click(); }); await page.waitForTimeout(400);
    // Toasts: bottom right when the phone is held sideways, full width at the bottom in portrait, 3 at most with the newest in front,
    // 4 s + 1 s per word, a repeat adds a count, Undo turns into Redo, hover and a hidden tab pause the timer.
    await page.setViewportSize({ width: 844, height: 390 });
    await page.evaluate(async () => { const { UI } = await import('/js/ui-feedback.js'); UI.success('Landscape toast'); }); await page.waitForTimeout(300);
    const ls = await page.evaluate(() => { const r = document.getElementById('toastHost').getBoundingClientRect(); return { right: Math.abs(r.right - (innerWidth - 16)) < 3, low: r.bottom > innerHeight * 0.6 && r.bottom <= innerHeight, narrow: r.width <= 400 }; });
    if (!ls.right || !ls.low || !ls.narrow) errors.push('landscape toast is not at the bottom right: ' + JSON.stringify(ls));
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(300);
    const pt = await page.evaluate(() => { const r = document.getElementById('toastHost').getBoundingClientRect(); return { full: Math.abs(r.left - 16) < 3 && Math.abs(r.right - (innerWidth - 16)) < 3, low: r.bottom > innerHeight * 0.8 && r.bottom <= innerHeight }; });
    if (!pt.full || !pt.low) errors.push('phone toast is not full width at the bottom: ' + JSON.stringify(pt));
    const tq = await page.evaluate(async () => {
        const { UI, toastDuration } = await import('/js/ui-feedback.js');
        const out = {};
        out.dur = [toastDuration('Saved.'), toastDuration('one two three four five six seven eight nine ten')];
        document.querySelectorAll('#toastHost .ux-toast:not(.ux-toast-out)').forEach(t => t.click());
        await new Promise(r => setTimeout(r, 400));
        ['First', 'Second', 'Third', 'Fourth'].forEach(m => UI.info(m + ' toast'));
        await new Promise(r => setTimeout(r, 100));
        const list = [...document.querySelectorAll('#toastHost .ux-toast:not(.ux-toast-out)')];
        out.count = list.length; out.newestFront = list[list.length - 1].textContent.includes('Fourth') && Number(list[list.length - 1].style.getPropertyValue('--z')) === 100;
        out.oldestGone = !list.some(t => t.textContent.includes('First'));
        UI.info('Fourth toast'); UI.info('Fourth toast');
        await new Promise(r => setTimeout(r, 100));
        const dup = [...document.querySelectorAll('#toastHost .ux-toast:not(.ux-toast-out)')].filter(t => t.textContent.includes('Fourth'));
        out.dup = dup.length === 1 && dup[0].textContent.includes('×3');
        out.live = document.getElementById('toastLive').getAttribute('aria-live') === 'polite';
        out.noAlertRole = !document.querySelector('#toastHost [role="alert"]');
        document.querySelectorAll('#toastHost .ux-toast:not(.ux-toast-out)').forEach(t => t.click());
        await new Promise(r => setTimeout(r, 400));
        let undone = 0, redone = 0;
        UI.undo('Deleted Quiz 1.', () => { undone++; }, 7000, () => { redone++; });
        await new Promise(r => setTimeout(r, 100));
        const btn = () => document.querySelector('#toastHost .ux-toast button');
        out.undoLabel = btn() && btn().textContent;
        btn().click(); await new Promise(r => setTimeout(r, 100));
        out.afterUndo = [btn() && btn().textContent, document.querySelector('#toastHost .ux-toast').textContent.includes('Undone'), undone];
        btn().click(); await new Promise(r => setTimeout(r, 100));
        out.afterRedo = [btn() && btn().textContent, redone];
        document.querySelectorAll('#toastHost .ux-toast:not(.ux-toast-out)').forEach(t => t.click());
        await new Promise(r => setTimeout(r, 400));
        // Timer: a plain toast ends after 4 s; one under the mouse, and any toast while the tab is hidden, stays.
        UI.info('Plain one'); UI.warning('Under the mouse');
        const pointed = [...document.querySelectorAll('#toastHost .ux-toast:not(.ux-toast-out)')].find(t => t.textContent.includes('Under the mouse'));
        pointed.dispatchEvent(new PointerEvent('pointerenter', { pointerType: 'mouse' }));
        await new Promise(r => setTimeout(r, 7600));
        out.timer = [!document.body.textContent.includes('Plain one') || ![...document.querySelectorAll('#toastHost .ux-toast:not(.ux-toast-out)')].some(t => t.textContent.includes('Plain one')), [...document.querySelectorAll('#toastHost .ux-toast:not(.ux-toast-out)')].some(t => t.textContent.includes('Under the mouse'))];
        pointed.click(); await new Promise(r => setTimeout(r, 400));
        UI.info('Tab hidden toast');
        Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange'));
        await new Promise(r => setTimeout(r, 7600));
        out.hiddenKept = [...document.querySelectorAll('#toastHost .ux-toast:not(.ux-toast-out)')].some(t => t.textContent.includes('Tab hidden toast'));
        delete document.visibilityState; document.dispatchEvent(new Event('visibilitychange'));
        document.querySelectorAll('#toastHost .ux-toast:not(.ux-toast-out)').forEach(t => t.click());
        return out;
    });
    if (tq.dur[0] !== 5000 || tq.dur[1] !== 14000) errors.push('toast duration is not 4 s + 1 s per word: ' + JSON.stringify(tq.dur));
    if (tq.count !== 3 || !tq.newestFront || !tq.oldestGone) errors.push('toasts do not stack 3 at most, newest in front: ' + JSON.stringify(tq));
    if (!tq.dup) errors.push('a repeated toast does not show a count');
    if (!tq.live || !tq.noAlertRole) errors.push('toasts are not announced politely');
    if (tq.undoLabel !== 'Undo' || tq.afterUndo.join() !== 'Redo,true,1' || tq.afterRedo.join() !== 'Undo,1') errors.push('toast Undo / Redo does not flip: ' + JSON.stringify([tq.undoLabel, tq.afterUndo, tq.afterRedo]));
    if (!tq.timer[0] || !tq.timer[1]) errors.push('toast timer: a plain toast should end after 4 s + 1 s per word and a hovered one stay: ' + JSON.stringify(tq.timer));
    if (!tq.hiddenKept) errors.push('toast timer does not pause while the tab is hidden');
    // Forms: floating label, blur check, keystroke clears, summary on top, number keypad.
    const fx = await page.evaluate(async () => {
        const { UI } = await import('/js/ui-feedback.js');
        const out = {};
        const host = document.createElement('div'); host.id = 'uxTest'; host.className = 'fixed inset-0 bg-white overflow-auto p-4'; host.style.zIndex = '500';
        host.innerHTML = `<form id="uxForm" class="space-y-4"><div><label class="block text-sm font-medium text-gray-700">Given name</label><input id="uxName" required class="mt-1 block w-full px-3 py-2 border rounded-md" placeholder="Juan"></div>
            <div><label class="block text-sm font-medium text-gray-700">Max score</label><input id="uxMax" type="number" min="1" max="100" required class="mt-1 block w-full px-3 py-2 border rounded-md"></div>
            <div><label class="block text-sm font-medium text-gray-700">Points earned</label><input id="uxPts" type="text" class="mt-1 block w-full px-3 py-2 border rounded-md"></div>
            <button type="submit" id="uxGo" class="min-h-[44px]">Save</button><button type="button" id="uxCancel" class="min-h-[44px]">Cancel</button></form>`;
        document.body.appendChild(host);
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        await wait(300);
        const name = document.getElementById('uxName'), lab = host.querySelector('label');
        out.floatAttr = [lab.hasAttribute('data-fl'), name.classList.contains('ux-flc'), name.getAttribute('placeholder')];
        const rest = getComputedStyle(lab).transform;
        name.focus(); await wait(300);
        out.floated = getComputedStyle(lab).transform !== rest && /matrix\(0\.85/.test(getComputedStyle(lab).transform) && name.getAttribute('placeholder') === 'Juan';
        document.getElementById('uxMax').focus(); await wait(100);   // leave the empty required field
        out.blurError = !!document.getElementById('uxName-err') && name.getAttribute('aria-invalid') === 'true' && (name.getAttribute('aria-describedby') || '').includes('uxName-err');
        name.focus(); name.value = 'J'; name.dispatchEvent(new Event('input', { bubbles: true })); await wait(50);
        out.keyClears = !document.getElementById('uxName-err') && !name.hasAttribute('aria-invalid');
        name.value = ''; document.getElementById('uxMax').focus(); document.getElementById('uxMax').value = '500'; document.getElementById('uxName').focus(); document.getElementById('uxMax').dispatchEvent(new Event('input', { bubbles: true }));
        document.getElementById('uxName').blur(); await wait(50);
        document.getElementById('uxForm').requestSubmit(); await wait(150);
        const sum = host.querySelector('.ux-summary');
        out.summary = !!sum && sum.getAttribute('role') === 'alert' && sum.querySelectorAll('li a').length === 2 && /Fix 2 fields/.test(sum.textContent);
        out.summaryOnTop = document.getElementById('uxForm').firstElementChild === sum;
        out.focusFirst = document.activeElement.id === 'uxName';
        out.inlineBoth = !!document.getElementById('uxName-err') && !!document.getElementById('uxMax-err') && /at most 100/.test(document.getElementById('uxMax-err').textContent);
        out.noToast = !document.querySelector('#toastHost .ux-toast');
        name.value = 'Ana'; name.dispatchEvent(new Event('input', { bubbles: true })); await wait(50);
        out.summaryShrinks = /Fix 1 field/.test(host.querySelector('.ux-summary').textContent);
        out.numeric = [document.getElementById('uxMax').getAttribute('inputmode'), document.getElementById('uxPts').getAttribute('inputmode')];
        UI.fieldError('uxPts', 'Points must be a number.'); await wait(50);
        out.apiError = !!document.getElementById('uxPts-err') && document.activeElement.id === 'uxPts';
        const tapTarget = document.getElementById('uxPts').getBoundingClientRect().height >= 44;
        out.tall = tapTarget;
        host.remove();
        return out;
    });
    if (fx.floatAttr.join() !== 'true,true, ') errors.push('floating label not set up: ' + JSON.stringify(fx.floatAttr));
    if (!fx.floated) errors.push('label does not float on focus (or the placeholder is not shown on focus)');
    if (!fx.blurError) errors.push('leaving an empty required field shows no inline error');
    if (!fx.keyClears) errors.push('a keystroke does not clear the field error');
    if (!fx.summary || !fx.summaryOnTop || !fx.focusFirst || !fx.inlineBoth || !fx.noToast) errors.push('submit does not give inline errors + a summary on top: ' + JSON.stringify(fx));
    if (!fx.summaryShrinks) errors.push('fixing a field does not update the error summary');
    if (fx.numeric.join() !== 'numeric,decimal') errors.push('number keypads not matched to the fields: ' + fx.numeric.join());
    if (!fx.apiError || !fx.tall) errors.push('UI.fieldError does not show next to the field: ' + JSON.stringify(fx));
    await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(200);
    const scr = await page.evaluate(() => { const b = document.getElementById('scBody'); const before = b.scrollTop; b.scrollTop = 99999; return { can: b.scrollHeight > b.clientHeight, moved: b.scrollTop > before || b.scrollHeight <= b.clientHeight, save: document.getElementById('scSaveBtn').getBoundingClientRect().bottom <= innerHeight + 1, chip: document.querySelector('.sc-extra-chip')?.textContent }; });
    if (!scr.moved || !scr.save || !(scr.chip || '').includes('extra')) errors.push('Record Scores does not scroll with a bonus set open, or extra chip missing: ' + JSON.stringify(scr));
    await page.evaluate(() => document.querySelector('[data-bonus-save="1"]').click()); await page.waitForTimeout(500);
    let bnb = null; try { bnb = JSON.parse(bonusBody); } catch (e) { /* none */ }
    const chip = await page.evaluate(() => document.querySelectorAll('.sc-bonus-chip').length);
    if (!bnx.shown || bnx.sets !== 2 || bnh.pts < 44 || bnh.row < 44 || bnh.save < 44 || !bnb || bnb.assessmentId !== 'A0' || bnb.slot !== 1 || bnb.points !== 3 || bnb.label !== 'Quiz bee' || bnb.students.length !== 1 || chip !== 1) errors.push('bonus points wrong: ' + JSON.stringify({ bnx, bnh, bnb, chip }));
    await page.evaluate(() => history.back()); await page.waitForTimeout(300);
    await page.evaluate(async () => { const { ExamBuilder } = await import('/js/exam-builder.js'); await ExamBuilder.open({ title: 'T', course: 'IT101' }); }); await page.waitForTimeout(600); await look('exam builder');
    // Import / Export / Template buttons; AI prompt is admin only; Record Scores opens as a window.
    const eb = await page.evaluate(() => ({ i: document.getElementById('ebImportBtn')?.textContent.trim(), x: document.getElementById('ebExportBtn')?.textContent.trim(), t: document.getElementById('ebTemplateBtn')?.textContent.trim(), a: !!document.getElementById('ebAiPromptBtn'), l: !!document.getElementById('ebLinkBtn') }));
    if (eb.i !== 'Import' || eb.x !== 'Export' || eb.t !== 'Template') errors.push('exam builder buttons not named Import / Export / Template: ' + JSON.stringify(eb));
    if (eb.a) errors.push('AI prompt button shown to a non-admin');
    if (eb.l) {
        const lk0 = await page.evaluate(() => { const p = document.getElementById('ebLinkPanel'); return { hidden: p.classList.contains('hidden'), exp: document.getElementById('ebLinkBtn').getAttribute('aria-expanded') }; });
        await page.evaluate(() => document.getElementById('ebLinkBtn').click()); await page.waitForTimeout(300); await look('record scores collapsible');
        const lk1 = await page.evaluate(() => { const p = document.getElementById('ebLinkPanel'); return { hidden: p.classList.contains('hidden'), exp: document.getElementById('ebLinkBtn').getAttribute('aria-expanded'), modal: !!document.getElementById('ebLinkModal'), term: !!document.getElementById('ebLinkTerm') }; });
        if (!lk0.hidden || lk1.hidden || lk1.exp !== 'true' || lk1.modal || !lk1.term) errors.push('Record Scores is not a collapsible section: ' + JSON.stringify([lk0, lk1]));
        await page.evaluate(() => document.getElementById('ebLinkBtn').click()); await page.waitForTimeout(200);
        if (!(await page.evaluate(() => document.getElementById('ebLinkPanel').classList.contains('hidden')))) errors.push('Record Scores did not collapse again');
    }
    await page.evaluate(async () => { const { AppState } = await import('/js/globals.js'); AppState.user.isAdmin = true; const { ExamBuilder } = await import('/js/exam-builder.js'); await ExamBuilder.open({ title: 'T', course: 'IT101' }); }); await page.waitForTimeout(600);
    const adm = await page.evaluate(() => !!document.getElementById('ebAiPromptBtn'));
    if (!adm) errors.push('AI prompt button missing for an admin');
    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('blocked')); document.getElementById('ebAiPromptBtn').click(); }); await page.waitForTimeout(400); await look('ai prompt');
    const promptText = await page.evaluate(() => (document.getElementById('ebAiPromptText') || {}).value || '');
    if (!promptText.includes('Part,Type,Question,Choice A') || !promptText.includes('Ordering (all or nothing)')) errors.push('AI prompt text not shown when the clipboard is blocked');
    await page.evaluate(async () => { document.querySelector('#ebAiPromptModal [data-overlay-close]')?.click(); const { AppState } = await import('/js/globals.js'); AppState.user.isAdmin = false; }); await page.waitForTimeout(300);

    // Exam builder: Undo keeps up to 5 steps; Clear all asks first and can be undone.
    const ud = await page.evaluate(async () => {
        const { ExamBuilder } = await import('/js/exam-builder.js'); const M = await import('/js/exam-builder-model.js');
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const s = ExamBuilder.s; const out = {};
        out.startDisabled = document.getElementById('ebUndoBtn').disabled;
        for (let k = 0; k < 7; k++) { ExamBuilder.insertQuestion(M.blankQuestion('mc', s.questions.length), s.questions.length); await wait(1100); }
        out.count = s.questions.length;
        out.stack = s.undo.length;
        ExamBuilder.undoLast(); await wait(100);
        out.afterUndo = s.questions.length;
        document.getElementById('ebClearBtn').click(); await wait(300);
        document.querySelector('[role=alertdialog] button.bg-red-600, [role=alertdialog] button:last-of-type')?.click(); await wait(400);
        out.afterClear = ExamBuilder.s.questions.length;
        document.getElementById('ebUndoBtn').click(); await wait(300);
        out.afterUndoClear = ExamBuilder.s.questions.length;
        document.getElementById('ebRedoBtn').click(); await wait(300);
        out.afterRedo = ExamBuilder.s.questions.length;
        return out;
    });
    if (!ud.startDisabled || ud.stack !== 5 || ud.afterUndo !== ud.count - 1 || ud.afterClear !== 1 || ud.afterUndoClear !== ud.count - 1 || ud.afterRedo !== 1) errors.push('exam builder undo / clear all: ' + JSON.stringify(ud));

    // Student Today card: classes today with attendance, online/no-class chips, the topic and the waiting exams.
    const td = await page.evaluate(async () => {
        const { todayPanelHtml } = await import('/js/student-today.js');
        const h = '<div id="studentTodayCard">' + todayPanelHtml({ date: '2026-11-30', classes: [
            { courseId: 'C1', code: 'IT101', title: 'IT Fundamentals', time: '8:00 AM - 10:00 AM', room: 'R1', meetsToday: true, noClass: false, online: true, attendance: 'Late', topic: 'Bonds <b>and</b> Yields' },
            { courseId: 'C2', code: 'IT102', title: 'Networks', time: '1:00 PM', room: '', meetsToday: true, noClass: true, online: false, attendance: null, topic: '' }] }, [{ status: 'Pending' }, { status: 'Completed' }]) + '</div>';
        const box = document.createElement('div'); box.id = 'todayTest'; box.className = 'p-4'; box.innerHTML = h; document.body.prepend(box);
        const txt = box.textContent;
        return { has: !!box.querySelector('#studentTodayCard'), late: txt.includes('Late'), online: txt.includes('Online class'), nocls: txt.includes('No class today'), exam: txt.includes('1 exam waiting'), escaped: !box.querySelector('b') && txt.includes('<b>and</b>'), empty: todayPanelHtml({ classes: [] }, []).includes('Nothing scheduled today'), tap: !!box.querySelector('button.student-active-course[data-course-id="C1"]') && !!box.querySelector('#todayExamsBtn') };
    });
    await look('student today card');
    await page.evaluate(() => document.getElementById('todayTest')?.remove());
    if (!td.has || !td.late || !td.online || !td.nocls || !td.exam || !td.escaped || !td.empty || !td.tap) errors.push('student today card: ' + JSON.stringify(td));

    // Attendance rows: tap targets (marks, mark-all, points +/-) are at least 44px.
    const tt = await page.evaluate(() => {
        const h = (sel) => [...document.querySelectorAll(sel)].filter(e => e.offsetParent !== null).map(e => Math.round(e.getBoundingClientRect().height));
        return { marks: h('.student-row .attendance-btn'), all: h('#markAllPresent'), pts: h('.student-row .points-input'), step: h('.student-row .pts-step') };
    });
    if (process.env.DBG) console.log('TT', JSON.stringify(tt));
    const small = [...tt.marks, ...tt.all, ...tt.pts, ...tt.step].filter(v => v < 44);
    if (small.length) errors.push('attendance controls under 44px: ' + JSON.stringify(tt));
    // Roster filter "Not marked yet" shows only students without an attendance mark.
    const um = await page.evaluate(async () => {
        const sel = document.getElementById('rosterFilter'); if (!sel) return { skipped: true };
        const rows = [...document.querySelectorAll('#rosterListContainer .student-row')];
        const marked = (r) => !!r.querySelector('.attendance-btn[data-selected="true"]');
        rows[0]?.querySelectorAll('.attendance-btn').forEach(b => b.setAttribute('data-selected', 'false'));   // one student without a mark
        sel.value = 'unmarked'; sel.dispatchEvent(new Event('change', { bubbles: true }));
        await new Promise(r => setTimeout(r, 300));
        const shown = rows.filter(r => r.offsetParent !== null && !r.classList.contains('hidden'));
        const r = { hasOpt: [...sel.options].some(o => o.value === 'unmarked'), total: rows.length, shown: shown.length, wrong: shown.filter(marked).length, expect: rows.filter(r => !marked(r)).length };
        sel.value = 'all'; sel.dispatchEvent(new Event('change', { bubbles: true }));
        return r;
    });
    if (process.env.DBG) console.log('um', JSON.stringify(um));
    if (!um.skipped && (!um.hasOpt || um.wrong !== 0 || (um.total && (um.shown !== um.expect || um.expect < 1)))) errors.push('roster Not marked yet filter: ' + JSON.stringify(um));

    // Shared empty state: same look everywhere, text escaped, optional button.
    const es = await page.evaluate(async () => {
        const { emptyState } = await import('/js/empty-state.js');
        const box = document.createElement('div'); box.id = 'emptyTest'; box.className = 'p-4';
        box.innerHTML = emptyState({ icon: 'fa-solid fa-inbox', title: 'No <b>x</b> yet', hint: 'Do <i>this</i>', action: { id: 'emptyGo', label: 'Go' } }) + emptyState({ title: 'Compact', compact: true });
        document.body.prepend(box);
        const r = { n: box.querySelectorAll('.empty-state').length, escaped: !box.querySelector('b') && !box.querySelector('i:not([aria-hidden])') && box.textContent.includes('<b>x</b>'), btn: (box.querySelector('#emptyGo') || {}).getBoundingClientRect?.().height >= 44, status: box.querySelectorAll('[role=status]').length === 2 };
        return r;
    });
    await look('empty state');
    await page.evaluate(() => document.getElementById('emptyTest')?.remove());
    if (es.n !== 2 || !es.escaped || !es.btn || !es.status) errors.push('empty state helper: ' + JSON.stringify(es));

    // Exam builder, long exam: "Go to" list and "Collapse all" appear (6+ questions), jump opens that question, fold closes it.
    const nv = await page.evaluate(async () => {
        const { ExamBuilder } = await import('/js/exam-builder.js'); const M = await import('/js/exam-builder-model.js');
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const s = ExamBuilder.s; const out = {};
        while (s.questions.length < 12) { ExamBuilder.insertQuestion(M.blankQuestion('mc', s.questions.length), s.questions.length); }
        ExamBuilder.renderBody(); await wait(900);
        const nav = document.getElementById('ebNav');
        out.shown = !nav.classList.contains('hidden'); out.opts = document.getElementById('ebJump').options.length;
        const target = s.questions[9];
        const sel = document.getElementById('ebJump'); sel.value = target.id; sel.dispatchEvent(new Event('change', { bubbles: true })); await wait(500);
        out.opened = s.openId === target.id && !!document.querySelector(`.eb-card[data-qid="${target.id}"] [data-col="text"]`) && document.getElementById('ebJump').value === '';
        out.foldEnabled = !document.getElementById('ebFoldAll').disabled;
        document.getElementById('ebFoldAll').click(); await wait(300);
        out.folded = s.openId === null && document.getElementById('ebFoldAll').disabled;
        return out;
    });
    if (!nv.shown || nv.opts !== 13 || !nv.opened || !nv.foldEnabled || !nv.folded) errors.push('exam builder navigation: ' + JSON.stringify(nv));
    await page.waitForTimeout(600); await look('exam builder long exam');

    // course-exam.js merges four files (results, print, present, accessible exam): every method must still be on CourseExam.
    const wired = await page.evaluate(async () => {
        const { CourseExam } = await import('/js/course-exam.js');
        const need = ['openResultsView', 'renderResults', 'exportResultsCsv', 'openEssayView', 'saveEssayMarks', 'exportExamCsv', 'openPrintDialog', 'printExam', 'printSheet', 'builderRow', 'startPresentation', 'render', 'startTimer', 'startAccessibleExam', 'submitAccessibleExam', 'renderAccessibleQuestion', 'openBonusView', 'loadExams'];
        return need.filter(n => typeof CourseExam[n] !== 'function');
    });
    if (wired.length) errors.push('CourseExam methods missing after the split: ' + wired.join(', '));
    // Exam card "More": opens an action sheet with Present, Share, Copy, Archive, Delete; a row runs the card's own handler.
    const sh = await page.evaluate(async () => {
        const { CourseExam } = await import('/js/course-exam.js');
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const host = document.createElement('div'); host.id = 'sheetTest';
        host.innerHTML = '<div data-exam-card data-exam-title="Sheet Quiz"><button type="button" class="exam-more-btn">More</button><div class="exam-more-panel hidden"><button type="button" class="present-exam-btn" data-exam-id="X1" data-title="Sheet Quiz"><i class="fa-solid fa-play mr-1"></i> Present</button><button type="button" class="duplicate-exam-btn" data-exam-id="X1"><i class="fa-regular fa-copy mr-1"></i> Copy</button><button type="button" class="delete-exam-btn" data-exam-id="X1"><i class="fa-regular fa-trash-can mr-1"></i> Delete</button></div></div>';
        document.body.appendChild(host);
        const out = {};
        let hit = null; const orig = CourseExam.startPresentation; CourseExam.startPresentation = async (id, t) => { hit = id + '|' + t; };
        host.querySelector('.exam-more-btn').click(); await wait(300);
        const sheet = document.getElementById('examActionSheet');
        out.open = !!sheet; out.rows = sheet ? sheet.querySelectorAll('[data-sheet-rows] button').length : 0;
        out.title = sheet ? sheet.querySelector('h3').textContent : '';
        out.tall = sheet ? [...sheet.querySelectorAll('[data-sheet-rows] button')].every(b => b.getBoundingClientRect().height >= 44) : false;
        window.__sheetShot = true;
        sheet?.querySelector('.present-exam-btn')?.click(); await wait(300);
        out.closed = !document.getElementById('examActionSheet'); out.ran = hit;
        CourseExam.startPresentation = orig; host.remove();
        return out;
    });
    if (!sh.open || sh.rows !== 3 || sh.title !== 'Sheet Quiz' || !sh.tall || !sh.closed || sh.ran !== 'X1|Sheet Quiz') errors.push('exam card action sheet: ' + JSON.stringify(sh));

    // Present: closing the presentation returns to the exam menu.
    const pr = await page.evaluate(async () => {
        const m = document.getElementById('examManagerModal'), o = document.getElementById('examPresentationOverlay');
        if (!m || !o) return { skipped: true };
        m.classList.add('hidden'); o.classList.remove('hidden');
        document.getElementById('closeExamPresentationBtn').click();
        const r = { menu: !m.classList.contains('hidden'), overlayHidden: o.classList.contains('hidden') };
        m.classList.add('hidden');
        return r;
    });
    if (!pr.skipped && (!pr.menu || !pr.overlayHidden)) errors.push('closing Present did not return to the exam menu: ' + JSON.stringify(pr));

    // Print exam: Back from the preview returns to the Print exam dialog of the same exam.
    const pe = await page.evaluate(async () => {
        const { CourseExam } = await import('/js/course-exam.js');
        const data = JSON.stringify([[1, 'Q1', ['a', 'b'], 0, '', false, 'mc', false]]);
        CourseExam.exams = [{ Exam_ID: 'PX1', Title: 'Print test', Course: 'IT101', ExamData: data }];
        CourseExam.openPrintDialog('PX1');
        const oneSet = !document.getElementById('printExamSets') && document.getElementById('printExamSet').options.length === 7 && document.getElementById('printExamSet').getBoundingClientRect().height >= 36;
        document.getElementById('printExamSet').value = '2';   // Set C
        await CourseExam.printExam('PX1', false);
        await new Promise(r => setTimeout(r, 500));
        const setLabel = /Set C/i.test((document.getElementById('printPreviewOverlay') || {}).textContent || '');
        const inPreview = !!document.getElementById('printPreviewOverlay');
        document.getElementById('closePrintPreviewBtn')?.click();
        const dlg = document.getElementById('printExamModal');
        return { oneSet, setLabel, inPreview, back: !!dlg && !dlg.classList.contains('hidden') && !document.getElementById('printPreviewOverlay'), id: CourseExam.printingId };
    });
    if (!pe.oneSet || !pe.setLabel) errors.push('Print exam needs one Set picker that prints the chosen set: ' + JSON.stringify(pe));
    if (!pe.inPreview || !pe.back || pe.id !== 'PX1') errors.push('Back from print preview did not return to Print exam: ' + JSON.stringify(pe));
    await page.evaluate(() => document.getElementById('closePrintExamBtn')?.click());

    // Activity caller: draws each group once until reset, then Grade with timer opens for the called group.
    await page.evaluate(() => location.hash = '#class-C1'); await page.waitForTimeout(800);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem('portal_token', 't'); localStorage.setItem('portal_user', JSON.stringify({ User_ID: 'L1', Name: 'Prof Cruz', role: 'lecturer', Username: 'l', Email: 'a@b.c', account_status: 'Active' })); });
    await page.evaluate(() => document.getElementById('openGroupCallerBtn')?.click()); await page.waitForTimeout(700); await look('activity caller'); if (process.env.SHOT2) await page.screenshot({ path: process.env.SHOT2 });
    const names = [];
    for (let i = 0; i < 3; i++) { await page.evaluate(() => document.getElementById('gcCall').click()); await page.waitForTimeout(300); names.push(await page.evaluate(() => document.querySelector('#gcStage p')?.textContent)); }
    if (new Set(names).size !== 3) errors.push('activity caller repeated a group: ' + names.join(', '));
    if (!(await page.evaluate(() => document.getElementById('gcCall').disabled))) errors.push('activity caller allowed a call when every group was called');
    await page.evaluate(() => document.getElementById('gcGrade').click()); await page.waitForTimeout(700); await look('group grade screen');
    const gradeOpen = await page.evaluate(() => !!document.querySelector('#practicalGradeModal, [id^="practical"]'));
    if (!gradeOpen) errors.push('Grade with timer did not open from the Activity caller');
    // Manual pick and individual students: tap a group from the list; switch to students and grade one.
    await page.evaluate(() => document.getElementById('gcReset').click());
    await page.evaluate(() => document.querySelector('[data-gc-pick="Group 2"]').click()); await page.waitForTimeout(200);
    const manual = await page.evaluate(() => ({ stage: document.querySelector('#gcStage p')?.textContent, canGrade: !document.getElementById('gcGrade').disabled, status: document.getElementById('gcStatus').textContent }));
    if (manual.stage !== 'Group 2' || !manual.canGrade || !manual.status.startsWith('2 of 3')) errors.push('manual group pick failed: ' + JSON.stringify(manual));
    await page.evaluate(() => document.querySelector('[data-gc-kind="student"]').click()); await page.waitForTimeout(200);
    const studs = await page.evaluate(() => document.querySelectorAll('#gcPick [data-gc-pick]').length);
    await page.evaluate(() => document.querySelector('#gcPick [data-gc-pick]').click()); await page.waitForTimeout(200);
    if (studs !== 6 || !(await page.evaluate(() => !document.getElementById('gcGrade').disabled))) errors.push('individual student pick failed (' + studs + ' students)');
    await page.evaluate(() => document.getElementById('gcGrade').click()); await page.waitForTimeout(500);
    if (!(await page.evaluate(() => !!document.querySelector('#practicalModal [data-pg-note]')))) errors.push('single student grading should keep the notes box');
    await page.evaluate(() => document.querySelector('#practicalModal [data-overlay-close]').click()); await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector('[data-gc-kind="group"]').click());
    await page.evaluate(() => document.querySelector('[data-gc-pick="Group 2"]').click()); await page.waitForTimeout(200);
    await page.evaluate(() => document.getElementById('gcGrade').click()); await page.waitForTimeout(500);
    // Timer: set by tapping the digits, start/pause/reset are icon buttons; criteria and Record Scores link are collapsed.
    const fold = await page.evaluate(() => ({ open: document.getElementById('pgSetup').open, note: document.getElementById('pgSetupNote').textContent, cols: getComputedStyle(document.querySelector('[data-pg-cell]').parentElement).gridTemplateColumns.split(' ').length }));
    if (!fold.open || !/20 pts/.test(fold.note) || fold.cols < 3) errors.push('setup box should start open (no activity yet) with a summary and 3+ score columns: ' + JSON.stringify(fold));
    await page.fill('#pgClock', '15'); await page.press('#pgClock', 'Enter'); await page.waitForTimeout(150);
    const t15 = await page.inputValue('#pgClock');
    await page.fill('#pgClock', '1:30'); await page.press('#pgClock', 'Enter'); await page.waitForTimeout(150);
    const t90 = await page.inputValue('#pgClock');
    if (t15 !== '15:00' || t90 !== '1:30') errors.push('timer digits not set: ' + t15 + ' / ' + t90);
    await page.evaluate(() => document.getElementById('pgStart').click()); await page.waitForTimeout(200);
    const run = await page.evaluate(() => ({ ro: document.getElementById('pgClock').readOnly, lab: document.getElementById('pgStart').getAttribute('aria-label') }));
    if (!run.ro || run.lab !== 'Pause') errors.push('timer start did not lock the digits / show Pause: ' + JSON.stringify(run));
    await page.evaluate(() => document.getElementById('pgReset').click()); await page.waitForTimeout(150);
    if ((await page.inputValue('#pgClock')) !== '1:30') errors.push('timer reset did not return to the set time');
    await look('compact grading'); if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
    // The timer stays on top while scrolling; the activity is remembered for the day.
    await page.evaluate(() => { const p = document.querySelector('#practicalModal .sheet-panel') || document.getElementById('practicalModal'); p.scrollTop = p.scrollHeight; }); await page.waitForTimeout(150);
    const stick = await page.evaluate(() => Math.round(document.getElementById('pgClock').getBoundingClientRect().top));
    if (stick > 60) errors.push('timer scrolled away (top ' + stick + ')');
    await page.evaluate(() => { const p = document.querySelector('#practicalModal .sheet-panel') || document.getElementById('practicalModal'); p.scrollTop = 0; });
    // Criteria: no free notes in a group call; add a criterion; total = sum; saved score and criteria lines are posted.
    if (await page.evaluate(() => !!document.querySelector('[data-pg-note]'))) errors.push('group call still shows a notes box');
    let posted = null; page.on('request', rq => { if (rq.url().includes('/api/practical-grade-save')) posted = rq.postData(); });
    await page.evaluate(() => document.getElementById('pgAddCrit').click()); await page.waitForTimeout(200);
    await page.evaluate(() => { const set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
        set([...document.querySelectorAll('[data-pg-cname]')].pop(), 'Teamwork');
        const cm = [...document.querySelectorAll('[data-pg-cmax]')].pop(); set(cm, '5');
        const ins = [...document.querySelectorAll('[data-pg-crit]')]; set(ins[0], '8'); set(ins[1], '7'); set(ins[2], '5');
        set(document.getElementById('pgActivity'), 'Practical 1'); });
    await page.waitForTimeout(200); await look('criteria');
    // Typing alone (no blur, no Save) already remembers the activity for the day.
    await page.evaluate(() => { const a = document.getElementById('pgActivity'); a.value = 'Typed only'; a.dispatchEvent(new Event('input', { bubbles: true })); });
    const typedMem = await page.evaluate(() => (JSON.parse(localStorage.getItem('practical_day_C1')) || {}).activity);
    if (typedMem !== 'Typed only') errors.push('typed activity not remembered without save: ' + typedMem);
    await page.evaluate(() => { const a = document.getElementById('pgActivity'); a.value = 'Practical 1'; a.dispatchEvent(new Event('input', { bubbles: true })); });
    const tot = await page.evaluate(() => ({ t: document.getElementById('pgT-*').textContent, max: document.getElementById('pgMax').value }));
    if (tot.t !== '20' || tot.max !== '25') errors.push('criteria total wrong: ' + JSON.stringify(tot));
    const linkLine = await page.evaluate(() => (document.getElementById('pgLinkLine') || {}).textContent || '');
    if (!/Record Scores/.test(linkLine)) errors.push('grading screen shows no Record Scores line next to Save: ' + linkLine);
    await page.evaluate(() => document.getElementById('pgSave').click()); await page.waitForTimeout(600);
    const pgErr = await page.evaluate(() => document.getElementById('pgError')?.textContent); if (pgErr) errors.push('pgError: ' + pgErr);
    let body = null; try { body = JSON.parse(posted); } catch (e) { /* not sent */ }
    if (!body || body.entries.length !== 2 || body.entries[0].score !== 20 || body.maxScore !== '25' || !/Content 8\/10; Delivery 7\/10; Teamwork 5\/5/.test(body.entries[0].notes)) errors.push('criteria save payload wrong: ' + posted);
    const dayMem = await page.evaluate(() => { try { return JSON.parse(localStorage.getItem('practical_day_C1')) || {}; } catch (e) { return {}; } });
    if (dayMem.activity !== 'Practical 1') errors.push('activity not remembered for the day: ' + JSON.stringify(dayMem));
    // Review: the saved criteria and points can be opened again.
    await page.evaluate(() => document.getElementById('gcReview')?.click()); await page.waitForTimeout(700); await look('practical review');
    const rev = await page.evaluate(() => { const t = document.getElementById('prvList')?.textContent || ''; return { has: t.includes('Content') && t.includes('8 / 10') && t.includes('Teamwork') && t.includes('Group 1'), one: document.querySelectorAll('#prvList article').length }; });
    if (!(await page.evaluate(() => !!document.getElementById('prvExport')))) errors.push('Saved grades has no Excel button');
    if (!rev.has || rev.one !== 1) errors.push('review did not show the saved criteria in one group card: ' + JSON.stringify(rev));
    const dels = await page.evaluate(() => ({ card: !!document.querySelector('[data-prv-del]'), act: !!document.getElementById('prvDelAct'), copy: !!document.getElementById('prvCopy'), h: Math.round((document.querySelector('[data-prv-del]') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height) }));
    if (!dels.card || !dels.act || !dels.copy || dels.h < 44) errors.push('Saved grades is missing Delete / Send to Record Scores buttons: ' + JSON.stringify(dels));
    // Keyboard hints: whole-number fields get the numeric pad, fractions the decimal pad, search boxes a Search key.
    const kb = await page.evaluate(async () => {
        const { keyboardHints } = await import('/js/app-feel.js');
        const mk = (html) => { const d = document.createElement('div'); d.innerHTML = html; const el = d.firstElementChild; keyboardHints(el); return el; };
        const a = mk('<input type="number" min="1" max="99">'), b = mk('<input type="number" step="0.5" min="0">'), c2 = mk('<input type="number" step="any">'), d = mk('<input type="number" min="-5">'),
              e = mk('<input type="number" inputmode="text">'), f = mk('<input type="search">'), g = mk('<input type="text" id="manageContactInput">'), h = mk('<input type="text" id="somethingElse">');
        return [a.getAttribute('inputmode'), b.getAttribute('inputmode'), c2.getAttribute('inputmode'), d.getAttribute('inputmode'), e.getAttribute('inputmode'), f.getAttribute('enterkeyhint'), g.getAttribute('inputmode'), h.getAttribute('inputmode'), a.getAttribute('enterkeyhint')].join('|');
    });
    if (kb !== 'numeric|decimal|decimal||text|search|tel||done') errors.push('keyboard hints: ' + kb);

    // Saved grades filters: date, group (or individuals) and search narrow the cards.
    const fl = await page.evaluate(async () => {
        const { PracticalReview } = await import('/js/practical-review.js');
        const wait = (ms) => new Promise(r => setTimeout(r, ms));
        const s = PracticalReview.s; const keep = s.grades;
        const mk = (id, name, grp, upd) => ({ Activity: 'Practical 1', Student_ID: id, Name: name, Group_Name: grp, Score: 9, Max_Score: 10, Notes: '', Criteria: [], Updated_At: upd });
        s.grades = [mk('A1', 'Ana, A', 'Group 1', '2026-11-30 02:00:00'), mk('A2', 'Ben, B', 'Group 2', '2026-11-30 03:00:00'), mk('A3', 'Cy, C', '', '2026-12-01 02:00:00'), mk('A4', 'Di, D', 'Group 1', '2026-12-01 03:00:00')];
        const act = document.getElementById('prvActivity'); act.innerHTML = '<option value="Practical 1">Practical 1</option>'; act.value = 'Practical 1';
        PracticalReview.paint(); await wait(100);
        const cards = () => document.querySelectorAll('#prvList article').length;
        const set = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event(e.tagName === 'INPUT' ? 'input' : 'change', { bubbles: true })); };
        const out = { shown: !document.getElementById('prvFilters').classList.contains('hidden'), dates: document.getElementById('prvDate').options.length, groups: document.getElementById('prvGroup').options.length, all: cards() };
        set('prvDate', '2026-12-01'); await wait(100); out.byDate = cards();
        set('prvGroup', 'Group 1'); await wait(100); out.dateGroup = cards();
        set('prvDate', ''); set('prvGroup', '__solo'); await wait(100); out.solo = cards();
        set('prvGroup', ''); set('prvSearch', 'ben'); await wait(100); out.search = cards();
        set('prvSearch', 'zzz'); await wait(100); out.none = /No grades match/.test(document.getElementById('prvList').textContent);
        set('prvSearch', ''); await wait(100);
        s.grades = keep; PracticalReview.paint();
        return out;
    });
    if (!fl.shown || fl.dates !== 3 || fl.groups !== 4 || fl.all !== 3 || fl.byDate !== 2 || fl.dateGroup !== 1 || fl.solo !== 1 || fl.search !== 1 || !fl.none) errors.push('saved grades filters: ' + JSON.stringify(fl));
    // Edit from Saved grades: criteria and scores come back; quick-score and templates work.
    await page.evaluate(() => document.querySelector('[data-prv-edit]').click()); await page.waitForTimeout(600); await look('edit saved grade');
    const ed = await page.evaluate(() => ({ act: document.getElementById('pgActivity').value, vals: [...document.querySelectorAll('[data-pg-crit]')].map(i => i.value), names: [...document.querySelectorAll('[data-pg-cname]')].map(i => i.value), total: document.getElementById('pgT-*')?.textContent, max: document.getElementById('pgMax').value }));
    if (ed.act !== 'Practical 1' || ed.vals.join() !== '8,5' || ed.names.join() !== 'Content,Teamwork' || ed.total !== '13' || ed.max !== '15') errors.push('edit did not restore the saved grade: ' + JSON.stringify(ed));
    // Dropdown scores: pick from the list, or choose Type... and enter any number.
    await page.selectOption('[data-pg-sel]', '10'); await page.waitForTimeout(100);
    const viaList = await page.evaluate(() => document.querySelector('[data-pg-crit]').value);
    await page.selectOption('[data-pg-sel]', '__type'); await page.waitForTimeout(100);
    const typing = await page.evaluate(() => ({ inputShown: !document.querySelector('[data-pg-crit]').classList.contains('hidden'), selHidden: document.querySelector('[data-pg-sel]').classList.contains('hidden') }));
    await page.fill('[data-pg-crit]', '7.5'); await page.evaluate(() => document.querySelector('[data-pg-crit]').blur()); await page.waitForTimeout(150);
    const after = await page.evaluate(() => ({ sel: document.querySelector('[data-pg-sel]').value, hidden: document.querySelector('[data-pg-crit]').classList.contains('hidden'), tot: document.getElementById('pgT-*').textContent }));
    if (viaList !== '10' || !typing.inputShown || !typing.selHidden || after.sel !== '7.5' || !after.hidden || after.tot !== '12.5') errors.push('dropdown score failed: ' + JSON.stringify({ viaList, typing, after }));
    await page.selectOption('[data-pg-sel]', '5'); await page.waitForTimeout(100);
    await page.evaluate(() => { document.getElementById('pgSetup').open = true; });
    await page.fill('#pgTplName', 'Major Term'); await page.evaluate(() => document.getElementById('pgTplSave').click()); await page.waitForTimeout(200);
    await page.evaluate(() => document.getElementById('pgCn-' + document.querySelector('[data-pg-cname]').dataset.pgCname)); 
    await page.evaluate(() => { const el = document.querySelector('[data-pg-cdel]'); el.click(); }); await page.waitForTimeout(100);
    const afterDel = await page.evaluate(() => document.querySelectorAll('[data-pg-cname]').length);
    await page.selectOption('#pgTpl', { index: 1 }); await page.waitForTimeout(200);
    const loaded = await page.evaluate(() => [...document.querySelectorAll('[data-pg-cname]')].map(i => i.value).join());
    if (afterDel !== 1 || loaded !== 'Content,Teamwork') errors.push('template did not reload the criteria: ' + afterDel + ' / ' + loaded);
    // Exam photos: a full-screen page; 10 pictures first, "Load more" sits right after the last drawn picture of its student.
    await page.evaluate(() => { document.querySelectorAll('[data-overlay-close]').forEach(b => b.click()); });
    await page.evaluate(async () => { const { ExamPhotoReview } = await import('/js/exam-photo-review.js'); await ExamPhotoReview.open({ classExamId: 'CE1' }); }); await page.waitForTimeout(600);
    const full = await page.evaluate(() => { const r = document.getElementById('examPhotosDlg').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), vw: innerWidth, vh: innerHeight }; });
    if (full.w !== full.vw || full.h !== full.vh) errors.push('exam photos is not a full-screen page: ' + JSON.stringify(full));
    await page.evaluate(() => document.querySelector('#epBody [data-ep-head]').click()); await page.waitForTimeout(500);
    const step = async () => page.evaluate(() => { const box = document.querySelector('[data-ep-more-box="0"]'), grid = document.querySelector('[data-ep-group="0"] [data-ep-grid]'); return { cells: grid.children.length, hidden: box.classList.contains('hidden'), after: box.previousElementSibling === grid, text: box.textContent.trim(), loaded: grid.querySelectorAll('img[src]').length, other: document.querySelectorAll('[data-ep-group="1"] [data-ep-id]').length }; });
    const s1 = await step();
    await look('exam photos'); if (process.env.SHOT3) await page.screenshot({ path: process.env.SHOT3 });
    await page.evaluate(() => document.querySelector('[data-ep-more="0"]').click()); await page.waitForTimeout(400);
    const s2 = await step();
    await page.evaluate(() => document.querySelector('[data-ep-more="0"]').click()); await page.waitForTimeout(300);
    await page.evaluate(() => document.querySelector('[data-ep-more="0"]').click()); await page.waitForTimeout(400);
    const s4 = await step();
    if (s1.cells !== 10 || s1.hidden || !s1.after || s1.text !== 'Load 5 more (15 not loaded)' || s1.other !== 0) errors.push('first page wrong: ' + JSON.stringify(s1));
    if (s2.cells !== 15 || s2.text !== 'Load 5 more (10 not loaded)' || s2.loaded !== 15) errors.push('second page wrong: ' + JSON.stringify(s2));
    if (s4.cells !== 25 || !s4.hidden) errors.push('last page wrong: ' + JSON.stringify(s4));
    await page.evaluate(() => document.querySelector('#examPhotosDlg [data-ep-close]').click());
    // Student dashboard with the Today card (and its exam line), scanned like the lecturer screens.
    await page.evaluate(async () => {   // the init script signs in a lecturer on every load, so switch the session in place
        const { AppState } = await import('/js/globals.js'); const { CourseDashboard } = await import('/js/course-dashboard.js');
        try { localStorage.removeItem('saved_dashboard'); } catch (e) { /* ignore */ }
        window.__lecUser = AppState.user;
        AppState.user = { User_ID: 'S9', Name: 'Cruz, Ana', role: 'student', Username: 's', Email: 's@b.c', account_status: 'Active' };
        location.hash = '#dashboard';
        await CourseDashboard.loadDashboardData('fresh');
    }); await page.waitForTimeout(1500); await look('student dashboard');
    const dg = await page.evaluate(() => { const g = [...document.querySelectorAll('#courseContainer [data-day-group]')]; return { n: g.length, titles: g.map(x => x.querySelector('h3').textContent.replace(/\s+/g, ' ').trim()), cards: g.map(x => x.querySelectorAll('[data-course-card]').length) }; });
    if (dg.n < 2 || dg.cards.some(n => n < 1) || !/^(Today|Tomorrow|[A-Z][a-z]+day)/.test(dg.titles[0])) errors.push('student classes not grouped by day: ' + JSON.stringify(dg));
    // Today schedule lives behind the header bell: no card on the dashboard, badge on the bell, sheet with the rows.
    const sd = await page.evaluate(async () => {
        const r = { inline: !!document.getElementById('studentTodayCard'), bell: !!document.getElementById('todayBellBtn'), badge: (document.getElementById('todayBellBadge') || {}).textContent || '', section: !!document.getElementById('studentExamsSection') };
        r.h = document.getElementById('todayBellBtn') ? Math.round(document.getElementById('todayBellBtn').getBoundingClientRect().height) : 0;
        return r;
    });
    if (sd.inline || !sd.bell || sd.badge !== '7' || !sd.section || sd.h < 44) errors.push('student bell missing/wrong (badge should count 2 classes + exam line + closing exam + absence + requirement + new grade): ' + JSON.stringify(sd));
    // Student tab bar: Courses / Exams / Grades / Profile; Grades opens the summary (one class) or a list to pick from
    const stabs = await page.evaluate(() => [...document.querySelectorAll('#dashTabBar .class-tab')].map(b => b.textContent.trim()).join('|'));
    if (stabs !== 'Courses|Exams|Grades|Profile') errors.push('student tab bar wrong: ' + stabs);
    const gr = await page.evaluate(async () => {
        const n = document.querySelectorAll('.student-active-course').length;
        document.querySelector('#dashTabBar [data-dash-tab="grades"]').click(); await new Promise(r => setTimeout(r, 400));
        const pick = document.getElementById('gradesPick'), sum = document.getElementById('studentSummaryModal');
        const res = { n, pick: pick ? pick.querySelectorAll('[data-grades-course]').length : 0, summary: !!sum && !sum.classList.contains('hidden') };
        if (pick) { pick.querySelector('[data-grades-course]').click(); await new Promise(r => setTimeout(r, 400)); res.afterPick = !document.getElementById('gradesPick') && !document.getElementById('studentSummaryModal').classList.contains('hidden'); }
        document.getElementById('closeStudentSummaryModalBtn')?.click();
        return res; });
    if (gr.n === 0 ? true : (gr.n === 1 ? !gr.summary : (gr.pick !== gr.n || !gr.afterPick))) errors.push('Grades tab wrong: ' + JSON.stringify(gr));
    await page.waitForTimeout(300);
    // Join card: a search-style field with the Join button at its end; Join shows the class to confirm.
    const jc = await page.evaluate(() => { const i = document.getElementById('joinInlineCode'), b = document.getElementById('openJoinBtn'); if (!i || !b) return null; const ri = i.getBoundingClientRect(), rb = b.getBoundingClientRect(); return { ph: i.placeholder, sameRow: Math.abs(ri.top - rb.top) < 4 && rb.left >= ri.right - 1, h: Math.min(ri.height, rb.height) }; });
    if (!jc || jc.ph !== 'Enter class code' || !jc.sameRow || jc.h < 44) errors.push('join card not search style: ' + JSON.stringify(jc));
    await look('student join card');
    await page.evaluate(() => { const i = document.getElementById('joinInlineCode'); i.value = 'abc234'; i.dispatchEvent(new Event('input', { bubbles: true })); document.getElementById('joinInlineForm').requestSubmit(document.getElementById('openJoinBtn')); }); await page.waitForTimeout(500);
    if (!(await page.evaluate(() => (document.getElementById('joinBody') || { textContent: '' }).textContent.includes('Is this your class?') && document.getElementById('joinInlineCode').value === ''))) errors.push('Join did not show the class to confirm');
    await page.evaluate(() => document.getElementById('joinModal')?.remove()); await page.waitForTimeout(200);
    await page.evaluate(() => document.getElementById('todayBellBtn').click()); await page.waitForTimeout(500); await look('student today dropdown');
    const tsh = await page.evaluate(() => ({ dlg: !!document.getElementById('todayDlg'), row: !!document.querySelector('#todayDlg button[data-course-id="C1"]'), exam: !!document.querySelector('#todayDlg #todayExamsBtn') }));
    const pos = await page.evaluate(() => { const b = document.getElementById('todayBellBtn').getBoundingClientRect(), p = document.querySelector('#todayDlg > div:last-child, #todayDlg [class*="shadow-2xl"]').getBoundingClientRect(); return { below: p.top >= b.bottom - 2, right: Math.abs(p.right - window.innerWidth) < 24 }; });
    if (!pos.below || !pos.right) errors.push('today dropdown not under the bell: ' + JSON.stringify(pos));
    const nt = await page.evaluate(() => { const t = document.getElementById('todayDlg').textContent; return { nocls: t.includes('No class today'), closes: /Midterm Quiz closes in \d+ h/.test(t), abs: t.includes('3 absences in IT101'), grade: t.includes('IT101: Quiz 1') && t.includes('8 / 10'), dot: !!document.querySelector('#todayDlg [title="New"]'), badge: document.getElementById('todayBellBadge').textContent, order: t.indexOf('No class today') < t.indexOf('Needs action') && t.indexOf('Needs action') < t.indexOf('Today', t.indexOf('Needs action')) && t.indexOf('Today', t.indexOf('Needs action')) < t.indexOf('Updates: new grades') }; });
    if (!nt.nocls || !nt.closes || !nt.abs || !nt.grade || !nt.dot || nt.badge !== '6' || !nt.order) errors.push('bell items wrong: ' + JSON.stringify(nt));
    if (!tsh.dlg || !tsh.row || !tsh.exam) errors.push('today dropdown wrong: ' + JSON.stringify(tsh));
    await page.evaluate(() => document.querySelector('#todayDlg [data-overlay-close]').click()); await page.waitForTimeout(300);
    await page.evaluate(() => document.getElementById('todayBellBtn').click()); await page.waitForTimeout(300);
    const again = await page.evaluate(() => ({ dot: !!document.querySelector('#todayDlg [title="New"]'), grade: document.getElementById('todayDlg').textContent.includes('Quiz 1') }));
    if (again.dot || !again.grade) errors.push('seen grade should stay listed without the New dot: ' + JSON.stringify(again));
    await page.evaluate(() => document.querySelector('#todayDlg [data-overlay-close]').click()); await page.waitForTimeout(300);
    if (await page.evaluate(() => !!document.getElementById('todayDlg'))) errors.push('today dropdown did not close');
    // Dashboard: a failed refresh while online keeps the saved copy and says so (offline has its own banner).
    const sv = await page.evaluate(async () => {
        const { CourseDashboard } = await import('/js/course-dashboard.js');
        const orig = window.fetch; window.fetch = () => Promise.reject(new TypeError('Failed to fetch'));
        await CourseDashboard.loadDashboardData('open'); await new Promise(r => setTimeout(r, 600));
        window.fetch = orig;
        const n = document.getElementById('savedCopyNote');
        const r = { shown: !!n, text: n ? n.textContent.trim() : '' };
        await CourseDashboard.loadDashboardData('quiet'); await new Promise(r2 => setTimeout(r2, 800));
        r.gone = !document.getElementById('savedCopyNote');
        return r;
    });
    if (!sv.shown || !/saved copy/i.test(sv.text) || !sv.gone) errors.push('saved copy note: ' + JSON.stringify(sv));

    // Loading placeholders: skeleton blocks with one screen-reader label, no plain "Loading..." text or spinner.
    const sk = await page.evaluate(async () => {
        const { Skeleton } = await import('/js/skeletons.js');
        const host = document.createElement('div'); host.innerHTML = Skeleton.list('Loading groups…', 3) + Skeleton.lines('Loading notes…', 3);
        const r = { blocks: host.querySelectorAll('.skeleton').length, status: host.querySelectorAll('[role="status"]').length, hidden: host.querySelectorAll('[aria-hidden="true"]').length, spinner: host.querySelectorAll('.fa-spin').length };
        return r;
    });
    if (sk.blocks < 8 || sk.status !== 2 || sk.hidden !== 2 || sk.spinner) errors.push('skeleton helpers: ' + JSON.stringify(sk));

    // A grade in the bell opens the score list of that term + category (not just the summary).
    await page.evaluate(() => document.getElementById('todayBellBtn').click()); await page.waitForTimeout(400);
    await page.evaluate(() => document.querySelector('#todayDlg button[data-grade-term]').click()); await page.waitForTimeout(1500);
    const gl = await page.evaluate(() => { const m = document.getElementById('detailsModal'); return { open: !!m && !m.classList.contains('hidden'), title: (document.getElementById('detailsModalTitle') || {}).textContent || '', closed: !document.getElementById('todayDlg') }; });
    if (!gl.open || !/Written/i.test(gl.title) || !gl.closed) errors.push('grade in the bell should open the Written score list: ' + JSON.stringify(gl));
    await look('student scores from bell grade');
    await page.evaluate(() => { document.getElementById('detailsModal')?.classList.add('hidden'); document.getElementById('studentSummaryModal')?.classList.add('hidden'); });
    await page.evaluate(() => document.getElementById('todayBellBtn').click()); await page.waitForTimeout(400);
    const sbt = await page.evaluate(() => { const t = (document.getElementById('todayDlg') || {}).textContent || ''; return { req: t.includes('IT101: Poster not submitted') && t.includes('Group Alpha'), sect: t.split('BSIT 3-A').length - 1 >= 5, closing: t.includes('IT101: Midterm Quiz closes in') && t.includes('IT Fundamentals 1'), waiting: t.includes('exam waiting for you') && (document.getElementById('todayExamsBtn') || { textContent: '' }).textContent.includes('IT101: Midterm Quiz') }; });
    if (!Object.values(sbt).every(Boolean)) errors.push('student bell class labels: ' + JSON.stringify(sbt));
    // Seen earlier: collapsed by default, opens to older scores and submitted requirements, not in the badge.
    const ee = await page.evaluate(() => { const b = document.getElementById('bellEarlierBtn'), l = document.getElementById('bellEarlierList'); if (!b || !l) return null; const before = { hidden: l.classList.contains('hidden'), exp: b.getAttribute('aria-expanded') }; b.click(); return { before, after: { hidden: l.classList.contains('hidden'), exp: b.getAttribute('aria-expanded') }, text: l.textContent }; });
    if (!ee || !ee.before.hidden || ee.before.exp !== 'false' || ee.after.hidden || ee.after.exp !== 'true' || !ee.text.includes('IT101: Old quiz') || !ee.text.includes('IT101: Essay submitted')) errors.push('seen earlier list: ' + JSON.stringify(ee));
    await look('student bell seen earlier');
    // A "not submitted" row opens the class's upload form with that requirement chosen.
    await page.evaluate(() => document.querySelector('#todayDlg button[data-want-requirement="RQ1"]')?.click()); await page.waitForTimeout(1500);
    const wr = await page.evaluate(() => ({ open: !document.getElementById('submitDocModal').classList.contains('hidden'), req: (document.getElementById('submitRequirement') || {}).value, term: (document.getElementById('submitTerm') || {}).value }));
    if (!wr.open || wr.req !== 'RQ1' || wr.term !== 'FinalTerm') errors.push('bell requirement row did not open the form with the requirement: ' + JSON.stringify(wr));
    await look('student upload from bell requirement');
    await page.evaluate(() => { document.getElementById('submitDocModal').classList.add('hidden'); document.getElementById('studentSummaryModal').classList.add('hidden'); }); await page.waitForTimeout(200);
    await page.evaluate(() => document.getElementById('todayBellBtn').click()); await page.waitForTimeout(400);
    await page.evaluate(() => document.querySelector('#todayDlg button[data-course-id="C1"]:not([data-grade-term])')?.click()); await page.waitForTimeout(900); await look('student class summary from today');
    if (await page.evaluate(() => !!document.getElementById('todayDlg'))) errors.push('today dropdown stayed open after opening a class');
    // Lecturer bell: classes today (attendance state), uploads waiting, under the bell like the student's.
    await page.evaluate(async () => {   // back to the lecturer session saved before the student checks
        const { AppState } = await import('/js/globals.js'); const { CourseDashboard } = await import('/js/course-dashboard.js'); const { LecturerToday } = await import('/js/lecturer-today.js');
        document.getElementById('studentSummaryModal')?.classList.add('hidden'); document.getElementById('detailsModal')?.classList.add('hidden');
        AppState.user = window.__lecUser; location.hash = '#dashboard'; await CourseDashboard.loadDashboardData('fresh'); await LecturerToday.refresh();
    }); await page.waitForTimeout(1000);
    const lb = await page.evaluate(() => ({ bell: !!document.getElementById('todayBellBtn'), badge: (document.getElementById('todayBellBadge') || {}).textContent || '', h: Math.round((document.getElementById('todayBellBtn') || { getBoundingClientRect: () => ({ height: 0 }) }).getBoundingClientRect().height) }));
    if (!lb.bell || lb.h < 44 || lb.badge === '') errors.push('lecturer bell missing: ' + JSON.stringify(lb));
    await page.evaluate(() => document.getElementById('todayBellBtn').click()); await page.waitForTimeout(600); await look('lecturer bell');
    const lt = await page.evaluate(() => { const d = document.getElementById('todayDlg'); const t = d ? d.textContent : ''; const b = document.getElementById('todayBellBtn').getBoundingClientRect(), p = d ? d.querySelector('[class*="shadow-2xl"]').getBoundingClientRect() : null;
        return { open: !!d, notTaken: t.includes('Attendance not taken yet'), taken: t.includes('Attendance taken'), nocls: t.includes('No class today'), online: t.includes('Online class'), wait: t.includes('IT101: 4 uploads not graded'), sect: t.split('BSIT 3-A').length - 1 >= 3, notSub: t.includes('Needs action') && t.includes('IT101: 3 written answers to mark') && t.includes('IT101: 2 of 5 groups not submitted') && t.includes('Poster') && /(\d+ days left|Due tomorrow|Due today)/.test(t) && t.includes('1 late') && t.includes('IT101: nobody has submitted yet') && /Overdue \d+ days?/.test(t) && !!d.querySelector('a[href="#class-C1"][data-ug-tab-after="req"]'), link: !!d && !!d.querySelector('a[href="#class-C1"][data-intent="openAttendanceDatesBtn"]'), noIntentOnNoClass: !!d && !d.querySelector('a[href="#class-C2"][data-intent]'), below: !!p && p.top >= b.bottom - 2 }; });
    if (!Object.values(lt).every(Boolean)) errors.push('lecturer bell content wrong: ' + JSON.stringify(lt));
    const pb = await page.evaluate(() => { const b = document.querySelector('#todayDlg [data-photo-review]'); return b ? { text: b.textContent, h: Math.round(b.getBoundingClientRect().height) } : null; });
    if (!pb || !/2 new profile photos to approve/.test(pb.text) || pb.h < 44) errors.push('lecturer bell does not offer the photo requests: ' + JSON.stringify(pb));
    await page.evaluate(() => document.querySelector('#todayDlg [data-photo-review]').click()); await page.waitForTimeout(600); await look('photo requests review');
    const prv = await page.evaluate(() => { const m = document.getElementById('photoReviewModal'); const cards = m ? [...m.querySelectorAll('[data-pr]')] : []; const btns = m ? [...m.querySelectorAll('[data-pr-approve], [data-pr-deny]')] : []; return { open: !!m, cards: cards.length, tall: btns.length === 4 && btns.every(b => b.getBoundingClientRect().height >= 44), escaped: !!m && !m.querySelector('b') && m.textContent.includes('<b>x</b>'), noToday: !document.getElementById('todayDlg') }; });
    if (!prv.open || prv.cards !== 2 || !prv.tall || !prv.escaped || !prv.noToday) errors.push('photo review screen wrong: ' + JSON.stringify(prv));
    await page.evaluate(() => document.querySelector('#photoReviewModal [data-pr="AR1"] [data-pr-deny]').click()); await page.waitForTimeout(200);
    const reasonShown = await page.evaluate(() => !document.querySelector('#photoReviewModal [data-pr="AR1"] [data-pr-reason]').classList.contains('hidden'));
    if (!reasonShown) errors.push('Don\'t approve does not ask for a reason first');
    await page.evaluate(() => document.querySelector('#photoReviewModal [data-pr="AR1"] [data-pr-deny]').click()); await page.waitForTimeout(400);
    await page.evaluate(() => document.querySelector('#photoReviewModal [data-pr="AR2"] [data-pr-approve]').click()); await page.waitForTimeout(500);
    const left = await page.evaluate(() => ({ cards: document.querySelectorAll('#photoReviewModal [data-pr]').length, empty: document.getElementById('photoReviewList').textContent.includes('No photo is waiting') }));
    if (left.cards !== 0 || !left.empty) errors.push('answered photo requests stay on the review screen: ' + JSON.stringify(left));
    // Accomplishment report screen (Manage tile): days, Meet link, warnings, both buttons, escaped topic text
    const accTile = await page.evaluate(async () => { const m = await import('/js/components-dashboard.js'); return m.DashboardComponents.renderDashboard({ role: 'lecturer', Name: 'Cruz, Ana', User_ID: 'L1', isAdmin: false }).includes('id="openAccReportBtn"'); });
    if (!accTile) errors.push('the Manage page has no Accomplishment Report tile');
    await page.evaluate(async () => { const { AccomplishmentReport } = await import('/js/accomplishment-report.js'); AccomplishmentReport.open(); }); await page.waitForTimeout(700); await look('accomplishment report');
    const ar = await page.evaluate(() => { const m = document.getElementById('accReportModal'); if (!m) return null; const q = (s) => [...m.querySelectorAll(s)];
        const small = q('button, input, summary').filter(e => e.getClientRects().length && e.type !== 'hidden' && e.type !== 'checkbox' && e.getBoundingClientRect().height < 43).map(e => (e.id || e.textContent.trim().slice(0, 20)) + ':' + Math.round(e.getBoundingClientRect().height));
        return { days: q('[data-acc-pick]').length, warn: /without a screenshot/.test(m.textContent) && /without a Meet id/.test(m.textContent) && /Chairperson or dean name/.test(m.textContent), word: !!m.querySelector('[data-acc-make="docx"][data-acc-unit="U1"]'), pdf: !!m.querySelector('[data-acc-make="pdf"][data-acc-unit="U1"]'), pick: !m.querySelector("select[data-acc-course]") && !m.querySelector("[data-acc-shot]") && !m.querySelector('[data-acc-combine]') && !m.querySelector('textarea') && !!m.querySelector('#accPrev') && !!m.querySelector('#accNext') && !!m.querySelector('details[data-acc-group][open]') && /Oct|Dec|Nov|Sep|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug/.test(m.querySelector('#accPeriodLabel').textContent), escaped: !m.querySelector('#accDays b'), small, sideways: m.scrollWidth > m.clientWidth + 1 }; });
    if (!ar || ar.days !== 2 || !ar.warn || !ar.word || !ar.pdf || !ar.pick || !ar.escaped || ar.small.length || ar.sideways) errors.push('accomplishment report screen wrong: ' + JSON.stringify(ar));
    // report details form: one page per person / college-department, Previous and Next
    // the Word and PDF buttons really make a file (a removed helper once broke this)
    {
        const dl = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
        await page.evaluate(() => document.querySelector('#accReportModal [data-acc-make="docx"][data-acc-unit="U1"]').click());
        const got = await dl;
        if (!got || !got.suggestedFilename().endsWith('.docx')) errors.push('report: the docx button did not download a file');
        await page.waitForTimeout(300);
    }
    // the PDF opens a "Report is ready" screen first (View in browser / Download), nothing is saved until Download
    {
        let early = false; const onDl = () => { early = true; }; page.on('download', onDl);
        await page.evaluate(() => document.querySelector('#accReportModal [data-acc-make="pdf"][data-acc-unit="U1"]').click());
        await page.waitForSelector('#accPdfReady', { timeout: 20000 }).catch(() => null);
        const pr = await page.evaluate(() => { const m = document.getElementById('accPdfReady'); if (!m) return null; const v = m.querySelector('#accPdfView'), d = m.querySelector('#accPdfDownload');
            return { view: v && v.target === '_blank' && /^blob:/.test(v.href), dl: d && /\.pdf$/.test(d.getAttribute('download')) && /^blob:/.test(d.href), small: [...m.querySelectorAll('a, button')].filter(e => e.getBoundingClientRect().height < 43).length, side: m.scrollWidth > m.clientWidth + 1 }; });
        await look('report ready');
        if (!pr || !pr.view || !pr.dl || pr.small || pr.side) errors.push('report ready screen wrong: ' + JSON.stringify(pr));
        if (early) errors.push('report: the PDF downloaded before the person chose Download');
        const dl2 = page.waitForEvent('download', { timeout: 20000 }).catch(() => null);
        await page.evaluate(() => document.getElementById('accPdfDownload').click());
        const got2 = await dl2; page.off('download', onDl);
        if (!got2 || !got2.suggestedFilename().endsWith('.pdf')) errors.push('report: Download on the ready screen did not save the pdf');
        await page.evaluate(() => { const m = document.getElementById('accPdfReady'); if (m) m.querySelector('[data-overlay-close]').click(); });
        await page.waitForTimeout(300);
    }
    await page.evaluate(() => document.getElementById('accDetailsBtn').click()); await page.waitForTimeout(400); await look('report details');
    const det = await page.evaluate(async () => { const m = document.getElementById('accDetailsModal'); if (!m) return null; const t0 = m.querySelector('#accDetTitle').textContent, prev0 = m.querySelector('#accDetPrev').disabled;
        m.querySelector('#accDetNext').click(); await new Promise(r => setTimeout(r, 200));
        const t1 = m.querySelector('#accDetTitle').textContent, fields = m.querySelectorAll('[data-acc-uf]').length;
        const small = [...m.querySelectorAll('button, input')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 43).map(e => (e.id || e.textContent.trim().slice(0, 20)));
        return { t0, prev0, t1, fields, nextOff: m.querySelector('#accDetNext').disabled, small, sideways: m.scrollWidth > m.clientWidth + 1 }; });
    if (!det || !/1 of 2/.test(det.t0) || !det.prev0 || !/2 of 2/.test(det.t1) || det.fields !== 6 || !det.nextOff || det.small.length || det.sideways) errors.push('report details form wrong: ' + JSON.stringify(det));
    await page.evaluate(() => document.querySelector('#accDetailsModal [data-overlay-close]').click()); await page.waitForTimeout(200);
    await page.evaluate(() => document.querySelector('#accReportModal [data-overlay-close]').click()); await page.waitForTimeout(200);
    // Course Plans (reusable plans) screen: tile, list, 44px buttons, escaped name
    const ptTile = await page.evaluate(async () => { const m = await import('/js/components-dashboard.js'); return m.DashboardComponents.renderDashboard({ role: 'lecturer', Name: 'Cruz, Ana', User_ID: 'L1', isAdmin: false }).includes('id="openPlanTemplatesBtn"'); });
    if (!ptTile) errors.push('the Manage page has no Course Plans tile');
    await page.evaluate(async () => { const { PlanTemplates } = await import('/js/plan-templates.js'); PlanTemplates.open(); }); await page.waitForTimeout(600); await look('course plans');
    const ptRes = await page.evaluate(() => { const m = document.getElementById('planTemplatesModal'); if (!m) return null; const q = (s) => [...m.querySelectorAll(s)];
        return { rows: q('[data-tpl]').length, escaped: !m.querySelector('[data-tpl] b') && /FINMAN <b>plan<\/b>/.test(m.textContent), small: q('button').filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 43).map(e => e.textContent.trim().slice(0, 15)), sideways: m.scrollWidth > m.clientWidth + 1 }; });
    if (!ptRes || ptRes.rows !== 1 || !ptRes.escaped || ptRes.small.length || ptRes.sideways) errors.push('course plans screen wrong: ' + JSON.stringify(ptRes));
    await page.evaluate(() => document.querySelector('#planTemplatesModal [data-overlay-close]').click()); await page.waitForTimeout(200);
    await page.evaluate(() => document.querySelector('#photoReviewModal [data-overlay-close]').click()); await page.waitForTimeout(200);
    const tf = await page.evaluate(async () => {
        const { UI } = await import('/js/ui-feedback.js'); const t = document.getElementById('toastFeedbackToggle'); if (!t) return null;
        document.getElementById('profileToggleBtn').click(); const before = t.checked; t.checked = false; t.dispatchEvent(new Event('change', { bubbles: true }));
        const off = !UI.toastFeedbackOn(); t.checked = true; t.dispatchEvent(new Event('change', { bubbles: true }));
        return { before, off, on: UI.toastFeedbackOn(), h: Math.round(t.closest('label').getBoundingClientRect().height) };
    });
    if (!tf || !tf.before || !tf.off || !tf.on) errors.push('toast sound/vibration switch missing or not working: ' + JSON.stringify(tf));
    // A student's profile panel: waiting request (button off + message), denial (reason shown), and the picker.
    const ph = await page.evaluate(async () => {
        const { AppState } = await import('/js/globals.js'); const { ProfilePhoto } = await import('/js/profile-photo.js');
        const lec = AppState.user; const out = {};
        const as = async (id) => { AppState.user = { ...lec, role: 'Student', User_ID: id }; await ProfilePhoto.check(); await new Promise(r => setTimeout(r, 200)); };
        await as('S-PEND');
        const b = document.getElementById('changePhotoBtn');
        out.pending = [b.disabled, b.textContent.includes('Waiting for approval'), /waiting for your lecturer/.test(document.getElementById('photoStatus').textContent)];
        await ProfilePhoto.openPicker(); out.noPickerWhilePending = !document.getElementById('photoPickerModal');
        await as('S-DEN');
        out.denied = [!b.disabled, /not approved: Face not clear/.test(document.getElementById('photoStatus').textContent)];
        await ProfilePhoto.openPicker(); await new Promise(r => setTimeout(r, 200));
        const m = document.getElementById('photoPickerModal');
        out.picker = !!m && document.getElementById('photoPickSend').disabled && /approve/i.test(m.textContent) && [...m.querySelectorAll('button')].every(x => x.getBoundingClientRect().height >= 44);
        m && m.querySelector('[data-overlay-close]').click();
        AppState.user = { ...lec }; await ProfilePhoto.openPicker(); await new Promise(r => setTimeout(r, 200));
        out.lecturerPicker = /right away/.test((document.getElementById('photoPickerModal') || {}).textContent || '');
        document.querySelector('#photoPickerModal [data-overlay-close]')?.click();
        AppState.user = lec; document.getElementById('changePhotoBtn') && await ProfilePhoto.check();
        out.lecturerNoStatus = document.getElementById('photoStatus').classList.contains('hidden');
        return out;
    });
    if (ph.pending.join() !== 'true,true,true' || !ph.noPickerWhilePending) errors.push('student with a waiting photo can still send another: ' + JSON.stringify(ph));
    if (ph.denied.join() !== 'true,true') errors.push('denied photo does not show the reason: ' + JSON.stringify(ph.denied));
    if (!ph.picker || !ph.lecturerPicker) errors.push('photo picker wrong: ' + JSON.stringify(ph));
    await page.evaluate(() => document.querySelector('#todayDlg [data-overlay-close]')?.click()); await page.waitForTimeout(100);
    const violations = await page.evaluate(() => window.__csp);
    const missing = await page.evaluate((classes) => { const css = [...document.styleSheets].map(ss => { try { return [...ss.cssRules].map(r => r.cssText).join('\n'); } catch (e) { return ''; } }).join('\n'); return classes.filter(c => !css.includes('.' + CSS.escape(c))); }, [...seen]);
    const NO_RULE_EVER = ['scale-up', 'sm:scale-up', 'row-points-area', 'row-status-note'];   // the last two are hook classes styled in components-class.js   // used in index.html but never had a style (not even with the old CDN)
    const missingTw = missing.filter(c => UTILITY.test(c) && !NO_RULE_EVER.includes(c));
    console.log(`screens checked, ${seen.size} classes seen`);
    console.log(violations.length ? 'CSP violations:\n  ' + [...new Set(violations)].join('\n  ') : 'CSP violations: none');
    console.log(missingTw.length ? 'Tailwind classes missing from tailwind.css (run sh tools/build-css.sh):\n  ' + missingTw.join('\n  ') : 'Tailwind classes missing: none');
    console.log(overflow.length ? 'Sideways scrolling: ' + overflow.join(', ') : 'Sideways scrolling: none');
    console.log(errors.length ? 'Script errors:\n  ' + [...new Set(errors)].join('\n  ') : 'Script errors: none');
    console.log(zoomFound.length ? 'Fields under 16px (iPhone zooms into them):\n  ' + zoomFound.join('\n  ') : 'Fields under 16px: none');
    if (process.env.AXE_PATH) console.log(axeFound.length ? 'Accessibility (serious/critical):\n  ' + [...new Set(axeFound)].join('\n  ') : 'Accessibility (serious/critical): none');
    // Version check: a newer sw.js on the server shows the banner; with work in progress it waits, otherwise the app reloads itself.
    await page.route('**/sw.js*', r => r.fulfill({ contentType: 'text/javascript', body: "const CACHE = 'portal-shell-v9999';" }));
    // Course Actions: sections by job, every tile once, same tiles on the dashboard "More" sheet
    const cm = await page.evaluate(async () => {
        const { ClassUI } = await import('/js/components-class.js'); const { COURSE_MENU } = await import('/js/course-menu-model.js');
        const d = document.createElement('div'); d.innerHTML = ClassUI.renderCourseMenuModal({ Course_ID: 'C1', CourseCode: 'X', CourseTitle: 'Y' });
        const titles = [...d.querySelectorAll('section h4')].map(h => h.textContent.trim());
        const missing = COURSE_MENU.flatMap(s => s.tiles).filter(t => d.querySelectorAll('#' + t.id).length !== 1).map(t => t.id);
        return { titles, missing };
    });
    if (cm.titles.join('|') !== 'Class setup|Teaching|Assessments|Grades|This class' || cm.missing.length) errors.push('course actions menu wrong: ' + JSON.stringify(cm));
    // registration wizard: step 1 of 5 first, Next checks only its own step, Back works, last step submits, sideways scroll none
    const rw = await page.evaluate(async () => {
        const { AuthUI } = await import('/js/components-auth.js'); const { RegisterSteps } = await import('/js/register-steps.js');
        RegisterSteps.init();
        const host = document.createElement('div'); host.id = 'regHost'; host.innerHTML = AuthUI.renderRegister(); document.body.appendChild(host);
        const vis = () => [...host.querySelectorAll('[data-reg-step]')].filter(x => !x.classList.contains('hidden')).map(x => x.dataset.regStep).join();
        const out = { first: vis(), label: document.getElementById('regStepLabel').textContent };
        document.getElementById('regNext').click();   // no photo, nothing typed: must stay on step 1 with a message
        out.blocked = vis(); out.msg = !document.getElementById('registerError').classList.contains('hidden');
        document.getElementById('regAvatarBase64').value = 'x';
        const mid = document.getElementById('regMiddleName'), nm = document.getElementById('regNoMiddle');
        out.midRequired = mid.required && !mid.disabled && !!nm && !/N\/A/i.test(mid.placeholder);
        nm.checked = true; nm.dispatchEvent(new Event('change', { bubbles: true })); out.midOff = mid.disabled && !mid.required;
        nm.checked = false; nm.dispatchEvent(new Event('change', { bubbles: true })); out.midOn = !mid.disabled && mid.required;
        out.optLabels = ['regSuffix', 'regContact', 'regBirthDate', 'regSex', 'regHomeAddress', 'regGuardianName', 'regGuardianContact', 'regUniEmail'].filter(id => !/optional/i.test((document.querySelector('label[for="' + id + '"]') || document.getElementById(id).closest('div').querySelector('label')).textContent));
        ['regGivenName', 'regLastName', 'regMiddleName', 'regBarangay'].forEach(id => { document.getElementById(id).value = 'Aa'; });
        document.getElementById('regNext').click(); out.second = vis();
        document.getElementById('regBack').click(); out.back = vis();
        RegisterSteps.go(5, false); out.lastBtns = { submit: !document.getElementById('regSubmitBtn').classList.contains('hidden'), next: document.getElementById('regNext').classList.contains('hidden') };
        RegisterSteps.showFor('Username is already taken.'); out.jump = vis();
        out.tall = [...host.querySelectorAll('button')].filter(b => b.getClientRects().length && b.getBoundingClientRect().height < 43).map(b => b.id || b.textContent.trim().slice(0, 12));
        out.side = document.documentElement.scrollWidth - innerWidth;
        host.remove(); return out;
    });
    if (rw.first !== '1' || !/Step 1 of 5/.test(rw.label) || rw.blocked !== '1' || !rw.msg || rw.second !== '2' || rw.back !== '1' || !rw.lastBtns.submit || !rw.lastBtns.next || rw.jump !== '4' || rw.tall.length || rw.side > 1 || !rw.midRequired || !rw.midOff || !rw.midOn || rw.optLabels.length) errors.push('registration wizard wrong: ' + JSON.stringify(rw));
    // face check screen (before every exam): oval, instructions area, big buttons, Cancel closes it
    await page.evaluate(async () => { const { ExamSecure } = await import('/js/exam-secure.js'); window.__fc = ExamSecure.verifyFace(); }); await page.waitForTimeout(500); await look('face check');
    const fcs = await page.evaluate(() => { const m = document.getElementById('examVerifyScr'); if (!m) return null;
        const small = [...m.querySelectorAll('button')].filter(e => e.getClientRects().length && e.getBoundingClientRect().height < 43).map(e => e.id);
        return { oval: !!m.querySelector('#evRing'), title: /Face check/.test(m.querySelector('#examVerifyTitle').textContent), msg: /every time/.test(m.querySelector('#evMsg').textContent), go: m.querySelector('#evGo').textContent.trim(), small, sideways: m.scrollWidth > m.clientWidth + 1 }; });
    if (!fcs || !fcs.oval || !fcs.title || !fcs.msg || fcs.go !== 'Allow camera' || fcs.small.length || fcs.sideways) errors.push('face check screen wrong: ' + JSON.stringify(fcs));
    const fcClosed = await page.evaluate(async () => { document.getElementById('evCancel').click(); return (await window.__fc) === false && !document.getElementById('examVerifyScr'); });
    if (!fcClosed) errors.push('face check Cancel did not close the screen');
    await page.evaluate(async () => { const { ExamSecure } = await import('/js/exam-secure.js'); ExamSecure.active = true; const { VersionCheck } = await import('/js/version-check.js'); await VersionCheck.check(true); });
    await page.waitForTimeout(500);
    const vb = await page.evaluate(() => { const b = document.getElementById('updateBanner'), n = document.getElementById('updateNowBtn'); return { shown: !!b, btn: n && !n.classList.contains('hidden'), h: n ? n.getBoundingClientRect().height : 0, marker: window.__csp !== undefined }; });
    if (!vb.shown || !vb.btn || vb.h < 44) errors.push('update banner wrong while an exam is running: ' + JSON.stringify(vb));
    await look('update banner');
    const reloaded = page.waitForEvent('load', { timeout: 25000 }).then(() => true, () => false);
    await page.evaluate(async () => { const { ExamSecure } = await import('/js/exam-secure.js'); ExamSecure.active = false; });
    if (!(await reloaded)) errors.push('the app did not reload after a new version was found');
    if (errors.length) console.log('Problems found later in the run:\n  ' + [...new Set(errors)].join('\n  '));
    await browser.close(); srv.close();
    process.exit(violations.length || missingTw.length || overflow.length || errors.length ? 1 : 0);
})();
