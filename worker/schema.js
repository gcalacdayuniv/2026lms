import { ensureExamSecurity } from './exam-photos.js';
// worker/schema.js
// Every table, column and index the Worker creates for itself, in one place. Each function runs its SQL once per
// Worker start (a flag remembers it) and is called from worker.js before the routes that need that table.
// The tables that already exist in D1 (Users, Courses, Enrollments, Attendance, Assessments and so on) are not created here.

// Runs a table setup once per Worker instance: concurrent callers share one run, and a failed run is tried again next time.
function once(setup) {
    let done = false, running = null;
    return async (env) => {
        if (done) return;
        if (!running) running = Promise.resolve(setup(env)).then(() => { done = true; }).finally(() => { running = null; });
        await running;
    };
}

export const ensureScanTables = once(async (env) => {
    await env.DB.batch([
        env.DB.prepare(`
            CREATE TABLE IF NOT EXISTS Scan_Sessions (
                Session_ID TEXT PRIMARY KEY,
                Course_ID TEXT NOT NULL,
                Assessment_ID TEXT NOT NULL,
                Title TEXT,
                Term TEXT,
                Category TEXT,
                Num_Questions INTEGER NOT NULL,
                Num_Choices INTEGER NOT NULL,
                Answer_Key TEXT NOT NULL,
                Bonus_Flags TEXT NOT NULL,
                Created_At DATETIME DEFAULT CURRENT_TIMESTAMP,
                Updated_At DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `),
        env.DB.prepare(`
            CREATE TABLE IF NOT EXISTS Scan_Sheets (
                Sheet_ID TEXT PRIMARY KEY,
                Session_ID TEXT NOT NULL,
                Student_ID TEXT NOT NULL,
                Student_No_Read TEXT,
                Original_Answers TEXT NOT NULL,
                Answers TEXT NOT NULL,
                Score REAL,
                Edited INTEGER DEFAULT 0,
                Created_At DATETIME DEFAULT CURRENT_TIMESTAMP,
                Updated_At DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `),
        env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_scan_sessions_assessment ON Scan_Sessions (Course_ID, Assessment_ID)"),
        env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_scan_sheets_student ON Scan_Sheets (Session_ID, Student_ID)"),
        env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_scan_sessions_course ON Scan_Sessions (Course_ID)")
    ]);
    // Scan_ID = the id the app gave one captured sheet. It makes a retried upload harmless and tells a
    // re-upload of the same capture apart from a different sheet of the same student.
    try {
        await env.DB.prepare("ALTER TABLE Scan_Sheets ADD COLUMN Scan_ID TEXT").run();
    } catch (err) {
        if (!/duplicate column/i.test(String(err && err.message))) throw err;
    }
    // Photo_File_ID = Google Drive file id of the low-resolution photo of the captured sheet.
    try {
        await env.DB.prepare("ALTER TABLE Scan_Sheets ADD COLUMN Photo_File_ID TEXT").run();
    } catch (err) {
        if (!/duplicate column/i.test(String(err && err.message))) throw err;
    }
    // Photo_Layout = how the photo is drawn: "rect1" = the sheet straightened to its frame at 5 px per unit
    // (so the app can cut out the row of any question). Empty = an older, plain photo.
    try {
        await env.DB.prepare("ALTER TABLE Scan_Sheets ADD COLUMN Photo_Layout TEXT").run();
    } catch (err) {
        if (!/duplicate column/i.test(String(err && err.message))) throw err;
    }
    // Set_Keys = key and bonus flags of every printed exam set (index 0 = Set A), used to grade each sheet by its set.
    try {
        await env.DB.prepare("ALTER TABLE Scan_Sessions ADD COLUMN Set_Keys TEXT").run();
    } catch (err) {
        if (!/duplicate column/i.test(String(err && err.message))) throw err;
    }
    // Set_No = which printed set the student shaded on the sheet (0 = A, 1 = B ...).
    try {
        await env.DB.prepare("ALTER TABLE Scan_Sheets ADD COLUMN Set_No INTEGER DEFAULT 0").run();
    } catch (err) {
        if (!/duplicate column/i.test(String(err && err.message))) throw err;
    }
    // Layout = answer cells of a mixed-question-type sheet (null for a plain multiple-choice sheet);
    // Marks = points the lecturer typed for questions marked by hand on one sheet.
    for (const [table, col] of [["Scan_Sessions", "Layout"], ["Scan_Sheets", "Marks"]]) {
        try {
            await env.DB.prepare(`ALTER TABLE ${table} ADD COLUMN ${col} TEXT`).run();
        } catch (err) {
            if (!/duplicate column/i.test(String(err && err.message))) throw err;
        }
    }
});

