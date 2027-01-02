# CLAUDE.md - map of this repo (read this first, then only the files a task needs)

Cloudflare LMS: vanilla JS front end (`js/`, ES modules, Tailwind built to `tailwind.css`) + Cloudflare Worker + D1 (SQLite) in `worker/`, Google Apps Script (`gas/Code.gs`) for Drive files and email. No framework, no bundler.

## Start of every session (keep it cheap)
- First command: `git pull --rebase origin main` (a stale checkout can miss newer files). Then read only the files the task needs.
- If `docs/TODO.md` is missing after the pull, run `git show origin/main:docs/TODO.md`; if that fails too, say so in one line and ask what to work on. Never guess a task.
- If the user gives no concrete task, or says "next" / "continue" / "what's left": read `docs/TODO.md` first (open ideas, short) and offer its first item. Otherwise ignore it.
- Do NOT read whole: `docs/FEATURES.md`, `README.md` (lines 1-35 only), `tailwind.css`, `worker/worker.test*`, `js/course-scanner*.js`, any file over ~800 lines. Use `grep -n` + Read with offset/limit, and look only at the files the task names or the maps below point to.
- Do not run `phone-check` for Worker-only or docs-only changes; do not paste test logs (run-tests is already quiet).
- One task per session; mention at the end if the session is getting long and a fresh one would be cheaper.

## Rules for every task (full text: README.md lines 1-35, "Working Agreement")
- README.md is small (~28 KB: rules, architecture, deploy checklist, env vars); read lines 1-35 and only other parts you need. Feature history lives in `docs/FEATURES.md` (~105 KB) and per-file front-end notes in `docs/FRONTEND.md`: never read them whole, `grep -n "^## " docs/FEATURES.md` and read the sections for the feature you touch.
- Give full replacement files, brief direct explanations. Plan briefly, work in batches.
- Test first: `sh tools/tests/run-tests.sh` (syntax, eslint, Worker tests on node:sqlite, tailwind check; prints one line per step, full log in /tmp/run-tests.log, `--verbose` for everything). Add `node tools/tests/phone-check.cjs` for UI changes (Playwright, phone width).
- If a new class was used in JS or HTML: `sh tools/build-css.sh`, commit `tailwind.css`.
- Bump the cache name in `sw.js` (`portal-shell-vNN`) AND `APP_VERSION` in `js/version.js` (same value) on every front-end change; run-tests fails if they differ. The running app compares the two and reloads itself on a new version (`js/version-check.js`).
- Update docs in the same commit: add a section for the feature at the END of `docs/FEATURES.md` (what, rules, tests, deploy: Worker / site files / Apps Script / secrets); README only for setup, deploy, env, architecture or standing rules. New standing rule agreed => add it to README Working Agreement.
- Commit and push to `main` after tests pass (`git pull --rebase origin main` first). If push is refused: zip of only changed files, named for the change, with README updated. Commit messages end with the attribution lines the harness gives.
- Reply: what changed, what was tested, what to deploy, one next step.

## Code rules
- Keep existing element IDs. Escape user text: `escapeHtml`, `safeUrl` (`js/html-utils.js`). No `alert/confirm`: use `UI.toast/success/error/confirm` (`js/ui-feedback.js`). An error that blocks the person goes next to the field: `UI.fieldError`, not a toast.
- API calls: `apiFetch` (`js/globals.js`, throws Error with the server message). Session state: `AppState`.
- Modals are full-screen "app pages" on phones: copy `sheet-panel app-page` + `app-page-header` markup from an existing modal. Tap targets >= 44px. Dark mode via `dark.css`.
- Worker route files export `handleX(request, env, path, url, corsHeaders[, user])` and return a Response or `null`; registered in `worker/worker.js` (order matters).
- Auth: `worker/auth.js` `RULES` (`who`, `self`, `mine`, `enrolled`). A route NOT listed is lecturer-only and every id in query/body (`courseId`, `assessmentId`, `submissionId` ...) must belong to the signed-in lecturer (`OWNER_SQL`). New id types need an `OWNER_SQL` entry.
- Tables/columns are created lazily by `ensure*` functions in `worker/schema.js` (never a manual DB step). D1 binds: no `undefined` (use null).
- Names are stored "Last, Given". Dates are GMT+8 for term/exam logic. Terms are `MidTerm` / `FinalTerm` in Submissions, `midterm` / `finalterm` in the UI.
- Privacy: README "Lecturer's Notes: Privacy Rules" and "Exams Tied to a Course Title" must keep holding.
- Secrets: `SESSION_SECRET`, `GAS_SECRET`, `MAIL_SECRET` (Worker secrets); vars `ALLOWED_ORIGIN`, `GAS_WEBHOOK_URL`, `MAIL_WEBHOOK_URL`, `MAIL_WEBHOOK_URL_2` (second mail account, optional; `MAIL_SECRET_2`; secrets fall back to `GAS_SECRET`; `MAIL_DAILY_LIMIT` default 100).