export const ensureLoginTable = once(async (env) => {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Login_Attempts (Attempt_Key TEXT PRIMARY KEY, Fails INTEGER NOT NULL, First_At INTEGER NOT NULL)").run();
});

// Per-user settings that follow the person to any device (for now: the preferred paper size).
export async function ensureUserPrefs(env) {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS User_Prefs (User_ID TEXT PRIMARY KEY, Paper TEXT, Updated_At DATETIME DEFAULT CURRENT_TIMESTAMP)").run();
}

// A student who forgot their password asks their lecturer for a reset (one open request per student).
export async function ensurePasswordResetRequests(env) {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Password_Reset_Requests (User_ID TEXT PRIMARY KEY, Requested_At TEXT)").run();
}

// Settings an admin lecturer sets for the whole school (for example the current academic term).
export async function ensureAppSettings(env) {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS App_Settings (Key TEXT PRIMARY KEY, Value TEXT, Updated_By TEXT, Updated_At DATETIME DEFAULT CURRENT_TIMESTAMP)").run();
}

// One time: students no longer have a separate class course/year/section (the class carries it).
// Any program value still blank is filled from the old class value first, so nothing is lost.
export async function clearStudentClassFields(env) {
    await ensureAppSettings(env);
    const done = await env.DB.prepare("SELECT Value FROM App_Settings WHERE Key = 'class_fields_cleared'").first();
    if (done) return;
    await env.DB.batch([
        env.DB.prepare("UPDATE Users SET Program_Course = course WHERE (Program_Course IS NULL OR Program_Course = '') AND course IS NOT NULL AND course != ''"),
        env.DB.prepare("UPDATE Users SET Program_Year = year WHERE (Program_Year IS NULL OR Program_Year = '') AND year IS NOT NULL AND year != ''"),
        env.DB.prepare("UPDATE Users SET Program_Section = section WHERE (Program_Section IS NULL OR Program_Section = '') AND section IS NOT NULL AND section != ''"),
        env.DB.prepare("UPDATE Users SET course = NULL, year = NULL, section = NULL"),
        env.DB.prepare("INSERT OR REPLACE INTO App_Settings (Key, Value, Updated_By) VALUES ('class_fields_cleared', '1', 'system')")
    ]);
}

// An exam its owner shares with other lecturers (they can see, print, copy and assign it, but not change it).
export async function ensureExamShares(env) {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Exam_Shares (Exam_ID TEXT NOT NULL, Lecturer_ID TEXT NOT NULL, Shared_At DATETIME DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (Exam_ID, Lecturer_ID))").run();
}

export async function ensureAccessibleExamTables(env) {
    await ensureCourseRoom(env);   // exam queries check Courses.Archived
    await env.DB.batch([
        env.DB.prepare(`
            CREATE TABLE IF NOT EXISTS Class_Exams (
                Class_Exam_ID TEXT PRIMARY KEY,
                Course_ID TEXT NOT NULL,
                Exam_ID TEXT NOT NULL,
                Assessment_ID TEXT NOT NULL,
                Term TEXT DEFAULT 'MidTerm',
                Category TEXT DEFAULT 'MajorExam',
                Is_Active INTEGER DEFAULT 1,
                From_Date TEXT,
                To_Date TEXT,
                Created_At DATETIME DEFAULT CURRENT_TIMESTAMP
            )
        `),
        env.DB.prepare(`
            CREATE TABLE IF NOT EXISTS Exam_Assignments (
                Assignment_ID TEXT PRIMARY KEY,
                Class_Exam_ID TEXT NOT NULL,
                Student_ID TEXT NOT NULL,
                Is_Enabled INTEGER DEFAULT 1,
                Status TEXT DEFAULT 'Pending',
                Raw_Score REAL,
                Bonus_Score REAL,
                Final_Score REAL,
                Max_Score REAL,
                Answers_JSON TEXT,
                Submitted_At DATETIME
            )
        `)
    ]);
    await ensureManualMarksColumn(env);
    await ensureExamSecurity(env);   // Exam_Photos, Users.Exam_Secure, Exam_Assignments.Submit_Reason
}