## Worker map (`worker/`)
| File | Owns |
|---|---|
| worker.js | CORS, auth check, order of route files, cron sweep |
| auth.js | token sign/verify, `RULES`, `OWNER_SQL`, ownership checks |
| accounts.js | register, login/logout, password change + reset (emails temp password via GAS), prefs, current term, profile/admin edit, user list/status, year-level advance |
| courses.js | programs, courses CRUD/duplicate/archive, enroll/join/invite, roster, student details, notes, `/api/group-members` |
| course-delete.js | `POST /api/delete-course`: lecturer deletes a class and all its data (password confirm, Drive files to the bin); a new table with a `Course_ID` column is swept automatically |
| seats.js | Seat Plan: `/api/set-seat` (no duplicate seats, lock), `/api/auto-seat` (eye group then last name; `planSeats`) |
| groups.js | group sets: `/api/group-sets`, `group-set(-create/-rename/-delete/-save)`, `student-groups`; `groupNameIn()` used by uploads |
| attendance.js | attendance dates, no-class days, attendance records, participation points |
| student-today.js | `GET /api/student-today`: the student's Today card data (own classes: meets today, no class, online, attendance, first line of today's plan topic; alerts: absences >= 3, recent scores) |
| requirements.js | submission requirements (title, term, category, deadline, who: group set or each student), who has not submitted / late / duplicate, `link-submission` (`Submission_Requirements`, `Submissions.Requirement_ID`); lecturer-only |
| lecturer-today.js | `GET /api/lecturer-today`: the lecturer's bell (own classes that meet today with attendance taken or not, no-class/online, uploads waiting for a grade, requirements not submitted) |
| class-modes.js | online/onsite class days + proof picture (Drive) + Meet link, `Class_Modes` |
| accomplishment.js | accomplishment report data: online days of a period with plan topic task/output, Meet id, unit (college + department, own chair + dean); saved report details (`Report_Profile`, `Report_Units`, `Report_Course_Unit`) |
| course-plan.js | syllabus file (Drive) + learning plan topics + date→topic links (`Course_Syllabus`, `Plan_Topics`, `Plan_Day_Links`); a class that chose a Course Plan reads topics + syllabus from it (read-only, `Course_Plan_Choice`); Course Plans themselves (course id `TPL-...`) are edited here incl. syllabus upload |
| programs.js | Registration List admin (Admin only): `/api/programs-admin`, `program-update` (rename follows into Users and class `Target_Course`; hide = `Programs.Hidden`), `program-delete`; adding a code, `programs-import` (paste/CSV list) and the public list (hidden left out) stay in courses.js |
| plan-templates.js | Course Plans, the only plan type (Manage > Course Plans): list/create/rename/delete (refused while used), share with all lecturers (`Plan_Templates.Shared`) or named ones (`Plan_Shares`), private by default, `plan-choose` (a class picks one of its lecturer's or a shared plan, or none), `plan-copy` (copy a shared plan to a private one) |
| scores.js | assessments, scores (capped at max; extra points can carry to a second assessment: `Carry_To`; two bonus sets per assessment: `Assessment_Bonus`, `/api/assessment-bonus`; `effectiveScores`), `/api/student-summary`, `/api/class-summary` |
| practicals.js | practical / major-term activity grades with criteria, notes + timer (`Practical_Grades`), optional copy to an assessment; lecturer-only |
| uploads.js | submissions: upload (single + chunked), grade, `update-submission`, `default-upload-term`, `class-submissions` (all uploads of a class), uploader checks |
| exams.js, exam-session.js, exam-photos.js, exam-scan-results.js, exam-sets.js (Worker copy of js/exam-sets.js; keep in sync) | exams, class exams, attempts, secure mode, photos, scan results merged into exam results |
| scan-sheets.js, scan-grade.js, grading.js | scanned answer sheets, sessions, grading, student sheet review |
| messages.js | Inbox: direct student<->lecturer threads with files (`Conversations`, `Conv_Members`, `Messages`, `Message_Files`; `/api/inbox`, `inbox-unread`, `message-contacts`, `conversation(-start/-read)`, `message-send`, `message-delete`, `message-file`, `conversation-files`, `message-report`, Admin `message-reports`/`message-report-handle`); design in `docs/MESSAGING-DESIGN.md` |
| connections.js | Colleagues (lecturer to lecturer): `Connections` pair rows pending/accepted/blocked; `/api/colleagues`, `colleague-search/-request/-respond/-remove/-block` (lecturer-only, not in RULES); `canChat` (colleagues, or an Admin unless blocked) is used by messages.js for lecturer-lecturer chats |
| push.js | Web Push: `push-key/-subscribe/-unsubscribe`, `sendPush` (aes128gcm + VAPID via WebCrypto), `Push_Subscriptions`; on only when `VAPID_PUBLIC_KEY` + `VAPID_PRIVATE_KEY` exist; called from messages.js and connections.js |
| group-chats.js | Group chats: one chat per group of a group set, switched on per set (`Group_Chats_On`, `/api/group-chat-status/-enable/-join`); members follow the group (`Conv_Members.Left_At`), the class lecturer is an `observer` until "Join chat"; `syncGroupChatsFor` runs from the inbox; chats use `Conversations.Kind='group'` and `Messages.Kind='system'` lines |
| announcements.js | Bulletin: one-way posts to a class or all own classes (`Announcements`, `Ann_Reads`, `Ann_Files`; `/api/bulletin`, `announcement-post/-read/-pin/-delete/-file`), pinned, expiry, "seen by N of M"; `bulletinUnread` feeds `/api/inbox-unread` |
| avatar.js | profile photo change: lecturer at once, student = request in `Avatar_Requests` until a lecturer of the student (or an admin) approves; `pendingRequestsFor` feeds the bell (`photoRequests`); the "is this my student" check is here, not in `OWNER_SQL` |
| gas.js | `callGas` / `gasUrl` (Drive script: upload/read) and `callMail` (mail scripts, original `gas/Code.gs` works: password + reminder emails; quota estimated from `Mail_Log` when the script has no `quota`) |
| schema.js | all `ensure*` table creation; shared.js: helpers (term, lockouts, `runInChunks`); join.js, roles.js, password.js, http.js, constants.js, site-settings.js, term-sweep.js |

## Front-end map (`js/`; `app.js` initialises modules, `router.js` hash routes, `components*.js` = HTML templates)
- Messages: push.js (Inbox row "Turn on notifications"; `sw.js` shows the alert), colleagues.js (Inbox > Colleagues button `#colBtn`: find a lecturer, requests, message, remove, block; `Colleagues.list()` feeds the plan Share screen "My colleagues"), message-reports.js (Manage > Message reports, Admin), bulletin.js (a class's announcements inside the Inbox: student list, lecturer posts + form; `channels()` builds the list rows), ios-zoom-guard.js (iPhone: reset page zoom after a field loses focus; every field is 16px in styles.css, phone-check fails on a smaller one), file-save.js (download a base64 file from the API), inbox.js (envelope button `#inboxBtn` + badge; ONE list of chats + class announcements with a search bar, thread with read receipts, tap-the-header details page: members, files, report; follows the keyboard via visualViewport; 5 s thread poll, 20 s list poll, 30 s badge poll).
- Auth/profile: profile-photo.js (Change photo, student request status, lecturer review screen; bell item `data-photo-review`), auth.js, components-auth.js, forgot-password.js, password-requests.js, profile-edit.js, edit-student.js, terms-consent.js.
- Dashboard / class list: course-dashboard.js (course cards, **upload form logic**), student-today.js (student bell dropdown + shared `BellUI`/`openBellDropdown`), lecturer-today.js (lecturer bell: classes today, waiting to grade, reset requests, unsaved), components-dashboard.js (dashboard + student summary + submit/history/My Groups modals), dash-nav.js, card-more.js (menu shortcuts), duplicate-course.js, year-advance.js, current-term.js.
- Class screen (lecturer): course.js (main click handlers, student summary open), course-class.js (roster, **submission history cards**), components-class.js (class template, Course Actions menu: tiles come from course-menu-model.js, shared with card-more.js, Record Scores/Groups/Edit-upload modals), course-attendance*.js (+ attendance-outbox.js: marks kept on the phone while offline, synced later), class-mode.js (online/onsite row on the attendance screen, Meet link button), accomplishment-report.js + accomplishment-model/-docx/-pdf.js (Manage > Accomplishment Report: Word + PDF), registration-list.js (Manage > Registration List: Admin edits, hides, deletes codes), course-plan.js (Course Plan page + "Topics today" row; plan-file.js reads an uploaded CSV of topics), plan-templates.js (Manage > Course Plans: write once, share or keep private, copy shared ones; a class only chooses), course-recitation.js, course-activity-caller.js (Activity caller: draw or pick a group or student from a group set, no repeats, then Grade with timer; Saved grades button), course-practical.js (Grade with timer screen: countdown, grade, notes, copy to an assessment; opened from the caller), practical-review.js (Saved grades: criteria + points per activity), course-roster-tools.js, lecturer-notes.js, class-invite.js.
- Scores/grades: course-scores.js (Record Scores, group fill), course-summary.js (Class Summary; Class Grade (view) button), class-grade-calc.js + class-grade-view.js (Summary BQ..BU of the Excel file on screen + PLV 1-5, sortable; attendance and participation out of 100, like quizzes), grade-base.js (`onBase`, used only by the export), class-grade-export.js + class-grade-template.js (ExcelJS), participation.js.
- Seat Plan: course-seats.js (modal in components-class.js, tile in the Course Actions menu and card-more.js); seat-map.js (classroom floor plan: student view = own seat only; lecturer view = landscape photo boxes + attendance taking).
- Groups/uploads: upload-grading.js (Submissions: all uploads of a class in one list, grade inline, "Also record in" copies the grade to Record Scores, link to a requirement; search, collapsible filters incl. group + sort, class + group on each row), upload-requirements.js (Requirements tab: deadlines, who has not submitted, duplicates; requirement-reminder.js: class-wide copy-message + one email per student), course-groups.js (lecturer Groups screen), my-groups.js (student screen), submission-edit.js (lecturer edits an upload).
- Exams: exam-builder*.js (+ exam-ai-prompt.js: copy-able AI instruction for the CSV import layout), course-exam.js (exam list, class assign, manager; merges the next four) + course-exam-results.js (Results, essay marking) + course-exam-print.js (export, Print dialog) + course-exam-present.js (presentation) + course-exam-accessible.js (student full-screen exam), components-exam.js, exam-secure.js (+ face-liveness.js: the face check before every exam; vendor/face-api), exam-sets.js, exam-share.js, exam-print.js, exam-review.js, exam-photo-review.js.
- Scanner/OMR: course-scanner*.js, course-scan-*.js, omr-*.js, scan-*.js, sheet-print.js, student-sheet-viewer.js, components-scanner.js.
- Shared: student-status.js (UD/Dropped/Graduated rules; mirrors worker/constants.js), globals.js, html-utils.js, ui-feedback.js (toasts: stack, timer, Undo/Redo; `UI.fieldError`), form-ux.js (floating labels, blur checks, error summary, number keypads), empty-state.js (`emptyState()`: one look for empty lists), date-utils.js, a11y.js, theme.js, skeletons.js, pwa.js, version.js + version-check.js (new-version check: reload on deploy), (+ `sw.js`, static `manifest.webmanifest`, `icons/*.png`, `tools/make-icons.cjs`).

## Where to look for a feature (section of `docs/FEATURES.md` to read, then the files)
- Group sets, Upload form/term default/edit uploads, Lecturer uploads, Password reset by email, Grade base 100, Extra credit, Scanned sheets in results, Student review of scan: the last sections of `docs/FEATURES.md`.
- Roster/enrollment/invites: "Enrolling...", "Invite codes...", "Class roster tools". Terms: "Academic Year and Semester", "Current Academic Term". Exams: "Exam question types...", "Exam time limit...", "Secure exam mode...". Scanner: "Scanner: ...", "Review screen". Setup/deploy (in README.md): "Testing and Deploy Checklist", "Environment Variables".
- Use `grep -n "^## " docs/FEATURES.md` to find the rest; read with an offset/limit. Staying in README.md: Development Directives, Lecturer's Notes privacy rules, Exams Tied to a Course Title.

## Tests (`tools/tests/`)
- `worker.test.mjs`: the harness + the oldest blocks; the newer feature blocks (from "Participation rule" on) live in `tools/tests/worker-blocks/*.mjs` (run in order, same database; each file is `export default async function run(h)` and destructures what it needs from the harness `h`: `call, ok, sql, env, L1, l2, s1, U, ce`; new blocks go into the file of their area, or add a file to the list at the end of worker.test.mjs). Blocks per feature (`// ---- Name`), harness helpers `call(method, path, {token, body})`, `ok(name, cond, detail)`, `sql` (node:sqlite), `signToken(env, userId)`, tokens `L1` (lecturer of C1), `l2.j.token` (other lecturer). Test tables are declared at the top of the file: add new columns there. Mock Drive/GAS by replacing `globalThis.fetch` and setting `env.GAS_WEBHOOK_URL`; restore afterwards.
- `phone-check.cjs`: Playwright at phone width, checks CSP, missing Tailwind classes, sideways scroll, script errors. `omr-check.cjs` for the scanner (`--omr`).

## Known gaps and open ideas
`docs/TODO.md` is the one list of known gaps (README "Known Gaps & Planned Work" points to it). When you find a gap or leave something unverified, add a line there; when a gap is built, remove the line and record it in `docs/FEATURES.md`.

## Recent changes
History lives in `docs/FEATURES.md` (newest sections at the end: `grep -n "^## " docs/FEATURES.md | tail -20`). Do not copy history into this file.

## Keeping this file useful
Update this map in the same commit when a file is added, renamed or changes responsibility, or when a standing rule changes. Keep it under ~120 lines: it is an index, not documentation.