// Columns added after the first release. Each is added once to an existing database.
//   Manual_Marks: essay marks given by the lecturer, JSON { "<question index>": points }
//   Time_Limit:   minutes allowed for the exam (empty = no limit)
//   Started_At:   when the student opened the exam (ISO time), used for the countdown
const EXTRA_COLUMNS = [
    ["Exam_Assignments", "Manual_Marks", "TEXT"],
    ["Exam_Assignments", "Started_At", "TEXT"],
    ["Class_Exams", "Time_Limit", "INTEGER"],
    ["Class_Exams", "Adjustments", "TEXT"],   // JSON { "<question index>": "credit" | "drop" }
    ["Class_Exams", "Release", "INTEGER"],    // 1 = students may review their answers and the right answers
    ["Exams", "Archived", "INTEGER"],         // 1 = hidden from the lecturer's exam list (kept, can be restored)
    ["Exams", "Course", "TEXT"]               // course line printed on the question paper, answer key and answer sheet
];
let extraColumnsChecked = false;
export async function ensureManualMarksColumn(env) {
    if (extraColumnsChecked) return;
    try {
        for (const [table, column, type] of EXTRA_COLUMNS) {
            const info = await env.DB.prepare(`PRAGMA table_info(${table})`).all();
            if (!(info.results || []).some(c => c.name === column)) {
                await env.DB.prepare(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`).run();
            }
        }
        extraColumnsChecked = true;
    } catch (e) {
        // another request may have added a column already; check again next time
        extraColumnsChecked = false;
    }
}

// Year-level advance: moves every student up one year level (Users.year, which drives class targeting, and
// Program_Year). Each run is logged per student so the latest run can be undone.
export const ensureYearAdvanceTables = once(async (env) => {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Year_Advance_Batches (Batch_ID TEXT PRIMARY KEY, Academic_Year TEXT, Max_Year INTEGER, Lecturer_ID TEXT, Advanced INTEGER, Applied_At TEXT, Undone INTEGER DEFAULT 0)").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Year_Advance_Log (Log_ID TEXT PRIMARY KEY, Batch_ID TEXT NOT NULL, User_ID TEXT NOT NULL, Old_Year TEXT, New_Year TEXT, Old_Program_Year TEXT, New_Program_Year TEXT)").run();
    await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_year_log_batch ON Year_Advance_Log (Batch_ID)").run();
    for (const col of ["Old_Status TEXT", "New_Status TEXT"]) {
        try { await env.DB.prepare(`ALTER TABLE Year_Advance_Log ADD COLUMN ${col}`).run(); } catch (e) { /* already there */ }
    }
});

// Lecturer's private notes per student per class. Never returned by any student-facing route.
export const ensureLecturerNotes = once(async (env) => {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Lecturer_Notes (Note_ID TEXT PRIMARY KEY, Course_ID TEXT NOT NULL, Student_ID TEXT NOT NULL, Lecturer_ID TEXT, Body TEXT NOT NULL, Created_At TEXT DEFAULT CURRENT_TIMESTAMP, Updated_At TEXT DEFAULT CURRENT_TIMESTAMP)").run();
    await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_lnotes_course_student ON Lecturer_Notes (Course_ID, Student_ID)").run();
});

// Students moved up by Advance Year Level are set Inactive until reactivated. These Users columns track that:
//   Advanced_Term: the academic year they were advanced into; Reactivation_Until: last day they may request reactivation (optional);
//   Reactivation_Requested: when they asked at the login screen. Also Middle_Name and Barangay (of residence), asked at sign-up, and University_Email (optional; Email is the student's Gmail). Optional basic information: Birth_Date (YYYY-MM-DD), Sex, Home_Address, Guardian_Name, Guardian_Contact. Only "Active" accounts can sign in.
export const ensureReactivationColumns = once(async (env) => {
    for (const col of ["Advanced_Term TEXT", "Reactivation_Until TEXT", "Reactivation_Requested TEXT", "Middle_Name TEXT", "Barangay TEXT", "University_Email TEXT", "Birth_Date TEXT", "Sex TEXT", "Home_Address TEXT", "Guardian_Name TEXT", "Guardian_Contact TEXT"]) {
        try { await env.DB.prepare(`ALTER TABLE Users ADD COLUMN ${col}`).run(); } catch (e) { /* already there */ }
    }
});

// Invite code a lecturer gives students so they can join a class themselves.
// Letters and digits that are hard to mix up (no 0/O, 1/I).
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const newInviteCode = () => {
    const b = crypto.getRandomValues(new Uint8Array(6));
    return Array.from(b, x => CODE_CHARS[x % CODE_CHARS.length]).join("");
};

// Sets a fresh unique code on one class and returns it ('' if it could not).
// An invite code works for 7 days; then the lecturer must make a new one.
export const INVITE_DAYS = 7;
export const inviteExpiryIso = (now = Date.now()) => new Date(now + INVITE_DAYS * 86400000).toISOString();

export async function setInviteCode(env, courseId, avoid = "") {
    for (let i = 0; i < 8; i++) {
        const c = newInviteCode();
        if (c === avoid) continue;   // a renewed code is always different from the one it replaces
        try { await env.DB.prepare("UPDATE Courses SET Invite_Code = ?, Invite_Expires = ? WHERE Course_ID = ?").bind(c, inviteExpiryIso(), courseId).run(); return c; } catch (e) { /* clashed with another class: try again */ }
    }
    return "";
}

// Adds the column once and gives EVERY class that has no code one (existing classes included).
export const ensureInviteCode = once(async (env) => {
    try { await env.DB.prepare("ALTER TABLE Courses ADD COLUMN Invite_Code TEXT").run(); } catch (e) { /* already there */ }
    try { await env.DB.prepare("ALTER TABLE Courses ADD COLUMN Invite_Expires TEXT").run(); } catch (e) { /* already there */ }
    await env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_courses_invite ON Courses (Invite_Code)").run();
    // Codes made before expiry existed get 7 days from now.
    await env.DB.prepare("UPDATE Courses SET Invite_Expires = ? WHERE Invite_Code IS NOT NULL AND Invite_Expires IS NULL").bind(inviteExpiryIso()).run();
    const missing = (await env.DB.prepare("SELECT Course_ID FROM Courses WHERE Invite_Code IS NULL OR TRIM(Invite_Code) = ''").all()).results || [];
    for (const r of missing) await setInviteCode(env, r.Course_ID);
});

// Indexes for the tables every class screen reads. Created once per Worker start; a table that does not exist yet
// (some are created on first use) is skipped and tried again on the next start. Plain indexes only, so existing data is never rejected.
let coreIndexesReady = false;
export async function ensureCoreIndexes(env) {
    if (coreIndexesReady) return;
    const list = [
        "CREATE INDEX IF NOT EXISTS idx_att_course_student_date ON Attendance (Course_ID, Student_ID, Date)",
        "CREATE INDEX IF NOT EXISTS idx_att_course_date ON Attendance (Course_ID, Date)",
        "CREATE INDEX IF NOT EXISTS idx_enr_course ON Enrollments (Course_ID, Student_ID)",
        "CREATE INDEX IF NOT EXISTS idx_enr_student ON Enrollments (Student_ID)",
        "CREATE INDEX IF NOT EXISTS idx_assess_course ON Assessments (Course_ID, Date)",
        "CREATE INDEX IF NOT EXISTS idx_ascore_assess ON Assessment_Scores (Assessment_ID, Student_ID)",
        "CREATE INDEX IF NOT EXISTS idx_sub_course_student ON Submissions (Course_ID, Student_ID)",
        "CREATE INDEX IF NOT EXISTS idx_sess_course ON Course_Sessions (Course_ID, Date)",
        "CREATE INDEX IF NOT EXISTS idx_courses_lecturer ON Courses (Lecturer_ID)",
        // Sign-in looks an account up by username, email, phone or student number (case-insensitive); without these every login scans the whole Users table.
        "CREATE INDEX IF NOT EXISTS idx_users_username ON Users (Username COLLATE NOCASE)",
        "CREATE INDEX IF NOT EXISTS idx_users_email ON Users (Email COLLATE NOCASE)",
        "CREATE INDEX IF NOT EXISTS idx_users_contact ON Users (Contact_Number)",
        "CREATE INDEX IF NOT EXISTS idx_users_studno ON Users (Student_Number COLLATE NOCASE)"
    ];
    let all = true;
    for (const sql of list) {
        try { await env.DB.prepare(sql).run(); } catch (e) { all = false; }
    }
    coreIndexesReady = all;
}

// Messages (inbox): one direct conversation per student-lecturer pair. Class_Tag (not Course_ID, so deleting a class does not sweep the
// thread) says which class it was started from. Msg_ID is a number so "after this message" and the read pointer are simple comparisons.
export const ensureMessaging = once(async (env) => {
    await env.DB.batch([
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Conversations (Conv_ID TEXT PRIMARY KEY, Kind TEXT NOT NULL, Pair_Key TEXT, Class_Tag TEXT, Title TEXT, Created_By TEXT, Created_At TEXT, Last_Message_At TEXT)"),
        env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_conv_pair ON Conversations (Pair_Key)"),
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Conv_Members (Conv_ID TEXT NOT NULL, User_ID TEXT NOT NULL, Role TEXT DEFAULT 'member', Last_Read_Msg_ID INTEGER DEFAULT 0, Muted INTEGER DEFAULT 0, Joined_At TEXT, PRIMARY KEY (Conv_ID, User_ID))"),
        env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_convm_user ON Conv_Members (User_ID)"),
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Messages (Msg_ID INTEGER PRIMARY KEY AUTOINCREMENT, Conv_ID TEXT NOT NULL, Sender_ID TEXT NOT NULL, Body TEXT, Created_At TEXT, Deleted_At TEXT)"),
        env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_msg_conv ON Messages (Conv_ID, Msg_ID)"),
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Message_Files (File_ID TEXT PRIMARY KEY, Msg_ID INTEGER NOT NULL, Drive_File_ID TEXT NOT NULL, Name TEXT, Mime TEXT, Size INTEGER)"),
        env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_msgf_msg ON Message_Files (Msg_ID)"),
        // Group chats (phase 3): switched on per group set; Course_ID here is swept when the class is deleted.
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Message_Reports (Report_ID TEXT PRIMARY KEY, Conv_ID TEXT NOT NULL, Msg_ID INTEGER, Reporter_ID TEXT NOT NULL, Reason TEXT, Note TEXT, Created_At TEXT, Handled_At TEXT, Handled_By TEXT)"),
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Group_Chats_On (Course_ID TEXT NOT NULL, Set_ID TEXT NOT NULL, Enabled_At TEXT, PRIMARY KEY (Course_ID, Set_ID))"),
        // Reactions: one per person per message (tap the same one again to remove it)
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Message_Reactions (Msg_ID INTEGER NOT NULL, User_ID TEXT NOT NULL, Emoji TEXT NOT NULL, Created_At TEXT, PRIMARY KEY (Msg_ID, User_ID))")
    ]);
    for (const sqlText of [
        "ALTER TABLE Conversations ADD COLUMN Group_Key TEXT", "ALTER TABLE Conversations ADD COLUMN Set_ID TEXT", "ALTER TABLE Conversations ADD COLUMN Group_Name TEXT",
        "ALTER TABLE Conversations ADD COLUMN Grp_Course TEXT", "ALTER TABLE Conv_Members ADD COLUMN Left_At TEXT", "ALTER TABLE Messages ADD COLUMN Kind TEXT", "ALTER TABLE Messages ADD COLUMN Plan_ID TEXT"
    ]) {
        try { await env.DB.prepare(sqlText).run(); } catch (err) { if (!/duplicate column/i.test(String(err && err.message))) throw err; }
    }
    await env.DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_conv_groupkey ON Conversations (Group_Key)").run();
    // v294 put a "your lecturer can read this chat" line into new group chats; the lecturer is now a silent observer (disclosed in the Terms), so remove it
    await env.DB.prepare("DELETE FROM Messages WHERE Kind = 'system' AND Body = 'Group chat started. Your lecturer can read this chat.'").run();
});

// Bulletin: one-way posts. Course_ID null = all of the author's classes (a class-specific post is swept by delete-course through Course_ID).
export const ensureBulletin = once(async (env) => {
    await env.DB.batch([
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Announcements (Ann_ID TEXT PRIMARY KEY, Author_ID TEXT NOT NULL, Course_ID TEXT, Title TEXT NOT NULL, Body TEXT, Pinned INTEGER DEFAULT 0, Created_At TEXT, Expires_At TEXT, Deleted_At TEXT)"),
        env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_ann_author ON Announcements (Author_ID)"),
        env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_ann_course ON Announcements (Course_ID)"),
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Ann_Reads (Ann_ID TEXT NOT NULL, User_ID TEXT NOT NULL, Read_At TEXT, PRIMARY KEY (Ann_ID, User_ID))"),
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Ann_Files (File_ID TEXT PRIMARY KEY, Ann_ID TEXT NOT NULL, Drive_File_ID TEXT NOT NULL, Name TEXT, Mime TEXT, Size INTEGER)"),
        env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_annf_ann ON Ann_Files (Ann_ID)")
    ]);
});

// Web Push subscriptions: one row per device (Endpoint), see worker/push.js
export const ensurePush = once(async (env) => {
    await env.DB.batch([
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Push_Subscriptions (Endpoint TEXT PRIMARY KEY, User_ID TEXT NOT NULL, P256dh TEXT NOT NULL, Auth TEXT NOT NULL, Created_At TEXT)"),
        env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_push_user ON Push_Subscriptions (User_ID)")
    ]);
});

// Colleagues (lecturer to lecturer): one row per pair. Status pending (Requester_ID asked Addressee_ID), accepted, or blocked (Blocked_By).
export const ensureConnections = once(async (env) => {
    await env.DB.batch([
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Connections (Pair_Key TEXT PRIMARY KEY, Requester_ID TEXT NOT NULL, Addressee_ID TEXT NOT NULL, Status TEXT NOT NULL, Blocked_By TEXT, Created_At TEXT, Responded_At TEXT)"),
        env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_conn_req ON Connections (Requester_ID)"),
        env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_conn_add ON Connections (Addressee_ID)")
    ]);
});

// Registration list (programs): Hidden = 1 keeps a code out of the registration and class drop-downs without deleting it.
export const ensurePrograms = once(async (env) => {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Programs (Program_ID TEXT PRIMARY KEY, ProgramCode TEXT NOT NULL)").run();
    try { await env.DB.prepare("ALTER TABLE Programs ADD COLUMN Hidden INTEGER DEFAULT 0").run(); } catch (e) { /* already there */ }
    try { await env.DB.prepare("ALTER TABLE Programs ADD COLUMN ProgramName TEXT").run(); } catch (e) { /* already there */ }   // the long name: "Bachelor of Science in Accountancy"; the code (BSA) is what is stored
});

// Room = the classroom the class meets in. Added to an existing Courses table the first time it is needed.
export const ensureCourseRoom = once(async (env) => {
    // Archived = 1: the lecturer put the class away (hidden from the main list, nothing deleted).
    for (const col of ["Room TEXT", "Archived INTEGER", "AcademicYear TEXT", "Semester TEXT", "Part_Base INTEGER", "Part_Max INTEGER"]) {
        try {
            await env.DB.prepare(`ALTER TABLE Courses ADD COLUMN ${col}`).run();
        } catch (err) {
            if (!/duplicate column/i.test(String(err && err.message))) throw err;
        }
    }
});

// Submission requirements: "what must be handed in" for a class (title, term, category, deadline, and who: every group of a set or every student).
// A lecturer links uploads to a requirement (Submissions.Requirement_ID); the Submissions screen shows who has not submitted.
// Bonus points of an assessment: up to two sets (Slot 1 and 2), each with a number of points and the students who qualify (JSON array of Student_IDs).
export const ensureAssessmentBonus = once(async (env) => {
    await env.DB.prepare(`CREATE TABLE IF NOT EXISTS Assessment_Bonus (
        Assessment_ID TEXT NOT NULL,
        Slot INTEGER NOT NULL,
        Label TEXT,
        Points REAL NOT NULL,
        Students TEXT NOT NULL,
        Updated_At DATETIME DEFAULT CURRENT_TIMESTAMP,
        PRIMARY KEY (Assessment_ID, Slot)
    )`).run();
});

// Assessments.Carry_To: where the extra points of this assessment go (the Assessment_ID of a second assessment of the class). See worker/scores.js.
export const ensureAssessmentCarry = once(async (env) => {
    try { await env.DB.prepare("ALTER TABLE Assessments ADD COLUMN Carry_To TEXT").run(); } catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
});

export const ensureRequirements = once(async (env) => {
    await env.DB.batch([
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Submission_Requirements (Requirement_ID TEXT PRIMARY KEY, Course_ID TEXT NOT NULL, Title TEXT NOT NULL, Term TEXT NOT NULL, Category TEXT NOT NULL, Deadline TEXT, Set_ID TEXT NOT NULL, Created_At DATETIME DEFAULT CURRENT_TIMESTAMP)"),
        env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_requirements_course ON Submission_Requirements (Course_ID)")
    ]);
    try { await env.DB.prepare("ALTER TABLE Submissions ADD COLUMN Requirement_ID TEXT").run(); } catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
    // Assessment_ID: the Record Scores assessment an upload's grade is copied to (set when the lecturer grades it).
    try { await env.DB.prepare("ALTER TABLE Submissions ADD COLUMN Assessment_ID TEXT").run(); } catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
    // Requirement -> Record Scores: uploads linked to the requirement count for this assessment (in the box named by the requirement's category).
    try { await env.DB.prepare("ALTER TABLE Submission_Requirements ADD COLUMN Assessment_ID TEXT").run(); } catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
    // Per grade box (a requirement can count Narrative, Individual and Report, each in its own assessment).
    for (const col of ['Assess_Narrative', 'Assess_Individual', 'Assess_Report']) {
        try { await env.DB.prepare(`ALTER TABLE Submission_Requirements ADD COLUMN ${col} TEXT`).run(); } catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
    }
    // One Record Scores assessment per grade box (Narrative / Individual / Report). Assessment_ID above is no longer used.
    for (const col of ['Assess_Narrative', 'Assess_Individual', 'Assess_Report']) {
        try { await env.DB.prepare(`ALTER TABLE Submissions ADD COLUMN ${col} TEXT`).run(); } catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
    }
    // Closed = 1: the lecturer closed the requirement: no bell reminders, no reminder emails, students cannot tag new uploads to it.
    try { await env.DB.prepare("ALTER TABLE Submission_Requirements ADD COLUMN Closed INTEGER DEFAULT 0").run(); } catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
    // Submissions.No_Grade = 1: an upload that is not meant for grading (not counted as waiting to be graded).
    try { await env.DB.prepare("ALTER TABLE Submissions ADD COLUMN No_Grade INTEGER DEFAULT 0").run(); } catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
    // Notify = 1: students in the requirement's groups get a bell reminder until they submit (the lecturer chooses per requirement).
    try { await env.DB.prepare("ALTER TABLE Submission_Requirements ADD COLUMN Notify INTEGER DEFAULT 0").run(); } catch (e) { if (!/duplicate column/i.test(String(e && e.message))) throw e; }
});

// Group sets: several named sets of groups per class (for different activities). The "Reporting" set is not stored here;
// it is the existing Enrollments.Group_Name / Assigned_Topic. Every other set keeps one row per student in Group_Members.
export const ensureGroupTables = once(async (env) => {
    await env.DB.batch([
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Group_Sets (Set_ID TEXT PRIMARY KEY, Course_ID TEXT NOT NULL, Name TEXT NOT NULL, Created_At DATETIME DEFAULT CURRENT_TIMESTAMP)"),
        env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_group_sets_course ON Group_Sets (Course_ID)"),
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Group_Members (Set_ID TEXT NOT NULL, Student_ID TEXT NOT NULL, Group_Name TEXT NOT NULL, Topic TEXT, PRIMARY KEY (Set_ID, Student_ID))")
    ]);
});

// Practical / major-term activity grades (one row per student per activity). Lecturer-only, notes included.
export const ensurePracticals = once(async (env) => {
    await env.DB.batch([
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Practical_Grades (Grade_ID TEXT PRIMARY KEY, Course_ID TEXT NOT NULL, Activity TEXT NOT NULL, Student_ID TEXT NOT NULL, Score REAL, Max_Score REAL, Notes TEXT, Set_ID TEXT, Group_Name TEXT, Timer_Seconds INTEGER, Elapsed_Seconds INTEGER, Assessment_ID TEXT, Updated_At DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE (Course_ID, Activity, Student_ID))"),
        env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_practical_course ON Practical_Grades (Course_ID)")
    ]);
    try { await env.DB.prepare("ALTER TABLE Practical_Grades ADD COLUMN Criteria TEXT").run(); } catch (e) { /* already there */ }   // JSON [{name,max,score}] per student
    // Criteria templates, shared by one lecturer's classes that have the same course title (title and name compared without capitals or extra spaces).
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Practical_Templates (Lecturer_ID TEXT NOT NULL, Title_Key TEXT NOT NULL, Name_Key TEXT NOT NULL, Name TEXT NOT NULL, Criteria TEXT NOT NULL, Updated_At DATETIME DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (Lecturer_ID, Title_Key, Name_Key))").run();
});

// A locked seat is skipped by auto-assignment (Seat Plan).
export const ensureSeatLock = once(async (env) => {
    try { await env.DB.prepare("ALTER TABLE Enrollments ADD COLUMN Seat_Locked INTEGER DEFAULT 0").run(); } catch (e) { /* already there */ }
});

// Online class days (the default is Onsite, no row): one row per course and date, with an optional proof picture kept in Google Drive.
export const ensureClassModes = once(async (env) => {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Class_Modes (Course_ID TEXT NOT NULL, Date TEXT NOT NULL, Mode TEXT NOT NULL, Proof_File_ID TEXT, Updated_At TEXT, PRIMARY KEY (Course_ID, Date))").run();
    try { await env.DB.prepare("ALTER TABLE Class_Modes ADD COLUMN Meet_Link TEXT").run(); } catch (e) { /* already there */ }
});

// Accomplishment report: the lecturer's saved details. Name and position once per lecturer. A "unit" is a college + department with
// its own chairperson and dean (one report document per unit; a lecturer shared to several colleges or departments has several);
// each course class is assigned to a unit. (Report_Colleges / Report_Course_College of v248 are copied into units once.)
export const ensureReportProfile = once(async (env) => {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Report_Profile (User_ID TEXT PRIMARY KEY, Faculty_Name TEXT, College TEXT, Department TEXT, Position TEXT, Chair_Name TEXT, Chair_Title TEXT, Dean_Name TEXT, Dean_Title TEXT, Updated_At TEXT)").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Report_Units (Unit_ID TEXT PRIMARY KEY, User_ID TEXT NOT NULL, College TEXT NOT NULL, Department TEXT, Chair_Name TEXT, Chair_Title TEXT, Dean_Name TEXT, Dean_Title TEXT, Sort_Order INTEGER)").run();
    await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_report_units_user ON Report_Units (User_ID)").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Report_Course_Unit (Course_ID TEXT PRIMARY KEY, Unit_ID TEXT)").run();
    const old = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'Report_Colleges'").first();
    if (old) {
        await env.DB.prepare("INSERT OR IGNORE INTO Report_Units (Unit_ID, User_ID, College, Department, Chair_Name, Chair_Title, Dean_Name, Dean_Title, Sort_Order) SELECT User_ID || '|' || College, User_ID, College, Department, Chair_Name, Chair_Title, Dean_Name, Dean_Title, Sort_Order FROM Report_Colleges").run();
        const oldMap = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'Report_Course_College'").first();
        if (oldMap) await env.DB.prepare("INSERT OR IGNORE INTO Report_Course_Unit (Course_ID, Unit_ID) SELECT rc.Course_ID, c.Lecturer_ID || '|' || rc.College FROM Report_Course_College rc JOIN Courses c ON c.Course_ID = rc.Course_ID WHERE EXISTS (SELECT 1 FROM Report_Units u WHERE u.Unit_ID = c.Lecturer_ID || '|' || rc.College)").run();
    }
});

// Course syllabus file (kept in Google Drive), learning plan topics and the date -> topic links (many to many).
export const ensureCoursePlan = once(async (env) => {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Course_Syllabus (Course_ID TEXT PRIMARY KEY, File_ID TEXT, File_Name TEXT, Mime_Type TEXT, Updated_At TEXT)").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Plan_Topics (Topic_ID TEXT PRIMARY KEY, Course_ID TEXT NOT NULL, Sort_Order INTEGER, Time_Allot TEXT, Contents TEXT, Questions TEXT, Outcomes TEXT, Activities TEXT, Assessments TEXT, Refs TEXT, Updated_At TEXT)").run();
    await env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_plan_topics_course ON Plan_Topics (Course_ID, Sort_Order)").run();
    for (const col of ['AR_Task', 'AR_Output']) { try { await env.DB.prepare(`ALTER TABLE Plan_Topics ADD COLUMN ${col} TEXT`).run(); } catch (e) { /* already there */ } }   // accomplishment report: specific task + output of the topic
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Plan_Templates (Template_ID TEXT PRIMARY KEY, User_ID TEXT NOT NULL, Name TEXT NOT NULL, Course_Code TEXT, Updated_At TEXT)").run();
    try { await env.DB.prepare("ALTER TABLE Plan_Templates ADD COLUMN Shared INTEGER DEFAULT 0").run(); } catch (e) { /* already there */ }   // 1 = other lecturers may choose or copy this plan
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Plan_Shares (Template_ID TEXT NOT NULL, Lecturer_ID TEXT NOT NULL, PRIMARY KEY (Template_ID, Lecturer_ID))").run();   // plan shared with named lecturers
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Course_Plan_Choice (Course_ID TEXT PRIMARY KEY, Plan_ID TEXT NOT NULL, Updated_At TEXT)").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS Plan_Day_Links (Course_ID TEXT NOT NULL, Date TEXT NOT NULL, Topic_ID TEXT NOT NULL, PRIMARY KEY (Course_ID, Date, Topic_ID))").run();
    // Course Plans are the only plan type: topics/syllabus rows kept under a class id (before Course Plans) are removed, and so are day links to topics that are gone.
    // (The Drive files of those syllabi stay in Drive.) Nothing can write such rows any more, so this finds nothing after the first run.
    await env.DB.batch([
        env.DB.prepare("DELETE FROM Plan_Topics WHERE Course_ID NOT LIKE 'TPL-%'"),
        env.DB.prepare("DELETE FROM Course_Syllabus WHERE Course_ID NOT LIKE 'TPL-%'"),
        env.DB.prepare("DELETE FROM Plan_Day_Links WHERE Topic_ID NOT IN (SELECT Topic_ID FROM Plan_Topics)")
    ]);
});

// A student's new profile photo waits here until a lecturer of the student approves it (worker/avatar.js).
// Status: Pending | Approved | Denied. New_Avatar is the Drive link of the new picture; Users.Avatar changes only on approval.
export const ensureAvatarRequests = once(async (env) => {
    await env.DB.batch([
        env.DB.prepare("CREATE TABLE IF NOT EXISTS Avatar_Requests (Request_ID TEXT PRIMARY KEY, User_ID TEXT NOT NULL, New_Avatar TEXT NOT NULL, Status TEXT NOT NULL DEFAULT 'Pending', Requested_At TEXT NOT NULL, Decided_By TEXT, Decided_At TEXT, Reason TEXT)"),
        env.DB.prepare("CREATE INDEX IF NOT EXISTS idx_avatar_requests_user ON Avatar_Requests (User_ID, Status)")
    ]);
});
