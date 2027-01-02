# Feature and update notes (moved from README.md; newest last)

Add a new section here for every feature or change (what, rules, tests, deploy notes).

## Recent Feature & Security Updates
* **Student course summary header:** the small heading is the course code (instead of "My Course Summary") with the title under it. Seat, Group and Topic sit on one line, each label above its value; a long group name or topic slides back and forth so it can be read in full (the topic pop-up is gone; the group still opens its members list). Submission History is a full-screen page on phones like Submit Document (`js/components-dashboard.js`, `js/course.js`, `js/student-summary-ui.js`, `styles.css`).
* **Class screen header:** the "Class Roster & Attendance" heading is gone; the schedule day and time, room, target audience badge and the edit (pencil) button now sit at the right of the blue header bar (`js/components-class.js`; the button keeps id `editRoomBtn`).
* **Student list sorting:** the class roster (attendance tab) and the Add Student list have a sort drop-down: Default order (as before), Name (A-Z) or Student number (numbers compared as numbers, blanks last). The choice is kept on the device (`localStorage` key `student_sort`). Sorting only moves rows; saving and filtering are unaffected (`js/course-roster-tools.js`, `js/components-class.js`, `js/course-class.js`, `js/course.js`).
* **Attendance unsaved indicator:** the orange dot on Save All and the "Unsaved changes" label are hidden unless the date on screen has unsaved changes or this device keeps a draft for another date; they used to show all the time (`js/course-attendance.js`, `js/components-class.js`).
* **Password reset:** `POST /api/reset-student-password` only resets a student account (never a lecturer's) to a random 10-character temporary password, returned once and shown to the lecturer; it is no longer `123456`. API responses also carry `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer` and `Cache-Control: no-store`.
* **HTML escaping:** every `innerHTML` template was audited. The remaining unescaped values (error messages shown in lists, roster print table cells and title, program line, program drop-down, score cells, linked-exam dates) now use `escapeHtml()`; the rest were already escaped.
* **Attendance writes:** `POST /api/attendance` and `/api/attendance/single` update each student's row or add it (`upsertAttendance`), in one database transaction, so a failed save leaves the day unchanged and existing rows keep their ids. The bulk call still treats the list as the whole day: students missing from it are removed.
* **Password storage (`worker/password.js`):** passwords are stored as salted PBKDF2-SHA256 (`pbkdf2$rounds$salt$hash`, 10,000 rounds by default so a sign-in stays under the free plan's 10 ms CPU limit; set the variable `PBKDF2_ITERATIONS`, up to 100000, on a paid plan). Older unsalted SHA-256 hashes still sign in and are replaced by a salted hash at that person's next sign-in. Sign-in looks the account up by identifier and then verifies the password; never compare a hash in SQL.
* **Server-side authorization (`worker/auth.js`):** `POST /api/login` returns a signed token (HMAC-SHA256, 7 days) that `apiFetch` sends as `Authorization: Bearer ...`. Every `/api` request passes one gate: it checks the token, reads the user's role and `account_status` from `Users` (so a suspended account or changed role works at once), applies the route's rule from `RULES` (`public`, `any` signed-in, or `lecturer`; a route that is not listed is lecturer-only), makes students use only their own ids (`self` / `mine` fields) and enrolled courses, and makes a lecturer touch only their own courses, assessments, exams, class exams, submissions and scan sheets. The gate stays **off** until the Worker secret `SESSION_SECRET` (16+ random characters) is set: `wrangler secret put SESSION_SECRET`, or Cloudflare dashboard > Worker > Settings > Variables and Secrets. Do not put it in `wrangler.toml`. After it is set, anyone signed in from before must sign in again. New routes must be added to `RULES` in `worker/auth.js`.
* **Exam date windows and participation points:** a class exam's From/To dates (date only) are compared with today's date in the visitor's timezone (default Asia/Manila), not UTC, so an exam opens at local midnight and closes at the end of the last local day (`isWithinScheduleWindow`). `POST /api/add-participation-points` adds points in a single SQL statement, so two quick taps no longer overwrite each other.
* **Class summary in one call and database indexes:** `GET /api/class-summary?courseId=` (lecturer, own course) returns the course terms, no-class sessions, and each enrolled student's attendance records and assessment scores in five queries; `js/course-summary.js` uses it and falls back to one `/api/student-summary` call per student if the Worker does not have it yet. The Worker also creates plain indexes on Attendance, Enrollments, Assessments, Assessment_Scores, Submissions, Course_Sessions and Courses, and four on Users (username, email, phone, student number, so sign-in is an index lookup instead of a table scan) on first request (`ensureCoreIndexes`; a missing table is skipped and retried at the next Worker start).
* **Sign out after a password change:** `POST /api/change-password` and `POST /api/reset-student-password` set `Users.Password_Changed_At` (column added automatically), and the gate rejects any token issued before it ("Your password was changed. Please sign in again."). Changing your own password returns a fresh token that `js/auth.js` stores, so only your other devices are signed out. A reset signs the student out everywhere.
* **Class Grade export (`js/class-grade-export.js`, `js/class-grade-template.js`):** Class Summary has a **Class Grade (.xlsx)** button that downloads the lecturer's CLASS GRADE workbook (Midterm, Final Term and Summary blocks, same look and formulas). The template is stored as base64 in `class-grade-template.js` (the front end can only deploy `.html`, `.css`, `.js`); to change the layout, replace that string. ExcelJS 4.4.0 is loaded from jsDelivr (cdnjs as fallback) only when the button is used. Students are listed A-Z; a student who is not Active gets the status in Remarks. Per term: Written, Narrative and Individual assessments fill the 9 written-output slots, the performance block starts with **Attendance** and **Participation**, then Performance and Report fill the remaining slots (date order, labels = titles, perfect score = 100: every output is converted to a base of 100, see Grade base 100), and Major Exam scores are added into the exam column. Attendance = present + half of late + excused, out of the term's class days (excused count as attended); Participation = total points, worth at least 1 point per class day (perfect score = the term's class days, raised to the highest points earned if a student has more; editable in row 5). A term without class days (no term dates) leaves both slots out with a warning. If a block has more outputs than slots (9 written; 9 performance minus the two above), the extras are left out and a warning toast lists them. Ratings, 30/30/40 weights, term grades and the final grade are the template's own formulas, recalculated when the file opens.
* **`worker/schema.js`:** every table, column and index the Worker creates for itself (`ensureScanTables`, `ensureLoginTable`, `ensureAccessibleExamTables`, `ensureManualMarksColumn`, `ensureYearAdvanceTables`, `ensureLecturerNotes`, `ensureReactivationColumns`, `ensureCoreIndexes`, `ensureCourseRoom`, plus the `EXTRA_COLUMNS` list). `worker.js` imports and calls them; add any new self-created table or column here, not in `worker.js`. Moved without changing the SQL.
* **Sign-up limit:** `POST /api/register` counts every attempt (successful or not) per address (`reg:ip:`, default 60 per hour, change with the optional variable `REGISTER_MAX_PER_IP`) and per student number (`reg:sn:`, 5 per hour) in the `Login_Attempts` table, using the same helpers as the login lockout (`loginLockedFor` / `loginFailed` now take a window). Over the limit it returns 429 with "Too many sign-up attempts". The Worker also rejects a password outside 6 to 200 characters, overlong text fields, and a profile photo over about 6 MB; the sign-up form now shrinks the photo to 1024 px JPEG (about 150 KB) before sending (`AuthModule.photoToBase64`).
* **Security hardening:** (1) the Apps Script web address was reachable by anyone who knew it (it is in this public repo) and could write to and read from the Drive folder, including saved answer sheets. Set a `GAS_SECRET` Secret in the Worker and the same value as a `SECRET` script property in the Apps Script project (Project Settings > Script properties), then deploy a new version of the web app: the Worker sends it as `?key=` and `gas/Code.gs` refuses requests without it (until the property is set, both sides keep working as before). (2) The catch-all error handler no longer sends internal error text (table and column names) to the browser; details go to the Worker log. (3) `_headers` adds `X-Content-Type-Options`, `frame-ancestors 'self'` / `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` (camera for the scanner only) and HSTS on Cloudflare Pages. No full Content-Security-Policy yet: Tailwind's CDN script needs inline styles and scripts, so a strict one needs the Tailwind build step first.
* **Shared helpers:** every file uses `escapeHtml` from `js/html-utils.js` (five files each had their own weaker `esc` that missed `'` and backticks; they now import it as `esc`). `js/download-utils.js` holds the one `csvCell` (formula-safe, always quoted), `downloadBlob` and `downloadCsv` (adds the byte-order mark), used by Class Summary CSV, Class Grade export, exam results CSV and the Exam Builder export/template. New code must import these instead of copying them.
* **Cleanup:** the unused `localStorage` key `user` is no longer written (the app reads `portal_user`; logout still removes any old `user` copy), and a stray comment was removed from the end of `worker/worker.js`.
* **CORS:** the Worker never falls back to `*`; an unknown origin gets the primary allowed origin (`ALLOWED_ORIGIN`, comma-separated list allowed).
* **Network handling:** `apiFetch` has a 30 s timeout, retries a failed read once, and shows offline / unreachable messages.
* **Scan Answer Sheets (OMR):** Lecturers can print a bubble answer sheet, have students shade it, then scan the sheets (live camera with automatic capture, the phone camera, or photos from the library) to record scores automatically. The student shades their number (00-0000), the system finds the matching student, shows the score with a photo overlay for checking, and saves to the assessment in Record Scores. It uses `/api/exams`, `/api/assessments`, `/api/class-exams` and `/api/course-details`, and saves through the scan endpoints below (the Worker must be redeployed). Saved sheets (the scanned answers) are stored for later review and manual correction (tab **Saved Scans**). Accuracy depends on a flat, well-lit photo showing all four corner squares.
  * New D1 tables, created automatically by the Worker on first use (`ensureScanTables`): `Scan_Sessions` (one per assessment: key, bonus flags, size) and `Scan_Sheets` (per student: `Original_Answers`, `Answers`, `Score`, `Edited`).
  * `GET /api/scan-sheets/photo?sheetId=` returns one saved photo as base64 (read from Drive through the Apps Script `read` action, so **`gas/Code.gs` must be redeployed**). `Scan_Sheets.Photo_Layout` is `rect1` for straightened photos (added automatically). `Scan_Sheets.Photo_File_ID` holds the Google Drive file id of the sheet's photo (Drive path `Scan Sheets/<course>/<session>/scan_<sheet>.jpg`, uploaded through the Apps Script web app). Re-saving the same capture keeps its photo; a different capture replacing the sheet clears it. The Drive folder must be viewable by lecturers (same requirement as profile photos) for the viewer to load the thumbnail.
  * Duplicate protection: one saved sheet per student per assessment. Each captured sheet has a `scanId` (stored in `Scan_Sheets.Scan_ID`, column added automatically). `POST /api/scan-sheets/save` answers per sheet: written (new student, same `scanId` re-sent, or `replace: true`), `unchanged` (a saved sheet with identical answers), or a `conflicts` entry (different answers, nothing written) that the app shows as **Replace the saved sheet** / **Keep saved, discard this**. `removals: [{studentId, scanId}]` undoes an upload when the sheet is later assigned to another student. The app also flags two sheets for the same student on screen and holds both back.
  * New endpoints: `GET /api/scan-sessions?courseId=`, `GET /api/scan-sheets?sessionId=`, `POST /api/scan-sheets/save`, `POST /api/scan-sheets/correct`, `DELETE /api/scan-sessions` (removes stored sheets only; recorded scores stay). Deleting an assessment also deletes its saved scans.
* **Student Dashboard Accessible Exam Portal & Read-Aloud Engine:** Students automatically see their **Assigned Accessible Exams** directly on their dashboard after logging in. Powered by the native Web Speech API (`window.speechSynthesis`), it tracks local storage drafts and reads aloud assigned exams, questions, bonus indicators, and choices. It features **strict Tab/Shift+Tab focus-trapping**, specific audio instructions when focusing on buttons, and a **double-press `Enter`/`Space` safety mechanism** to lock answers, navigate between questions, and submit exams. Supports keyboard shortcuts (`1-9`, `A-D`, Arrow keys, `R`, `Q`, `Enter`, `Space`, `Tab`).
* **Downloadable CSV Exam Template & Format Guide:** Lecturers can click **Template** in the Exam Builder header to download a sample `.csv` formatted for Excel or Google Sheets.
* **Class Exam Linking, Date Window Scheduling & Per-Student Access Control:** Lecturers can link any exam from the global `Exams` table to a specific class (`Class_Exams`), configure `From Date` and `To Date` schedules to automatically open and close the exam for that class, and toggle checkboxes (`Exam_Assignments`) to enable or disable the exam for individual students (with a quick-select filter for `Legally Blind` students and an explicit "Re-open Exam (Reset)" control).
* **Auto-Recording Exam Scores & Capped Bonus Questions:** Lecturers can append bonus questions or mark existing questions as bonus inside Manage Exams (`POST /api/exams/update` or via CSV column 6). Upon student exam submission (`POST /api/submit-accessible-exam`), the edge worker calculates `finalScore = Math.min(maxScore, rawScore + bonusScore)` so that the total score never exceeds the maximum score, and automatically records the grade into `Assessment_Scores` under the linked assessment name in Record Scores.
* **Student Disability Tagging (`Legally Blind`):** Instructors can tag or update a student's disability status (`Legally Blind`) from the Class Roster's Manage Student modal (`POST /api/update-student-info`), and students can select it during registration. Students tagged as `Legally Blind` display a distinct accessibility badge and are prioritized in roster and summary sorting.
* **Narrative, Individual and Report Grading:** Lecturers can record grades for Written Output (Narrative, Individual) and Performance Output (Report) as regular assessments in the Record Scores modal, alongside Quizzes/Long, Tasks and Major Exam.
* **Class Summary & Record Scores:** Added a Class Summary modal (searchable, term-filtered table with CSV export that neutralizes spreadsheet formula injection) and a Record Scores modal to the course menu.

* **Phone dialog layouts:** Large panels are full screen and short actions are bottom sheets on phones (see Dialog Layout Conventions). Back closes the top dialog, swipe down closes a sheet, page scroll is locked behind dialogs, and sheets respect the iPhone safe area.
* **Attendance Dates & Save All:** Lecturers can change, delete or merge attendance dates. The roster uses one **Save All** button with an unsaved-changes indicator and local drafts; per-student saving was removed.
* **UI feedback & loading states:** Toasts and a confirm modal replace browser alerts, and skeleton placeholders replace spinners on major screens.

## Scanner: layout is read from the photo, regression check
- **Cause of "exam set and student number are not read":** the student number grid, the SET row and the first answer column sit lower on a sheet printed with sets than on one printed without (`omr-sheet.js` `geoOf`). The set count the scanner assumed is saved per device (`getSetCount`), so a sheet printed on one device and scanned on another, or printed with a different number of sets, was read at the wrong place: the student number came out wrong or with `?`, the SET circle blank, while most other answers still looked fine.
- **Fix (`js/omr-scan.js`):** `detectGeo` checks the 60 printed rings of the student grid at the assumed layout; when they are not there (score under 0.85) and the other layout fits clearly better, it reads that layout instead (`result.layoutChanged`, `result.geo`). `countSetCircles` counts the SET circles actually printed (`result.setsPrinted`). The review and the overlay use the layout that was read. A matching sheet is read as before.
- **Sets guard (`js/course-scanner.js` `rowFromResult`):** a sheet with more SET circles than Exam sets in the Scan setup is not graded (it would use a missing key); the row says to choose that number in Exam sets and scan again.
- **Check:** `node tools/tests/omr-check.cjs` prints real sheets (`buildSheetHtml`), shades 12-3456, a SET circle and answers, makes a perspective "photo" with uneven light and noise, and reads it with the real scanner, for matched and mismatched set counts (plain and mixed sheets, two tilts). `sh tools/tests/run-tests.sh --omr` runs it with the other checks.

## Site icon
- Admin tools > **Site icon** (Admins only): choose a picture, it is cut to the centre square and saved as a 192 x 192 PNG (`js/site-icon.js`, `POST /api/site-icon`, table `Site_Settings`, created by the worker). `GET /api/site-icon` is public; every device applies it to the tab icon and the home-screen (apple-touch) icon at start and keeps a copy in `localStorage` (`site_icon_v1`). "Use default" returns to the Drive icon in `index.html`. The same picture is also the **app icon when the portal is installed**: `js/pwa.js` (`PWA.useSiteIcon`) rebuilds the manifest blob (192 and 512 icons plus a maskable one on white) and the apple-touch icon from it, at start from the saved copy and again when the server answers; "Use default" returns to the built-in icon. The picture is stored at 192 px, so the 512 icon is enlarged. An app that is already installed keeps its old icon until it is removed and added again (Android may refresh it after a few days; iPhone reads the icon only when the app is added to the Home Screen).

## Terms and Conditions, and the camera notice
- **`terms.html`:** plain static page (light and dark) with the terms of use. Clause 4 covers the camera during examinations: photographs for exam integrity, who sees them, how long they are kept. It deliberately does not state how often photos are taken, so the interval can change per exam or per risk without changing the terms. Cached by `sw.js` (`SHELL`).
- **Checkbox:** the sign-in and registration forms have a required "I have read and agree to the Terms and Conditions" box linking to `terms.html`. `js/terms-consent.js` remembers the tick on the device under `terms_agreed_v1`; raise the number in `TERMS_KEY` when the terms change in an important way and everyone is asked again. The check is in the browser only (not stored on the server).
- **Start exam and face verification (`js/exam-secure.js`):** the exam notice has one **Start exam** button (no interval, no "allow camera" wording). A device that already allowed the camera (permission API, or the `exam_camera_ok` flag where Safari cannot query it) goes straight into the exam. Otherwise a full-screen **Face verification** step opens: **Allow camera**, a live preview with an oval, **Take photo**, a check, then the exam starts. The check looks inside the oval for a dark, bright or blank picture and, where the browser has `FaceDetector` (Chrome on Android), for exactly one face in the oval; it is not face recognition and iOS Safari only gets the light check. A failed check shows what to fix and **Retake photo**. Cancel returns to the exam list.

## Admin role and who sees exam photos
- **Admin:** the first Admin is set by hand in D1: `UPDATE Users SET role = 'Admin' WHERE Username = '...'`. After that, an Admin changes any user's role in **Admin tools > Manage Users** (a **Role** dropdown on each card: Student, Lecturer, Admin; `POST /api/update-user-role`, `handleRoles` in `worker/roles.js`). Rules: Admins only (403 otherwise); you cannot change your own role (so there is always an Admin); a lecturer who still owns classes cannot become a student. The person sees the new role after signing in again (the server applies it at once). The card's existing role badge shows the role. An Admin is a lecturer with extra access (`worker/roles.js`: `isLecturerRole` accepts `lecturer` and `Admin`, `isAdminRole`). Sign-in returns `role: 'Lecturer'` plus `isAdmin: true`, so the front end treats an Admin as a lecturer; the profile shows "Admin". The role is read from the database on every request, so a change applies at once. An Admin's own classes work like any lecturer's.
- **Manage Users filters:** four dropdowns under the search box: role (Students, Lecturers, and Admins for Admins only), program course, year and section. The course/year/section choices come from the users on the list; they combine with the status chips and the search box. They reset when the page closes.
- **Stale sessions:** the role is saved on the device at sign-in, so `js/session-role.js` asks `GET /api/me` once at app start and reloads if the role or the Admin flag changed (this is also why a role set in D1 or by an Admin shows up without signing in again).
- **Exam photos:** the initial photo (`Kind 'start'`, the face verification photo when the student went through verification, else one taken when the exam starts) is the only photo a lecturer gets, one picture per student with no gallery: Results shows a **Face photo** button per student and Manage Student > **Review exam photos** shows one picture per exam (`ExamPhotoReview.renderInitial`). The server returns `limited: true` and only `start` photos; fetching a periodic photo (`Kind 'check'`) by id returns 403 for a lecturer. Admins get the full gallery (Results > **All photos**, per-student Photos (n), Manage Student).
- **Admin tools > Exam Photos (Admins only, `#openAdminPhotosBtn`):** every class with photos from all lecturers (search by class or lecturer), then the class's exams, then the full gallery. Routes: `GET /api/admin-exam-photos` (classes) and `?courseId=` (exams); the handler refuses a lecturer with 403. `GET /api/exam-photos` has `adminAny` in `worker/auth.js` RULES, so an Admin skips the class-owner check on it; lecturers keep it.
- **Face verification photo:** kept in `ExamSecure.verifyShot` and sent as the `start` photo when the exam begins (`ExamSecure.initialPhoto`).

## Dashboard Navigation
- **Phones:** a bottom tab bar (`#dashTabBar`, rendered by `DashboardUI.renderTabBar`) switches between Courses, New, Admin and Profile (students: Courses and Profile). The profile drawer is a full-screen page on phones and the tab bar stays visible under it. The "New Course" floating button is hidden on phones because the New tab replaces it.
- **Pages with tabs:** on phones the dashboard pages `#adminPage`, `#ccModal` (Create Course), `#apModal`, `#muModal`, `#cpModal` (Change Password) and `#profilePanel` all stop above the bottom bar (CSS in `styles.css`), so the tabs stay visible and usable. `dash-nav.js` keeps the `PAGES` table (page, its tab, its close button): a tab closes every open page, then opens its own, and the tab of the open page is highlighted. `a11y.js` lists them in `DASH_PAGES`. 
- **Install banner:** `#installBanner` sits at z-index 44, below the pages and the tab bar, and on phones is lifted above the tab bar (`styles.css`), so it can never block the tabs. The profile page keeps its close button on phones as a second way out.
- **Admin Tools page (`#adminPage`, lecturers):** a tile page holding Create Course, Registration List and Manage Users. The tiles keep their old IDs (`openCreateCourseModalBtn`, `openApModalBtn`, `openMuModalBtn`), so the existing handlers in `auth.js` still open the modals. It opens from the Admin tab on phones and from the **Admin tools** button in the header on a PC (the bottom tab bar is phone-only; the header button carries the same red count of password reset requests).
- **Search and filter:** a search box shows above the course list (lecturers with 3+ courses, students with 4+). Lecturers also get day chips (All, Today, and each day that has a course). Cards carry `data-course-card`, `data-search` and `data-day`.
- **Dialog stacking:** `a11y.js` ranks open dialogs by z-index and makes everything below the top one inert. Dialogs created in JavaScript (`UI.confirm`, the sheet header dialog, the toast host) set `style.zIndex` inline, because the Tailwind CDN builds arbitrary classes such as `z-[300]` a moment late and a dialog read too early could be ranked under a page and left unclickable. `a11y.js` also re-ranks 120 ms after any element is added. Any bottom bar that must stay usable under a full-screen page must sit outside `<main>`, as a sibling of the pages (`#classTabBar`, `#dashTabBar`), and be listed in `a11y.js`.
- **Lecturer course cards:** each card shows chips (student count, today's attendance on the class day, nearest exam period within 14 days) and a shortcut row (Attendance, Scan, Scores). A shortcut link carries `data-intent`; `dash-nav.js` passes it to `CourseFab.goWith`, which waits for the class screen and opens that page. The counts come from `GET /api/my-courses` (`StudentCount`, `TodayMarked`; the client sends `today=YYYY-MM-DD` in its local time). Without the new Worker the chips for those two simply do not show.
- **Header:** on phones `#dashHeader` slides away on scroll down and returns on scroll up (not while the search box has focus).
- **Student home:** an overview strip (Enrolled, Exams to take, Absences) whose tiles scroll to their section; enrolled cards show present/absent counts and the nearest exam period. The counts (`Att_Present`, `Att_Late`, `Att_Excused`, `Att_Absent`) come from `GET /api/my-courses` for students; without the new Worker the chips are simply not shown. Student tabs: Courses, Exams, Browse (scroll to `#studentExamsSection` / `#studentAvailableSection`) and Profile.
- **Snackbars:** creating a course, adding to the registration list, enrolling, uploading a submission, and updating details or password now also show a bottom toast (`UI.success`); the inline messages stay.
- **Profile details:** the Update Details dialog is gone. The profile page shows the details form (`#updateDetailsForm`, fields `.ud-field`) read-only with an Edit button. `js/profile-edit.js` handles Edit and Cancel, and on Save asks for the password in a small dialog only when something changed (no change: "No changes to save"). The password goes into the hidden `#udPassword` and the existing submit handler in `auth.js` saves it, then fires `profile-saved`.
- **Course filter:** the day chips always show Monday to Sunday, and Create Course offers Sunday.
- Logic lives in `js/dash-nav.js`; markup in `components-dashboard.js`; cards in `course-dashboard.js`; styles in `styles.css`.

## Forms and Sign-in on Phones
- Create Course, Registration List (`apModal`), Update Details and Change Password open as full-screen pages on phones (`sheet-panel app-page`, back arrow, sticky `.form-save` button above the keyboard). From 640 px up they stay centered dialogs. IDs and close buttons are unchanged.
- Login and Register are full-screen on phones (`.auth-screen`), with `autocomplete`, `inputmode` and `enterkeyhint` set so password managers and keyboards behave.
- Every text field (input, select, textarea) is 16 px on touch devices (`@media (hover: none) and (pointer: coarse)` in `styles.css`), because iOS Safari zooms the page into any smaller field. The viewport is not locked (no `maximum-scale`), so users can still pinch-zoom. `sw.js` cache version is now `portal-shell-v3` so the new `styles.css` is picked up.
- `js/app-feel.js`: a light vibration on primary controls (touch only; iOS has no vibration API) and scrolling the focused field into view when the keyboard opens. Buttons get a small press animation (zero-specificity rule in `styles.css`).

## Speed and Connection
- **Instant open:** the dashboard (existing) and now the class screen keep a saved copy in `localStorage` (`dash_cache:` and `class_cache:` keys). Opening paints the saved copy at once, then fetches fresh data. If nothing changed the screen is left alone. If something changed, the screen is redrawn only when no page or dialog is open and attendance has no unsaved changes; otherwise a toast says "Class was updated. Pull down to refresh." Refreshes after an action (`skipSpinner`) never use the saved copy. Both kinds of saved copy are removed on logout (`clearClassCache`).
- **Offline pill:** `app-feel.js` shows a pill at the top while the device is offline and a green "Back online" for 2 seconds afterwards.
- **Route slide (phones):** `router.js` sets `#app-root[data-route]` for dashboard to class (forward) and class to dashboard (back). Only `opacity` and `left` of `<main>` animate, because a `transform` would re-anchor fixed bars and pages. The attribute is cleared after the first draw.

## Accessibility and sign-in cleanup
- **Screen reader / keyboard audit (axe-core, 9 screens, light and dark): 0 violations.** Fixed: login/register fields without names (`A11y.linkLabels` in `js/a11y.js`; it pairs a `<label>` with the field that follows it, also for screens drawn later), password show/hide button now named and `aria-pressed`, `<main>` and `<h1>` on login/register, error and success messages announced (`role=alert` / `status`), Archive/Copy button names now start with their visible text, and contrast (green/teal buttons use the 700 shade, small gray text is gray-500, dark-mode exam highlight text).
- **Old sign-in attempts:** `purgeOldAttempts` (`worker/shared.js`) deletes `Login_Attempts` rows older than 24 hours. About 1 request in 100 runs it in the background (`worker/worker.js`), so the table no longer grows forever. Covered by `tools/tests/worker.test.mjs`.

## Exam builder on phones
- **Spreadsheet view:** tapping a text cell on a touch screen opens a full-screen editor (`#ebCellEditor` in `js/exam-builder.js`) showing what you type, with previous/next field (same row) and Done. Each keystroke is copied back into the cell, so the existing input handling runs unchanged. The `#` column is frozen (`sticky left-0`) while scrolling sideways.
- **Full-screen editor extras:** a Q-number dropdown in the header jumps to another question (same field when editable there, else the Question text); the panel above the text has an answer picker (A-D buttons for multiple choice, tick buttons for multiple answer, True/False for true/false; other types type their answer in the Answer field via Next) and Bonus Yes/No. Picks update the question and the sheet's own cells directly.
- **Field dropdown:** beside the Q dropdown, a second dropdown lists the row's text fields (Question, Choice A..., Explanation) and jumps straight to the one picked; previous/next still step through them.
- **Editor header fits every iPhone:** Done is now a check icon and the header never overflows (tested at 320, 390 and 428 px wide). The header used to be a few pixels too wide, which let the screen slide sideways and look zoomed when the keyboard opened.
- **Blank card fix:** `content-visibility:auto` is now only applied to the one-line summary cards (`.eb-sum`), not the open card, which could paint blank on iPhone right after a fold/unfold.
- **Form view:** the open question has a labeled "Minimize" button; opening another question also folds the previous one.
- **Scan Answer Sheets:** the Date field no longer overflows into the Paper field (min-w-0 grid children, fixed date height). `sw.js` cache is now `portal-shell-v7`.

## Icons are hosted with the app
- Font Awesome 6.4.0 (free) is now one file, `vendor/fontawesome/fontawesome.css`, with the solid and regular fonts embedded inside it (base64). It replaces the CDN link, so icons no longer vanish on a weak connection or after a service-worker cache reset, and no `.woff2` file has to be uploaded or served (the host has only been trusted for `.html`, `.css` and `.js`). `sw.js` pre-caches it (`portal-shell-v8`); the CSP already allows `data:` fonts. Brand icons (`fa-brands`) are not included and are not used. To upgrade Font Awesome, rebuild that file the same way (drop its `@font-face` rules and append two with base64 `woff2` data). ExcelJS and SheetJS still load from cdnjs when needed.

## Roster card colors
- A student card is tinted light red with a red left stripe when Absent, and light orange with an orange stripe when Late (`styles.css`, dark variants in `dark.css`). It is pure CSS (`:has()` on the selected status button), so it follows taps, swipes, Mark All and loaded records with no JavaScript. The attendance date field keeps a minimum width so it no longer collapses to "11/" when the "Unsaved changes" note appears.

## Zoom on iPhone
- Text fields are 16px on touch screens (so iOS does not zoom into them when focused); checked on login, register, class, Scores, Exams, Class Summary and the exam builder: no field under 16px. `html, body { touch-action: manipulation }` also stops double-tap zoom when tapping the + / - or status buttons quickly. Pinch zoom stays allowed and the viewport is never locked (`maximum-scale` is not used), because low-vision students rely on it.

## Sharing exams between lecturers
- An exam still belongs to the lecturer who made it. In Manage Exams, More > **Share** (`js/exam-share.js`) lets the owner tick lecturers who teach a class with the same course code (the owner's class codes for that exam's course; any code if the exam has no course). Stored in `Exam_Shares` (created on first use).
- A lecturer an exam is shared with sees it in their list with a "Shared by <owner>" badge and can **open, present, print, export, copy and Link & Assign** it to their own classes. They cannot edit, add bonus questions, archive, delete or re-share it. Copy makes their own editable exam.
- Server rules (`worker/auth.js`, `worker/exams.js`): `GET /api/exam-data` and `POST /api/class-exams` accept a shared `examId` (`sharedOk`); every other exam route stays owner-only. Sharing is checked against the eligible list on the server. The owner cannot delete an exam another lecturer has linked to a class (archive instead). Unsharing stops new use; classes already linked keep working. Results stay with each lecturer's own class.
- New routes: `GET /api/exams/shares`, `POST /api/exams/share`. Covered by `tools/tests/worker.test.mjs` (16 checks).

## Exam open and close times (GMT+8)
- Link & Assign (and the builder's Record Scores panel) now take a date **and time** for when the exam opens and closes. Times are always Philippine time (GMT+8), whatever timezone the phone uses. They are saved as `YYYY-MM-DDTHH:mm` in `Class_Exams.From_Date` / `To_Date` (no database change).
- Older exams with only a date still work: as an opening that means 12:00 AM, as a closing 11:59:59 PM that day (shown and edited that way). `scheduleMs` in `worker/exams.js` does the conversion and `isWithinScheduleWindow` gates every student route; the server rejects bad values and an opening after the closing. `js/schedule-time.js` formats times for the screens.

## Scan screen: print options
- Paper and Sheets per paper only affect the printed blank answer sheet; scanning reads the four corner markers and a fixed layout, so it ignores both. They are hidden on the Scan screen when an exam from Manage Exams is selected (printing is done in Manage Exams > More > Print, which keeps both options) and still shown in "Type the answer key" mode, which has its own Print button.

## Paper size: A4 default, remembered per lecturer
- A4 is the default for every print (exam papers, keys, answer sheet, scanner's typed-key sheet). The last paper size a lecturer picks is saved on the server in `User_Prefs` (`GET/POST /api/my-prefs`, own account only, A4 / Letter / Legal), so it follows them to any phone or computer. `js/print-prefs.js` keeps a copy on the device too, so the dialog opens instantly and still works offline. If nothing is saved on the server but the device has an older choice, that choice is uploaded.

## Manage Users, Dark Mode and Install
- **Manage Users (phones):** full-screen page with a search box, status chips with counts (the hidden `#muFilterStatus` select is still the single source of truth) and card swipes (`js/mu-swipe.js`): swipe right sets Active, swipe left opens a status sheet. `AuthModule.setUserStatus` saves the change (optimistic, reverted with an error toast on failure) and is shared by the dropdown, the swipe and the sheet.
- **Dark mode:** `dark.css` remaps the Tailwind utility classes the app uses (surfaces, text, borders, pastel tints, gradients) when `<html data-theme="dark">`. `index.html` sets the attribute before first paint and `js/theme.js` keeps it in sync. Choice (Auto, Light, Dark) is in the profile panel and stored under `localStorage.theme`. New screens that use colors outside `styles.css` should use classes already mapped in `dark.css`, or add a rule there. Solid colored buttons and dark panels are deliberately left as they are.
- **Install:** the profile panel has an "Install app" button (hidden once installed). On iPhone, `pwa.js` also generates a launch image for the current screen size; Safari reads it when the app is added to the Home Screen. `sw.js` cache version is `portal-shell-v3` and `dark.css` is part of the shell.

## Exam question types and essay grading

* **`worker/grading.js`:** all grading and the student payload (answers are never sent to students; matching and ordering items are shuffled with a fixed seed). `worker/worker.js` imports it, so deploy both files.
* **Essays** are scored by hand: Manage Exams > Grade Essays (shown for exams linked to the class that contain essays). Marks are stored in `Exam_Assignments.Manual_Marks` (JSON, column added automatically on first use) and the score is recalculated from the stored answers, then written to Exam_Assignments and Assessment_Scores. Until marked, an essay counts 0.
* **Endpoints:** `GET /api/exam-essays?classExamId=` and `POST /api/grade-essay` (lecturer only, ownership checked through classExamId by `worker/auth.js`).
* **No D1 change is needed**; re-opening an exam clears its essay marks.

## Exam time limit and results

* **Time limit:** set in minutes (empty = no limit) in Link & Assign Students or in the builder's Record Scores panel; stored in `Class_Exams.Time_Limit`. When a student opens a timed exam, `POST /api/start-accessible-exam` records `Exam_Assignments.Started_At` once, so the clock keeps running if the page is closed. The countdown turns amber at 5 minutes and red at 1 minute, announces 10 min, 5 min, 1 min, 30 s and 10 s to screen readers and read-aloud users, and submits automatically at zero. The worker still accepts a submission up to 2 minutes after the limit (`GRACE_SECONDS`) and rejects later ones; Re-open (Reset) clears the start time.
* **Results:** Manage Exams > Results (for exams linked to the class) shows the class summary, score spread, an analysis of every question (average, share fully right, answer counts per choice, common wrong answers, per-pair and per-position results, essay marking progress; "Hardest first" or exam order) and a student list with CSV export. Data comes from `GET /api/exam-results?classExamId=` (lecturer only; analysis in `worker/grading.js`).
* **D1:** `Class_Exams.Time_Limit` and `Exam_Assignments.Started_At` are added automatically the first time the exam tables are used. No manual change.

## Class roster tools

`js/course-roster-tools.js` (started in `app.js`): search (name, student number, seat, group, topic), a Show filter (Legally Blind, not present today, no seat yet, each group) and a Select mode with bulk attendance (Present, Late, Excused, Absent) and bulk exam access (Enable or Disable an exam already linked to the class, via `POST /api/class-exams` for the selected students only). Filtering only hides rows, so Save All still saves everyone; Mark All Present acts on the rows shown while a filter is on.

## Printing fixes
- Printed questionnaires are now laid out in two columns by script on fixed Letter pages, so iPhone/iPad (which ignores CSS columns) matches PC and Android.
- Matching items with decoys now keep lettering past j (a-z, then aa, ab...), no more "undefined".

## Archive / delete exams, printing in one place
- Manage Exams > More: **Archive / Restore** (hides the exam from the list and the scanner; "Show archived" brings it back) and **Delete** (shown only for exams never assigned to a class; the server refuses otherwise). Worker: `POST /api/exams/archive`, `POST /api/exams/delete`; `GET /api/exams` now returns `Archived` and `Uses`. New column `Exams.Archived` is added automatically.
- All printing is now in Manage Exams > More > Print: questions, answer keys and the bubble answer sheet, with the number of sets remembered per exam. "For the answer-sheet scanner" keeps papers/keys identical to the scanner's. Scan Answer Sheets keeps the set count and scanning; for a typed key it still prints its own sheet.
- New file js/sheet-print.js.

## Scanner: other question types
Answer sheets now read multiple choice, multiple answer, true/false, matching, ordering and numeric answers. Identification, enumeration and essay questions are written on the paper; the lecturer types their points while reviewing.
- `js/scan-items.js` builds sets, answer-sheet cells and keys; `js/scan-paper.js` prints the paper/keys; `js/scan-grade.js` (same file in `worker/`) scores a sheet with the online-exam grader (`js/grading.js` is a copy of `worker/grading.js`: keep both in sync).
- All sets share ONE printed sheet (sets only swap questions of the same shape).
- Numbers: shade sign, decimal places (0-4) and 4+ digits with leading zeros (9.8 = 0098, 1 decimal).
- Print everything from Manage Exams > More > Print. Scan Answer Sheets uses the same number of sets.
- Worker: new columns `Scan_Sessions.Layout`, `Scan_Sheets.Marks` (added automatically). `/api/scan-sheets/save` accepts `layout`, per-sheet `marks`; `/api/scan-sheets/correct` accepts `marks`. Plain multiple-choice exams keep the old path.
- Records and the review screen show the new types; marks-only changes are saved too.

## Archive classes
Class card > "Archive class" moves it out of the main list ("Show archived classes" brings it back; Restore puts it back). New column `Courses.Archived`, endpoint `POST /api/archive-course`. Archived classes are no longer offered to students for enrollment.

## Question numbers, set bubble, written answers, scan-capable cards
- **Numbering**: enumeration (one number per answer), matching (per pair), ordering (per item), multiple answer (per correct choice) and any single-answer question with whole-number points above 1 use that many numbers. 10 multiple choice + a 3-answer enumeration = 11-13, next question 14. Applies to the printed paper, answer key, answer sheet rows (matching/ordering rows are numbered 14, 15, 16; others show 11-13), review, marks and records. Sets keep identical numbering because only same-shaped items swap.
- **Answer sheet**: the SET circles (A-F) are now in the left column above the student number (instructions moved to the right of them). Sheets without sets are unchanged. Sheets with sets printed before this update must be reprinted.
- **Written answers**: identification and enumeration answers get a lined "WRITTEN ANSWERS (not shaded)" portion after the last bubble row (one line per number). The question paper says "Write your answer on the answer sheet" for those. If the sheet has no room left, the paper keeps the lines and the sheet says so. Essays stay on the paper.
- **Exam builder**: question types are grouped in the type picker and type lists: "Scannable (shaded on the answer sheet)" (multiple choice, multiple answer, true or false, numeric, ordering, matching) and "Written (marked by hand)" (identification, enumeration, essay). Cards keep the normal colours.
- Files: scan-items.js, scan-paper.js, omr-sheet.js, sheet-print.js, exam-print.js, exam-builder.js, course-scanner.js, course-scan-review.js, course-scan-records.js, worker/worker.js (keeps `sp` and longer row labels).

## Sheet layout update
- SET circles now sit below the instructions and above the student number (only sheets with 2+ sets move the student grid and column 0 down; sheets without sets keep the old geometry, so old printed stock still scans). The scanner reads the set count from the exam/session.
- Matching (up to 20 pairs and 20 choices including extras) and ordering (up to 20 items) use 5 bubbles per row with the letters/positions printed above the bubbles, as many rows as needed. Rows of one item share the same number.
- Scan question paper: matching lists the numbered questions first, then the lettered choices, single column, no blanks. Instructions for every type now say to shade on the answer sheet.
- The plain (not scanner) print of exam-print.js is unchanged: it still asks students to write answers.
- Matching/ordering rows are grouped per number: 26 (A-E), 26 (F-J), 27 (A-E), 27 (F-J) ... with the letters/positions printed above every row. Items with more than 5 choices therefore use more sheet rows; the print screen warns when an exam no longer fits one sheet.
- Compact label rows: the A-E / F-J / K-O letters between rows of one number use a smaller font and a squeezed row (about 8 mm per extra row instead of 11.6 mm), and the extra rows do not repeat the question number. Sheets without such rows keep the exact old geometry.
- Print dialog (Manage Exams): the "For the answer-sheet scanner" checkbox is gone. Questions and keys always print every question (shaded types and written ones) in the same order as the answer sheet; an exam with nothing shadeable prints the plain paper. One Paper size (Letter, A4 or Legal) now applies to the questions, the answer keys and the answer sheet, and is remembered. Scan Answer Sheets' own print screen also offers Legal.

## Written answers page, plain paper, faster Create Exam
- **Answer sheet**: identification, enumeration, essay (and any item the sheet cannot shade) now get their own written-answers page(s) after the bubble sheet: Name / Year & Section / Set line, then full-width lines: one numbered line per identification answer or enumeration number, and a block of lines per essay (2 lines per point, 6 to 16). The scanner only reads the first page. The bubble page carries a note pointing to the next page. The old small lined portion on the bubble page is removed. The question paper tells students to answer those items on the written-answers page.
- **Plain paper (exam-print.js)**: no "____" before matching or ordering items; matching is one column: all numbered column-1 items first, then "Choices:" with column 2 and the extras.
- **Create Exam speed**: only the first 12 cards (or rows) are drawn at once, the rest follow in small batches; cards that are scrolled out of view are skipped by the browser (content-visibility); adding, deleting or moving a question changes only that card instead of redrawing all; the useless blur behind the full-screen panel is removed; the counter repaints once per frame; the draft saves 1 s after typing stops, when the device is idle. On a 4x slowed CPU a 120-question exam draws its first screen in about 18 ms instead of about 430 ms.
- **Written answers page v2**: identification and enumeration use numbered lines as long as one bubble row (4 per row); an essay has a "Writing space on the printed answer sheet" option in the builder (Short: 5 lines, Long: 10 lines of full page width, saved as `lines: 10` in the row meta).
- **Bubble sheet**: the choice letters are printed again above the bubbles whenever a new part starts or the kind of question changes (e.g. matching A-E after multiple choice A-E); the label row only lists the letters that exist for that item. Multiple choice / multiple answer with 6-10 choices use the same A-E row, then F-J row layout as matching.

## Written answers on the bubble page (compact layout)
- Identification / enumeration: one numbered line per answer (same length as a row of 5 bubbles), placed in the answer columns in exam order, between the bubble rows, with the same numbering and PART labels. No "Written answers" heading.
- Essay (Short = 3 lines, Long = 6 lines, set in the builder): full-width band at the bottom; it extends below the bottom markers into the page margin, like the header above the top markers. Bubble columns get shorter when an essay is present.
- Exam name, Name / Year & Section / Date and the instructions sit above the corner squares (not scanned).
- Plain multiple-choice sheets with at most 1 set keep the old geometry (old printed stock still scans). Mixed or multi-set sheets printed before this version must be reprinted.
- The scanner/review derive the layout (essay band, written lines) from the stored set items (`geoFor`).

## Create Exam page layout
- Header: back button, exam title input (`#ebTitle`) and the Save button (`#ebSaveBtn`) at the top right. The bottom bar is gone.
- Record Scores is a toolbar button (before Import / Export) that opens the class-link panel; it shows "ON" when linked. Template button removed (Export CSV gives the columns).
- Spreadsheet help text removed.
- The + button opens a speed-dial list above it (Shaded on the sheet / Written by hand) instead of a modal.

## Scanner setup "Print answer sheet" fix
- The print button in the scanner setup now prints the same mixed-type sheet (cells + written lines + essay band) that the scanner reads, instead of a plain multiple-choice sheet.

- Form view has bottom room so the + button never covers the last card's buttons; the + list has no panel (label chip + coloured icon circle, like the class quick-actions); in Spreadsheet mode the table scrolls inside the visible area so the horizontal scroll bar is always on screen.

## Form mode performance
- One question is open for editing; the others are a one-line summary (Q number, text, type, part, points, bonus, move up/down, delete). Tap a summary to open it (the previous one folds); the chevron in an open card folds it. New / duplicated questions open automatically; Save opens the first question with a problem.
- Summaries are about 12 elements each instead of 40-60, plus the existing chunked rendering and content-visibility.

## Scan overlay fix
- The scan result kept for the overlay (`row.result`) now includes `geo`, so the checking circles follow the printed layout (written lines in the columns, essay band, header position) instead of the old one.

## Review screen
- A question with more than 5 choices shows every row of its bubbles in the photo (one strip per row, boxed) and its choice buttons in rows of 5 inside a box.
- Sheets with several sets show a SET card (photo of the SET row + letters with the sheet's set highlighted) and "Set X" in the header.
- New file in js/: omr-crop.js (was only in the repo before).

## Boxed questions on the printed sheet
- Mixed / multi-set sheets: every question (every number) is drawn in a thin dashed grey box, number on the left, always the width of 5 bubbles; the letters/numbers (A-E, 1-5, T F ...) printed above the first row of a stack of questions are inside the first box. A question with more than 5 choices has one box around all its rows (A-E, F-J, K-O ...); digit grids of numeric answers are boxed row by row and each numeric item is kept together in one column when it fits. Rows and label rows are a little further apart (about 6.8 mm), so a sheet holds slightly fewer rows than before.
- Plain multiple-choice sheets with at most 1 set keep the old geometry (no boxes) so old printed stock still scans. Reprint mixed / multi-set sheets.

## Compact choice guides + mobile delete
- `js/omr-sheet.js`: smaller A–E / 1–5 / T/F guide letters, tighter bubble row pitch and boxes on compact sheets (mixed or multi-set). Printing, scanner, overlay and review crops share `planSheet`, so they follow automatically. **Reprint** mixed / multi-set sheets. Plain legacy sheets unchanged.
- `js/exam-builder.js`: delete / restore-draft / close-without-saving now use the in-app `UI.confirm` modal (native `confirm` is blocked on mobile).

## Instructions text, multiple-answer scoring, written answers in review
- Sheet instruction no longer mentions a blue pen or erasing (`js/omr-sheet.js`).
- Multiple-answer questions are one number worth their points whole: shading any of the correct choices (and nothing wrong) earns it, no fractions (`js/scan-items.js`, `js/scan-grade.js`, `worker/scan-grade.js`). Sessions saved earlier keep their old numbering; re-create the session to use this.
- Review (`js/course-scan-review.js`, `js/omr-crop.js`, `js/omr-sheet.js`): written answers (identification, enumeration, essay) are listed in question order with a crop of their lines and check / wrong buttons (check = full points, wrong = 0, tap again to clear; a points box for items worth more than 1). Newly straightened photos keep 10 extra units below the bottom markers so essay lines show; older photos show what they hold.

## Print headers and answer key list
- Question paper / answer key no longer print the course line (e.g. "NSTP sample"); the header is the exam title (`exam-print.js`, `exam-sets.js`, `scan-paper.js`).
- The answer key is a list by part in paper order (`1. B`), flowed in two columns like the paper (`print-preview.js` `.q.ak`).
- Answer sheet header is the exam title; the header prompt is gone (`sheet-print.js`, `course-scanner.js`).

## Course line + 2-up answer sheet
- Exams now have a **Course line**: a drop-down in the Create Exam header listing the lecturer's classes' Course Titles (a new exam made from a class page starts with that class). Saved in a new `Exams.Course` column (added automatically by the Worker on first use; `worker/worker.js`: create, update, list). It prints above the title on the question paper, answer key and answer sheet. Exams without one use the open class's course title, as before.
- The course line is back on paper / key headers (`exam-print.js`, `exam-sets.js`, `scan-paper.js`); the key stays a list.
- Answer sheet: new **Answer sheets per paper** option (print dialog and scanner setup). 2 = landscape paper with two scaled copies side by side and a cut line (`omr-sheet.js` `copies`). The scanner reads each half as usual.
- `js/course-exam.js` in this zip is the current GitHub version plus these changes (the earlier zip held an outdated copy; do not use it).

## Delete an exam that has records
- Delete is always shown. For an exam used in class records it asks for confirmation, then removes the exam, its class links and the students' answer records; every score stays (`Assessment_Scores` is untouched, and any exam score not yet copied there is copied first). Scanned sheets are not touched. (`js/course-exam.js`, `worker/worker.js` `/api/exams/delete` with `force`).

## Attendance Bar Tools
- Sort, Filter and Select moved from the roster header into the sticky attendance bar (next to the date and Save All).
- On mobile they collapse behind a three-dot button (`#attendanceMoreBtn`) that expands the row (`#attendanceBarTools`); the bulk-action bar offset follows the bar height (`RosterTools.syncBulkTop`).
- Files: `js/components-class.js`, `js/course-roster-tools.js`, `styles.css` (`.att-tools-open`).

## Academic Year and Semester
- Courses have two optional columns, `AcademicYear` and `Semester`, added automatically by `ensureCourseRoom` in `worker/worker.js` (no manual migration).
- Create Course and Edit Class Details have an Academic Year field (`YYYY-YYYY`, second year = first + 1, validated by `cleanTerm` in the worker) and a Semester select.
- Shown under the course title in the class header and on the lecturer course cards ("AY 2026-2027 · 1st Semester").

## Current Academic Term (set by an admin)
- Dashboard menu > Manage > **Academic Term** (`js/current-term.js`). Every lecturer has the Admin tools, so any lecturer can set it; there is no separate admin role.
- Endpoints: `GET /api/current-term` (anyone signed in) and `POST /api/current-term` (lecturer only; `{ay, sem}` or `{reset: true}`). Stored in `App_Settings` (key `current_term`, created automatically by `ensureAppSettings`).
- Academic year must be like `2026-2027` (second year = first + 1); semester is 1st Semester, 2nd Semester or Summer.
- Until one is set, the term follows the calendar in **GMT+8** (Aug-Dec 1st, Jan-May 2nd, Jun-Jul Summer): `calendarTerm` in `worker/shared.js` and `js/current-term.js`. The worker's `getCurrentTerm(env)` replaces the old device-date `currentTermNow`.
- Used by: the class list "Current term" filter, the create-class prefill, copy-to-another-term, Advance Year Level default, and student re-activation on enrol. The front end caches it (`current_term_cache`) and repaints the class list when it changes (`term-changed` event).

## Registration: program vs class fields
- Sign-up requires the student's **program** (Program course, year, section: `Users.Program_Course/Program_Year/Program_Section`). The server rejects a registration without them (400).
- The sign-up form asks for the program only. Students no longer have a separate class course/year/section: it is gone from registration, Edit details, rosters, the profile and the grade export. The class carries it (Create Course / Edit Class). `Users.course/year/section` stay as unused columns; the first login after deploy copies them into any blank Program value and then clears them once (`clearStudentClassFields`, flag `class_fields_cleared` in `App_Settings`). Students join classes with an invite code.
- After Create Account (error or success) the page scrolls back to the top so the message is visible.
- Both groups are editable by a lecturer in Manage Users > Edit details. Advance Year Level groups students by Program course (falls back to the class course for older accounts with no program).

## Enrolling: by program (lecturer) and by invite code (student)
- **Lecturer, Enroll Student:** the list and its filters use the student's **Program** course, year and section (`Program_*`), and each row shows the program. `GET /api/unenrolled-students` filters on `Program_Course/Year/Section`.
- **Invite code:** every class has a 6-character code (`Courses.Invite_Code`, created on first view, letters and digits without 0/O/1/I). The class menu > **Invite Code** shows it with Copy and **New code** (the old code stops working; enrolled students stay). Endpoints: `GET/POST /api/class-invite` (class owner only).
- **Student:** the bottom tab **Join** (and the **Join a class with a code** card) opens a dialog: enter the code, then check the class (course code, title, lecturer, day, time, room) and confirm. `POST /api/join-class` (students only, for themselves; `preview: true` only shows the class) enrols them with the same rules as the class list (`enrollStudent` in `worker/courses.js`, including re-activation of an advanced student). Archived classes cannot be joined.
- The student dashboard no longer shows the Enrolled / Exams / Absences counter tiles; it starts with the join card.
- **Archived classes are hidden from their students**: they disappear from the student's class list, their exams are not listed, opened, started, submitted or reviewed, class pages for that student are refused, and the invite code stops working. Nothing is deleted; un-archiving brings it all back. The lecturer still sees the class in the archive.
- **Every class has a code** (7-day expiry, see below), existing ones included: the worker fills in a code for any class without one (`ensureInviteCode`), and new or copied classes get one when created.
- **Target audience is gone** from Create Course and Edit Class, and the student dashboard no longer lists "Available Courses": students join with the code only. `POST /api/enroll` is now lecturer-only. Old `Target_*` values stay in the database untouched (Edit Class keeps them if the field is not sent); the class course/year/section on a student still exists but no longer controls what they see.
- **Class identification:** Create Course and Edit Class have optional **Class course, year and section** (stored in `Target_Course/Year/Section`). They only label the class (for example `BSIT 3-A` on the class card and class header); they do not limit who can join. The form shows no explanatory text.
- **Compact lecturer class card:** code with the identification badge, title, one line for day, time and room, one row of chips (term, students, attendance, exam), and one row of four buttons: Attendance, Scan, Summary (Class Summary) and More. **More** opens a sheet of that class's actions (`js/card-more.js`) right on the dashboard, without loading the class or its student list; actions that need the class (enroll, invite code, scores, exams...) open the class and then that action, while Copy and Archive/Restore run straight from the sheet. The class screen's own Course Actions menu has the same list. **Copy to another term** and **Archive / Restore class** now live in that menu (section "This class"); after either one from the class screen the app returns to the dashboard.
- **Admin tab badge:** the lecturer's bottom-bar Admin tab shows a red count of pending password reset requests, the same number as the Manage Users tile.
- The temporary Fill Program Details tool has been removed.

## Invite codes: expiry, activation, sharing, and automatic deactivation
- **7-day expiry:** a code works for 7 days (`Courses.Invite_Expires`, UTC; shown in GMT+8). After that it is refused ("code has expired") until the lecturer presses **New code**, which gives a different code and a fresh 7 days. Codes that existed before this change got 7 days from the first time the worker ran.
- **Register with a code:** the sign-up form has an optional **Class code**. A valid code makes the account **Active** and enrols the student in that class at once (`invite_code` on `POST /api/register`). A wrong or expired code stops the sign-up before anything is saved. Without a code the account is Inactive (pending) as before.
- **Activate with a code:** a student whose account is Inactive (new, or deactivated) signs in with the class code in the sign-in form (`inviteCode` on `POST /api/login`; the box appears when the server answers `codeActivation: true`). A valid code sets the account Active, clears any year-advance reactivation, and enrols the student. Suspended, Dropped, UD and Graduated accounts are **not** activated by a code, and the password is always checked first.
- **Share:** class menu > Invite Code shows the code, when it expires (GMT+8), and an editable message (how to register, how to activate, when it expires) with **Share** (phone share sheet, else copy), **Copy message** and **Copy code**.
- **Automatic deactivation:** a student becomes **Inactive** when every class they are in is archived, or ended. A class has ended 14 days after the **last day of its term**, which an admin sets in Admin tools > Academic Term > "Last day of this term (end of Finals)" (stored per term in `App_Settings` `term_ends`). With no last day set for a term, its classes never count as ended. Students with no class are left alone; classes with no academic year/semester only count when archived. Code: `worker/term-sweep.js`; runs when a class is archived and on about 1 request in 20 (at most every 6 hours, `last_end_sweep`).
- Un-archiving a class does not re-activate students who were deactivated; they use the class code (or a lecturer sets them Active).

## Forgot password: ask the lecturer
- Sign-in screen > **Forgot password? Ask my lecturer to reset it** (type the username, student number or email first). `POST /api/request-password-reset` is public and always gives the same answer, so it cannot be used to find out which accounts exist. One open request per student (`Password_Reset_Requests`); only students can ask.
- Lecturers see the requests in **Manage Users** (a red number on the tile and a panel at the top of the list): the students in their own classes, plus students who are in no class yet. **Reset password** gives a temporary password once (same as the class screen) and clears the request; **Dismiss** just clears it. `GET /api/password-reset-requests?lecturerId=`, `POST /api/dismiss-password-request`.
- Account status rule: only **Active** accounts are ever changed automatically (class-ended deactivation). UD, Suspended, Dropped, Graduated and Inactive stay as they are, and a class code only activates an **Inactive** account.

## Edit Student Details (Manage Users)
- Dashboard menu > Manage > **Manage Users** > **Edit details** on a student card (`js/edit-student.js`, endpoint `POST /api/admin-update-student`, lecturer only, students only).
- Editable: name, student number (00-0000, must be unique), contact, email (unique), class course/year/section, program course/year/section, and the **eye condition tag** (No Eye Condition, Near Sighted, Far Sighted, Legally Blind). Legally Blind turns on the accessible read-aloud exam for that student.
- Username and password are not edited here (use Reset password for that).

## Advance Year Level
- Dashboard menu > Manage > **Advance Year Level** (`js/year-advance.js`, endpoint `POST /api/advance-year-level`, lecturer only).
- Choose the new academic year and the highest year level (default 4), press **Preview** (counts: will advance / at highest level / no year set), then **Advance all students**.
- Both `Users.year` (drives which classes a student can see and join) and `Users.Program_Year` go up by one; `1` becomes `2`, `3rd Year` becomes `4th Year`. Students at the highest level or without a year are left unchanged.
- **Highest year per program:** after **Preview**, a list of programs (student's Program Course, else Course) appears, each with its own highest year (default follows the box above, so a 5-year program is set to 5). The choices are remembered in `App_Settings` (`program_max_year`) and used next time; changing any limit disables Apply until you Preview again.
- A run for an academic year can only be applied once (409 otherwise). Each run is logged in `Year_Advance_Batches` and `Year_Advance_Log` (created automatically); **Undo last advance** restores the old values, keeping any year edited manually since.
- Students enrolled in existing classes stay enrolled; classes with a Target Year should be edited or recreated for the new term.
- Modes of the endpoint: `preview`, `apply`, `undo`.

## UX Polish (scanner, exam builder, general)
- **Scanner:** a progress bar "N of M students scanned" (M = enrolled students) above the sheet list; sheets with no student, a duplicate student, no set, hand-marking or double-shaded answers get a **Needs review** badge, and the "N need review - jump" button scrolls to the next one (`CourseScanner.needsReview`, `updateTally`, `jumpToReview`).
- **Exam builder:** the status next to the question count shows Unsaved changes (amber), Draft kept on this device + time (green) and Saving... (blue) (`ExamBuilder.setNote`).
- **Offline banner:** when offline and work is waiting on the device, the banner shows "N unsaved on this device - tap to view" and opens the Unsaved on Device list (`unsaved-count` event from `UnsavedCenter.updateBadge`).
- **Share sheet and long-press (mobile feel):** on phones and tablets that can share files, exports (Class Grade .xlsx, CSV files) show a "Share / Save" toast button that opens the phone's share sheet (Save to Files, Drive...) instead of a plain download; laptops download as before (`download-utils.js`, `downloadBlob`). Press and hold a student row for half a second to open a quick sheet with Present / Late / Excused / Absent / Manage (`js/course-quick.js`; it reuses `CourseSwipe.apply`, so saving works exactly like a swipe or a tap). Moving the finger cancels the hold.
- **Manage Users paging and theme script file:** Manage Users now draws 40 cards at a time with a "Show more (N left)" button (search, status chips and the filter start again from the first 40; the status counts on the chips still cover everyone), so a long user list no longer makes a phone draw hundreds of cards and avatars at once (`AuthModule.MU_PAGE`, `muLimit` in `js/auth.js`). The server still returns the full list in one response (Cloudflare compresses it); true server-side paging would need counts and search on the server and is not needed at this size. The inline theme script moved to `js/theme-boot.js` (plain script in the `<head>`, runs before the first paint), so the Content-Security-Policy no longer needs a hash and has no inline scripts. Service worker cache is now `portal-shell-v6`.
- **Content-Security-Policy (`_headers`):** the browser now only runs scripts from the site itself, no inline scripts at all (the theme script that prevents a white flash is the file `js/theme-boot.js`) and the two libraries it loads (`cdn.jsdelivr.net` and `cdnjs.cloudflare.com`: ExcelJS, SheetJS, Font Awesome); connects only to the site and the API (`https://2026-api.plv.workers.dev`); loads images only from the site, `data:`/`blob:` and Google Drive (`drive.google.com`, `*.googleusercontent.com`); blocks plugins, other sites' framing and form posts elsewhere. Styles still allow inline (`'unsafe-inline'` for `style` only) because the app sets styles in JavaScript. This stops injected scripts from running or sending data out, even if an escaping mistake slips in. **Rules:** (1) never add an inline `<script>` or an `onclick="..."` attribute: the browser will refuse it, put the code in a `.js` file; (2) a new outside host (a new library CDN, image host or API) must be added to the matching list in `_headers`, or the browser blocks it (the console shows "Refused to load"); (3) if something breaks after deploy, restore the previous `_headers`. Tested by loading the dashboard, class screen, Scores, Exams, Class Summary, course menu, scanner, add-student, Manage Users and exam builder with the policy on: no violations; a script from another site, an inline script, an outside image and an outside connection were all blocked.
- **Tailwind build (replaces the Tailwind CDN):** the page used to download and run the Tailwind compiler from `cdn.tailwindcss.com` on every visit, which slowed the first load, failed offline on a cold start and blocked a strict Content-Security-Policy. `tailwind.css` is now generated once (Tailwind 3.4.17, minified, about 65 KB) from the classes found in `index.html` and `js/**/*.js` (`tailwind.config.js`, `tailwind.input.css`) and loaded last in the `<head>`, where the CDN used to add its styles, so the cascade is unchanged. **Working rule: after adding or changing any Tailwind class, run `sh tools/build-css.sh` and upload the new `tailwind.css` with the rest** (a class missing from `tailwind.css` silently does nothing). `sh tools/build-css.sh --check` tells you whether `tailwind.css` is up to date. Class names must appear whole in the source (write `bg-red-100`, never `bg-${color}-100`), or the scanner cannot see them. The service worker cache is now `portal-shell-v5` and pre-caches `tailwind.css`. Checked by rendering the dashboard, class screen, Scores, Exams, Class Summary, course menu, scanner, add-student and exam builder with no CDN: no Tailwind class without a rule, no errors, and the only external hosts were Font Awesome and the API.
- **Laptop and landscape fixes (audit at 768 / 1280 px and phone sideways):** the participation-points stepper on each student row was clipped on laptop screens (`lg:overflow-visible` in `components-class.js`); and on a phone held sideways the accessible exam header, progress bar and footer are compacted (`styles.css`, `@media (orientation: landscape) and (max-height: 520px)`) so the question and answers fit on screen.
- **Exam builder spreadsheet on phones:** the Type column is 160 px wide on phones (was 230 px, which pushed the Question column off-screen) and a "Swipe sideways to see all columns" hint shows above the table on phones.
- **Class screen polish (phone audit):** the student gear button now has an accessible name ("Manage <student>") and a 44x40 px tap area, "Collapse Status" / "Mark All Present" got vertical padding (they were 15 px tall), and the sticky attendance bar, the exam builder background and four other translucent panels (Tailwind "/NN" background classes) now have dark-mode colors in `dark.css`.
- **Tap targets (footer links):** the "Copy to another term" and "Archive class" links on lecturer course cards (were 17 px tall) and the profile Edit button (were 26 px) are now 44 px / 40 px tall on touch screens, found by a phone-size browser audit. The service worker cache is now `portal-shell-v4`, so phones pick up the new CSS. A second audit of the Scores, Scanner, Exams, Class Summary, Course menu, Add student, History, Recitation, Attendance dates, No-class, student exam and exam builder screens (light and dark) found no overflow, no small inputs and no console errors; it raised the exam card buttons (Link & Assign, Edit, More), the History / Recitation close buttons, the Merge button and the exam builder's Form / Spreadsheet / Import / Export buttons to 40-44 px.
- **Tap targets:** on touch screens, small icon buttons (w/h 6-8, page close buttons, check/wrong buttons) get an invisible 44px tap area (`styles.css`, `@media (pointer: coarse)`).
- **Empty state:** a class with no students shows an icon, a hint and an "Add students" button (`.open-add-student`).

## Attendance, Terms and Year Advance Upgrades
- **Save All (N):** the button shows how many students differ from what is saved (`CourseAttendance.dirtyCount`).
- **Undo Mark All Present:** after Mark All Present saves, a toast with an Undo button (7 s) restores the earlier marks and saves them (`CourseAttendance.restoreSnapshot`, `UI.undo`; `UI.toast` accepts an action button).
- **Per-class view:** each class remembers its sort (`student_sort_<courseId>`) and filter (`roster_filter_<courseId>`) on this device; swipe-to-mark on phones was already in `js/course-swipe.js`.
- **Course list by term:** a Term select (Current term / All terms / one term) appears once a class has a term; All terms groups the cards under term headings, newest first. Classes without a term count as current. Current term: Aug-Dec = 1st semester, Jan-May = 2nd, Jun-Jul = Summer.
- **Create Course** opens with the current Academic Year and Semester prefilled.
- **Copy to another term** (`js/duplicate-course.js`, `POST /api/duplicate-course`, owner only): copies details, schedule, room, target and the exams (switched off, dates cleared). No students, attendance or scores. Next term is suggested (1st -> 2nd, else 1st of next year).
- **Advance Year Level:** the preview now lists who will advance, who is graduating and who has no year. Optional checkbox marks graduating (Active) students **Graduated** (they cannot sign in; `Graduated` was added to the status lists); Undo restores their status (`Year_Advance_Log.Old_Status/New_Status`).

## Reactivation After Advancing
- Advance Year Level sets every advanced **Active** student to **Inactive** (other statuses are left alone) and records `Users.Advanced_Term` (the new academic year) and an optional `Users.Reactivation_Until` date (field in the Advance dialog). Only Active accounts can sign in; every other status is refused at login.
- A student reactivates in one of three ways: a lecturer sets the status to Active (clears the markers); a lecturer enrolls them in a class whose Academic Year is the term they were advanced into, or the current term by date (`POST /api/enroll` returns `reactivated: true`); or the student taps **Request reactivation** on the login screen (password already verified, allowed only until `Reactivation_Until` when set) which stamps `Users.Reactivation_Requested`.
- Lecturers see a **Reactivation requested** badge on the student's row (class student list and the user list).
- Undo last advance restores statuses and clears the markers. Columns are added automatically (`ensureReactivationColumns`). `apiFetch` errors now carry the server payload as `err.data`.

## Review Crop Alignment
- The scan review cuts each question out of the straightened photo. When the sheet in the photo is a little stretched or bent, a fixed cut slid onto the neighbouring question (wrong item number, cut circles).
- `alignRows` (`js/omr-crop.js`) now finds every row of circles in the photo by matching the ring pattern, top to bottom (each row is searched close to where the rows above were found, so drift builds up gradually and never jumps to the next row), and `cropBoxes(row, align)` cuts at the found position. Shifts under 1 unit are ignored; questions with 2 or 3 rows of choices (A-J, A-O) are cut per row with a slightly taller margin; if nothing matches, the planned position is used.
- Used in `js/course-scan-review.js` when a photo is opened. Written-answer and essay crops still use the planned positions.

## Record Scores: Corrected Scores Are Kept
- The Record Scores grid now remembers the scores it loaded and saves only the ones the lecturer changed (`partial` save on `POST /api/assessment-scores`, with `clear` for emptied boxes). Scores corrected elsewhere, such as in Scan Review, are no longer overwritten by an older open grid.
- After saving, the grid reloads from the database. A save without `partial` still replaces every score (older behaviour).
- Scan Review corrections are stored only when the per-student **Save** is pressed; "•" in the picker marks unsaved ones.

## Secure exam mode (camera photos and leave-to-submit)

Applies to **every online exam** a student takes (`js/exam-secure.js`, `worker/exam-photos.js`).
- **Before starting:** a notice explains the rules and asks for the camera. Without the camera the exam does not start.
- **Photos:** one when the exam starts and one every 30 seconds (320 px JPEG, `POST /api/exam-photo`). They are stored in Google Drive through the Apps Script (`Exam Photos / <classExamId> / <studentId>`); only a reference is kept in D1 (`Exam_Photos`, created automatically). No Apps Script change is needed. A red "CAMERA ON" badge shows while it runs.
- **Leaving the exam:** switching tab, app or window or locking the screen starts a **5 second grace period** (red countdown banner; `AWAY_GRACE_SECONDS` in `js/exam-secure.js` and `worker/exam-session.js`, keep them equal). Back in time = the exam carries on. Phones freeze the page in the background, so the **server enforces it**: the app tells `POST /api/exam-away`, and an attempt away longer than the grace is submitted from its saved answers the next time the student, or the lecturer opening Results, asks (`sweepAway`). Reason shown to the lecturer: "Away too long". The camera turning off while the exam is on screen still submits at once; after a background trip the app restarts the camera and submits only if that fails. The app's own confirm / alert dialogs do not count.
- **Who is exempt:** students tagged **Legally Blind** (screen readers and read-aloud use trigger focus changes). Admin tools > Manage Users > Edit details > **Secure exam mode** can set Default / Always on / Always off per student (`Users.Exam_Secure`, added automatically). The server tells the app per student (`student.secure`), and refuses photos for exempt students.
- **Lecturer view (photo review, `js/exam-photo-review.js`):** two ways to review capture photos by hand. **By exam:** Manage Exams > Results > **All photos** (or a student's **Photos (n)**, which opens that student already expanded); students are collapsible groups with their photo counts. **By student:** Manage Student > **Review exam photos** lists that student's photos across the class's exams, grouped by exam. Tap a picture to enlarge it; Previous / Next, swipe or the arrow keys move through every photo in the list (Esc closes). Pictures load from Drive 3 at a time and only for groups that are open, and are cached while the dialog is open. API: `GET /api/exam-photos?classExamId=` (by exam), `?courseId=&studentId=` (by student, owner checked by courseId), `?photoId=` (one picture); all lecturer-only. Results still show "Left the exam screen: auto-submitted" for auto-submits.
- **Privacy:** photos are used only to check an exam attempt. Delete the Drive folder `Exam Photos / <classExamId>` when the exam is no longer in dispute. Tell students about the camera in the course orientation.
- **Limits:** the browser cannot stop a student using a second device, and a phone call or system alert can end an exam, so tell students to use Do Not Disturb. The photo check is client-side; the server only accepts photos for secure students while the exam is in progress (max 400 per attempt).


## One device at a time and saved answers
Code: `worker/exam-session.js`, `worker/accounts.js` (login), `worker/auth.js` (gate), `js/auth.js`, `js/globals.js`, `js/course-exam.js`.
- **Single device (students only; lecturers are not limited):** each browser has a `device_id`. Signing in from a different device while the account was seen in the last 30 minutes returns `409 already-logged-in`; the app asks **Sign out the other device and continue / Cancel** (the text mentions an exam in progress). Confirming retries with `takeover: true`: any exam in progress is submitted from the saved answers (reason `session-takeover`), `Users.Sessions_Valid_From` is set so every older token gets 401 ("signed in on another device"), and the new token is stamped one second ahead. Signing out calls `POST /api/logout` so the next device is not warned. Columns `Users.Sessions_Valid_From / Last_Seen_At / Session_Device` are added automatically; `Last_Seen_At` is refreshed at most once a minute by the auth gate.
- **Saved answers:** while an exam is open the app sends the answers every 30 seconds when something changed (`POST /api/exam-draft` into `Exam_Assignments.Draft_JSON`), and when the student leaves. The server never lets a second device resume an exam by itself: the draft is used only to auto-submit, to restore answers after a reload, and when a lecturer lets the student continue.
- **Lecturer "Let continue":** Results > Students shows it for auto-submitted attempts (`POST /api/exam-continue`). Status goes back to Pending, the submitted answers return as the draft, the score is removed, and the time already used stays used (`Started_At` is moved so the remaining time is unchanged).
- **Deploy:** worker and front end together (new file `worker/exam-session.js`).
- **From the class exam's student list** (Manage Exams > the exam > student list): each assigned student has a **Secure exam** selector (Default / On / Off, `POST /api/exam-secure-setting`, same `Users.Exam_Secure` as Manage Users) and, for auto-submitted attempts, a **Let continue** button beside Reset. Results keeps its own Let continue too.

## Uploaded files on iOS
The **View** button on uploaded files (`js/course-class.js`) opens Drive's preview page (`fileViewUrl` in `js/html-utils.js`) instead of the stored `uc?export=download` link, which iOS Safari and the installed app cannot open. The stored link in `Submissions.File_URL` is unchanged (it is also the key for grading), so no data change or worker deploy is needed.

## Scan setup screen layout
On phones the Scan setup (`js/components-scanner.js`) is compact: the two answer-key choices sit side by side with short labels, the Exam select takes the full width, and Date and Exam sets share a row. Descriptions show from the `sm` width up. The Start Scanning button has no shadow or transition (iOS drew a seam line across it) and the hidden Print button is removed with `display:none`.
- iOS fix: buttons in a `flex-col` row must not use `flex-1` (WebKit collapses their height and draws a seam line); use `w-full sm:w-auto sm:flex-1`. Date fields use `display:flex; align-items:center` in `.ctl` so the value is vertically centered.

## Student Caller called list
The called list is its own dialog (`#calledListModal`, `js/components-class.js`), opened by **Called List** in Mode 2. It shows who was called today with Remove per student, **Copy list** (numbered, in calling order; clipboard API with an iOS fallback, `CourseRecitation.copyCalledList`) and **Reset all**. The list is kept in `localStorage` per class and day.
- **Next student:** the button under the circle reads CALL STUDENT, then CALL NEXT after a student is called; CALL NEXT saves the points, redraws the wheel and spins straight away. (Replaces the old separate "Call Next Student" button.)
- **One circle:** the called student's photo fills the wheel's own circle (same size, same place, same border) instead of a smaller photo in a result card; the photo grows out of the winning slice into the circle. Name, seat number and points sit under the button. Without a photo the circle shows a user icon. Files: `js/course-recitation.js`, `js/components-class.js`, `js/course.js`, `sw.js` v93. Deploy: site files only.

## Student photos
- `getLoadableAvatarSrc(src, width)` (`js/components-utils.js`) asks Drive for a thumbnail of `width` px (default 1000). The roster list uses 128 with `loading="lazy"`; the tap-to-enlarge view (`data-src`) keeps the large one; the Student Caller wheel uses 96.
- Images with class `avatar-img` are retried once if they fail, then replaced by a placeholder (a user icon, or the initials on the wheel), so no broken image is shown.
- **Student Caller wheel:** each slice is the student's photo cropped to the slice (wedge) shape, top of the photo toward the rim, with white lines between slices. A student without a photo, or whose photo fails, shows the slice color and initials. Slices are turned so the winner's photo is upright at the pointer. Drawn in `CourseRecitation.drawWheel` (`js/course-recitation.js`); the photo is a 256 px Drive thumbnail.

## Online exam colors
The student dashboard's **Assigned Exams** section (`buildAssignedExamsSection` in `js/course-dashboard.js`) is white with blue accents (blue-50 cards, blue Enter Exam button, green Completed box) and the exam taker (`#accessibleExamOverlay` in `js/components-exam.js`, answer rendering in `js/course-exam.js`) uses the portal palette: blue-700 header, white cards on gray-50, blue-600 progress, selected choices and Next button, green Submit. Dark text on white keeps the contrast high for low-vision students. Timer: white, then amber under 5 minutes, then red and pulsing under 1 minute.
- **Zoom to the result:** when the wheel stops, the called student's photo grows from their slice (under the pointer) into the result card (`CourseRecitation.zoomIn`, 0.8 s, Web Animations). Skipped when the device asks for reduced motion or the student has no photo.

## Profile panel details
The Details form in the profile panel (`renderProfileDetails`, `js/components-dashboard.js`) is compact on every width: Given/Last name, Suffix/Username, Email, Contact/Student number (labelled **Faculty Number** for lecturers) and, for students, Program Course/Year/Section in one row of three. Fields use the shared `.ctl` height.

## Cheating review and "Let all continue"
- **Review hints** (Manage Exams > Results > Students, `reviewOf` in `worker/exam-session.js`): the app records how many times a student left the exam screen and for how long (`Exam_Assignments.Away_Count / Away_Seconds`), and the server counts the photos. Each student gets **Review** (red) or **Check** (amber) with the reasons: left the screen and did not return, camera turned off, no photos, signed in on another device (Check), three or more times away (Review), one or two times away (Check), fewer than 60% of the expected photos (about one per 30 s, secure students only; Check). A button above the table shows the count and filters the list to those students. The CSV export has the times away, seconds away, photos, review level and notes. These are hints, not proof: open the photos before acting.
- **Let all continue** (`POST /api/exam-continue-all`): re-opens every auto-submitted attempt of the exam in one step (reason not "time"); same rules as Let continue (answers restored, time already used stays used, score removed). Lecturer-only, with the class-owner check.

## Lecturer uploads for a student (and the report group)
- **Where:** class roster > **Manage Student** > **Upload document for student**. It opens the same Submit Document form the student uses (`#submitDocModal`, now also rendered on the class screen through `renderSubmitDocumentModal` exported from `js/components-dashboard.js`), with a blue "Uploading for: name (number)" line and the title "Upload for Student". If the student has a group, the group box lists the other members (all ticked); the lecturer unticks anyone who should not get the submission. The same file is then saved as one submission row per selected member, exactly like a student's group upload.
- **Front end:** `CourseDashboard.openUploadForStudent(courseId, student)` / `resetUploadTarget()` and `CourseDashboard.uploadTarget` in `js/course-dashboard.js`; `submitDocument()` uses the selected student's id, name, student number and program for the Drive path and file name. `loadGroupMembersForUpload(courseId, studentId)` takes the student whose group is listed. Click wiring is in `js/course.js` (`#manageUploadDocBtn`; the close buttons and the student's own button reset the target).
- **Worker (`worker/uploads.js`, called with `gate.user` from `worker.js`):** `verifyUploader` now checks who is calling: a **student** can only upload for their own account (before, any student id of the class was accepted); a **lecturer** can only upload for students of a class they own (`Courses.Lecturer_ID`). Every group member must be active, enrolled and in the **same group** as the student. A lecturer upload adds `[Uploaded by lecturer: Name]` to the description; the history list shows it as a blue "Uploaded by lecturer" tag (`js/course-class.js`). No new route, table or column.
- **Tests:** `worker.test.mjs` covers a lecturer group upload, the lecturer-owned-class check, a student not enrolled, a member from another group, and a student uploading for themselves and for someone else; `phone-check.cjs` opens the lecturer form from Manage Student and checks the request is sent for the selected student.
- **Deploy:** deploy the Worker (`worker/uploads.js`, `worker/worker.js`) and the site files; no secret, table or Apps Script change. `sw.js` cache is `portal-shell-v72`.

## Scanned sheets in Exam Results
- **What changed:** Manage Exams > **Results** now counts scanned answer sheets together with online submissions: the Submitted tile (with "n scanned" under it), Average / Median / Highest / Lowest / Passed, the score spread, the question analysis (percent right, count per choice, difficulty, discrimination) and the Students table (status **Scanned**; no time or review hints). A note under the tiles says how many scanned sheets are included.
- **How a scan finds its exam:** a scan session belongs to an assessment (`Scan_Sessions.Assessment_ID`) and the class exam is linked to the same assessment (`Class_Exams.Assessment_ID`). Scan with the exam chosen in Scan Answer Sheets, so the scores go to the exam's own assessment; a scan typed in by hand (not tied to an exam) has no exam to show under.
- **Code:** `worker/exam-scan-results.js` (`scannedResults`) turns every saved sheet back into the answers an online student would have given (mixed sheets through the stored set items, `decodeItem` and `it.o`; all-multiple-choice sheets through the choice letters), and `GET /api/exam-results` in `worker/exams.js` merges them. It adds `scanned` and `scannedNotAnalysed` to the answer. `js/course-exam.js` shows the tile text, the note and the green **Scanned** status. No new table or column.
- **Rules:** a student with both an online submission and a scan counts once (the online one). Scanned students who are not enabled for the online exam are added to the Students list and to "assigned". Written answers marked by hand count as right in the question analysis only with full points (partial points are in the score, not in the analysis). A plain multiple-choice sheet of another printed set (B-F) is in the scores but not in the question analysis, because its choices were shuffled (the note says how many). **Give credit / Drop question** still changes online scores only; scanned scores are changed by correcting the sheet in Saved Scans.
- **Tests:** `worker.test.mjs` saves a plain and a mixed scan for a class exam and checks the counts, average, spread, student rows and question analysis, and that an exam without scans is unchanged.
- **Deploy:** Worker (`worker/exam-scan-results.js` is new; `worker/exams.js`) and site files (`js/course-exam.js`, `sw.js` cache `portal-shell-v73`). No secret, table or Apps Script change.

## Extra credit in Record Scores
- **Rule:** a score may be higher than the assessment's Max Score (extra credit). Record Scores keeps the number as typed (saved up to 100000, never below 0) and shows over-max entries with an amber box and a note ("n scores are above the max (extra credit). The class grade counts at most X."). Everywhere a grade is read, the score counts as **at most the max**: `GET /api/student-summary` and `GET /api/class-summary` (`worker/scores.js`) return the capped score, so the student's score cards, Class Summary, grade breakdowns and the class grade export all follow. `GET /api/assessment-scores` (the Record Scores grid) returns the raw score.
- **Cap is applied when read, not when saved:** raising the Max Score later uncaps the stored score; lowering it caps it. Scan and exam scores already stop at their max.
- **Code:** `CAPPED_SCORE_SQL` / `MAX_SCORE_ENTRY` in `worker/scores.js`; `CourseScores.markExtraCredit()` and `handleInput` in `js/course-scores.js`; `#scExtraNote` in `js/components-class.js`.
- **Tests:** `worker.test.mjs` (extra score accepted and kept raw, capped in both summaries, negative and absurd scores refused, raising the max uncaps) and `phone-check.cjs` (amber flag and note).
- **Deploy:** Worker (`worker/scores.js`) and site files (`js/course-scores.js`, `js/components-class.js`, `tailwind.css`, `sw.js` cache `portal-shell-v74`). No table, secret or Apps Script change.

## Student review of a scanned paper
- **Where:** a student's score list (course page) shows **Review answers** next to **View answer sheet** on a scanned assessment. It opens the same read-only review as an online exam (`js/exam-review.js`: question, correct answer, the student's answer, points, explanation), in the order of the student's printed paper.
- **Release rule:** the same switch as online exams, "Let students review their answers and the right answers" (`Class_Exams.Release`) in Exam Results. Until it is on, the button is not shown and `GET /api/student-sheet-review` answers 403. The paper is matched to its exam through the shared assessment (`Scan_Sessions.Assessment_ID` = `Class_Exams.Assessment_ID`), so only papers scanned with the exam chosen can be reviewed.
- **Worker:** `GET /api/student-sheet-review?sheetId&studentId` in `worker/scan-sheets.js` (auth: `self: ['studentId']`, so a student only opens their own paper). `worker/exam-scan-results.js` now holds `scanContext` / `convertSheet`, shared with Exam Results: a saved sheet becomes the answers an online student would have given. `GET /api/student-summary` adds `Review_Sheet_ID` to each assessment (set only after release).
- **Written answers** (identification, enumeration, essay) are on the paper, so they show "Written on your paper", the correct answer, and the points the lecturer marked. An all-multiple-choice paper of another printed set (B-F) cannot be rebuilt (its choices were shuffled), so the student gets "The review is not available for this printed set of the paper." (superseded: see "Live scan: next paper, and review of every printed set" below)
- **Tests:** `worker.test.mjs` covers closed before release, mixed and plain reviews, hand-marked points, wrong answers, another student refused, and the button flag in the summary.
- **Deploy:** Worker (`worker/scan-sheets.js`, `worker/exam-scan-results.js`, `worker/scores.js`, `worker/auth.js`) and site files (`js/exam-review.js`, `js/student-sheet-viewer.js`, `sw.js` cache `portal-shell-v75`). No table, secret or Apps Script change.

## Grade base 100 (class grade computation)
- **Problem:** the class grade used to add raw scores and raw max scores, so a 100-point quiz outweighed a 20-point exam and diluted a perfect exam.
- **Rule:** every assessment is converted to a common base of 100 first (`onBase(score, max)` in `js/grade-base.js`: score / max x 100, never above 100, so extra credit stops at the max) and each counts as 100 points. Two assessments, 20/20 and 50/100, now total 150/200 (75%), not 70/120 (58%).
- **Where (export only):** the base-100 conversion is used ONLY when the Class Grade (.xlsx) is generated (`js/class-grade-export.js`: written / performance slots and the exam column hold the base-100 value, row 5 "perfect score" = 100 per output, 100 per exam). It is NOT shown anywhere in the app: Class Summary, its CSV and the student's score cards show the plain raw `score/max` totals, so students are not confused by a second set of numbers (changed back on 2026-11-25) One exception: the term score cards (Quizzes/Long, Narrative, Individual, Report, Tasks, Major Exam) show the AVERAGE of the assessments on a base of 100, e.g. `71.5/100` (`renderTermScores` in `js/course-scores.js`); Participation and Attendance are unchanged, and the breakdown list opened from a card shows raw `score/max` only.. One exception: the term score cards (Quizzes/Long, Narrative, Individual, Report, Tasks, Major Exam) show the AVERAGE of the assessments on a base of 100, e.g. `71.5/100` (`renderTermScores` in `js/course-scores.js`); Participation and Attendance are unchanged, and the breakdown list opened from a card shows raw `score/max` only.
- **No activity = full credit (Class Grade export):** a group with no assessments at all in a term (written, performance without Attendance/Participation, or major exam) was graded 0, which the template turns into the 40 floor and pulls the term grade down. It is now given a slot "No activity" (exam: the exam column) with perfect score 100 and 100 for every student, so it counts as a bonus; a warning toast lists each one. A term with no assessments in any group is treated as not started and left blank. A student's own blank score on an assessment that exists is unchanged (it counts as 0; type 0 or the score in Record Scores). Checked once with ExcelJS 4.4.0 (written 50/100 and a 20/20 exam in Midterm: performance slot 100/100, Final term left blank).
- **Not changed:** Record Scores itself (raw scores, raw Max Score), the Exam Results dashboard and the stored data. The template's own formulas (60/40 transmutation, 30/30/40 weights) are untouched, so the exported grade now follows the base-100 slots.
- **Tests:** `worker.test.mjs` checks `onBase` (cap, zero max, the 20/20 + 50/100 example).
- **Deploy:** site files only (`js/grade-base.js` is new; `js/course-summary.js`, `js/course-scores.js`, `js/class-grade-export.js`, `sw.js` cache `portal-shell-v76`). No Worker, table or secret change.


## Group sets (groups for different activities)
- **What:** a class can hold several named *sets* of groups (Reporting, Lab 1, Quiz teams ...). A student is in one group per set. The existing group (Enrollments.Group_Name / Assigned_Topic) is the built-in **Reporting** set (id `reporting`, cannot be renamed or deleted), so the roster, Class Summary CSV and old uploads are unchanged. Other sets live in `Group_Sets` and `Group_Members` (created lazily by `ensureGroupTables` in `worker/schema.js`).
- **Lecturer:** Course Actions > Students > **Groups** (`js/course-groups.js`): pick/create/rename/delete a set, add groups with an optional **topic**, assign students (list sortable by last name, given name, seat number, student number or group), or **Random split** into N groups (shuffled, dealt round-robin so sizes differ by at most one), then Save (`POST /api/group-set-save` replaces the set; Reporting save writes the roster fields).
- **Group uploads:** the upload form has an **Upload as** choice: *Individual* (default) or *Group - <set>: <group>* (members then appear as checkboxes); members come from `GET /api/group-members?...&setId=`; the Worker checks the chosen set (`groupSetId` in the upload meta, `worker/uploads.js` via `groupNameIn`).
- **One score for the group:** Record Scores > "One score per group": choose a set and a score typed for one member fills the rest of that group (still editable per student; saved as normal scores).
- **Students:** a **My Groups** button in the student summary bar opens a separate screen (`js/my-groups.js`) listing every group (Reporting and other sets) with topic and teammates, from `GET /api/student-groups` (own records only). Nothing is added to the summary header.
- **Routes:** `worker/groups.js` (`/api/group-sets`, `group-set`, `group-set-create|rename|delete|save`, `student-groups`); rules in `worker/auth.js` (lecturer-only except `group-sets`, `student-groups`).
- **Tests:** `worker.test.mjs` "Group sets" block (create/duplicate/reserved name, save, one-group-per-set, other-student refusal, set-aware group-members, delete).
- **Deploy:** Worker (`worker/groups.js` new, `schema.js`, `worker.js`, `auth.js`, `courses.js`, `uploads.js`) and site files (`js/course-groups.js` new, `app.js`, `card-more.js`, `components-class.js`, `components-dashboard.js`, `course.js`, `course-dashboard.js`, `course-scores.js`, `tailwind.css`, `sw.js` cache `portal-shell-v79`). Tables are created automatically; no secret change.

## Password reset by email
- **What:** when a lecturer resets a student's password (Manage Student > Reset Password, or the password-requests list), the new temporary password is **emailed to the student's address** through the Apps Script (`action: "email"` in `gas/Code.gs`, `MailApp`). The lecturer sees "New password emailed to t***@x.com" and never sees the password.
- **Fallback:** if the student has no email on file, or the email fails (Apps Script not redeployed, Mail permission missing, daily mail quota), the Worker returns `emailed: false` plus `tempPassword` and the lecturer sees it once, as before. The reset itself still works either way.
- **Still lecturer-approved:** the student's "forgot password" request only adds a request for the lecturer (nobody can reset or lock out another account by typing its name).
- **Apps Script setup (required once):** paste the new `gas/Code.gs`, run any function once in the editor and accept the new **Gmail/Mail permission**, then deploy a **new version** of the web app. Mail is sent from the Google account that owns the script (free Gmail limit about 100 recipients/day; Workspace about 1500).
- **Tests:** `worker.test.mjs` "Password reset emails..." (email sent to the right address, password not returned, emailed password logs in, fallbacks for failed email and missing address).
- **Deploy:** Worker (`worker/accounts.js`), `gas/Code.gs` (redeploy), site files (`js/course.js`, `js/password-requests.js`, `sw.js` cache `portal-shell-v80`). No table or secret change.

## Upload form: term by date, group or individual; lecturer can edit their uploads
- **Term default:** the upload form opens on the current term. `GET /api/default-upload-term?courseId=` (`defaultUploadTerm` in `worker/uploads.js`, GMT+8 date) answers FinalTerm once `Final_Start` has arrived or `Midterm_End` has passed, otherwise MidTerm (no dates set: MidTerm). The student can still change it.
- **Upload as:** Individual or one of the student's groups (see Group sets). Shown only when the student is in a group.
- **Edit by lecturer:** every item in a student's Submission History has an **Edit** button for the lecturer (`js/submission-edit.js`): term, title, description. `POST /api/update-submission` updates every member's copy of that file (same file and title), keeps the `[Group Upload ...]` tags, and checks the lecturer owns the class. The stored file in Drive is not renamed or replaced.
- **No lecturer mark:** a file the lecturer uploads for a student is saved exactly like the student's own (no "[Uploaded by lecturer]" text). Older rows that carry the tag no longer show it.
- **Student summary bar:** History | My Groups | Upload (shorter labels to fit three buttons on a phone).
- **Tests:** `worker.test.mjs` "Lecturer edits a file they uploaded; default upload term follows the date".
- **Deploy:** Worker (`worker/uploads.js`, `worker/auth.js`) and site files (`js/my-groups.js`, `js/submission-edit.js` new; `app.js`, `components-class.js`, `components-dashboard.js`, `course-class.js`, `course-dashboard.js`, `course.js`, `styles.css`, `tailwind.css`, `sw.js` cache `portal-shell-v83`). No table or Apps Script change.

## Forgot password: email a new one (self-service)
- **What:** on the sign-in screen, "Forgot password? Email me a new one" opens a small form: last name, student number, email, contact number. If **all four** match one student account, a new temporary password is emailed to the address on file through the Apps Script (`action: "email"`). The student signs in and changes it in the profile.
- **Matching (`detailsMatch` in `worker/accounts.js`):** last name = the part of "Last, Given" before the comma; case-insensitive; email case-insensitive; contact numbers compared by their last 10 digits (spaces, dashes, +63 ignored); student number case-insensitive.
- **Safe by design:** `POST /api/forgot-password` (public) always answers the same text whether or not the details match, so it cannot be used to find accounts. The password is changed only AFTER the email was accepted by the Apps Script, so a failed email never locks the student out. The answer never contains the password. Rate limit: 3 requests per student number and 10 per address per hour (`fp:sn:` / `fp:ip:` in `Login_Attempts`), every request counts.
- **Still there:** "Or ask my lecturer to reset it" (the older request to the lecturer) and the lecturer's own Reset Password (which also emails the student).
- **Needs:** the Apps Script email setup from "Password reset by email" (new `gas/Code.gs` deployed, mail permission accepted).
- **Tests:** `worker.test.mjs` "Forgot password: four matching details email a new password directly".
- **Deploy:** Worker (`worker/accounts.js`, `worker/auth.js`) and site files (`js/components-auth.js`, `js/forgot-password.js`, `sw.js` cache `portal-shell-v88`). No table or secret change.

## Live scan: next paper, and review of every printed set
- **Live scan, one sheet at a time (as before):** after a sheet is read the camera stops and the scanned paper is shown for checking. The button under it is **Capture next sheet** (it was "Recapture"); it starts the camera again for the next paper. (Briefly changed to continuous scanning on 2026-11-25 and reverted the same day.)
- **Duplicate = recapture:** when the newly read sheet is for a student who already has a sheet that is not saved yet (`saveState` empty or `pending`), the new one replaces the old one automatically and the review notes "this capture replaced it". Scanning a bad capture again therefore needs no separate Recapture button. A sheet already saved to the server, or one whose student was not matched, is added as before (the existing Duplicate flag / Replace-or-Keep choice still applies).
- **Review of all sets (B-F) for students:** a plain (all multiple-choice) paper of printed set B-F can now be reviewed. `worker/exam-sets.js` is a Worker copy of the pure set builder in `js/exam-sets.js` (same seed = the exam id, same shuffle); `convertSheet` (`worker/exam-scan-results.js`) rebuilds the student's printed set, checks its key equals the key saved with the scan session, then maps each printed question and shuffled choice back to the exam's question. If the exam was edited after scanning (keys differ) the review stays "not available". Mixed papers (layout sheets) already worked for every set. Exam Results analysis now includes these sheets too.
- **Keep in sync:** if `js/exam-sets.js` (seedOf, rngOf, shuffled, scannableItems, buildSets) changes, change `worker/exam-sets.js` too; a test compares their output.
- **Tests:** `worker.test.mjs` (builder parity; set B and set C reviews; wrong answer shown; exam results analysis). Live capture is camera-driven and was not run in the automated tests: try it on a phone.
- **Deploy:** Worker (`worker/exam-sets.js` new, `exam-scan-results.js`, `exams.js`, `scan-sheets.js`) and site files (`js/course-scanner.js`, `js/components-scanner.js`, `sw.js` cache `portal-shell-v90`). No table, secret or Apps Script change.


## Forgot password modals
- What: sign-in has one "Forgot password?" button. It opens a modal (`#forgotModal`) with last name, student number, email and contact number (labelled fields, Enter submits) that emails a new temporary password. "Ask my lecturer to reset it" opens a second modal (`#lecturerResetModal`) with one field (username, student number, email or contact number); it no longer reads the sign-in field.
- Rules: same server routes and generic answers (`/api/forgot-password`, `/api/request-password-reset`); success/error shown inside the modal; Esc, back arrow, backdrop close.
- Files: `js/components-auth.js` (`renderForgotModals`), `js/forgot-password.js`, `sw.js` v91.
- Tests: run-tests + phone-check pass. Deploy: site files only.

## Score cards: percentage with the 60 + 40 transmutation
- **What:** the term score cards (Quizzes/Long, Narrative, Individual, Tasks, Report, Major Exam) show a percentage only (no "/100"): average of the assessments on base 100, then x 60 + 40 (e.g. average 50 -> 70%, 100 -> 100%, 0 -> 40%). Participation and Attendance cards are unchanged; the breakdown list and Class Summary keep raw scores.
- **Files:** `js/course-scores.js` (`renderTermScores`), `sw.js` v92. Deploy: site files only.
- **Skeleton details (v94):** the name / seat / points block under the caller button is always on screen as one form: a pulsing skeleton until a student is called (and again while the wheel spins), then the real details. The wheel sits in the same circle where the photo lands.
- **No jump (v96):** the skeleton and the details are two layers in one grid cell (`#recitationBody`), shown with `invisible` instead of `hidden`, so the card is always as tall as the taller layer and the modal never grows or shrinks when a student is called or the wheel spins again. The hint line reserves two lines. The called photo is a 640 px thumbnail drawn over the 256 px one the wheel already loaded, so the circle is never blank if Drive is slow.

## Seat Plan: no duplicate seats, drag to reorder, insert, auto-assign by eye condition, lock
- **What:** Course Actions > Seat Plan (also the card's More menu) lists the class. **Seated**: drag a row by its grip (works with a finger or a mouse) or tap the up/down arrows and the seat numbers follow the new order; the seat box can also be typed. **Not seated yet**: a **+** offers *Into their eye group* (placed after the last student of their group whose name sorts before theirs, or after the earlier groups; everyone behind moves down one) or *After the last seat* (last number + 1, nobody else moves). **Reassign all seats** seats everybody again from 1; **Seat new students** only seats students without a seat (lowest free number). Order for automatic seating: Legally Blind, Near Sighted, No Eye Condition, Far Sighted (front to back), then A to Z by name ("Last, Given" so by last name).
- **Who gets a seat:** everybody except UD, Dropped and Graduated (Active, Inactive, Suspended ... are seated). Those three are listed at the bottom and are skipped; their seat numbers are not reused.
- **Lock:** the padlock keeps a seat out of every automatic change and reorder: its number is skipped, its row cannot be dragged or moved, others renumber around it. An empty seat cannot stay locked.
- **Rules:** one seat number per student in a class (case/space-insensitive). `POST /api/set-seat` and the roster edit (`/api/update-student-info`) answer 409 "Seat 5 is already taken by ..."; the page shows it and puts the old value back. Moves renumber with `planOrder` (lowest free numbers in the new order, locked seats fixed), so numbers are compacted (gaps close). Roster rows show a padlock next to a locked seat.
- **Data:** `Enrollments.Seat_Locked` (INTEGER, added lazily by `ensureSeatLock`); `GET /api/course-details` returns it. Lecturer-only routes (not in `RULES`, `courseId` ownership-checked): `/api/set-seat`, `/api/seat-order` ({order: [studentIds]}), `/api/seat-insert` ({studentId, where: group|end}), `/api/auto-seat` ({mode: all|unseated}).
- **Files:** `worker/seats.js` (`planOrder`, `planSeats`, `planInsert`), `worker/schema.js`, `worker/courses.js`, `worker/worker.js`, `js/course-seats.js` (pointer-event drag), `js/components-class.js`, `js/card-more.js`, `js/app.js`, `js/course.js` (error toast), `sw.js` v98.
- **Tests:** "Seat Plan" block in `tools/tests/worker.test.mjs` (duplicates, ownership, auto order, locked seat, unseated mode, Dropped skipped, Suspended seated, reorder, locked stays in reorder, insert end/group, unlock, clear). **Deploy:** Worker + site files; no manual DB step.

## Launch screen colour follows the logo
- **What:** the installed app's launch background (iPhone launch image and the manifest `background_color` used by Android) is the colour of the app icon's edge (the Admin's site icon, else the built-in icon) instead of white/dark, so the splash and the logo look like one piece. `js/pwa.js` `edgeColor()` samples the middle of each side of the icon; if that fails it falls back to white (dark in dark mode).
- **Note:** the phone keeps the old launch image until the app is removed and added to the Home Screen again (iPhone) or reinstalled (Android). Files: `js/pwa.js`, `sw.js` v99. Deploy: site files only.

## Classroom floor plan (student view, lecturer view, attendance)
- **What:** `js/seat-map.js` draws the room as rows of 10 seats: two columns of 5 with an aisle. Row 1 is nearest the board; seats 1-10 are row 1, 11-20 row 2, and so on (rows follow the highest seat number).
- **Student view (students only):** the room as a student facing the board sees it: board at the top, rows run front to back, each row left to right. Only the student's own seat is marked (green, "YOU"); no classmate is identified. Opened from the seat number on the class card or class summary (`.seat-map-trigger`, capture phase so it does not also open the card). `GET /api/seat-map?courseId&studentId` returns only `{ mine, maxSeat }` (rule: `any`, `self: studentId`, `enrolled`).
- **Lecturer view (lecturers only):** the room as the lecturer facing the class sees it (turned half a turn: back rows on top, row 1 at the bottom by the Lecturer bar, each row runs 10 ... 1). Built for landscape: the modal is wide (`max-w-6xl`), ten large boxes across, **each box has the student's profile picture as its background** with seat number (padlock if locked), last name and an eye-group border (Legally Blind amber, Near Sighted violet, Far Sighted teal). Empty seats are dashed. UD, Dropped and Graduated are not drawn; students with no seat are counted under the plan. **Always landscape on a phone:** a web page cannot force a phone to rotate, so when the phone is held upright (width < 700 px and taller than wide) `SeatMap.layout()` turns the panel a quarter turn with CSS (sized to the screen, `rotate(90deg)`; taps still work) and the lecturer turns the phone counter-clockwise to read it; a phone already held sideways, a tablet or a computer shows it normally. It also tries `screen.orientation.lock('landscape')` (installed Android app). The panel re-lays out on resize/rotation. Confirm dialogs (e.g. Rest present) are not turned. Opened from Seat Plan > View floor plan, or the floor-plan button next to the attendance date (that one starts in attendance mode).
- **Attendance on the plan:** **Check attendance** shows a date (starts at the class screen's date), four status buttons (P, L, A, E; Present, Late, Absent, Excused) and **Rest present**. Tap a seat to give it the chosen status (tap again to clear); each tap saves at once with `/api/attendance/single`, keeping the student's participation points for the day, and a failed save is put back with an error toast. **Rest present** marks every seated student without a status (sends the whole day with `/api/attendance`, existing records included). Boxes show a status colour, tint and letter; counts P/L/A/E/none are shown. A no-class day is reported and not edited. Closing the plan reloads the class screen so the attendance list matches.
- **Files:** `js/seat-map.js`, `js/course-seats.js`, `js/components-class.js` (button), `js/course-dashboard.js`, `js/course.js`, `js/app.js`, `worker/seats.js`, `worker/auth.js`, `sw.js` v103. **Tests:** seat-map checks in the "Seat Plan" block of `tools/tests/worker.test.mjs`. **Deploy:** Worker + site files.

- **Where the student taps for the floor plan (v104):** on the dashboard class card a full-width 44 px button at the bottom of the card ("Seat 7 - Floor plan >") replaces the small underlined number; in the class summary header the whole **Seat** cell is the button (highlighted, with a grid icon; disabled while there is no seat). Both are `.seat-map-trigger` with `data-course-id`.

## Dashboard: My classes and Archived classes (separate lists)
- **What:** the lecturer dashboard no longer has the Current term / All terms / one-term selector or the collapsible "Archived" section. A selector (`#courseTermFilter`, shown only when something is archived) switches between **My classes (n)** (every class that is not archived, no term filter) and **Archived classes (n)**. Archived classes are not rendered at all while My classes is showing. The archived list is grouped under headings "AY 2025-2026 · 2nd Semester" (newest academic year first, later semesters first; classes without a term last) with a class count.
- **Rules:** the view is not remembered (it starts on My classes; `CourseDashboard.view`); it falls back to My classes when nothing is archived; restoring is still the card's More > Restore class (archive/restore code unchanged); copying a class (`duplicate-course.js`) shows My classes. The old `course_term_filter` local setting is no longer read.
- **Files:** `js/course-dashboard.js`, `js/duplicate-course.js`, `sw.js` v105. **Tests:** run-tests + a browser render of both lists with sample courses. **Deploy:** site files only.

- **Placement update (v106):** the dashboard class card shows the plain "Seat: 3" line again (no button). In the student's class summary header the **Seat** cell is the floor-plan button (grid icon) and the Group and Topic cells are removed from the header (they live in My Groups). Lecturers get a second, always-visible floating button (sky blue grid icon, `#openFloorPlanFab`, above the Student Caller button) that opens the floor plan from anywhere on the class screen; the one next to the attendance date still opens it in attendance mode.
- **Row count (v107):** the lecturer's plan always draws at least 4 rows (40 seats) and the student's plan at least 5 rows (50 seats); more rows are added when a seat number is higher.
- **Card button back (v108):** the dashboard class card has the long 44 px button again, "Seat 3 - View seating arrangement >", in the card heading's green (`bg-green-100 text-green-800 border-green-300`). Without a seat the card shows "Seat: Unassigned".

## Floor plan: full-screen lecturer view, participation popover
- What: the lecturer floor plan is a full-screen overlay (no margins, corners or width limit). The floating floor plan button on the class screen is removed (the header button and the Seat Plan modal already open it). "Check attendance" is in the plan's header; the "Tap a seat..." note is gone (only a no-class warning remains in attendance mode).
- Participation: with attendance checking OFF, tapping a student box opens a small popover on that box (above it, or below when there is no room): name, minus / number / plus (44 px), close. Changes save through `/api/add-participation-points` (the difference is added; date = the plan's attendance date; a student with no record that day gets a Present row, as in the Student Caller). With attendance ON a tap still sets the status.
- Tests: tools/tests run-tests.sh, phone-check.cjs. Deploy: site files only (sw.js v109).

## Floor plan: fit to screen (lecturer)
- All rows and both columns now fit the full-screen lecturer plan without scrolling: rows share the height, boxes stretch (no longer forced square). Only Absent and Excused keep the colour overlay; Present and Late show the ring and letter badge only. sw.js v110.

## Floor plan: standing colours, note button, opens without attendance
- Absent and Excused keep their colour overlay when attendance checking is off (the day's records load when the plan opens); Present/Late show only while checking. The popover has a Lecturer note button above the points (opens the Lecturer's notes dialog, now z-[140] so it sits over the plan). The plan opened from the attendance row no longer starts in attendance mode; "Check attendance" must be switched on in the header. sw.js v111.

## Lecturer note box: no iOS zoom, taller
- The note textarea uses 16 px text (iOS Safari zooms into inputs below 16 px) and is at least 40% of the screen height. sw.js v112.

## Student seat button moved into the class heading; note box grows on focus
- The long green "View seating arrangement" button is removed from the student's class card (a card with no seat still says "Unassigned"). The seat button lives in the class heading (`#ssSeatBtn`) and is now a solid blue button matching the heading. The Lecturer note box is normal size until tapped, then grows to two thirds of the visible screen (capped so Add note stays above the keyboard) and shrinks back when left. sw.js v113.

## Student heading: full-width seat button
- The class heading's seat button (`#ssSeatBtn`) spans the screen width: "Seat N" on the left, "View my seat >" on the right (blue, opens the floor plan). sw.js v114.

## Online / onsite class days with proof picture
- What: the attendance screen (lecturer) has a "Class mode" row under the date bar: Onsite (default, no stored row) or Online. An online day can have one proof picture (screenshot of the video meeting): Add / Replace proof (shrunk to 1280 px JPEG on the phone) and View proof (full-screen viewer). Marking a day onsite again removes the online row and the link to the picture (the Drive file stays).
- Rules: table `Class_Modes (Course_ID, Date, Mode, Proof_File_ID, Updated_At)` created lazily by `ensureClassModes`. Routes in `worker/class-modes.js`: `GET /api/class-modes` (lecturer or enrolled student: dates + hasProof only), `POST /api/class-mode`, `POST/GET /api/class-mode-proof` (lecturer of the class only; routes not in `RULES` are owner-checked). The picture lives in Drive under "Online Class Proof/<courseId>" via the existing Apps Script upload/read (no Apps Script change). Students never receive the file.
- Tests: "Class mode" block in worker.test.mjs. Deploy: Worker + site files (sw.js v115); no Apps Script or secret change.

## Course syllabus and learning plan, linked to days
- What: Course Actions > Course Plan (also in the dashboard card's More menu) opens a full-screen page. Syllabus: attach / replace / view / remove one file per class (PDF, Word .docx or picture, up to 4 MB; stored in Drive under "Syllabus/<courseId>"). Learning plan: topics with the columns of the syllabus table (time allotment, course contents, essential questions, ILOs, teaching-learning activities, assessment tasks, references); add, edit, delete, move up/down, and Quick add (one line per topic, `Week 3 & 4 | Financial Intermediaries`).
- Days: the attendance screen has a "Topics today" row under Class mode. "Link topics" ticks 0, 1 or several topics for the selected date (none = activity, quiz or exam day); a topic can be taught on several dates (each plan card lists "Taught: ..." dates). Saving replaces that date's links.
- Rules: tables `Course_Syllabus`, `Plan_Topics`, `Plan_Day_Links` created lazily (`ensureCoursePlan`). Routes in `worker/course-plan.js` are lecturer-only; every body carries `courseId` (gate-checked) and the handler checks the owner again because the gate only reads bodies up to 2 MB; topics must belong to that class. Students have no access yet.
- Tests: "Course plan" block in worker.test.mjs. Deploy: Worker + site files (sw.js v116); no Apps Script or secret change. Also: the online-class proof upload limit was lowered to 1.5 MB base64 so the owner check always sees its body.

## Floor plan: four rows per screen, compact popover
- Lecturer plan shows four rows at a time (equal height); a fifth row onward scrolls inside the plan, which opens at row 1 (nearest the lecturer). The eye-condition colour guide and status legend are removed (ring colours stay; the attendance buttons show the status colours), the Lecturer bar is thin, and "n students have no seat" moved under the title.
- The participation popover is one compact row (Note, minus, number, plus) kept inside the visible plan (above or below the tapped box, never clipped). sw.js v117.

## Syllabus fix (PDF reading) and sharing between classes of the same course code
- Fix: viewing an attached syllabus failed with "Something went wrong" because the Apps Script `read` action only returned pictures. It now accepts `anyType: true` (used for the syllabus, limit 5 MB). **Deploy: paste the updated `gas/Code.gs` into Apps Script and redeploy the web app (Manage deployments > edit > New version).** Until then, Attach works but View fails.
- Same course code: the Course Plan page has a "Same course code" card listing the lecturer's other classes with the same `CourseCode`, each with Use theirs / Send mine. `POST /api/plan-copy {courseId (source), toCourseIds}` shares the syllabus (same Drive file) and copies plan topics (new ids, no calendar links) only into a class that has no topics yet. Only the lecturer's own classes with the same code are allowed (403 otherwise).
- Tests: extended "Course plan" block. Deploy: Worker + site files (sw.js v118) + Apps Script.

## Syllabus View: open the tab inside the tap
- View now opens the new tab immediately (phones block a tab opened after the download finishes) and points it at the file; if the browser refuses, the file is saved instead. A PDF cannot be shown in an in-page frame because the CSP has no `frame-src`/`object-src` for blobs. sw.js v119.

## UD / Dropped are always absent; absent and excused students are not called
- Attendance: students whose account status is UD or Dropped are Absent automatically: on the attendance screen their row is set to Absent with 0 points, locked and tagged "Absent automatically (UD / Dropped)" (`data-auto-absent`, `CourseAttendance.applyAutoAbsent`). The Worker enforces it too: `POST /api/attendance` and `/api/attendance/single` store Absent / 0 for them whatever is sent, and `/api/add-participation-points` refuses them (400).
- Student caller: `/api/recitation-pool` leaves out UD and Dropped students; the wheel and the spin also skip anyone marked Absent or Excused in the list for the chosen date (the list on screen is the source, so it follows changes before saving). If nobody is left the wheel says "No present students to call...".
- Tests: "UD and Dropped students are always absent" block. Deploy: Worker + site files (sw.js v120).

## Refactor: one status painter for attendance rows, shared UD / Dropped rules
- `course-attendance.js`: the five copies of the Present/Late/Absent/Excused button colours (default load, saved records, local draft, undo restore, automatic absent) are one `paintRowStatus(row, status)`. Behaviour is unchanged.
- The UD / Dropped / Graduated rules live in `worker/constants.js` (`statusKey`, `AUTO_ABSENT_STATUSES`, `NO_SEAT_STATUSES`; used by seats.js and attendance.js) and `js/student-status.js` (`isAutoAbsent`, `hasNoSeat`; used by the class list). The two files must stay in sync. sw.js v121.

## Refactor: `once()` for table setups
- `worker/schema.js`: eleven `ensure*` functions repeated a module-level "ready" flag; they are now `export const ensureX = once(async (env) => {...})`. Concurrent callers share one run and a failed run is retried on the next request. `ensureCoreIndexes` keeps its own flag because it only counts as done when every index was created. New table setups should use `once`. Worker only (no site files, no cache bump).

## Refactor: `apiPost` and `fileToBase64`
- `js/globals.js` now exports `apiPost(endpoint, body, options)` (JSON POST through `apiFetch`) and `fileToBase64(blob)`. 35 hand-written `apiFetch(..., { method: 'POST', body: JSON.stringify(...) })` calls in 20 files use `apiPost`, and the six private base64 readers (auth, class-mode, course-plan, course-dashboard, course-scan-photos) use `fileToBase64`. Behaviour is unchanged. Use these two in new code. sw.js v122.

## Refactor: shared `UI.overlay`
- `js/ui-feedback.js` now has `UI.overlay({ id, label, html, z, panelClass, backdropClass, onClose })` returning `{ el, panel, close }`: dimmed backdrop, tap-outside and any `[data-overlay-close]` close it, Escape closes only the top-most overlay (and is not passed on to other handlers), focus goes in and returns to the button that opened it. The Course Plan topic form / Quick add / day picker and the online-class proof viewer use it; `seat-map.js` (rotated on phones) and the older overlays still build their own and can move over one at a time. Use it for new dialogs. sw.js v123.

## Refactor: more dialogs on `UI.overlay`
- Class invite code, Join a class, Advance Year Level, Copy to another term and Current academic term now use `UI.overlay` (their own backdrop, Escape and remove code is gone; `UI.closeOverlay(id)` closes one by id). `UI.overlay` takes `padClass` (default `p-4`; `p-0 sm:p-4` for dialogs that go full screen on phones) and drops entries that other code removed from the Escape stack. Still hand-built: floor plan (`seat-map.js`), profile-edit picker and the older overlays. sw.js v124.

## Compact class mode and topics rows
- What: the attendance screen's Class mode and Topics today rows now sit in one small card. Row 1: full-width Onsite/Online toggle; when Online, a camera icon button (amber until a proof picture exists) and an image icon to view it. Row 2: one tappable Topics line (first topic, "+N" for more, or "None"/"Set up the course plan") that opens the topic picker.
- Rules: element IDs unchanged (`classModeBar`, `planDayBar`, `cmProofBtn`, `cmViewProof`, `pdLink`). Icon buttons have aria-labels.
- Tests: `run-tests.sh`, `phone-check.cjs`.
- Deploy: site files only (sw.js v125).

## Class mode and topics behind a button
- What: the Class mode / Topics card on the attendance screen is hidden by default. A new button (chalkboard icon, `#attendanceDayBtn`) next to the floor-plan and ⋮ buttons shows or hides it (`#attendanceDayCard`). An indigo dot on the button shows the date is Online.
- Tests: `run-tests.sh`, `phone-check.cjs`. Deploy: site files only (sw.js v126).

## Floor plan as a view mode, draggable Student caller
- What: the attendance bar has a List / Plan switch (`#attendanceViewToggle`; Plan = `#attendanceFloorBtn`) instead of a lone floor-plan icon. Plan opens the floor plan for the shown date; its header has List (back), Caller and Check attendance. The switch follows whether the plan is open.
- Student caller: drag the title bar (`#recitationDragBar`) to move the card (CSS `translate`, kept on screen). Once moved the dim backdrop is released so the screen behind stays usable; position resets on close. Opened from the plan it sits above it (z 150).
- Tests: `run-tests.sh`, `phone-check.cjs`. Deploy: site files only (sw.js v127).

## Topic and counts in the roster header, day info in the floor plan header
- What: the roster header shows the topic of the day (`#rosterTopic`, tap to change; `PlanDay.text(date)` is the one source) and a live P / L / A / E count (`#rosterCounts`, refreshed from `paintRowStatus` via `refreshCounts`). The old Topics row is gone; the button card keeps only Class mode.
- Floor plan header (lecturer): date + class details (`CourseClass.currentCourse`), topic of the day, and the Onsite/Online switch (`#smClassMode`, same `.cm-mode` handler as the list). Changing the plan date reloads class mode and topic; closing the plan restores the list screen's date.
- Tests: `run-tests.sh`, `phone-check.cjs`. Deploy: site files only (sw.js v128).

## Compact roster header, fuller floor plan header
- Roster header is two tight rows: topic of the day + Expand/Collapse Status, then "N Enrolled" + live P/L/A/E + Mark All Present.
- Floor plan header: date + topic on line 1; a full-width details line (`#smDetails`): course code, program year-section, day and time, room ("No room"). Rows keep exactly four visible (inline min height lowered to 40px, `SeatMap.fitRows` re-measures after layout).
- Tests: `run-tests.sh`, `phone-check.cjs`. Deploy: site files only (sw.js v129).

## One-line attendance toolbar, one-tap class mode
- Toolbar stays on one line on phones: date, floor plan button (single icon, no List/Plan toggle; List lives in the plan header), class mode button, ⋮, Save (label "Save" on phones, "Save All" on larger screens; "(n)" unsaved count kept). The "Unsaved changes" label floats under the bar instead of taking room.
- Class mode button (`#classModeBtn`, `.cm-toggle`): one tap switches Onsite <-> Online and the button shows the current mode (school icon / indigo video icon). The floor plan header has the same one-tap button (`#smClassMode`, with label). The expanding card is gone.
- Proof picture buttons (camera, view) sit in the roster header (`#cmProofSlot`) and show only on an online day; the camera is amber until a picture exists.
- Tests: `run-tests.sh`, `phone-check.cjs`. Deploy: site files only (sw.js v130).

## Installable Android app (static manifest and icons)
- What: Android Chrome only installs a real app (WebAPK, no browser badge on the icon) from a manifest file it can fetch by URL. The old manifest was a blob made in `js/pwa.js`, so Android made a plain shortcut. Now `manifest.webmanifest` (linked in `index.html`) and `icons/icon-192.png`, `icon-512.png`, `icon-maskable-512.png` are static site files.
- Rules: `js/pwa.js` no longer writes a manifest; it still makes the iPhone Home Screen icon and launch image from the Admin's site icon. Android uses the PNGs in `icons/`: replace them to change the Android icon (192x192, 512x512, 512x512 maskable), or redraw the built-in one with `node tools/make-icons.cjs`. The README rule "site files are only .html/.css/.js" is relaxed for exactly these files (agreed).
- Note: remove the old shortcut from the Home Screen and install again; the phone keeps the old icon until then. `_headers` serves the manifest as `application/manifest+json`.
- Tests: `phone-check.cjs`; verify with Chrome's Application > Manifest panel (installable). Deploy: site files only (sw.js v131).

## More dialogs on UI.overlay, 16px fields on phones
- Converted to `UI.overlay` (Escape closes only the top dialog, backdrop tap, focus returns to the opener): profile password prompt (`#pwPrompt`), Edit student (`#esModal`), Site icon (`#siteIconDlg`), file-ready share dialog (`#shareFileDlg`), Share exam (`#examShareDlg`), Course Actions sheet (`#cardMoreSheet`), quick status sheet (`#quickSheet`), field callout (`#ssCallout`), Lecturer's Notes (`#lnModal`), Edit class details (`#editClassModal`). Their own Escape/backdrop handlers were removed.
- `UI.overlay` gained `alignClass` (default `items-center`; `items-end sm:items-center` makes a bottom sheet on phones).
- Not converted on purpose: modals that are markup in `components-*.js` toggled with `hidden` (about 30), the floor plan (rotated layout), exam secure/presentation screens and full-screen pages. Convert them one at a time when next touched.
- `styles.css`: on screens under 768px every text field, select and textarea is 16px, so iPhone no longer zooms on focus.
- Tests: `run-tests.sh`, `phone-check.cjs`, browser smoke test of the converted dialogs (open, Escape, close button). Deploy: site files only (sw.js v132).

## One Escape closes one dialog (floor plan, Course Plan)
- Finding: the ~30 dialogs that are markup in `components-*.js` already get Escape, focus trap, inert background, focus return, Back-button close and scroll lock from `js/a11y.js` (it works from the DOM, whatever opens them). Converting them to `UI.overlay` would add nothing, so they stay as they are. `UI.overlay` is for dialogs made in JS.
- Fix: the floor plan and the Course Plan page had their own Escape handlers that closed the page even when a dialog sat above it (Student caller over the floor plan closed both on one Escape). They now close only when they are the top dialog (`A11y.openDialogs()`) and the key press was not already handled (`e.defaultPrevented`).
- Rule: a new Escape handler must check `e.defaultPrevented` and `A11y.openDialogs()` top, or use `UI.overlay`.
- Tests: `run-tests.sh`, `phone-check.cjs`, browser check (plan + caller: first Escape closes the caller, second the plan). Deploy: site files only (sw.js v133).

## Admin deletes exam photos (select, then delete)
- What: in the Admin's full photo gallery (Admin tools > Exam Photos > class > exam, and Results > All photos, Manage Student > Exam photos for an Admin) a **Select** button turns on tick marks. Tap pictures, **Select all of <student/exam>** inside an opened group, or **Select all** in the bottom bar (it shows the count and a red **Delete**). Delete asks to confirm, then removes the pictures; the list updates and the Admin class/exam counts refresh when the gallery closes. Lecturers never see Select (they only get the initial face photo).
- Route: `POST /api/admin-delete-exam-photos` `{ photoIds: [...] }` (1 to 200 per request, the app sends batches). Admin only (403 for a lecturer; `adminAny` in `worker/auth.js` RULES). The Worker asks Apps Script to move the Drive files to the bin (`action: "trash"`) first; if that fails nothing is deleted (502 with a message) so no row points at a missing file or a file is left orphaned. Then the `Exam_Photos` rows are deleted.
- Deploy: Worker; site files (sw.js v134); **Apps Script: paste the updated `gas/Code.gs` and redeploy** (new `trash` action) - until then deleting shows the "could not be removed from Google Drive" message and keeps the photos.
- Tests: `worker.test.mjs` block "Admin deletes exam photos" (lecturer 403, empty 400, Drive failure keeps rows, several at once, Drive trash payload); browser check of select / group select / delete.

## No native dialogs in exams, full-screen work screens on tablet and PC

- **What:** `UI.notice(title, message, tone)` (Promise, replaces `alert`) added to `js/ui-feedback.js`. All `window.confirm/alert` in `js/course-exam.js` (start, exit accessible exam, submit, auto-submit result, submit failure) now use `UI.confirm` / `UI.notice`.
- **Full screen:** class `page-full` on the panel (styles.css, >=640px): the modal fills the screen, content kept to 72rem. Phones already use `app-page`. Applied to Seat Plan, Groups, Attendance dates, Record Scores, Class Summary, Add Student, Manage Users, Exam Manager, Scanner and Course Plan.
- **Stays a small modal on purpose:** short forms and confirms (Current Term, Print exam, join code, etc.).
- **Rules:** new big work screens add `page-full`; never use native `alert/confirm`.
- **Tests:** run-tests ALL CHECKS PASSED; phone-check clean; checked at 820x1180 and 1366x768.
- **Deploy:** site files only (sw `portal-shell-v135`).

## Middle name and barangay at sign-up

- **What:** registration now asks for Middle Name (type N/A if none) and Barangay of Residence; both required. Stored in new `Users.Middle_Name` / `Users.Barangay` (added lazily by `ensureReactivationColumns`). `Name` stays "Last, Given Suffix" so sorting and the forgot-password last-name check are unchanged.
- **Rules:** `/api/register` rejects a blank value (400). Students edit both on the profile Details form (blank not allowed once sent; older accounts fill them on their next save). A lecturer can edit them in Manage Users > Edit student. Login returns both fields.
- **Tests:** register without middle name or barangay is refused; both are saved.
- **Deploy:** Worker + site files (sw `portal-shell-v136`). No manual DB step.

## Barangay and middle name in the class roster

- **What:** `/api/students` (class roster) returns `Middle_Name` and `Barangay`. The printable class list has a Barangay column and the middle name under the student name; the student manage panel shows both read-only (edit them in Manage Users > Edit student).
- **Privacy:** lecturer-only route, unchanged ownership rules.
- **Deploy:** Worker + site files (sw `portal-shell-v137`).

## HTML-injection audit of student text

- **Checked:** every `js/*.js` template, `innerHTML`/`insertAdjacentHTML` site and string-concatenated HTML for student/lecturer text (names, email, contact, barangay, titles, topics, groups, notes, program fields). All shown values already go through `escapeHtml` / `esc` / `safeUrl`, or `textContent`; overlay labels use `setAttribute`. No holes found. GAS emails are plain text.
- **Hardened:** the print preview iframe (`js/print-preview.js`) is now `sandbox="allow-same-origin allow-modals"`: scripts inside printed pages never run, even if a future builder forgets to escape. Print still works (parent calls `print()`).
- **Rule:** new HTML built from user text must use `escapeHtml`; print pages must not need scripts.
- **Tested:** browser check: `<img onerror>` and `<script>` in a print page do nothing; text renders. run-tests and phone-check pass.
- **Deploy:** site files (sw `portal-shell-v138`).

## Escaping check in the test run

- **What:** `tools/tests/escape-check.mjs` (run by `run-tests.sh`) fails when a JS template that contains HTML inserts a user-text field (Name, Email, Barangay, Middle_Name, Student_Number, program fields, Title ...) without `escapeHtml` / `esc` / `safeUrl`. Text set with `textContent`, toasts, and the helpers `row()` / `input()` (they escape inside) are allowed.
- **If it fails:** wrap the value in `escapeHtml(...)`. Only add a name to the allowed list after checking that the helper escapes; a line can carry `// escape-ok: why`.
- **Limit:** pattern check on known field names, not a full taint analysis; new field names go in `FIELD` at the top of the script.
- **Deploy:** none (tests only).

## Exam answer review fills the screen on tablet and PC

- **What:** the student's "Review your answers" screen (`js/exam-review.js`) is full height with a centred 56rem column on tablets and computers (was a 90vh centred box). Phones unchanged.
- **Deploy:** site files (sw `portal-shell-v139`).

## The uploaded site icon is the only icon (tab, Android install, link previews)

- **Problem:** the Android install icon came from static `icons/*.png`, and `index.html` (what link previews and first paint read) pointed to an old Drive picture.
- **What:** the Worker serves the Admin's icon as a real file at `GET /api/site-icon.png` (public, cached 5 min, `Cross-Origin-Resource-Policy: cross-origin`). With no icon saved it redirects to the site's built-in `icons/icon-512.png`. `index.html` (`icon`, `apple-touch-icon`, new `og:image`/`og:title`/`twitter:card`) and `manifest.webmanifest` (192 and 512 `any` icons) all point at that one address. The maskable icon was removed (an uploaded picture has no safe-zone padding). CSP `img-src` allows the API origin.
- **Upload:** Admin tools > Site icon now cuts a 512 x 512 PNG (falls back to 384 / 256 if the picture is too detailed); Worker limit raised to 450 000 characters. An icon saved earlier is 192 x 192: upload it again for a sharp install icon.
- **Rules:** the icon address in `index.html` and the manifest is the Worker URL (`API_URL` in `js/globals.js`); change both if the Worker moves.
- **Tests:** PNG route returns the bytes with the right headers; redirect when none is saved.
- **Deploy:** Worker + site files (sw `portal-shell-v140`). Android: remove the old shortcut and install again; link previews may stay cached for a while on WhatsApp/Messenger/Facebook (re-scrape in their debugger).

## Floor plan: attendance controls in the heading

- **What:** while "Checking attendance" is on, the heading's date + topic are replaced by the date picker, the P / L / A / E brush, and "Rest" (mark the rest present); List and Caller become icon-only. The P/L/A/E/none counts sit on the class details line. The extra row is gone, so the seat grid stays exactly where it was (tested: plan top and heading height identical on and off). Turning attendance off brings the date and topic back.
- **Code:** `SeatMap.header()` draws both states; `SeatMap.tools()` only draws the right-hand buttons and calls `header()`. IDs kept: `smAttDate`, `.sm-brush`, `smAllPresent`, `smCounts`.
- **Deploy:** site files (sw `portal-shell-v141`).

## Exam photos: load 10 then 5 more, drag to select

- **Load faster:** the gallery fetches only 10 pictures when it opens (counting only the groups that are open); a "Load 5 more (N not loaded)" link fetches the next 5 each time. Pictures already fetched cost nothing when a group is reopened. Applies to the Admin/lecturer gallery and the lecturer's initial-photo view (`ExamPhotoReview.budget`, `fill()`, constants `FIRST_PAGE`, `NEXT_PAGE`).
- **Drag to select (Admin, Select mode):** hold a picture about 0.3 s (the phone buzzes), then drag across others in one continuous touch. The first picture decides the action: starting on an unticked one ticks everything dragged over, starting on a ticked one unticks. Holding near the top or bottom edge scrolls the list. A quick vertical swipe still scrolls; a quick tap still ticks one. With a mouse, press and drag across pictures at once.
- **Rules:** the release after a drag is not counted as a tap (`swallowClickUntil`); photo buttons block the iOS image menu and text selection.
- **Tests:** browser check with 25 mock photos: 10 load, +5 on Load more; a touch drag over 5 pictures selects 5, the click after it is ignored, a later tap adds one. run-tests and phone-check pass.
- **Deploy:** site files (sw `portal-shell-v142`).

## Exam photos: Select shown (not everything)

- **What:** the bar button is now "Select shown" / "Clear shown". It ticks only the pictures on screen: inside an open group and already loaded. Closed groups and pictures not yet loaded ("Load more") are never ticked or cleared. "Select all of <student>" on a group still selects that student's pictures (the Admin chose that group on purpose).
- **Why:** an Admin must see what is being deleted.
- **Tested:** 2 students (20 + 5 photos), one group open with 10 loaded: Select shown = 10, Clear shown = 0.
- **Deploy:** site files (sw `portal-shell-v143`).

## Undo for deletes

- **What:** `UI.deferred(message, { commit, restore, ms })` in `js/ui-feedback.js`: the caller hides the item on screen, a toast with Undo shows for 7 s (8 s for photos), and only then does `commit()` talk to the server. Undo calls `restore()` and nothing is sent. If `commit()` fails the error shows and `restore()` runs. Leaving the page, switching tabs or `UI.flushDeferred()` commits at once, so a delete is never lost.
- **Now with Undo (no confirm dialog):** lecturer note delete (`js/lecturer-notes.js`), a question deleted from an exam's question list (`CourseExam.deleteExamQuestion`: the whole list is saved at commit and again if a question is put back), Admin exam photo delete (closing the gallery commits at once, then the Admin lists refresh), and a question with content deleted in the exam builder (local draft: `UI.undo`).
- **Also:** deleting a group set (`CourseGroups`, 8 s): the set leaves the picker and the screen shows Reporting; Undo brings it back. `loadSets()` first flushes a waiting delete so the list it reads is true.
- **Still asks first (cannot be undone safely):** remove a student from a course, delete an exam, reset a password, advance year levels.
- **Rule:** use `UI.deferred` for a server delete, `UI.undo` for a change that only lives on the screen; keep `UI.confirm` for actions that touch other people or send emails.
- **Tests:** browser check of the four paths: window ends (commit), Undo (restore, no commit), flush (commit now), failing commit (error + restore). run-tests and phone-check pass.
- **Deploy:** site files (sw `portal-shell-v144`).

## Offline attendance (marks wait on the phone, then sync)

- **What:** when the signal drops while taking attendance, the mark stays on screen and is saved on the phone (`localStorage` `att_outbox_v1`, module `js/attendance-outbox.js`). A small amber pill "N marks waiting to sync" shows at the bottom left; tap it to try now. Marks are sent by themselves when the `online` event fires, every 15 s, when the app comes back to the front, and shortly after the app opens (marks left from last time). A toast says "Synced N attendance marks".
- **Rules:** one waiting mark per student per date (the newest wins, so Present then Late sends only Late). A mark is kept only for a network failure (`err.network`, set by `apiFetch` for no connection and timeouts); a server refusal (not your class, bad data) is shown at once and never retried. Waiting marks belong to the lecturer who made them. After a reload while offline the floor plan lays the waiting marks over the server data (`overlay`).
- **Covers:** floor plan taps and "Rest" (sent as single marks), and the list view's one-row saves. **Not covered:** the list view's "save the whole day" button, other writes (scores, uploads), and the list view screen after a reload (it shows server data until the sync finishes).
- **Limit:** last write wins. If another device changed the same student and date meanwhile, the late mark overwrites it. The Worker is unchanged.
- **Tests:** browser check: offline send queues; two marks for one student coalesce (2 waiting, not 3); overlay shows them; coming back online sends only the newest and hides the pill; a 403 throws and is not queued. run-tests and phone-check pass.
- **Deploy:** site files (sw `portal-shell-v146`). No Worker or Apps Script change.

## Roster: drag to select (bulk attendance)

- **What:** in the class roster's **Select** mode (`js/course-roster-tools.js`) you can now drag across rows. On a phone: hold a row about 0.3 s (it buzzes), then drag over the others in one continuous touch. With a mouse: press and drag. Starting on an unticked row ticks everything dragged over; starting on a ticked row unticks. Near the top or bottom edge the page scrolls. A quick swipe still scrolls the page. A tap on the empty part of a row now ticks it too (the 20 px checkbox is no longer the only target); buttons, names, avatars and the points box keep their own taps.
- **Then:** the existing bulk bar applies Present / Late / Absent / Excused (saved once, like Mark All Present) or exam access to the ticked rows. Filtering still limits the drag to shown rows.
- **Not changed:** student status (UD / Dropped) stays a per-student change in the manage panel; it has server rules per student.
- **Rules:** the release after a drag is ignored as a tap (`swallowUntil`); the list blocks text selection and the iOS image menu while selecting.
- **Tests:** browser check: touch drag over 4 rows ticks them, the click after it is ignored, a tap on a row body ticks, a drag that starts on a ticked row unticks, a finger that moves before the hold selects nothing. run-tests and phone-check pass.
- **Deploy:** site files (sw `portal-shell-v147`).

## Secure exam: the camera permission prompt cannot submit the exam

- **Check:** the first camera prompt (Start exam / face check, `ExamSecure.prepare`) happens before `begin()` while `active` is false, so it never counts as leaving. The only prompt during an exam is when the app comes back from the background and the stopped camera is started again (`restartCamera`, mostly iPhone). That prompt takes focus away and started the 5 s away timer: a student who needed more than 5 s to tap Allow was submitted with reason `focus-lost` (reproduced in a browser test).
- **Fix:** `restartCamera` now pauses the away timer while it asks for the camera, capped at 30 s (`CAMERA_PROMPT_MAX_MS`) so a prompt left open cannot hide a student who walks away. Denying the camera or a failed restart still submits with `camera-off`, as before.
- **Tests:** browser check with a fake camera that returns after 7 s and blur/focus events: before the fix `LEFT:focus-lost`, after it nothing. Really leaving for 6.5 s still submits.
- **Deploy:** site files (sw `portal-shell-v148`). No Worker change.

## Practical grading (Student Caller > Grade) - Worker part

- **What:** `worker/practicals.js`, table `Practical_Grades` (`ensurePracticals`, one row per student per activity: Score, Max_Score, Notes, Set_ID, Group_Name, Timer_Seconds, Elapsed_Seconds, Assessment_ID).
- **Routes (lecturer-only, not in `RULES`, so `courseId` / `assessmentId` must be the lecturer's):** `GET /api/practical-grades?courseId=&activity=`; `POST /api/practical-grade-save { courseId, activity, maxScore, timerSeconds, elapsedSeconds, setId, groupName, assessmentId, entries: [{ studentId, score, notes }] }`. Saving again for the same student and activity replaces it. With `assessmentId` the score is also copied into `Assessment_Scores` for only those students (same as Record Scores "partial").
- **Rules:** students must be enrolled; the assessment and the group set must belong to the class; scores 0 to 100000; notes (2000 chars) are lecturer-only and never sent to students.
- **Tests:** 10 blocks in `worker.test.mjs` ("Practical grades").
- **Deploy:** Worker. No site change yet (the screen and the group caller follow).

## Practical grading screen (Student Caller > Grade with timer)

- **What:** `js/course-practical.js` (`PracticalGrade`, started in `app.js`). The Student Caller result card has a **Grade with timer** button (`#recitationGradeBtn`) that opens a full-screen page (`page-full` overlay, z 200, above the caller and the floor plan).
- **Timer:** the lecturer picks 5 / 10 / 15 / 20 / 30 min or types minutes (remembered per class). Start / Pause / Reset. It counts down on clock time (a sleeping phone does not lose time), turns amber in the last minute (or last 20%), beeps once at 1 minute left (activities over 2 min), beeps three times and buzzes at zero, then shows red `+m:ss` overtime. The screen is kept awake while it runs (Wake Lock, where the browser has it). Sound needs one tap first: Start is that tap.
- **Grading:** activity name (remembered), highest score, grade and notes. For a group: **Grade as a group** (one grade and note copied to every member) or **Grade each member** (own grade and note each; what was typed stays when you switch). **Also save the grade as a score in** lists the class's assessments: choosing one copies the grade into Record Scores for only those students (Highest score fills from it if empty). The record keeps the timer length and the time used.
- **Saves to:** `POST /api/practical-grade-save` (see the Worker section above). Empty grades are skipped; at least one grade is needed.
- **Tests:** browser check with a fake clock: countdown 10:00 to 9:30, pause holds, custom minutes, overtime `+0:01` in red, group save sends 3 equal entries with the assessment and 62 s elapsed, each-member save sends separate grades and notes, no grade shows an error. Worker tests as before.
- **Deploy:** site files (sw `portal-shell-v149`); Worker from the earlier commit.

## Group caller (call a group, then grade it with the timer)
- What: Student Caller has a "By group" button (`#openGroupCallerBtn`). It opens a full-screen Group caller (`js/course-group-caller.js`): pick a group set (Reporting or any set from Groups; the last choice is remembered per class), tap "Call a group" and one group is drawn at random with a short name shuffle (skipped for reduced motion). The result shows group name, topic and members.
- Rules: a group is not drawn twice until "Reset called". The called list is kept on this device per class, set and day. Members marked Absent/Excused (or UD/Dropped) in the class list are shown "Absent today" and left out of grading. Random pick uses `crypto.getRandomValues`.
- Grade: "Grade with timer" opens the practical grading screen (see Practical grading) with the group's members, `groupName` and `setId`; grade as a group or for each, notes, timer, copy to an assessment.
- Tests: `tools/tests/phone-check.cjs` (3 calls give 3 different groups, call disabled when all called, Grade opens). No Worker change.
- Deploy: site files only (sw `portal-shell-v150`).

## Grading criteria in the practical grading screen
- What: the Grade with timer screen has a Criteria list the lecturer controls: add, rename, change points, remove (up to 20; default Content 10 + Delivery 10). Each member (or the whole group) gets a score per criterion; the grade is the sum and "Highest score" is the total of the points. Remembered per class on this device (saved on a successful save).
- Rules: a group call has no free Notes box (criteria carry the feedback); a single student still has Notes. Each criterion score must be 0 to its points. With no criteria left, a single Grade box is used.
- Storage: no Worker change. The breakdown is written into the existing notes ("Content 8/10; Delivery 7/10"), lecturer-only as before.
- Tests: `tools/tests/phone-check.cjs` (no notes in a group call, add criterion, total 20/25, saved payload).
- Deploy: site files only (sw `portal-shell-v151`).

## Saved practical grades (criteria and points, reviewable)
- What: Grade with timer now saves each criterion with its points (`Practical_Grades.Criteria`, JSON `[{name,max,score}]`, column added lazily by `ensurePracticals`). A "Saved grades" button (Student Caller header and Group caller) opens `js/practical-review.js`: pick an activity and see each group or student with total / highest, every criterion with a bar, time used, date, notes and "copied to Record Scores". Members of a group saved together share one card. It refreshes after a save.
- Rules: Worker refuses a criterion score outside 0..points, more than 20 criteria, or a grade that does not match the criteria total. Lecturer-only (not in RULES); data never reaches students. Saving the same activity again replaces the grade, so a grade can be corrected from the grading screen.
- Tests: worker.test.mjs "Practical grades" (criteria saved and returned, mismatch/over-limit refused); phone-check.cjs (review card shows criteria).
- Deploy: Worker (new column and route fields) + site files (sw `portal-shell-v152`).

## Group caller: manual pick and individual students
- What: in the Group caller the lecturer can tap any group in the "Or pick one yourself" list (searchable) instead of drawing, and switch **Groups / Individual students**. Students mode draws or picks one student from the chosen set (everyone in its groups plus unassigned). A picked one counts as called. Grade with timer then opens for the group, or for the single student (criteria plus Notes; no group name stored).
- Rules: called lists are separate for groups and students (per class, set, day, on this device); Reset called clears the current kind; absent students are not graded.
- Tests: phone-check.cjs (manual pick, 6 students listed, single-student grading keeps Notes).
- Deploy: site files only (sw `portal-shell-v153`).

## Grading: criteria templates, quick scores, edit saved grades
- Templates: in the Grade with timer screen, "Save these criteria as..." stores a named set (criteria + points) per class on this device (max 30); the Templates list loads one, the trash button deletes it (confirm). Saving the same name replaces it.
- Quick scores: each criterion box has 0 / ½ / Full buttons (44px) that fill 0, half or the full points.
- Edit: each card in Saved grades has an Edit button. It reopens the grading screen with the activity, criteria, points, scores, notes (single student), assessment choice and members. Saving replaces the old grade (same activity, same students); a copy in Record Scores is updated if an assessment is chosen.
- Tests: phone-check.cjs (edit restores 8/5 and total 13/15, quick scores, template save/delete/load). No Worker change.
- Deploy: site files only (sw `portal-shell-v154`).

## Exam Builder: Template CSV and AI prompt
- What: two buttons in the Exam Builder toolbar. **Template CSV** downloads `exam_template.csv` (one example of every question type, imports with no problems). **AI prompt** copies a ready instruction (`js/exam-ai-prompt.js`, also `docs/AI-QUESTION-PROMPT.md`) that makes any AI (ChatGPT, Gemini, Claude...) write questions in the exact import layout; the lecturer fills in topic, level, counts and language, then imports the CSV it returns. If the browser blocks copying, the prompt opens in a box to copy by hand.
- Rules: the prompt must stay in sync with `CSV_HEADER` and the type rules in `js/exam-builder-model.js`. Test it by pasting the prompt's example rows into a .csv and importing.
- Tests: phone-check.cjs (both buttons exist, prompt shown when the clipboard is blocked); the template round-trips through `fromCsvText` with no problems.
- Deploy: site files only (sw `portal-shell-v155`).

## Compact grading screen
- Timer: the big digits are an input. Tap them (when not running) and type minutes (`15`), minutes:seconds (`1:30`) or `1530` (15 min 30 s); 5 s to 4 h; Enter or leaving the field sets it (`parseTime`). Start/Pause and Reset are round icon buttons beside the digits; the time is remembered per class (`practical_seconds_<course>`). The preset buttons and the "min" box are gone.
- Collapsible sections: **Record Scores** (link to an assessment; the summary shows the linked title or "not linked") and **Criteria** (editor + templates; the summary lists the criteria and total). Both start closed; adding a criterion opens the Criteria section. Activity name and Total pts stay in one row.
- Tests: phone-check.cjs (sections start collapsed with a summary, `15` and `1:30` set the clock, Start locks the digits and shows Pause, Reset returns to the set time).
- Deploy: site files only (sw `portal-shell-v156`; styles.css rule `input#pgClock.pg-clock` keeps the digits large against the global 16px form rule).

## Shared criteria templates (same lecturer, same course title)
- What: criteria templates in the grading screen are now saved on the server (`Practical_Templates`, created lazily by `ensurePracticals`) and shared by all of one lecturer's classes whose Course Title is the same (compared without capitals and extra spaces). Save in one section and the template is there in the other sections, and on any device. Another lecturer, or another course title, never sees them.
- Routes (lecturer-only, `courseId` must be the lecturer's own): `GET /api/practical-templates?courseId=`, `POST /api/practical-template-save { courseId, name, criteria }` (same name replaces), `POST /api/practical-template-delete { courseId, name }`; saves and deletes return the new list. Up to 30 templates per course title, 1 to 20 criteria each.
- Migration: templates kept on the phone by the earlier version are uploaded once when the grading screen opens, then cleared.
- Tests: worker.test.mjs (shared across same-title classes, hidden from other title/lecturer, same name replaces, bad refused, delete); phone-check.cjs (save, delete, reload).
- Deploy: Worker + site files (sw `portal-shell-v157`). The table is created automatically.

## Grading screen: one Setup box, dropdown scores, sticky timer, day memory
- Setup: Activity, Total pts, the Record Scores link, the criteria editor and the templates are in one collapsible **Setup** box. Its closed line shows "activity · total pts · link". It starts open only when no activity is remembered.
- Remembered for the day (per class, on this device, `practical_day_<course>`): activity and Record Scores link, so the next group starts with the same setup. The criteria (and a loaded template) stay as last used; the timer keeps its last time.
- Scores: each criterion is a dropdown (whole steps up to 20 points, steps of 5 up to 50, 10 up to 100) with "Type..." to enter any number; a score not on the list is added to it. Cells are in a grid of 3 columns on a phone, 4 from 640 px, 5 from 768 px, 6 from 1280 px, and the screen is up to 64rem wide from 768 px. The 0 / ½ / Full buttons were replaced by the dropdown.
- Timer: digits are bigger (4.25rem) and the timer bar is sticky at the top while scrolling.
- Tests: phone-check.cjs (setup summary, 3+ columns, dropdown and typed scores, sticky timer, activity remembered).
- Deploy: site files only (sw `portal-shell-v158`).

## Grading: activity remembered on every keystroke
- The activity name is saved for the day as it is typed (not only on blur or Save), because a phone does not always fire `change` when Close is tapped. The next group opens with the same activity and Record Scores link. Tests: phone-check.cjs (typing alone is remembered). Deploy: site files only (sw `portal-shell-v159`).

## Activity caller (renamed from Group caller, compact layout)
- Rename: the Student Caller button is now **Activity caller** (id `openGroupCallerBtn` kept) and the screen (`groupCallerModal`, element ids unchanged) is headed **Activity caller**; code is `js/course-activity-caller.js` (`ActivityCaller`). Earlier "Group caller" sections of this file describe the same screen.
- Student Caller: the Saved grades button was removed from its header; **Saved grades** now lives in the Activity caller header (`gcReview`).
- Layout (saves space): one header row (title, Saved grades, close); one row with the group set dropdown and a Groups / Students switch; a shorter result card; Call and Grade with timer side by side; "Pick one yourself" (search + list) is a collapsible box that closes after a pick; the Called today list sits below with Reset. Wider screens use up to 64rem.
- Tests: phone-check.cjs (unchanged checks: no repeats, manual pick, students, grading opens). Deploy: site files only (sw `portal-shell-v160`).

## Printed questionnaire without answer-sheet notes
- The scanner questionnaire (`js/scan-paper.js`) no longer prints "Shade the letter of your answer on the answer sheet", "Shade T for True or F for False...", the matching/ordering/number "shade..." lines or "Write your answer on the line numbered..." (the answer sheet itself carries those instructions). The "(1 pt)" after a question is gone too; points show only when a question is not worth 1 ("(2 pts)").
- Kept because they change how a question is read: "Select all that apply." (multiple answer), "List N items." (enumeration), "Arrange in the correct order (1 = first)." (ordering) and the "Choices:" label of matching. The plain exam printout (`js/exam-print.js`) is unchanged.
- Deploy: site files only (sw `portal-shell-v161`).

## Matching question in bold on the printout
- The question line of a Matching question is printed in bold, in the scanner questionnaire (`js/scan-paper.js`) and the plain exam printout (`js/exam-print.js`), so it stands apart from the numbered items under it. Deploy: site files only (sw `portal-shell-v162`).

## Excel export of saved practical grades
- What: **Excel** button in Saved grades (next to the activity dropdown) downloads `<activity>_grades.xlsx` for the chosen activity: one row per student (sorted by group, then name) with Student, Group, one column per criterion (header "Content (10)", matched by name across rows), Total, Highest, Notes (the free note, without the repeated criteria line), Time used (min) and Saved (GMT+8). First row and student column are frozen. ExcelJS is loaded only on use (`loadExcelJS`, now exported from `js/class-grade-export.js`); `buildPracticalXlsx` in `js/practical-review.js` takes ExcelJS as a parameter. Lecturer-only; no Worker change.
- Tests: phone-check.cjs (button present); the workbook was built and read back with the real ExcelJS (sheet name cleaned, criteria columns, totals).
- Deploy: site files only (sw `portal-shell-v163`).

## AI prompt and template: matching rules, short MC, real CSV file
- The AI prompt (`js/exam-ai-prompt.js`, `docs/AI-QUESTION-PROMPT.md`) now says: deliver a real downloadable `questions.csv` (no Markdown table, no interactive/preview code; raw CSV text in one plain block only if a file is impossible); Matching is scored per pair, so one Matching row holds up to 10 pairs and a 10-item matching test needs one row; Matching pairs are "Definition | Term" (definition on the left becomes the numbered items, the term on the right the lettered choices); the Matching question text is always "Pair each item with its corresponding choice."; multiple choice questions and choices stay short.
- The Template CSV sample matching row follows the same convention. Matching question lines are printed in bold (earlier section). Deploy: site files only (sw `portal-shell-v164`).

## Exam photos: full-screen page and Load more after the last picture
- Layout: the exam photo gallery (By exam, By student, and the initial-face-photo view for lecturers) and the admin Exam Photos class/exam list are full-screen pages (back arrow, title, centered content up to 72rem / 48rem) instead of small dialog windows; the grid shows 3 columns on a phone and up to 8 on a big screen; Select/Open all buttons are 44px tall. The select bar sits at the bottom.
- Paging per student/exam: opening a group draws and loads its first 10 pictures only; **Load 5 more (n not loaded)** sits right after the last drawn picture of that group (not at the bottom of the whole page) and each tap adds 5. Pictures not loaded yet are not drawn at all (no empty boxes). "Open all" opens every group with 5 pictures each. A delete/Undo redraws with the same number showing.
- Select all shown / group select / drag-select / Previous-Next viewer are unchanged and only touch drawn, loaded pictures.
- Tests: phone-check.cjs (full-screen size, 10 then 15 then 25 pictures, the button right after the grid, other group untouched). Deploy: site files only (sw `portal-shell-v165`).

## Exam builder: admin AI prompt, Record Scores window, shorter button names

- The AI prompt button shows only to admins (`AppState.user.isAdmin`). Lecturers still use Template and Import.
- Record Scores (term, category, who can take it, time limit, opens/closes) is a collapsible section under the toolbar (header bar with chevron and ON badge, `ebLinkBtn`), not a toolbar button. Field IDs are unchanged; it starts folded.
- Buttons are now Import, Export, Template (no CSV/Excel wording). Import still accepts .csv, .xlsx and .xls.
- After picking a file, the builder asks "Use the file name as the exam title?" (Use file name / Keep current title or Leave blank). It no longer sets the title silently.
- Tests: phone-check.cjs (button names, no AI button for a lecturer, AI button for an admin, Record Scores window). Deploy: site files only (sw `portal-shell-v166`).

## Print exam: Back from the preview returns to Print exam

- The Print exam dialog (paper, sets, set to print) now stays open behind the print preview, for questions, answer keys and answer sheets. Back in the preview returns to that dialog for the same exam; its close button then returns to the exam list.
- Tests: phone-check.cjs (preview opens, Back shows the dialog of the same exam). Deploy: site files only (sw `portal-shell-v167`).

- Update: Record Scores was briefly a pop-up window; it is now the collapsible section above. Deploy: site files only (sw `portal-shell-v168`).

## Exam builder: Undo (last 5 steps) and Clear all

- Toolbar has **Undo** (with the number of steps left, greyed when none) and **Clear all**. Undo restores the title, course and questions as they were before the action; up to the last 5 actions are kept, per open builder (not saved after closing).
- Edits typed less than 1 second apart count as one action; adding, deleting, importing and clear all are their own actions.
- Clear all asks to confirm, removes every question (keeps one blank multiple choice and the title) and can be undone.
- Tests: phone-check.cjs (stack capped at 5, undo, clear all, undo of clear). Deploy: site files only (sw `portal-shell-v169`).

## Manage Exams: shorter More menu

- Removed from the exam card More menu what the Edit screen already does: **Bonus Qs** (each question has a Bonus tick in the builder) and **CSV** (the builder has Export and Template). Exams shared with you cannot be edited, so they keep an **Export** button.
- More now holds: Present, Print, Share, Copy, Archive/Restore, Delete.
- Tests: run-tests + phone-check. Deploy: site files only (sw `portal-shell-v170`).

## Batch: Print on exam card, Redo, Barangay in roster

- Manage Exams: **Print** moved out of More onto the card row (Results, Edit, Print, More).
- Exam builder: **Redo** next to Undo (also up to 5 steps; a new edit clears the redo steps).
- Roster: **Sort: Barangay**, **Barangay: <name>** filter options, and the search box also matches barangay. Rows carry `data-barangay`; no Worker change.
- Tests: run-tests + phone-check (Redo step added). Deploy: site files only (sw `portal-shell-v171`).

## Accessibility scan (axe) and fixes

- `AXE_PATH=/path/to/axe.min.js node tools/tests/phone-check.cjs` also runs axe-core on every screen phone-check visits and lists serious/critical problems (off by default; axe is not a repo dependency: `npm i axe-core` somewhere outside the repo).
- Fixed: toast colours (white text on green/orange was too faint), light grey headings/labels (gray-400 -> gray-500) on the Course Actions menu, Activity caller and Grade with timer, the Excel button in Saved grades, unlabeled Status/Course/Sort selects and the AI prompt box, and the Topic of the day button name (now matches its visible text).
- Deploy: site files only (sw `portal-shell-v172`).

## Present returns to the exam menu

- Closing Present (or a failed load) now shows the Manage Exams menu again instead of leaving the class screen with no exam window. `CourseExam.closePresentation()`.
- Tests: phone-check.cjs. Deploy: site files only (sw `portal-shell-v173`).

## Student Today card

- Top of the student dashboard: **Today · <weekday, date>** with, for each of the student's active classes that has something today: code, title, time, room, a chip for **No class today**, **Online class**, today's **attendance** (Present / Late / Excused / Absent), the **Topic** of the day, and a line "N exams waiting for you" counted from the student's assigned exams. Hidden when there is nothing today.
- Worker: `GET /api/student-today?studentId` (`worker/student-today.js`; RULES `who: any, self: studentId`, so a student only reads their own). A class is listed when its ScheduleDay contains today's weekday, or it has a no-class day, an online day, an attendance mark or a linked plan topic today. Date is the visitor's zone (Asia/Manila default), same as the rest of the Worker.
- Privacy: the topic is only the first line (max 140 characters) of the plan topic's Contents. Questions, outcomes, activities, assessments, references and the syllabus stay lecturer-only. Archived classes are left out.
- Front end: `js/student-today.js` (`todayCardHtml`), loaded with the dashboard data in `renderStudentDashboard` (saved copy first like the rest; a failed call just hides the card).
- Tests: worker.test.mjs (meets-today, first line only, attendance, own data only), phone-check.cjs (card, escaping, axe). Deploy: Worker + site files (sw `portal-shell-v174`).

## Today card is tappable

- Each class row on the student Today card is a button that opens that class (same hook as the class cards: `.student-active-course` with `data-course-id` / `data-course-title`). The "N exams waiting" line is a button that scrolls to the exam list (`StudentToday.init()` in `js/student-today.js`).
- Escape already closes Present (js/a11y.js clicks the top dialog's close button, which now returns to the exam menu); no extra handler was added.
- The phone back button already closes full-screen windows through `js/a11y.js` (Present is deliberately excluded there, so a swipe back cannot end a presentation by accident).
- Tests: phone-check.cjs. Deploy: site files only (sw `portal-shell-v175`).

## Test coverage: student dashboard in phone-check + axe; repo map refreshed

- phone-check.cjs now switches the session to a student in place (the init script signs a lecturer in on every page load), loads the student dashboard with mocked `/api/student-today` and `/api/student-accessible-exams`, checks the Today card, its class row and exam line, taps the class row to open the class summary, and lets the axe scan (`AXE_PATH`) cover those screens. Result: no serious/critical issues.
- CLAUDE.md "Recent changes" brought up to date. No app behaviour changed. Deploy: site files only (sw `portal-shell-v176`).

## Today card: batched queries; saved-copy note on failed refresh

- `/api/student-today` now runs 4 queries for all of the student's classes (attendance, no-class, online, topics; `IN (...)`, capped at 80 classes) instead of 4 per class. Same answer; worker tests unchanged.
- Dashboards: when a refresh fails while the phone is online (server slow or down), the saved copy stays and a small amber note "Could not refresh. Showing the saved copy." (`#savedCopyNote`) sits above the list until a refresh works. It replaces the short toast. When the phone is offline the existing banner in `app-feel.js` ("You are offline. Showing saved data.") covers it, so no second note is shown.
- Tests: worker.test.mjs (Today card), phone-check.cjs (note appears on a failed refresh and goes away after a good one). Deploy: Worker + site files (sw `portal-shell-v177`).

## Exam cards: More opens an action sheet

- Each exam card shows Link & Assign, Results (or Grade Essays), Edit, Print and **More** (all at least 44px tall). More opens an action sheet (`examActionSheet`): bottom sheet on phones, small centred panel on larger screens, with the exam title, then Present, Share, Copy, Archive/Restore and, after a divider, Delete in red. Shared exams get Present, Export and Copy.
- No behaviour was duplicated: the sheet rows are copies of the buttons kept hidden in the card (`.exam-more-panel`), so the existing handlers (present / share / duplicate / archive / delete) run on the same click. A row closes the sheet.
- Tests: phone-check.cjs (sheet opens, 3 rows, title, rows at least 44px, a row runs its handler and closes the sheet). Deploy: site files only (sw `portal-shell-v178`).

## Exam builder: Go to question and Collapse all

- Form view, 6 or more questions: a **Go to...** list (Q number + first words) and a **Collapse all** button appear next to the question/point count (which, with the toolbar, already stays fixed while the questions scroll). Picking a question draws every card (long exams load in batches), opens it for editing and scrolls it to the top; Collapse all folds the open question (only one is open at a time).
- Hidden in the Spreadsheet view and for short exams. Ids: `ebNav`, `ebJump`, `ebFoldAll`; code `paintNav` / `jumpTo` / `foldAll` in `js/exam-builder.js`.
- Tests: phone-check.cjs (12 questions: nav shown, 13 options, jump opens Q10 and resets the list, fold). Deploy: site files only (sw `portal-shell-v179`).

## Roster: Not marked yet filter

- The roster "Show" list has a new option **Not marked yet** (students with no attendance mark for the date), next to Not present today, No seat yet, Legally Blind, Group and Barangay. Useful to finish taking attendance.
- Already in place and so not rebuilt: a compact roster (Collapse Status hides the status buttons so each row is name, number and points) and filter/sort/search by group, barangay and status.
- Tests: phone-check.cjs (one student without a mark is the only row shown). Deploy: site files only (sw `portal-shell-v180`).

## Consistent empty states

- New `js/empty-state.js` (`emptyState({icon, title, hint, compact, action})`): soft round icon, bold title, a hint that says what to do next, optional 44px button, `role="status"`, text escaped. `compact` is for lists inside a card.
- Now used by: exam list, exam results (no submissions), exam builder (no questions), Saved grades, Groups, My Groups (student), class submission history and Course Plan topics. Other empty messages (dashboard courses, scan records, small lists in the attendance dates screen) were already in a similar style and are unchanged.
- Rule for new screens: an empty list uses `emptyState` and the hint names the button to tap next.
- Tests: phone-check.cjs (helper renders two states, escaped, button >= 44px). Deploy: site files only (sw `portal-shell-v183`).
- Also fixed with this change (axe): exam builder draft note colours (amber/green/blue 800/700 for contrast) and the question row name (visible text is its name; "Edit question N" is now a tooltip).

## Saved grades: filter by date, group and name

- Saved grades (opened from the Activity caller) shows **Date**, **Group** and a **search** box under the Activity list once an activity has 2 or more saved grades. Date lists the days grades were saved (Philippine time, newest first); Group lists the groups of that activity plus Individuals; search matches name, student number or group. Filters follow the chosen activity (changing activity resets them) and show "No grades match" when nothing fits.
- The card count, average and Edit all work on the filtered list. The Excel export still exports the whole activity.
- Not changed: the Activity caller screen itself (the filters live where the saved grades are listed).
- Tests: phone-check.cjs (date, date + group, individuals, search, no match). Deploy: site files only (sw `portal-shell-v184`).

## Phone keyboards: numeric, decimal, phone and Search keys

- `keyboardHints()` in `js/app-feel.js` runs when any field gets focus: number fields without `inputmode` get the numeric pad (whole-number step) or the decimal pad (step 0.5 / any); a field with a negative minimum keeps the full keyboard (needs a minus sign); number fields get a Done key, search boxes a Search key, contact-number fields (`manageContactInput`, `regContact`, `udContact`) the phone pad. Fields that already set `inputmode` / `enterkeyhint` are untouched. Student numbers are left on the normal keyboard because they can contain dashes.
- Already in place and unchanged: scrolling the focused field above the on-screen keyboard (`reveal` in app-feel.js) and the date fields using `type="date"`.
- Tests: phone-check.cjs (numeric, decimal, negative, existing mode kept, search, tel, other text untouched). Deploy: site files only (sw `portal-shell-v185`).

## Dark mode check (axe) and fixes

- `DARK=1 AXE_PATH=/path/to/axe.min.js node tools/tests/phone-check.cjs` runs every phone-check screen in dark mode with the accessibility scan (toasts are skipped because they fade in; their colours are fixed in `ui-feedback.js`). Run it without `DARK` too: both are clean now.
- Fixed in `dark.css`: Course Actions menu labels, the scanner tab text (rose), indigo text (600/700 lighter) and the indigo-50 chip background (solid), and the hover colour of the exam builder question rows (`hover:bg-indigo-50/60`).
- Rule for new screens: any new Tailwind colour class that is not already mapped in `dark.css` gets a dark rule in the same commit; check with the DARK scan.
- Deploy: site files only (sw `portal-shell-v186`).

## Attendance and score entry: 44px tap targets

- On phones the attendance marks (Present / Late / Excused / Absent), the points box and its +/- buttons, **Mark All Present** (now `text-xs`, 44px tall) and the Record Scores boxes are all at least 44px tall. Rows are a little taller, so about one fewer student fits on the screen.
- Already in place and unchanged: Mark All Present (and "Mark Shown Present" while a filter is on) shows an **Undo** toast that restores every row, and a swipe on a row marks Present / Absent.
- Tests: phone-check.cjs fails if any attendance control is under 44px. Deploy: site files only (sw `portal-shell-v187`).

## Loading placeholders (skeletons everywhere)
- What: plain "Loading..." text and spinners replaced by grey skeleton blocks (`Skeleton.list(label, n)`, `Skeleton.lines(label, n)` in `js/skeletons.js`; one screen-reader label, blocks hidden) on: My Groups, unenrolled students list, no-class days, attendance dates, Course Plan, saved scans, lecturer notes, Share exam, exam photo review (and its admin lists).
- Rules: placeholders are static markup (no user data). Select placeholders and button "Loading..." labels are unchanged.
- Tests: phone-check "skeleton helpers" check; run-tests and axe (light + dark) clean.
- Deploy: site files only (sw `portal-shell-v188`). No Worker, Apps Script or secrets.

## Student Today schedule moved behind a notification bell
- What: the Today card no longer takes space on the student dashboard. A bell button (`#todayBellBtn`, 44px, students only, left of the profile button) opens a dropdown right under the bell, like a social app's notifications (`#todayDlg`, UI.overlay: right-aligned below the header with a small caret, light dimmed backdrop, tap outside or Esc to close) with the same content: the "N exams waiting" line, and each class meeting today with time, room, online / no-class / attendance chips and the topic line. A red badge (`#todayBellBadge`) counts today's classes plus one for waiting exams (9+ cap); hidden when nothing is scheduled. With nothing today the sheet shows an empty state.
- Rules: tapping a class row opens that class and closes the sheet; the exam line closes the sheet and scrolls to the exam list (`#studentExamsSection`). Data and Worker route unchanged (`/api/student-today`).
- Front end: `js/student-today.js` (`StudentToday.set(today, exams)` called from `renderStudentDashboard`, `StudentToday.open()`, `todayPanelHtml`), bell markup in `DashboardUI.renderHeader` (`js/components-dashboard.js`). `todayCardHtml` is removed.
- Tests: phone-check (no inline card, bell 44px with badge, sheet rows, closes on X and after opening a class; axe light + dark clean).
- Deploy: site files only (sw `portal-shell-v190`).

## Student bell: deadlines, new grades, absences, no class
- What: the student bell dropdown now has sections in this order: **No class today / Online class today** (top, from the classes list), **Heads up** (open exams closing within 48 hours with the time left; an absence warning at 3 or more absences in one class), **Recent grades** (scores of activities dated in the last 14 days, up to 10; a blue dot marks ones not seen yet), then **Today** (the "N exams waiting" line and the class rows). The badge counts classes today + the exam line + closing exams + absence warnings + unseen grades.
- Rules: tapping a grade or absence row opens that class summary; a closing exam row scrolls to the exam list. "Seen" grades are remembered on this device only (`bellSeen:<userId>` in localStorage, entries `assessmentId:score`, so a changed score counts as new again); opening the dropdown marks the shown grades seen (dots stay for that view, the badge drops them). Scores use the same capped value as the student summary; no new privacy exposure. Exam closing time uses the exam list already loaded (`toDate`, GMT+8 like `scheduleMs`).
- Not done: "missing uploads". Uploads have no due date and are not linked to activities, so a reminder cannot be honest. Needs a due-date field first.
- Worker: `GET /api/student-today` now also returns `alerts: { absences: [{courseId, code, courseTitle, absent}], grades: [{id, courseId, code, courseTitle, title, score, max, date}] }` (two more batched queries; constants `ABSENCE_ALERT = 3`, `GRADE_DAYS = 14`, `GRADE_MAX = 10` in `worker/student-today.js`). Own data only (same `self: studentId` rule).
- Tests: worker.test.mjs (2 absences no warning, 3 warns for that class only, grades recent + scored only + capped, other students' scores excluded); phone-check (badge count, sections and order, New dot gone on reopen, axe light + dark).
- Deploy: Worker (alerts) and site files (sw `portal-shell-v191`). No new tables, no Apps Script, no secrets.

## Bell grade opens the score list
- What: tapping a row under "Recent grades" in the student bell opens the class summary and then the score list of that grade's term + category (e.g. "Mid-Term | Written"; Major Exam for exams), the same list the summary tile opens, instead of stopping at the summary.
- How: `/api/student-today` grades now carry `term` and `category`; the row has `data-grade-term` / `data-grade-category`. `StudentToday.takePending()` is read once by the class-summary opener in `js/course.js`, and after the summary loads `StudentToday.openScores()` taps the matching `.view-scores-trigger` tile (same code path as tapping it by hand). Other bell rows (absences, classes) still open only the summary.
- Tests: worker.test.mjs (term + category returned), phone-check (grade row opens the Written list and closes the dropdown; axe light + dark).
- Deploy: Worker (two more fields) and site files (sw `portal-shell-v192`).

## Lecturer bell
- What: the header bell (same button, badge and dropdown as the student's) now works for lecturers. Sections: **Heads up** (password reset requests, opens Admin; items unsaved on this device, opens the Unsaved center), **Waiting for a grade** (per class: uploads whose Narrative, Individual and Report grades are all empty, from the last 60 days; opens the class), **Classes today** (classes that meet today, plus online / no-class days: time, room, student count, "Attendance taken" or "Attendance not taken yet"; the row opens the class and its attendance page, a no-class day only opens the class). The badge counts classes still to mark + classes with uploads waiting + reset requests + unsaved items. Empty: "All caught up".
- Worker: `GET /api/lecturer-today?lecturerId` (`worker/lecturer-today.js`, registered after student-today; RULES `who: lecturer, mine: lecturerId`, so a lecturer only reads their own classes; 4 batched queries + 1 for uploads, cap 80 classes; a Submissions table without the grade columns just shows none). Password reset requests keep their own route; the bell reads the count `refreshResetBadge` loads (`resetRequestCount()` in `js/password-requests.js`).
- Front end: `js/lecturer-today.js` (`LecturerToday.refresh/open/init`); shared look and dropdown from `js/student-today.js` (`BellUI`, `openBellDropdown`). The dashboard load refreshes the bell quietly; opening the bell refreshes again (attendance may have been taken since). A failed call keeps the last answer.
- Also: grade rows and absence rows in the student bell lose their long aria-label (visible text is the name); Enrolled chip is darker green and the exam "Open until" text darker grey (axe contrast).
- Tests: worker.test.mjs (meets today vs other day, attendance not taken then taken, student count, waiting counts recent ungraded only, other lecturer and student get 403); phone-check (bell, sections, attendance chips, intent link, dropdown under the bell; axe light + dark).
- Deploy: Worker (new route) and site files (sw `portal-shell-v193`). No new tables, no Apps Script, no secrets.

## Uploads to grade (class-wide list)
- What: a lecturer screen with every upload of a class in one list, so grading does not mean opening each student's summary. Class screen > Course Actions > Grades & Exams > **Uploads to Grade** (`#openUploadGradingBtn`, page `#uploadGradingModal`). Filters: Show (Not graded default / Graded / All uploads), Term, and a search by student or title. Header line: "N to grade · M uploads in total". Each row: title and term, student name(s), time, View (opens the file or link), the three grade boxes (Narrative, Individual, Report, 44px, decimal keyboard), Save grades (Enter in a box also saves). A group upload (rows sharing one file) is listed once with its members, and saving grades all of them, as the server already does (`/api/grade-submission` by `fileUrl`).
- Rules: "graded" = any of the three grades filled (same rule as the history cards and the bell). A row just saved stays in the Not graded view until a filter changes, so it does not jump away; a saved grade refreshes the lecturer bell. Lecturer only: `GET /api/class-submissions?courseId` is not in `RULES`, so `courseId` must belong to the signed-in lecturer (403 otherwise); newest first, capped at 1000.
- Bell: the "Waiting for a grade" rows in the lecturer bell now open the class and then this screen (`data-intent="openUploadGradingBtn"`).
- Files: `js/upload-grading.js` (`UploadGrading`, `groupUploads`), route in `worker/uploads.js`, tile in `js/components-class.js`, init in `js/app.js`.
- Tests: worker.test.mjs (list with names and grades, only this class, other lecturer / student / missing id refused, grading removes it from the bell); phone-check (tile opens it, group shown once, filters, save sends `fileUrl` + grade, empty state; axe light + dark).
- Deploy: Worker (new route) and site files (sw `portal-shell-v194`). No new tables, no Apps Script, no secrets.

## Edit details from Uploads to Grade
- What: each row in Uploads to Grade has an **Edit** button (next to View) that opens the same editor as the student summary: term (Mid / Final), title and description. A group upload changes for every member (the Worker keeps the "[Group Upload ...]" tags). The row also shows the description (system tags hidden, two lines). After saving, the list reloads and keeps the filters, so an upload whose term changed moves with its term filter.
- How: `SubmissionEdit.openFor(sub, then)` in `js/submission-edit.js` (the student summary path uses it too, refreshing the summary); `UploadGrading.edit` passes a reload. `#editSubmissionModal` z-index raised from 120 to 200 so it opens above the full-page list. Route unchanged (`POST /api/update-submission`, same validation: title rules, term list, 2000-character description).
- Tests: phone-check (Edit opens above the list with the current term, title and description; saving sends submissionId, term and title; modal closes; axe light + dark); the Worker route keeps its existing tests.
- Deploy: site files only (sw `portal-shell-v195`).

## Individual grades for group members (Uploads to Grade)
- What: a group upload row in Uploads to Grade has a **Grade each member separately** button (**Same grade for all members** to go back). Default stays one grade for everyone. In each-member mode every member has their own Narrative / Individual / Report boxes (44px); what was typed in the shared boxes prefills members that have no grade yet. Members who already have different grades open in each-member mode so the difference is visible.
- Rules: Save sends one `POST /api/grade-submission` per member by `submissionId` (no `fileUrl`, so only that member changes), or one call by `fileUrl` for "same for all" (as before). Calls run one after another; if one fails the message says how many members were saved and Save can be pressed again. A group counts as graded only when every member has a grade; with some graded the row says "Some members graded" and stays in Not graded. Saving "everyone" with all boxes empty while members have different grades is refused (it would wipe them). No new route: each call is checked by the existing ownership rule (`submissionId` / `fileUrl` belong to the signed-in lecturer).
- Not changed: the Save Grades button on a student's own history card still grades the whole file (all members); use Uploads to Grade for per-member grades.
- Files: `js/upload-grading.js` (rewritten: `groupUploads` keeps `members` with their own grades; `toggleSplit`, per-member `save`).
- Tests: worker.test.mjs (grade by submission changes one member, by file changes all, another lecturer refused); phone-check (toggle, prefill, 44px, two calls with the right ids and `fileUrl` null, no shared value when members differ, empty save sends nothing; axe light + dark).
- Deploy: site files only (sw `portal-shell-v196`).

## Submission requirements: who has not submitted, deadlines, late, duplicates
- What: Uploads to Grade now has two tabs. **Uploads** is the list as before, plus a Requirement filter and, on every upload, a **Requirement** box where the lecturer links it to a requirement (students' upload form is unchanged). **Requirements** lists what each class must hand in: title, term, category (Narrative / Individual / Report), an optional deadline (Philippine time) and who must submit, either **each student** or **each group of a group set** (Reporting or any other set). Each card shows "N of M submitted · X not submitted · Y late · Z duplicate"; a passed deadline with missing work is marked in red. Tapping a card lists every group (or student), **not submitted first**, with members, status chips, the linked uploads (time, Late) and an **Unlink** button; Edit and Delete (uploads stay, just not linked) are there too. Groups with no members and students outside every group are explained, not counted.
- Rules: an upload is **Late** when every upload for that group or student came after the deadline (one on-time upload counts as on time); late uploads are accepted and only marked. A group upload is one upload (its member rows share the file); more than one different upload for the same group or student is a **Duplicate**. Linking a second upload for something that already has one asks first (409 from the server, "Link anyway?"); both are then flagged until one is unlinked. Linking a group upload links every member's row (same class, file and title). Deleting uploads is not offered here.
- Worker: new `worker/requirements.js`: `GET /api/requirements`, `GET /api/requirement-status`, `POST /api/requirement-save`, `POST /api/requirement-delete`, `POST /api/link-submission`. New table `Submission_Requirements` and column `Submissions.Requirement_ID`, both created lazily by `ensureRequirements` in `worker/schema.js` (no manual DB step; first call of any of these routes or `/api/class-submissions` creates them). Lecturer-only (not in `RULES`): `courseId` is required, checked by the gate, and the route also checks that the lecturer owns the course and that requirement and submission belong to it (404 otherwise). `setRows` / `setBelongs` are now exported from `worker/groups.js`. `/api/class-submissions` also returns `Requirement_ID`.
- Front end: `js/upload-requirements.js` (`Requirements`: list, detail, form, link, unlink), tabs and link boxes in `js/upload-grading.js`, `Requirements.init()` in `js/app.js`. Link boxes, Late/Duplicate chips and the filter update without repainting rows, so typed grades are not lost.
- Tests: worker.test.mjs (validation, other lecturer and student refused, missing then late, 409 duplicate then forced link, unlink, other-class submission refused, individual requirement, delete unlinks); phone-check (tab, card, detail with missing first and unlink buttons at 44px, form saves the right body, link sends the right ids and shows Late, requirement filter, duplicate asks and Cancel leaves it unlinked; axe light + dark).
- Deploy: Worker (new routes, table and column are created on first use) and site files (sw `portal-shell-v197`). No Apps Script, no secrets.
- Not done yet: a bell row for "groups that have not submitted" and student-side reminders of an open requirement.

## Bell: class on every row, requirement reminders
- **What:** every bell row names its class. Student: closing-exam rows read `IT101: Midterm Quiz closes in 5 h` with the class title underneath; the "N exams waiting" line lists `IT101: Midterm Quiz` per exam (first 5, then "+N more"). Grades, absences, classes and the lecturer rows already carried the class code and title.
- **Student bell, Heads up:** `IT101: Poster not submitted` (class title, Group name, Due date; red "Was due" when late). Comes from `alerts.requirements` in `GET /api/student-today`: requirements of the student's own classes with no upload linked yet by the student or any member of their group (group requirement: only if the student is in a group of that set; "each student" requirements: always). Kept until 14 days after the deadline. Tap opens the class summary. Counts in the badge.
- **Lecturer bell, Not submitted:** `IT101: 2 of 5 groups not submitted` (requirement title, class title, deadline). Comes from `notSubmitted` in `GET /api/lecturer-today`: own classes only, from 7 days before the deadline to 30 days after, max 10. Tap opens the class on the Uploads to Grade screen's Requirements tab (`data-ug-tab-after="req"` -> `UploadGrading.nextTab`). Counts in the badge.
- **Rules:** a requirement counts as submitted when any upload is linked to it (`Submissions.Requirement_ID`), same as the Requirements tab. A bell failure never blocks the rest of the bell (requirement lookup is wrapped).
- **Files:** worker/requirements.js (`lecturerNotSubmitted`, `studentOpenRequirements`), worker/student-today.js, worker/lecturer-today.js, js/student-today.js, js/lecturer-today.js, js/upload-grading.js.
- **Tests:** worker.test.mjs (Submission requirements block: bell rows, windows, group vs individual, update on submit); phone-check (class labels, requirement rows, badge 7/6, light/dark/axe).
- **Deploy:** Worker, site files (sw v198). No Apps Script, no secrets.

## Students tag uploads to a requirement; lecturer chooses who gets a bell reminder
- **What:** the student's Submit Document form has "For requirement (optional)", listing the class requirements that apply to the student (group requirements only if the student is in a group of that set; "each student" ones always), with due date, "was due" when late, and "already submitted". Choosing one fills the term and, for a group requirement, the "Upload as" set and its members. The upload is saved with `Submissions.Requirement_ID` (the group's member rows too), so it shows under the requirement at once; late uploads are marked Late as before. The lecturer's Upload for student form has the same picker.
- **Reminders:** each requirement has a "Remind students in their bell" checkbox (`Submission_Requirements.Notify`, default off, added lazily by `ensureRequirements`). Only requirements with Notify on appear in the student bell, and only until the student's group (or the student) has an upload linked. The picker lists all requirements whether or not Notify is on. The requirement card shows "Students reminded".
- **Rules:** `GET /api/student-requirements?courseId&studentId` (auth `self` + `enrolled`). Upload routes (`upload-submission`, `finish-chunked-upload`) accept `requirementId`; `verifyUploader` refuses one that is not in the class (400) or a group requirement when the student has no group in that set. `POST /api/requirement-save` takes `notify`.
- **Files:** worker/requirements.js (`studentRequirementChoices`, `requirementProblem`, `partyOf`), worker/uploads.js, worker/schema.js, worker/auth.js, js/course-dashboard.js (`loadRequirementChoices`, `pickRequirement`), js/components-dashboard.js, js/upload-requirements.js.
- **Tests:** worker.test.mjs (Submission requirements block: Notify gating, choices per student, tagged upload, refusals); phone-check (picker escaped, term filled, meta sends `requirementId`, notify in save).
- **Deploy:** Worker, site files (sw v199). No Apps Script, no secrets.

## Bell: program, year and section on every row
- **What:** every bell row that belongs to a class now shows its program, year and section (e.g. `BSIT 3-A`) next to the class title. Built by `sectionLabel(course)` in worker/shared.js from `Target_Course`, `Target_Year`, `Target_Section` and sent as `section` with each item.
- **Where:** student bell: today's classes (chip beside the title), no-class/online lines (`IT101 (BSIT 3-A)`), closing exams, "N exams waiting" lines, absences, requirements, recent grades. Lecturer bell: classes today (chip), waiting for a grade, not submitted. APIs: `/api/student-today` (classes, alerts), `/api/lecturer-today` (classes, waiting, notSubmitted), `/api/student-accessible-exams` (`section` on each exam).
- **Tests:** worker.test.mjs (`section` on lecturer and student bell rows; test Courses table now has the Target_* columns); phone-check (section appears in both bells, light/dark/axe).
- **Deploy:** Worker, site files (sw v200). No Apps Script, no secrets.

## Rename: "Uploads to Grade" is now "Submissions"
- The class screen tile, the screen title and its dialog label read **Submissions** (it grades uploads, edits them, links them to requirements and tracks who has not submitted). Tabs stay Uploads and Requirements; bell sections stay "Waiting for a grade" and "Not submitted". Element IDs unchanged (`openUploadGradingBtn`, `uploadGradingModal`).
- **Deploy:** site files only (sw v201).

## Join a class card: search-style field
- The student dashboard's "Join a class with a code" card is now one rounded field: `Enter class code` is the placeholder of a text input (`#joinInlineCode`, upper-cased as typed) with the **Join** button (`#openJoinBtn`, submit) at its end. Join (or Enter on the keyboard) looks the code up and opens the same "Is this your class?" confirm dialog; an empty field just focuses. The bottom-bar Join tab still opens the dialog directly.
- **Files:** js/class-invite.js. **Tests:** phone-check (placeholder, button on the same row, >= 44px, Join shows the confirm step). **Deploy:** site files only (sw v202).

## Bell: "not submitted" row opens the upload form
- Tapping a requirement row in the student bell opens the class summary as before, then the Submit Document form of that class with the requirement already chosen (term and group set filled by the existing picker logic). Flow: row carries `data-want-requirement`; the bell remembers it (`StudentToday.takePending` / `openScores`), sets `document.body.dataset.wantRequirement` and taps `#openSubmitDocModalBtn`; `CourseDashboard.loadRequirementChoices` reads and clears it and selects the requirement if it applies to the student.
- **Files:** js/student-today.js, js/course-dashboard.js. **Tests:** phone-check (row tap -> form open, `submitRequirement` = RQ1, term filled). **Deploy:** site files only (sw v203).

## Student dashboard: classes grouped by day
- "My Active Courses" is now grouped by weekday: **Today** first, then **Tomorrow** and the following days, classes with no day under **Other**; earliest class first inside a day. Each group has a small heading (`[data-day-group]`); cards keep `data-course-card` and now carry `data-day`. The search box hides a group when none of its classes match (`js/dash-nav.js` `applyFilter`).
- **Files:** js/course-dashboard.js (`studentDayGroupsHtml`), js/dash-nav.js. **Tests:** phone-check (at least two groups, every group has a card, first heading is Today/Tomorrow/a weekday). **Deploy:** site files only (sw v204).

## Student bell: "Seen earlier"
- At the bottom of the student bell a collapsed **Seen earlier (N)** button (`#bellEarlierBtn`, `aria-expanded`) opens a list of: scores older than the 14 day "recent" window, up to 60 days back, max 15 (tap opens the score list as a grade row does), and requirements the student's group (or the student) already submitted in the last 30 days (`IT101: Essay submitted`, with class, section, group, date). When nothing is new the bell says "Nothing new right now." above the button. Nothing here counts in the badge or the blue dots.
- **API:** `GET /api/student-today` adds `earlier: { grades, submitted }` (worker/student-today.js, `studentSubmittedRequirements` in worker/requirements.js).
- **Tests:** worker.test.mjs (older score listed and not "new", 2020 score gone, submitted requirement listed with class, unsubmitted one not); phone-check (collapsed by default, toggles, contents). **Deploy:** Worker, site files (sw v205).

## Lecturer bell: Submissions due (deadline reminders)
- The lecturer bell section formerly "Not submitted" is now **Submissions due**. Each row: `IT101: 2 of 5 groups not submitted` (or `nobody has submitted yet` when no one has, or `all submitted` when only late ones remain), then requirement title, class title, year/section, **how close the deadline is** (`3 days left`, `Due tomorrow`, `Due today`, `Overdue 2 days`, with the date and time in brackets, Manila time) and `N late`. Red icon once overdue. Tap opens the class on the Requirements tab.
- **Rules:** unchanged window (7 days before to 30 days after the deadline, own classes, max 10, earliest deadline first); a requirement now also appears when everyone submitted but some uploads were late (`late` = parties whose every upload came after the deadline). `GET /api/lecturer-today` `notSubmitted` rows gain `late`.
- **Tests:** worker.test.mjs (overdue requirement: 1 missing + 1 late; all submitted but late still listed); phone-check (heading, days left, late, nobody-yet, overdue). **Deploy:** Worker, site files (sw v206).

## Submissions: select several and grade together
- **Select several** (button above the list, `#ugPickBtn`) adds a tick box (44px target) to every upload and a bottom bar (`#ugBulkBar`): "N selected", **All shown** (everything the filters show), **Clear**, the three grade boxes and **Apply to selected**. Type the grade once; boxes left empty keep each upload's own grade. A confirm dialog names the grade and the count first. Uploads with different member grades keep each member's other grades (one call per member); the rest go by file as before. Selection clears after applying; **Done selecting** removes the tick boxes.
- Uses the existing `POST /api/grade-submission` (no Worker change). The bell's "waiting for a grade" count refreshes.
- **Not included:** "give 0 to everyone who has not submitted": grades live on uploads and a student with no upload has no row to grade, so that needs a separate score store and is left for later.
- **Files:** js/upload-grading.js. **Tests:** phone-check (tick boxes >= 44px, bar, apply bodies incl. mixed members keep Report grades, selection clears). **Deploy:** site files only (sw v207).

## Extra points carry over to a second assessment
- **Rule (lecturer chooses per assessment):** a score above the max (achievements, extracurriculars) is still typed in Record Scores and counts at most the max on that assessment. In Record Scores, **Extra points go to** (`#scCarryTo`, shown for a saved assessment) picks a second assessment of the class; every student's surplus (score minus max) is then **added 1 to 1 to their score there, never above that assessment's own max**. Whatever does not fit is not used. A student with no stored score on the second assessment still gets the surplus (they show it in summaries); the second assessment's stored scores are never changed. "Nowhere" switches it off.
- **Limits:** the target cannot send its own extra points on (no chains), an assessment that receives extra points cannot send them on, target must be in the same class, self is refused (400). Deleting the target clears the setting. The note in Record Scores says how many scores are above the max, the total extra points and where they go; the receiving assessment says "Gets extra points from ...".
- **Where it counts:** computed when read (`effectiveScores` in worker/scores.js), like the cap: `GET /api/student-summary`, `GET /api/class-summary` (so score cards, Class Summary and the Class Grade export follow). Not applied to: the student bell's recent grades, Exam Results dashboards and Record Scores itself (raw stored numbers).
- **Data/API:** `Assessments.Carry_To` (lazy `ensureAssessmentCarry`); `GET /api/assessments` returns it; `POST /api/assessment-carry { courseId, assessmentId, carryTo }` (lecturer-only, ownership by the gate).
- **Files:** worker/scores.js, worker/schema.js, js/course-scores.js (`paintCarry`, `setCarry`), js/components-class.js. **Tests:** worker.test.mjs (math, cap, no-score student, refusals, switch off, delete); phone-check (picker hidden for new, 44px, request body, note). Also: delete-assessment button got an accessible name; phone-check deadlines are now relative to today.
- **Deploy:** Worker, site files (sw v208). No secret or Apps Script change.

## Bonus points (two sets per assessment)
- **What:** in Record Scores, a saved assessment shows **Bonus points (up to 2 sets)**. Each set (Bonus 1, Bonus 2) has an optional label, a **points** input (0 to 1000) and a tick list of the **qualified students** (Select all / none). Save bonus N stores it; Clear removes it. Sets are independent; a student in both gets both.
- **Rules:** the bonus is added to the student's stored score, then the normal cap at the assessment max and the **Extra points go to** carry-over apply to the total (so bonus above the max can flow to a second assessment). A student with no stored score on that assessment gets no bonus (nothing to add to). Only students enrolled in the class are kept; points 0 or no students removes the set; slot other than 1 or 2 is 400. Deleting the assessment deletes its bonus.
- **Display:** Record Scores shows a "+N bonus" chip beside qualified students and counts bonus in the extra-credit note; the student's score breakdown shows `15/20 (+3 bonus)`. Raw typed scores are never changed.
- **Where it counts:** same as carry-over (`effectiveScores(assessments, scores, bonusRows)`): `GET /api/student-summary` (also returns `Bonus`) and `GET /api/class-summary`, so score cards, Class Summary and the Class Grade export follow. Not applied to the student bell's recent grades or Exam Results dashboards.
- **Data/API:** table `Assessment_Bonus (Assessment_ID, Slot, Label, Points, Students JSON, Updated_At)` created lazily by `ensureAssessmentBonus`; `GET /api/assessment-bonus?assessmentId=` and `POST /api/assessment-bonus { assessmentId, slot, label, points, students[] }` (lecturer-only, ownership by the gate).
- **Files:** worker/scores.js, worker/schema.js, js/course-scores.js (`paintBonus`, `saveBonus`, `bonusOf`), js/components-class.js. **Tests:** worker.test.mjs (both sets add, cap, carry, no-score, enrolled-only, refusals, remove, delete); phone-check (two sets, 44px targets, request body, chip), axe clean light and dark.
- **Deploy:** Worker, site files (sw v209). No secret or Apps Script change.

## Record Scores scrolling + extra points named where they go
- **Scroll fix:** Record Scores body (`#scBody`, from the alert to the score table) now scrolls on its own; the score table is capped at 55% of the screen height; Delete / Save stay fixed at the bottom. Opening Bonus 1/2 no longer traps the screen.
- **Extra points shown:** in Record Scores each student above the max gets an amber chip `+N extra points → <second assessment>` (bonus included). The student's score breakdown (`GET /api/student-summary`) now says on the sending assessment `N extra points went to "X"` and on the receiving one `includes extra points from "Y" (N)` (new fields `ExtraOut`, `ExtraTo`, `ExtraIn`, `ExtraFrom`).
- **Tests:** worker.test.mjs (summary fields), phone-check (body scrolls with a bonus set open, Save visible, chip). **Deploy:** Worker, site files (sw v210).

## Toast in the middle on a sideways phone
- On a phone held sideways (landscape, height up to 600px) the toast (`#toastHost`) is centered on the screen so it never covers the close button at the top right. Also removed a block of orphan declarations in `styles.css` (selector lost long ago, it swallowed the next rule). **Deploy:** site files (sw v211).

## Bonus points start collapsed
- The Bonus points block in Record Scores is one collapsed section (`#scBonusWrap`) whose title shows how many sets are in use; Bonus 1 and Bonus 2 inside it are collapsed too, so it takes one 44px line until opened. phone-check checks the collapsed start. **Deploy:** site files (sw v212).

## Record Scores: one collapsed Options card
- **One Options card** (`#scOptions`, closed at the start) holds One score per group, Extra points go to and the Bonus sets, each on its own row with 44px controls. The closed card shows a one-line status (group set, `→ target`, `N bonus`). The student count moved into the table header; the long notes were cut (the extra-credit note is one line, the per-student chip is just `+N extra`, the "goes to" info shows only on the receiving assessment). **Files:** js/components-class.js, js/course-scores.js (`paintOptionsInfo`). **Deploy:** site files (sw v213).

## Version checking (the app updates itself) + bell scores follow bonus/carry-over
- **Version check:** `js/version.js` holds `APP_VERSION` (= the cache name in `sw.js`, e.g. `portal-shell-v214`). `js/version-check.js` reads the live `sw.js` (no-store) on start (after 3 s), when the app returns to the front, when the phone goes online and every 5 minutes. A different version shows a blue banner "New version found. Updating..." and reloads on the new files (service worker updated first). **Never over lost work:** with unsaved items (`UnsavedCenter`), a running exam (`ExamSecure.active`, accessible exam overlay) or a text field being typed in, the banner says "A new version is ready. It will update when your work is saved." with an **Update now** button (44px) and retries every 10 s, reloading by itself once safe. Offline: nothing happens.
- **Standing rule:** every front-end change bumps `sw.js` and `js/version.js` to the same value; `tools/tests/version-match.mjs` (in run-tests) fails when they differ.
- **Bell scores:** the student bell's new grades and Seen earlier now use the same score as the summaries (bonus points + carried-over extra points) via `effectiveForStudent` in worker/scores.js. Exam Results show the exam's own result with the class-record score next to it (see "Recorded score in Exam Results").
- **Tests:** worker.test.mjs (bell shows bonus score), version-match.mjs, phone-check (banner while an exam runs, 44px button, reload once safe). **Deploy:** Worker, site files (sw v214). The first deploy containing this still needs one manual reload on each device; from then on it updates itself.

## Class reminder: copy message + BCC emails through a separate mail account
- **Where:** Submissions > Requirements, at the top of the list when anything is unsubmitted: **Remind the class about everything not yet submitted** with **Copy message** and **Email (BCC)** (44px). It covers **all requirements of the class at once** (only those with someone missing; late and duplicate are not reminded). `GET /api/class-reminder?courseId`.
- **Copy message** (Messenger group chat): `Reminder for <code title section>: these are not yet submitted in the portal.` then each requirement (`title (term, category), is due / was due <date, Manila>`) with its pending list: a **group** requirement lists group names only, an **individual** one lists students ("Given Last"). Ends `If you already did, ignore this message. Thank you!` (no "message me").
- **Email (one per student, no BCC):** each student who has not submitted gets **one email listing everything that student is missing** (a student missing two things gets one email with both). Subject is always `No reply: A requirement is not yet submitted`; the text says it is a no-reply message and not to reply, greets the student by given name, lists each requirement with its deadline, names the **group for a group requirement** (`Group Report 1 (Group: Alpha)`) and ends "If you already did, ignore this message." The lecturer first sees a confirm (`N emails, one for each student ... Uses N of today's email quota`). The **Worker** sends (`POST /api/class-reminder-email { courseId }`; recipients computed server-side), in calls of up to 20 emails to the mail script (`action: "batch"`) to stay under the Worker subrequest limit.
- **Separate mail account:** emails go through a second Apps Script, `gas/Mail.gs`, deployed under its own Google account (the Drive script `gas/Code.gs` is unchanged and keeps its account). Worker variable **`MAIL_WEBHOOK_URL`** and secret **`MAIL_SECRET`** (= the script property `SECRET` of the mail script). Password emails (lecturer reset and Forgot password) now use the mail script too; without `MAIL_WEBHOOK_URL` they keep using the Drive script as before (reminders need the mail script and say so).
- **Quota:** the mail script counts one recipient per email (about **100 emails/day on a free Gmail**, 1500 on Workspace), so a reminder uses one per student. The Worker asks the mail script for the remaining quota first and **refuses to send** (nothing sent) when the reminder would not fit. Copy message has no limit.
- **Files:** worker/requirements.js (`classReminder`, `reminderEmail`, routes), worker/gas.js (`callMail`), worker/accounts.js, gas/Mail.gs, js/requirement-reminder.js, js/upload-requirements.js. **Tests:** worker.test.mjs (one email per student, subject, no-reply text, group named, quota refusal, mail script URL/secret), phone-check (copied text, confirm text, request, 44px).
- **Deploy:** Worker, site files (sw v217), **new Apps Script project** with `gas/Mail.gs` under the mail account (steps in the file header), Worker variable `MAIL_WEBHOOK_URL` and secret `MAIL_SECRET`. Drive script unchanged.

- **Older mail script:** if the deployed mail script has no `batch` action ("Unknown action"), the Worker sends the emails one by one when there are 20 or fewer, otherwise it says to paste the latest `gas/Mail.gs` and deploy a new version. Always redeploy the script after updating it (Deploy > Manage deployments > edit > New version).

## Classes today stop when the term period is over
- Once a class's **Term Period Settings** are over (today, GMT+8, is after the **Final Term end date**), the class no longer appears under "Classes today" in the student bell (`/api/student-today`) or the lecturer bell (`/api/lecturer-today`), including its no-class and online rows. No Final Term end date set: nothing changes. Other bell items (uploads waiting, requirements, grades) are unchanged. Helper `termPeriodOver` in worker/shared.js.
- **Tests:** worker.test.mjs (gone the day after the end date for both bells, shown while the term runs). **Deploy:** Worker only (no site change).

## Submissions: group filter and sort, collapsible filters, class on each upload; Copy message fix
- **Layout (uploadGradingModal, Uploads tab):** the search box (`#ugSearch`) is now the first line after the tab list. Show, Term, **Group**, **Sort by** and Requirement live in one collapsed card, **Filters and sorting** (`#ugFilters`); the closed card shows what is active (e.g. `Not graded · Group: Alpha`).
- **Group filter + sort:** Group lists the groups found in the uploads (the uploader's `Enrollments.Group_Name`, the Reporting group), plus "No group". Sort by: Newest first (default), Oldest first, **Group**, Student name, Title. Search also matches the group name. `GET /api/class-submissions` now returns `Group_Name` per row and `course { code, title, section }`.
- **Each upload row** shows the class line (`IT101 · IT Fundamentals 1 · BSIT 1-A`, i.e. course, year and section) and a purple **Group: name** chip.
- **Copy message on phones:** the copy used to start after the network call, so phones refused it (no tap permission left). Now the clipboard is handed a promise of the text inside the tap (`ClipboardItem`); if the phone still refuses, a full-screen sheet shows the message selected with a **Copy message** button (a fresh tap) and the text can also be touched-and-held.
- **Tests:** worker.test.mjs (course + group in the list), phone-check (search after the tabs, filters collapsed, class + group line, group filter, group/title sort, copy sheet fallback). **Deploy:** Worker, site files (sw v218).

## Two mail accounts (more daily quota) + reminder sending that no longer "fails" while mails go out
- **Second account:** Worker variable **`MAIL_WEBHOOK_URL_2`** (and optional secret `MAIL_SECRET_2`; `MAIL_SECRET` is used when it is not set) = the same `gas/Mail.gs` deployed under a second Google account (about 100 more emails a day). `mailAccounts(env)` in worker/gas.js lists them.
- **How emails are shared out:** account 1 is filled first, the rest goes to account 2. 10 emails with 2 left in account 1 = 2 through account 1 and 8 through account 2. Each chunk asks both scripts for their quota first (`action: "quota"`). Not enough quota in both together: nothing is sent for that chunk and the message says how many are left. Password emails (`callMail` without an account) use account 1 and fall back to account 2 when account 1 reports its quota is used up.
- **Why the toast said "failed" although mails went out:** the browser gave up after 30 seconds while the Worker was still sending a long list, and a slow script answer could also come back as a page instead of JSON. Now the browser sends in **chunks of 10** (`POST /api/class-reminder-email { courseId, done[] }`, each answers `sentEmails` and `left`; the browser repeats until `left` is 0; `done` can only remove people, recipients are always computed on the server). When a script's answer is lost, the Worker re-reads that account's quota: the drop is the number really sent, so the result is "Sent X of Y" with the true X, and pressing Email again sends only the rest (people already emailed are skipped when they are in `done`; after a page reload start again from the list, which only holds people still missing).
- **Quota shown before sending:** `GET /api/class-reminder` returns `quotaLeft` (both accounts added); the confirm shows `(N left)` and a reminder bigger than that is refused before anything is sent.
- **Tests:** worker.test.mjs (account 1 first then account 2 with its own secret, `done` skips, quotas added, lost answer counted from quota), phone-check (confirm shows the quota). **Deploy:** Worker, site files (sw v219), variable `MAIL_WEBHOOK_URL_2` (+ `MAIL_SECRET_2` if its SECRET differs). No Apps Script change: the same `Mail.gs` in both accounts.

## Mail with the original Code.gs (Worker only)
- **What:** both mail accounts run the unchanged `gas/Code.gs` (only its `email` action: one recipient per request). The Worker no longer needs `quota` or `batch` (`gas/Mail.gs` is optional; if it is deployed its real `quota` is used).
- **Rules:** secret = `MAIL_SECRET`, else `GAS_SECRET` (account 2: `MAIL_SECRET_2`, `MAIL_SECRET`, `GAS_SECRET`). Quota left = script `quota` when it answers, else `MAIL_DAILY_LIMIT` (default 100) minus sends in the last 24 h from `Mail_Log` (created lazily, rows older than 2 days deleted). Reminder chunks (10) send one email per request; account 1 first, remainder on account 2, both accounts in parallel. A "too many times / quota / limit" error fills that account's log to the limit, so the next run uses the other account; `callMail` (password emails) fails over the same way. Counts come from each answer, so a failed toast now means it really failed.
- **Tests:** worker.test.mjs (Code.gs mock: no quota/batch, `GAS_SECRET` key, estimate, account 1 then 2, real out-of-quota error, next run on account 2). **Deploy:** Worker only (no site files, no Apps Script). Vars `MAIL_WEBHOOK_URL`, `MAIL_WEBHOOK_URL_2`; no new secret needed.

## Progress window while sending reminder emails
- **What:** pressing Send in the Requirements reminder opens a small window with a progress bar and "Sent X of Y (Z%)". It updates after every 5 emails (the Worker still takes `count`, max 10). Stop (or closing the window) stops after the chunk in progress; Email again sends only the rest. Errors still say "Sent X of Y".
- **Look (v221):** paper-plane icon, big percent, bar, "X of Y sent · Z left", keep-open hint. At the end the window stays open with the result (green check "All reminders sent", or amber "Not all were sent" with the reason) and a Close button; Stop mid-way closes it.
- **Files:** js/requirement-reminder.js. **Tests:** run-tests, phone-check (light, dark, axe; checks the finished window). **Deploy:** site files only (sw v221), no Worker or Apps Script change.

## Recorded score in Exam Results
- **What:** in Manage Exams > Results, the Students table shows **Recorded: X / M** (blue, under the exam score) when the score in the class record differs from the exam's own score: bonus points and extra points carried in from another assessment, capped at the assessment max. The tiles, average, spread and question analysis stay the exam's own result. The CSV export has a **Recorded score** column.
- **Code:** `effectiveForCourse` in worker/scores.js (same `effectiveScores` as the summaries), used by `GET /api/exam-results` (worker/exams.js, fields `recorded`, `recordedMax` only when different and the exam has an assessment); js/course-exam.js.
- **Tests:** worker.test.mjs (bonus shows Recorded, others none, summary unchanged). **Deploy:** Worker + site files (sw v222). No table or secret change.

## Spreadsheet uploads
- **What:** the upload form (student and lecturer) also accepts Excel and CSV files: `.xls`, `.xlsx`, `.csv`, besides PDF, Word and PowerPoint. Allowed list: `ALLOWED_EXTENSIONS` in worker/uploads.js; file picker `accept` in js/components-dashboard.js. Other types (e.g. .exe) are still refused.
- **Tests:** worker.test.mjs (xlsx/xls/csv accepted, .exe refused). **Deploy:** Worker + site files (sw v223); no Apps Script change (Drive stores any mime type).

## Participation points set per class
- **What:** the two numbers of the participation rule are now set for each class in **Edit Class Details** (pencil next to the room): **Per class attended** (points for a Present or Late day, default 2) and **Most in one day** (cap per day, default 4; also the cap of the term total = most x class days, and the perfect score of the Participation column in the Class Grade .xlsx). Whole numbers 0-20, most >= per class. Absent still gives 0. Existing classes keep 2 and 4 (empty columns = defaults). Copying a class (Duplicate) keeps its rule.
- **Code:** `Courses.Part_Base` / `Part_Max` (added lazily in `ensureCourseRoom`), saved by `POST /api/update-course` (`partBase`, `partMax`; left out = unchanged; 400 on bad numbers); `ruleOf(course)` + `dayPoints/termPoints(..., rule)` in js/participation.js, used by course-attendance.js, course-summary.js, course-class.js and class-grade-export.js. Note: the old rule capped a day at 4 (not 3), so the default max stays 4.
- **Tests:** participation.test.mjs (class rule, defaults), worker.test.mjs (save, keep, refuse bad numbers, other lecturer). **Deploy:** Worker + site files (sw v224); no secret or Apps Script change.

## Activity caller: grades reach Record Scores, and delete
- **Why grades were missing in Record Scores:** the grade is copied only when an assessment is chosen in Setup (a folded box), the choice was remembered for one day only, and a quick Save could happen before the assessment list had loaded. Fixes: (1) a line next to Save always says "Will also be saved in Record Scores: X" (green) or "Not copied to Record Scores" (amber); (2) Save waits for the list; (3) the chosen assessment is remembered per class and activity name (typing a known activity name picks it again); (4) **Send to Record Scores** in Saved grades copies every grade of an activity to an assessment, to repair grades saved without the link (`POST /api/practical-copy-scores { courseId, activity, assessmentId }`, replaces those students' scores, sets `Assessment_ID`). Cards now say "copied to Record Scores" or "not in Record Scores".
- **Delete:** a trash button on each card in Saved grades (the students on that card) and **Delete activity** (all its grades). If the grade was copied, a second question asks whether to remove the score from Record Scores too; it is removed only where it still equals the grade (a score changed by hand stays). `POST /api/practical-grade-delete { courseId, activity, studentIds?, removeScores }`.
- **Files:** worker/practicals.js, js/course-practical.js, js/practical-review.js. Lecturer-only (not in RULES, `courseId` ownership). **Tests:** worker.test.mjs (copy later, delete one / all, hand-changed score kept, other lecturer refused), phone-check.cjs (link line, delete + send buttons). **Deploy:** Worker + site files (sw v225).

## Reminder progress window: animation (v226)
- The sending window shows a small sky: a paper plane glides across it on a loop with drifting clouds and a dotted flight line, and the bar has a moving shine, so it never looks frozen (even at 0%). When done, the sky turns into the green check (or amber warning) and the animation stops. `prefers-reduced-motion`: the plane stays still. Styles: the `.rp-*` block at the end of styles.css; markup in js/requirement-reminder.js. **Deploy:** site files only (sw v226).

## Student bell: scores that exist only through carried-over points
- **What:** a student's bell (New grades and Seen earlier) now also lists an assessment where the student has no score of their own but received extra points carried in from another assessment (`Carry_To`). Before, the list came only from students' own score rows, so such a score was missing from the bell although the summary showed it. Same windows (recent / earlier), same sort and limits; the score is the capped effective score.
- **Code:** worker/student-today.js (after `effectiveForStudent`). **Tests:** worker.test.mjs. **Deploy:** Worker only; no site files. With Exam Results (Recorded score) this closes the known gaps about bonus / carry-over display.

## Class Grade screen (Summary + PLV 1-5)
- **What:** Class Summary has a **Class Grade (view)** button next to the .xlsx export. It opens a full-screen list of every student with the Summary block of the Excel file (BQ..BU): **Midterm** (BS), **Final term** (BT), **Final grade** (BU = average) and the **PLV 1-5** conversion of the final grade (>=97 1, >=94 1.25, >=91 1.5, >=88 1.75, >=85 2, >=82 2.25, >=79 2.5, >=76 2.75, >=75 3, else 5; same IF chain as the sheet, uses the unrounded grade). Non-active students show their status. Sorting: a Sort select (Name, Final grade, PLV, Midterm, Final term) + a direction button, and tappable column headers (grades start high to low, names A-Z).
- **Same numbers as Excel:** `js/class-grade-calc.js` repeats the template rules: every output on base 100; each block = sum / perfect x 60 + 40; term grade = 30% written + 30% performance (attendance + participation first, with the class participation rule) + 40% major exam; a block with no activity counts as full credit; a term with no assessments at all gives 40 (as in the file). The export now shares `planTerm` from that file. Screen: `js/class-grade-view.js`; button + `CourseSummary.viewGrade/gradeRows` in js/course-summary.js.
- **Tests:** tools/tests/class-grade-calc.test.mjs (PLV boundaries, block math, attendance, sorting), phone-check.cjs (opens the screen, sorts, tap size, axe). **Deploy:** site files only (sw v227).

## Exam sets: one picker in Print (v228)
- **What:** the Print exam dialog has one **Set to print** picker: *No set (one paper)* or Set A-F. The "number of sets" select is gone from Print. A chosen set prints with its "SET X" label; "No set" prints the exam as written with no label. The number of sets is kept in **Scanner setup** only (`scnSetCount`, set bubbles on the answer sheet: a sheet for 4 sets has no E bubble). The Answer sheet button in Print uses that saved count (note under the button: "The sheet has SET circles A-D (change this in Scanner setup)").
- **Why it is safe:** every set is built from the exam ID + its letter only, so sets A-D are identical whatever the count (tools/tests/exam-sets-count.test.mjs checks keys for count 4 vs 6, scanner sets and paper sets). Print now builds with 6 when a set is chosen.
- **Files:** js/course-exam.js (dialog, `printExam`, `printSheet`; `fillPrintSets` removed). **Tests:** exam-sets-count.test.mjs, phone-check.cjs (one picker, prints Set C). **Deploy:** site files only (sw v228).

## Email button label (v229)
- The class reminder button said "Email (BCC)", left over from the first design. Emails go one per student (no BCC), so it now says **Email**. Label in js/upload-requirements.js; docs and map wording corrected. **Deploy:** site files only (sw v229).

## Upload grades count in Record Scores (Class Grade)

**What:** Grades given to uploaded files (Narrative / Individual / Report) were not read by Class Summary, Class Grade or the Excel export, which use Record Scores only. Each upload row on the Submissions screen now has **Also record in Record Scores**: one assessment box per grade box. Save grades copies each box's grade into its own assessment (e.g. Narrative to "Narrative 1", Report to "Report 1").

**Rules:**
- `POST /api/grade-submission` takes optional `assessments` `{Grade_Narrative, Grade_Individual, Grade_Report}`. A box left out keeps its link; `""` = no link (scores already copied stay); an id must be an assessment of the upload's class (else 400). The same assessment for two boxes is refused (400).
- Each linked box copies its own number (DELETE then INSERT per student, no duplicates); an emptied box removes its copied score; unlinked boxes copy nothing. Saving by file (group upload) copies to every member; a per-member save copies to that member only.
- Links are stored in `Submissions.Assess_Narrative / Assess_Individual / Assess_Report` (lazy columns in `ensureRequirements`; the first-draft `Assessment_ID` column is unused) and returned by `GET /api/class-submissions`; regrading a linked upload updates Record Scores again.
- "Select several" has the three boxes too (default: keep each upload's own links).
- Grading by file is limited to the upload's own class (`File_URL` and `Course_ID`).

**Tests:** worker.test.mjs "Upload grade -> Record Scores"; phone-check checks the boxes (44px).
**Deploy:** Worker + site files (v231). No Apps Script or secret change.

## Requirement creates its own Record Score

**What:** On a requirement's detail screen (Submissions > Requirements) the **Record Score** button creates a Record Scores assessment for the requirement (title, maximum score; term and category come from the requirement) or picks an existing one, and applies it to every upload linked to that requirement.

**Rules:**
- `POST /api/requirement-record-scores {courseId, requirementId, assessmentId? | title, maxScore}`: lecturer-only, class and assessment ownership checked. The requirement's category (Narrative / Individual / Report) is the grade box that counts, so every linked upload gets `Assess_<Category>` set to the assessment and its existing grade in that box is copied (DELETE + INSERT per student; empty grades copy nothing).
- Saved on `Submission_Requirements.Assessment_ID` (lazy column). `link-submission` passes it to uploads linked later. Later grading follows the per-box "Also record in" rule.
- After applying, the Uploads tab reloads (`uploads-changed` event) so its boxes show the new link.

**Tests:** worker.test.mjs "requirement Record Score" (create, copy, later link, bad max, other lecturer); phone-check opens the form (44px).
**Deploy:** Worker + site files (v232). No Apps Script or secret change.

## Record Scores for all requirements

**What:** The Requirements tab has **Create Record Scores for all (N)** (shown while some requirement has no Record Score). One maximum score is asked; every requirement without one gets a Record Score named after it, applied to its linked uploads (same rules as "Requirement creates its own Record Score"; requirements that already have one are left alone).

**How:** front end only, one `POST /api/requirement-record-scores` per requirement (button shows progress; if one fails it says how many were made and the rest can be done by opening it again).
**Tests:** phone-check opens the form (44px). **Deploy:** site files (v233). Worker unchanged.

## Requirement counts all three grade boxes

**What:** The requirement's **Record Score** form now has a row per grade box (Narrative, Individual, Report). For each: Do not count, Create a new one (title + max), or pick an existing Record Score. Apply puts the links on every upload of the requirement and copies each box's grade into its own Record Score.

**Rules:** `POST /api/requirement-record-scores {courseId, requirementId, boxes}`; `boxes` = `{Narrative|Individual|Report: {assessmentId} | {title, maxScore} | null}`; `null` stops counting that box (copied scores stay), a box left out is unchanged; the same Record Score for two boxes is 400. New ones take the requirement's term and the box as category. Stored in `Submission_Requirements.Assess_Narrative/Individual/Report` (the older `Assessment_ID` counts for the requirement's own category; the old body `{assessmentId | title, maxScore}` still means that box and is used by "Create Record Scores for all"). `link-submission` gives later uploads every counted box (`requirementLinks`).
**Tests:** worker.test.mjs "requirement boxes"; phone-check (3 boxes, 44px). **Deploy:** Worker + site files (v234).

## Class Grade: attendance and participation out of 100

**What:** Attendance and participation count out of 100 like any quiz (attendance = score / class days x 100; participation = points / the most the class could give x 100), so neither adds a large raw total to the Performance sum and dilutes the average. They are the first two items of the Performance part, followed by the Performance and Report outputs; each is one item of 100.

**Rules:**
- Performance block = sum / perfect x 60 + 40 with perfect = 100 per item (attendance, participation, each Performance/Report output). Term weights stay 30% written / 30% performance / 40% major exam.
- No attendance data (no class days) = no attendance item; no participation = no participation item; no activity at all in a term that has other assessments = one full-credit 100.
- Same in the Class Grade screen (`js/class-grade-calc.js`: `attOn100`, `partOn100`) and the Excel export (the Attendance and Participation slots hold the 0-100 value with a perfect score of 100; the template's own performance formulas are unchanged). Checked by recalculating a generated export in LibreOffice: its Midterm, Final Term and Grade matched the screen.
- Record Scores, Class Summary and the student views are unchanged (raw scores). A 10% attendance share was tried first and dropped.

**Tests:** tools/tests/class-grade-calc.test.mjs. **Deploy:** site files (v237). Worker unchanged.

## App version shown on screen

**What:** The running version (`APP_VERSION` in `js/version.js`, e.g. v238) is shown as "App version v238" on the sign-in screen and in the profile panel above Log Out (`#loginVersionLabel`, `#appVersionLabel`), so a lecturer or student can tell which files their phone is running. It is the version of the files loaded, so after a deploy it changes when the app reloads itself (`js/version-check.js`).
**Tests:** phone-check reads the label. **Deploy:** site files (v238).

phone-check now blocks service workers in its browser (the worker's own fetch bypassed the mocked server version, so its last step, the update banner, failed and the run exited 1 although nothing was wrong in the app) and prints problems found late in the run.

## Close a requirement; uploads not for grading

**What:** (1) A requirement can be **closed** (Close / Reopen on its detail screen). Closed requirements leave the lecturer bell, the student bell reminders, the class reminder (copy message + emails) and the students' "tag to a requirement" list; they sit under **Closed (N)** on the Requirements tab with a Closed chip, and can be reopened. Nothing is deleted: linked uploads, Record Scores and history stay. (2) An upload can be marked **Not for grading** (photos, references, anything with no mark): it leaves the Not graded list, the "to grade" count and the lecturer bell's waiting count, and is found under the new **Not for grading** filter (or All uploads), where **Put back to grading** undoes it. A group upload is marked for every member.

**Rules:** `POST /api/requirement-close {courseId, requirementId, closed}` (`Submission_Requirements.Closed`, lazy column; the requirements list returns it). `POST /api/submission-no-grade {submissionId, fileUrl?, noGrade}` (`Submissions.No_Grade`, lazy column; `class-submissions` returns it; scoped to the upload's own class; lecturer-only through the submission ownership gate). Select-several skips uploads that are not for grading. `lecturer-today` counts waiting uploads with `COALESCE(No_Grade, 0) = 0`.
**Tests:** worker.test.mjs "closed requirement" / "upload not for grading" (bell, list, reminder, ownership); phone-check (Close button, Not for grading button + filter, 44px).
**Deploy:** Worker + site files (v239). No Apps Script or secret change.

## Refactor: one helper for "set one student's score"

`replaceScoreStatements(env, assessmentId, studentId, score)` in `worker/scores.js` (delete the student's row, insert the new one; null = delete only) replaces six copies of the same two statements in uploads, requirements, activity grades (practicals), scan sheets and exam sessions. No behaviour change; the existing Worker tests cover every caller. Worker only (no deploy of site files).

## Refactor: course-exam.js split

`js/course-exam.js` (2,464 lines) is now 1,256 lines plus four files, each exporting a slice of the `CourseExam` object that course-exam.js merges in with `Object.assign` (so every `CourseExam.x` call and `window` hook works as before): `course-exam-results.js` (Results, essay marking), `course-exam-print.js` (CSV export, Print dialog, printing), `course-exam-present.js` (presentation mode), `course-exam-accessible.js` (student full-screen exam: voice, timer, draft sync, submit). Unused imports were removed from each. No behaviour change. Site files (v240).

## Refactor: worker tests split

`tools/tests/worker.test.mjs` (1,573 lines) keeps the harness and the oldest blocks (656 lines); the 20 newer feature blocks moved unchanged into `tools/tests/worker-blocks/` (classes-uploads, scores-exams, groups-passwords, seats-modes-plan, practicals-bells, upload-list-requirements). They run in the same order against the same in-memory database, so the result is identical: 569 checks passed before and after. Tests only; nothing to deploy.

## Quieter test run

`sh tools/tests/run-tests.sh` now prints one line per step and a total ("569 checks passed"); the full output goes to `/tmp/run-tests.log` and is shown (FAIL lines + the tail) only when a step fails. `--verbose` prints everything as before. CLAUDE.md lost its long "Recent changes" paragraph (history lives in this file). Tests/tooling only; nothing to deploy.


## Toasts and forms (v241)

**What:** one toast system and one form behaviour for every screen.
- Toasts (`js/ui-feedback.js`, styles in `styles.css`): stay 4 s + 1 s per word (10 s per 10 words) unless the caller asks for longer (`0` = until tapped); the timer pauses while a mouse is over the toast, while focus is inside it and while the tab is hidden. Bottom of the screen on phones, bottom right when wide or held sideways, lifted above the class tab bar and round buttons (`data-toast-avoid`). At most 3, newest in front, older ones behind; the stack spreads out on hover or focus. The same message again adds a count (x2) and restarts the timer. Announced politely (hidden live region, not `role=alert`), with a short sound and vibration once the person has tapped the page (`UI.toastFeedback(false)` mutes them on that phone). `UI.undo(message, onUndo, ms, onRedo)` turns Undo into Redo and back; `UI.deferred` (delete with Undo) commits when its toast ends, is tapped away or is pushed out, and pauses with the toast.
- Blocking errors are not toasts: `UI.fieldError(inputOrId, message)` shows the message next to the field, plus the summary on top. Moved so far: bonus points / qualified students (Record Scores), template name (Grade with timer), essay points, Plan quick add, grade boxes in Submissions.
- Forms (`js/form-ux.js`, started in `app.js`): the label above a text field floats into it and rises on focus or when it has a value (needs `:has`; a long label stays above); a field is checked when the person leaves it; a keystroke clears its error; a failed submit (or `FormUX.validate(container)`) shows every error next to its field and a summary on top whose lines jump to the fields; number fields get the matching keypad (whole numbers or decimals), also text fields named score / points / minutes ...
- Opt out: `data-no-float` (label or field), `data-no-validate` (field or form), `data-no-numeric`.

**Tests:** `phone-check.cjs` (toast position portrait and sideways, 3 at most, count, Undo/Redo, timer pause on hover and hidden tab, durations; floating label, blur error, keystroke clears, summary, keypads, `UI.fieldError`), light and dark, axe clean.

**Deploy:** site files only (v241). No Worker change, no secrets.


## Profile photo change and approval (v242)

**What:** the profile photo could only be set at registration. Now it can be changed from the profile panel (**Change photo**: Camera or Choose file).
- **Lecturers and admins:** the new photo replaces the current one at once.
- **Students:** the new photo is only a request. `Users.Avatar` stays as it is until a lecturer of the student approves. While a request is waiting the button is off ("Waiting for approval", with a message) and the server refuses another upload (409). A denied request shows the lecturer's optional reason (200 characters) and the student may send a new photo. A student hears about a decision once, as a toast, the next time the dashboard opens; an approval also swaps the picture without a reload.
- **Who answers:** any lecturer who owns a class the student is enrolled in; an admin may answer any request (also for a student in no class). The check is in `worker/avatar.js`, not in `OWNER_SQL`, because a student has several lecturers (`photoRequestId` is therefore not an `OWNER_SQL` id). First answer wins (a second answer gets 409).
- **Lecturer side:** the bell shows "N new profile photos to approve" (`photoRequests` in `GET /api/lecturer-today`); it opens the review screen (`js/profile-photo.js`): current and new photo side by side (tap to enlarge), **Approve**, **Don't approve** (first tap asks for an optional reason, second sends). The bell count refreshes after each answer.
- **Files:** each upload gets its own Drive file name (with a timestamp) so the current photo is never overwritten before approval; folders: the student's class folder, or `Lecturers`, then `Profile Picture`. Old photo files stay in Drive.
- **Worker:** `worker/avatar.js` (`POST /api/avatar-update`, `GET /api/avatar-status`, `GET /api/avatar-requests`, `POST /api/avatar-decide`), table `Avatar_Requests` (lazy, `ensureAvatarRequests`), RULES in `worker/auth.js`.
- **Tests:** `tools/tests/worker-blocks/avatar.mjs` (lecturer change, student request keeps the old photo, one waiting request at a time, status, wrong lecturer, student cannot answer, deny with reason, send again, approve, double answer, Drive failure creates no request, admin for a student in no class); `phone-check.cjs` (bell item, review screen with escaped names and 44 px buttons, reason step, picker for lecturer and student, waiting and denied panel states).
- **Deploy:** Worker (`worker/avatar.js` new, `worker/auth.js`, `worker/worker.js`, `worker/lecturer-today.js`, `worker/schema.js`) and site files (v242). No secret and no Apps Script change; the Drive script already saves any image sent to it.


## More errors next to their fields, toast sound switch (v243)

- Moved from toasts to messages next to the control (`UI.fieldError`): attach syllabus (wrong type / over 4 MB, on the Attach button), Submissions (members with different grades, nothing typed to apply), Grade with timer (unnamed criteria, no criterion, no template chosen, more than 20 criteria), roster tools (no exam / no students chosen), exam import (no questions found). For a button the message goes away on the next tap of that button; for a field, on the next keystroke.
- Left as toasts on purpose (nothing for the person to fix in a field): empty export / print, "no students to copy", mail not set up, email quota, sync waiting messages.
- Profile panel: "Sound and vibration for notifications" checkbox (this phone only, `UI.toastFeedback`).
- Tests: `phone-check.cjs` (switch present and works). **Deploy:** site files only (v243).


## Uploads start linked to the requirement's Record Scores

**What:** an upload a student tags with a requirement at upload time now starts with that requirement's Record Scores already linked (one per grade box), exactly like an upload the lecturer links later. Grading it copies each grade to its Record Score without the lecturer choosing. The lecturer can still change or remove the links on the upload; an unlink stays (nothing re-applies it).
- **Not changed:** uploads made before this change keep their own links; use the requirement's **Record Score** button to apply the requirement's links to all of its uploads.
- **Code:** `recordSubmission` in `worker/uploads.js` (group uploads: every member row).
- **Tests:** `upload-list-requirements.mjs` (tagged upload linked per box, plain upload not). **Deploy:** Worker only (`worker/uploads.js`). No site files, no secrets.


## Class Grade: a missing score already counts as 0

Checked, no code change: in `js/class-grade-calc.js` a blank score (the student did not submit) and a missing score row both count as 0 inside the block, the same as an empty cell in the Excel file, so a missing upload is never skipped. Storing real zeros in Record Scores was therefore dropped from `docs/TODO.md` (it would also hide the difference between "not graded yet" and "missed"). Test: `tools/tests/class-grade-calc.test.mjs` ("blank score counts as 0"). Deploy: nothing.


## Seat Plan on a phone: tap size, contrast, toasts (v244)

- **Looked at first:** the Seat Plan list and the floor plan at phone width (screenshots + the accessibility scan). `phone-check.cjs` now opens both (`look('seat plan')`, `look('seat floor plan')`) and fails on a tap target under 44 px in the list.
- **Fixed:** the drag handle was 32 px wide (now 44); the Back / close button of every full-screen page (`.app-page-close`) was 40 px (now 44, all screens); contrast: "No topic" and the empty seat numbers on the floor plan (grey-400 -> grey-600), the row numbers, and the white-on-blue "Reassign all seats" button (sky-600 -> sky-700).
- **Toasts vs the floor plan:** the new bottom-right toast covered the bottom row of seats in landscape. A full-screen plan marks itself `data-quiet-toasts`; while it is on screen a plain success / info toast (no button) is only announced to screen readers, not drawn. Warnings, errors and Undo toasts still show. Test: `phone-check.cjs`.
- **Not changed (in `docs/TODO.md`):** search box and shorter rows for big classes; the floor plan stays landscape-only (it turns sideways in portrait on purpose).
- **Deploy:** site files only (v244).

## Fix: course card shortcuts and other styles lost in v241 (v245)
- What: the v241 toast commit replaced a large block of `styles.css` by mistake (course card shortcut row `.card-action`, Student Summary, Saved-scans reviewer, phone bottom-bar rules, offline banner, tap-target rules, etc.). Phones showed the card shortcut row (Invite code / Scan / Summary / More) squashed and the layout broken. Restored everything except the old toast rules (the new toast CSS replaces them; the old "toast in the middle when held sideways" rule is gone on purpose).
- Rule: when replacing a CSS block, diff against the previous commit (`git diff <old> -- styles.css`) and check that only the intended lines are removed.
- Tests: phone-check now fails if the course card shortcuts are not stacked (icon above label, >= 44px tall).
- Deploy: site files only (v245).

## Course Plan: upload a file of topics (v246)
- What: Course Plan > Quick add has "Upload a file (.csv or .txt)". One row per topic, columns in the order of the topic form: time allotment, contents, essential questions, ILOs, activities, assessments, references (only the first two are needed). Comma, tab or `|` separated; quoted cells may hold commas and line breaks; a first row of column titles is skipped; up to 80 rows, 500 KB. The rows show as `time | contents` in the box to check; if left untouched, Add topics saves every column, if edited it saves time + contents only (as before). Excel: Save As CSV.
- Rules: parsing is in the browser (`js/plan-file.js`, pure); `/api/plan-quick-add` now also accepts `questions, outcomes, activities, assessments, refs` per line. Syllabus attach (PDF/Word/picture) is unchanged.
- Tests: `tools/tests/plan-file.test.mjs`, "quick add from a file keeps every column" in the Course plan Worker block. Deploy: Worker + site files (v246); no Apps Script or secret change.

## Accomplishment Report for online classes (v247)
- What: Admin Tools > Accomplishment Report (lecturer). Pick a period (1st-15th / 16th-end buttons or any dates, 62 days at most). Every class day marked Online in the period is listed with date, time, section, course code, Meet link, screenshot status, the Course Plan topic of that day and the generated Output wording (editable). Untick a day to leave it out. "Word file" and "PDF file" make the faculty's revised 2024 form: page 1 (portrait) = header, covered dates, college, home dept, faculty name, courses facilitated, table of dates / course code / specific tasks / output, and Prepared / Checked / Approved by; then one landscape page per day with the reminders, the title "Screen Shot of Online Class held on <date> (<time>)", the screenshot and the certification line. A day without a screenshot gets a "No screenshot" page.
- Rules: the screenshot is the proof picture already saved on the attendance screen (Class mode row). New link button on that row saves the Meet link of the day (`Class_Modes.Meet_Link`, https only, lecturer-only: not part of the list students read). Report details (faculty name, position, college, department, chairperson and dean with titles) are saved once per lecturer (`Report_Profile`); the name defaults to the account name as "GIVEN SURNAME". Wording only states what is recorded (no attendance sentence when none was taken, no link or topic when missing); a "Check before you print" box lists missing links, screenshots, topics and names. Files are made in the browser: `docx` and `jsPDF` load from jsdelivr / cdnjs on first use; the PLV header picture is `img/plv-banner.jpg`.
- Files: worker/accomplishment.js (`/api/report-profile`, `/api/accomplishment-data`), worker/class-modes.js (`/api/class-mode-link`), js/accomplishment-model.js (wording, dates; pure), accomplishment-docx.js, accomplishment-pdf.js, accomplishment-report.js (screen).
- Tests: worker block `accomplishment.mjs`, `tools/tests/accomplishment-model.test.mjs`, phone-check (screen: tap sizes, warnings, escaping, axe), `node tools/tests/report-check.cjs` (builds both files in Chromium; `OUT=dir` keeps them to look at; not part of run-tests). Checked by converting the Word file and the PDF to pictures and looking at them.
- Not done: page 3 of the sample (reminders only), Excel input; not tried with a real Google Meet screenshot or on a phone.
- Deploy: Worker + site files (v247, including `img/plv-banner.jpg`). No Apps Script or secret change.

## Accomplishment Report: one document per college, annex page as one table (v248)
- What changed from v247: (1) each college is its own document. In "Report details and colleges" the lecturer adds colleges (name, home department, chairperson + title, dean + title; the name is locked once saved) and chooses the college of every course ("College of each course"). The report screen groups the online days per college, each with its own Word and PDF buttons and its own "Check before you print" box; days of a course with no college are listed apart with a hint. Courses facilitated on page 1 = the courses assigned to that college. Files are named `AR_<college>_<dates>`. (2) The annex page of each online day (one page per day and per class period) is now ONE bordered table like the form: header, reminders (bold phrases), grey title row `Screen Shot of Online Class held on <date> (<time> in red)`, the screenshot inside its own cell, the certification row and the name row. (3) The page 1 header title wraps in a narrower cell, like the form.
- Data: `Report_Colleges` (per lecturer), `Report_Course_College` (course -> college), name + position stay in `Report_Profile`; removing a college clears it from the lecturer's courses. Routes: `/api/report-profile` (now `colleges`), `/api/report-course-college`, `/api/accomplishment-data` (each day carries `college`; `courses` carries `courseId`, `college`). A v247 single-college profile still shows as one college.
- Tests: worker block `accomplishment.mjs`, `accomplishment-model.test.mjs` (grouping, file name), phone-check (college groups, course select, buttons), `report-check.cjs` (Word + PDF pictures looked at).
- Deploy: Worker + site files (v248).

## Accomplishment Report: no gaps between the tables (v249)
- Page 1 of the Word file is now ONE table (header, covered dates / college / dept / faculty, courses facilitated, tasks, Prepared / Checked / Approved by) on a shared column grid, so nothing is separated by a gap; before, each part was its own table and Word showed gaps. The annex page is one table as well, and the two reminders are two bullets in ONE cell under the grey "Reminders" row. In the PDF the signature block follows the last row directly (also on the next page if it does not fit), and the reminder bullets share one cell.
- Tests: `report-check.cjs` (files looked at as pictures); no logic change. Deploy: site files (v249).

## Accomplishment Report: the form's small gaps between tables (v250)
- Correction of v249 (which removed the gaps by mistake): the form keeps a small white gap (4 pt) between its tables. Page 1 = four tables: header | covered dates, college, home dept, faculty + courses facilitated | instructional tasks | Prepared / Checked / Approved by. Annex page = header table, gap, then one table with reminders (both bullets in one cell), title, screenshot, certification and name. Same in Word and PDF.
- Deploy: site files (v250).

## Accomplishment Report: connected header, one-cell screenshot block, aligned lines (v251)
- Page 1: the header (university name + title) is now connected to the covered dates / college / home dept / faculty table and the courses facilitated (one table); the gaps stay before the tasks table and before the signatures. Annex page: the header is connected to the reminders (one table, both bullets in one cell); after a small gap, ONE cell holds the "Screen Shot of Online Class held on ..." title, the screenshot, the "I hereby certify" line and the name. All tables have the same left and right edge (Word tables get an explicit zero indent, checked by measuring the rendered page) so the lines look seamless.
- Deploy: site files (v251).

## Accomplishment Report: column lines line up, annex in three cells (v252)
- Page 1 column lines now line up between the tables like the form (fractions of the table width): header split = faculty name column (64.5%); covered dates | college = course code | course title (21.5%); college | home dept (43%); tasks: dates 15.3%, course code 31%, specific task 61.7%; the Prepared | Checked | Approved lines are the same 31% and 61.7%. Word and PDF.
- Annex page: header + reminders connected; after a gap one table of three cells: grey "Screen Shot of Online Class held on ..." row, the screenshot, then "I hereby certify ..." and the name in one cell.
- Deploy: site files (v252).

## Accomplishment Report: units, Meet id, plan task/output, change screenshot (v253)
- Tasks column always starts with "Conduct online class for <section>" and "Log attendance during the session"; then the plan topic's report task (or its contents lines if none).
- Course Plan: two new fields per topic, "Accomplishment report: specific task" and "output / deliverable" (`Plan_Topics.AR_Task/AR_Output`; CSV columns 8 and 9). `{link}` in the output is replaced by the day's Meet link; no output = a default sentence.
- Only the Google Meet id is supplied per day (`abc-defg-hij`; a pasted meet.google.com link also works). It is stored as `https://meet.google.com/<id>` in `Class_Modes.Meet_Link`; anything else is refused.
- Screenshot of a day can be changed from the report screen (Change screenshot).
- Units: college + department, each with its own chairperson and dean, all editable (`Report_Units`); each course class is assigned to a unit (`Report_Course_Unit`, `/api/report-course-unit`). One Word + PDF per unit. Old college rows are copied once.
- Tests: worker block `accomplishment.mjs`, `accomplishment-model.test.mjs`, phone-check, `report-check.cjs`. No secrets changed.
- Deploy: Worker + site files (v253).

## Screenshot + report details on the class and plan screens (v254)
- Attendance screen (online day): the camera icon is now a labelled 44px button "Add screenshot" / "Change screenshot".
- Course Plan: each topic shows its Accomplishment report task and output on the card (not hidden under Details), or a hint to add them.
- Deploy: site files (v254).

## College / department chosen on the class (v255)
- Edit class (class screen) has a "College / department" select (the units saved in Admin Tools > Accomplishment Report). Saving the class assigns it (`POST /api/report-course-unit`; `GET` returns the current unit). The report groups and filters its days by this choice.
- Deploy: Worker + site files (v255).

## Report: college on the class only, output made automatically (v256)
- The per-class college select was removed from the accomplishment report; the college / department comes from Edit class. Classes without one are listed with a hint.
- The report no longer has the Meet id field or an editable output: the Meet id is set on the class screen, and the output is made from the Course Plan topic output, plus recitation (participation points given that day) and every quiz / activity (Assessments dated that day). `/api/accomplishment-data` days carry `recitation` and `assessments`.
- Deploy: Worker + site files (v256).

## Reusable course plans in Admin Tools (v257)
- Admin Tools > Course Plans (`js/plan-templates.js`): a lecturer keeps named reusable plans (`Plan_Templates`), each a list of plan topics stored in `Plan_Topics` under the id `TPL-<uuid>`, so the Course Plan page and its routes (`/api/plan-topic`, quick add, CSV upload, move, delete) edit a plan like a class plan; the owner check in `worker/course-plan.js` handles `TPL-` ids. A plan has no syllabus file and no calendar days.
- A class's Course Plan page has "Reusable plans" (pick one, "Use this plan in this class": the class gets its OWN copy, replacing its topics after a confirmation; changes later do not flow back) and "Keep this plan as a reusable plan". Routes in `worker/plan-templates.js`: `GET /api/plan-templates`, `POST /api/plan-template` (create/rename), `/api/plan-template-delete`, `/api/plan-apply`, `/api/plan-save-as-template`.
- The accomplishment report still reads the class's own topics and the dates linked to them, so the report task / output typed once in the reusable plan arrive with the copy.
- Tests: worker block `plan-templates.mjs`, phone-check (Course Plans screen). Deploy: Worker + site files (v257). No secrets.

## Report libraries served from the app (v258)
- The PDF (jsPDF 2.5.1) and Word (docx 8.5.0) libraries are now kept in `vendor/jspdf` and `vendor/docx` and loaded from the app itself first; the CDN is only a spare. Fixes "could not load the PDF library" on networks that block cdnjs/jsdelivr. run-tests checks the files exist. Deploy: site files (v258).

## AI instruction for the Course Plan import file (v259)
- Course Plan > Quick add topics > "Copy AI instruction" copies `js/plan-ai-prompt.js` (same text in `docs/AI-PLAN-PROMPT.md`). The lecturer pastes it into any AI with a syllabus file; the AI returns `course-plan.csv` with the 9 columns `plan-file.js` reads (time, contents, questions, outcomes, activities, assessments, references, report_task, report_output). Exam weeks are rows with only time and contents. The AI is told that the attendance task, recitation and quizzes are added by the LMS and to put `{link}` once in the output. Then "Upload a file" reads it.
- Tested with the layout of the FINMAN 7 syllabus (merged weeks, bullets, exam week) in `plan-file.test.mjs`. Deploy: site files (v259).

## Report: signatures tight, plain labels, usual output sentence kept (v260)
- Signature block: labels are "Checked by:" and "Approved by:"; the box ends right under the position (no empty space below it), in Word and PDF.
- Output: the usual sentence ("Conducted a synchronous class via Google Meet (link) to cover ... Logged attendance ... interactive discussion.") is always kept. After it come the Course Plan output of the topic (its {link} is dropped: the link is already in the sentence), the recitation of that day, and every quiz / activity dated from that class up to (not including) the next scheduled class of the course (`nextClassDate` in `worker/accomplishment.js`, from `Courses.ScheduleDay`; a week later when unreadable).
- Deploy: Worker + site files (v260).

## Report output text in four parts (v261)
- Output = (1) "Conducted a synchronous class via Google Meet (link) to cover <contents>." (2) the Course Plan output of each topic of the day, joined with commas and "and" (`{link}` dropped) (3) "Logged attendance in the class attendance record and screenshots, and evaluated students through recitation." (4) one sentence per quiz / activity dated from that class up to the next scheduled class. Replaces the v260 wording; the separate recitation sentence is gone (`recitation` no longer in `/api/accomplishment-data`). Deploy: Worker + site files (v261).

## AI instruction updated for the report output (v262)
- `js/plan-ai-prompt.js` / `docs/AI-PLAN-PROMPT.md`: report_output is now one short past-tense sentence of what was accomplished (no Google Meet, link, attendance, recitation or quiz: the report adds the Meet sentence before it and the attendance/recitation sentence and quizzes after it; several topics of a day are joined with commas and "and"). No more `{link}`. The topic form hint says the same. Deploy: site files (v262).

## Several topics in one report day are combined (v263)
- When an online day covers more than one plan topic (two weeks in one class) `mergeSimilar` (`js/accomplishment-model.js`) drops exact repeats and merges lines that start with the same word into one ("Discuss A" + "Discuss B" = "Discuss A and B"; shared opening words are said once). Used for the Specific Task bullets (only when the day has 2+ topics), the "to cover" list and the plan output sentences (later ones start in lower case: "Explained A, solved B and reported C"). A single topic is shown exactly as typed.
- The AI instruction asks for topic-specific task/output wording because rows may be merged. Deploy: site files (v263).

## Report: same topic for several sections = one row (v264)
- Report screen, per college/department with 2+ online days: checkbox "Combine days that cover the same topic into one row" (off by default). Days of the same course code with the same plan topics (contents, task, output) become one row (`combineDays` / `rowGroup` in `js/accomplishment-model.js`), oldest date first.
- The dates cell lists every schedule (date, time, section; a blank line between), the first task line names all sections ("Conduct online class for FM 3-11, FM 3-12 and FM 3-10"), the Meet sentence names every link, plan text and quizzes appear once. Screenshot pages stay one per day. Word and PDF.
- Tests: accomplishment-model.test.mjs, report-check.cjs (combined.docx/pdf). Deploy: site files (v264).

## Delete a class for good (v265)
- Edit class > "Delete this class for good" asks for the lecturer's password (`POST /api/delete-course`, `worker/course-delete.js`; 5 wrong passwords lock it for an hour). It removes the class and everything in it: roster, attendance, assessments + scores + bonus, uploads, requirements, groups, notes, practical grades, exams given to it (class exams, assignments, photos, scan sessions + sheets), course plan + calendar links, syllabus, online class days + screenshots, report unit assignment. Any other table with a `Course_ID` column is swept too. The lecturer's exams (question bank) and reusable plans stay.
- Drive files (screenshots, syllabus, uploads, exam photos) are moved to the Drive bin with the existing Apps Script `trash` action; if that fails the class is still deleted and a note says so.
- Tests: worker block `course-delete.mjs` (wrong/missing password, other lecturer, data gone, other class untouched, Drive ids sent). Deploy: Worker + site files (v265). No secrets.

## Accomplishment report screen simplified (v266)
- Period: < and > move by half months (1st-15th, 16th-end); "Custom period" keeps the From / To dates (`shiftHalf` in the model).
- Days: a plain list of days to include per college/department, each group in a collapsible window (the only group starts open). No change-screenshot button (screenshot and Meet id are set on the class screen; days missing them are flagged), no output note, no combine checkbox: days of the same course with the same topics always share one row.
- Report details moved to their own form (button "Report details"): page 1 = faculty name + position, then one page per college/department (college, department, chairperson, dean), Previous / Save / Next, Add and Remove.
- Combined rows: each Meet link is followed by its section: "via Google Meet https://meet.google.com/a (BSA 1-100), https://meet.google.com/b (BSA 1-101) to cover ...".
- Deploy: site files (v266).

## Report make fix (v267)
- Word / PDF buttons used a removed function (`readProfile`); they now use the saved report details. Deploy: site files (v267).

## Profile page layout and tap-to-check version (v268)
- Profile panel: avatar with a camera badge (Change photo) beside name and @username; role / number / course row; collapsible "My account" (details form, open) and "My settings" (Change Password, unsaved, appearance, install). Log Out and the version stay at the bottom. All element IDs kept.
- The version at the bottom is a button (`#appVersionLabel`): tap = check the live sw.js now (`VersionCheck.manual`); latest = toast, newer = the usual safe update (banner + reload, never over unsaved work), offline / unreadable = error toast.
- Deploy: site files (v268).

## Profile page: one field per line, role under the name (v269)
- Role, student/faculty number and course-year-section are one line under @username (`#profileRoleLine`), the old three-column row is gone.
- Every detail field (name, suffix, username, middle name, barangay, email, contact, number, course, year, section) is on its own line.
- The "Unsaved on this device" button is removed from the profile (still in the menu tiles and the bell). Deploy: site files (v269).

## Registration: Gmail required, university email optional (v270)
- Students register with a Gmail address (`Email`, must end @gmail.com, required) and an optional university email (`Users.University_Email`, added lazily in `ensureReactivationColumns`; must be a valid address different from the Gmail). Duplicate checks cover both columns.
- The profile (students) shows Gmail + University Email (optional) and saves it via `/api/update-details` (`universityEmail`); the lecturer edit-student form has the same two fields (`/api/admin-update-student`). Login and `/api/users` return `University_Email`.
- Existing accounts keep their email as it is; the Gmail rule applies to new sign-ups only. Password reset by email still uses `Email`.
- Tests: worker.test.mjs registration block. Deploy: Worker + site files (v270); no secrets.

## Toast stays above the dashboard tab bar (v271)
- The toast lift now also avoids `#dashTabBar` / `.class-tabbar` (it only knew `#classTabBar`), so toasts no longer cover Records / Profile style bottom tabs on the dashboard. Deploy: site files (v271).

## Accomplishment report: NSTP format (v272)
- When a unit's college is NSTP (or starts with "National Service Training") the first block has three boxes: COVERED DATES | HOME DEPT | FACULTY NAME. The college box is left out and the home department box takes its width (`isNstp`, `model.nstp`; Word and PDF). Everything else is unchanged. To use it, add a college/department in Report details with college "NSTP" and the office as the department.
- Tests: model test (`isNstp`), report-check builds an NSTP Word + PDF (`nstp.docx` / `nstp.pdf`), looked at as pictures. Deploy: site files (v272).

## Bell on time / late, Gmail on profile edits, profile cards, tests (v273)
- Student bell, "Seen earlier": a submitted requirement shows an "On time" or "Late" chip (first upload vs the deadline; no deadline = no chip). `studentSubmittedRequirements` returns `late` (true / false / null).
- `/api/update-details`: a student who changes their email must give a Gmail address (an old non-Gmail address may stay when unchanged).
- Profile details are rounded cards (small label on top, value below; `.ud-card`, styles.css + dark.css); IDs unchanged.
- phone-check now taps the report Word and PDF buttons (a file must download) and checks a toast stays above `#dashTabBar`.
- Deploy: Worker + site files (v273).

## Face check before every exam (v274)
- **What:** every secure online exam or quiz now starts with a face check, every time (before, the oval photo only appeared when the camera was not yet allowed). `ExamSecure.prepare` > **Start exam** > `ExamSecure.verifyFace` (`js/exam-secure.js`), maths and model loading in `js/face-liveness.js`.
- **Steps:** the camera opens (by itself when already allowed) > fit the face inside the oval and hold still (6 good frames; brightness check as before) > **two different random instructions** out of: nod (down, then up), turn head left, turn head right > verified, the exam starts. The picture taken while holding still becomes the exam's first photo. Progress chips show Face / step 1 / step 2. One face only; more than one is refused. The whole check must pass within 60 s, then **Try again** (the screen never lets the student in without passing). Cancel returns to the exam list.
- **How it measures:** face-api (vladmandic 1.7.13, MIT) tiny face detector + 68 tiny landmarks, own copies in `vendor/face-api/` (library 1.3 MB + two models 270 KB; loaded only when an exam starts, warmed up while the student reads the notice, then cached by the service worker). Head turn = nose position against the eyes (yaw), nod = nose position between eyes and chin (pitch), both against the student's own starting pose; thresholds `YAW_MOVE`, `PITCH_DOWN`, `PITCH_BACK`, `NEED_FRAMES` in `js/face-liveness.js`. The picture is mirrored like the screen, so "left" is the student's left.
- **What it is not:** it shows a live face moving in front of the camera (a still photo or paused video fails). It does **not** match the face to the student (no identity check; the lecturer still compares with the photos). A very good replay video could still pass.
- **Who is exempt:** same as secure exam mode (Legally Blind students, or Manage Users > Secure exam mode > Always off). That is also the way out for a student whose device cannot run the check.
- **Tests:** `tools/tests/face-liveness.test.mjs` (pose, oval, each instruction, random pick), `tools/tests/face-check.cjs` (real Chromium under the site CSP: library + models load, a frame is read, no CSP violation; about 140 ms a frame on software graphics), phone-check (the screen). run-tests checks the vendor files exist. **Not tested here:** detection on a real face and the thresholds on real phones: that needs a person with a phone.
- **Deploy:** site files only (v274), including the new `vendor/face-api/` folder. No Worker, secrets or Apps Script change.

## Course Actions grouped by job (v275)
- The class menu (and the dashboard card's "More" sheet) now has sections by what the lecturer is doing: **Class setup** (Enroll, Invite Code, Copy Emails, Print Roster, Seat Plan, Groups), **Teaching** (Course Plan, Attendance Dates, No Class Days), **Assessments** (Submissions, Manage Exams, Scan Sheets), **Grades** (Record Scores, Class Summary), **This class** (Copy to another term, Archive, and on the class screen Unsaved on Device). Term Period Settings stays at the bottom.
- One list, `js/course-menu-model.js` (`COURSE_MENU`), draws both menus, so they can no longer drift apart. The dashboard sheet gained Submissions, Scan Sheets and Class Summary, which it lacked. Element IDs are unchanged. Add a new class action by adding one line to that list.
- Deploy: site files (v275).

## One bell, same groups for everyone; student Grades tab (v276)
- **Bell groups:** both bells now read the same way. **Needs action** (lecturer: password resets, photos to approve, submissions due, uploads waiting for a grade, written answers to mark; student: exams closing, absence warnings, requirements not submitted), then **Today** (classes), then **Updates** (student: new grades) or **On this device** (lecturer: unsaved items), and the student's "Seen earlier". The old "Heads up", "Recent grades", "Submissions due", "Waiting for a grade" and "Classes today" headings are gone.
- **Written answers to mark** (lecturer bell, new): `/api/lecturer-today` returns `essays: [{ classExamId, courseId, code, courseTitle, section, examTitle, pending }]`: completed attempts of the lecturer's class exams (last 60 days) that still have essay questions without points (same `scoreExam(...).pending` rule as the exam list). A row opens the class and its Manage Exams. The bell count includes it. Worker test in `practicals-bells.mjs` (counted per class exam, a marked answer drops out, nothing left = nothing shown).
- **Student tab bar:** Courses / Exams / **Grades** / Profile (the Join tab is gone: the "Join a class with a code" card on the Courses page stays the one place to join). Grades opens the grade summary at once for a one-class student, or a short list of classes to pick from (`js/dash-nav.js`). Lecturer tabs are unchanged.
- Tests: Worker block above, phone-check (bell order and headings, essays row, student tabs, Grades tab for one and several classes). Deploy: Worker + site files (v276).


## Course Plans: one plan type; a class only chooses one (v277)
**What.** The "reusable plan" is now simply the Course Plan. Admin Tools > Course Plans is the only place topics are written, and a plan can also hold the syllabus file (Drive, `Course_Syllabus` under the `TPL-` id). A class's Course Plan page only chooses a plan (`#cpTplPick` + "Use this Course Plan", or "Use no plan"); topics and syllabus are shown read-only from the chosen plan. Day links stay per class (attendance "Topics today"); the accomplishment report and student bell read the plan topics through `Plan_Day_Links.Topic_ID`.
**Rules.** `Course_Plan_Choice (Course_ID, Plan_ID)`. `/api/plan-choose {courseId, templateId|null, replace}`: changing the plan clears the class's day links and (when choosing) deletes the class's own topics/syllabus; 409 `hasOwn` unless `replace: true`. A class that chose a plan gets 400 on topic/syllabus writes. A plan used by a class cannot be deleted (409); deleting removes its topics and syllabus row (the Drive file stays). A class with its own old topics shows an amber banner: "Turn them into a Course Plan" (`/api/plan-save-as-template` moves topics + syllabus to a new plan and chooses it). Removed: `/api/plan-apply`, `/api/plan-copy`, same-course-code sharing.
**Tests.** `worker-blocks/plan-templates.mjs` (syllabus on a plan, choose, locked writes, day links, delete refused, clear, turn-into-plan), `seats-modes-plan.mjs`.
**Deploy.** Worker + site files. No secrets, no Apps Script change. Legacy classes without a choice can still be edited through the API only; the UI no longer offers it.


## Course Plans: clean-up of class plans and sharing (v278)
**What.** (1) Topics, syllabus rows and day links that a class held itself (outside Admin Tools > Course Plans) are deleted once, when `ensureCoursePlan` runs (`worker/schema.js`); Drive syllabus files stay in Drive. A class can no longer write topics or a syllabus at all (400 "A class only chooses a Course Plan"); the amber "turn into a Course Plan" banner and `/api/plan-save-as-template` are gone. (2) Each plan has a privacy setting (`Plan_Templates.Shared`, 0 = private by default). The owner switches it with Share / Make private on the plan card (`POST /api/plan-template {shared}`).
**Rules.** Other lecturers see a shared plan's name, code, owner, topic count and syllabus flag only (`shared` list of `GET /api/plan-templates`); they cannot read or edit its topics. They may choose it for a class (read-only; the class's students then see its topics and syllabus) or copy it (`POST /api/plan-copy`: new private plan, topics with new ids, syllabus row points at the same Drive file). Making a plan private hides it from the lists; classes already using it keep it, and it cannot be deleted while any class uses it.
**Tests.** `worker-blocks/plan-templates.mjs` (private by default, owner-only sharing, choose, copy, unshare), other plan tests now write topics on a plan and choose it.
**Deploy.** Worker + site files. No secrets, no Apps Script change. WARNING: the first request after deploy deletes existing class-held plan topics.


## Course Plans: share with chosen lecturers (v279)
**What.** The Share button on a plan card (Admin Tools > Course Plans) opens a Share screen: tick "All lecturers" and/or tick named lecturers (search box); nothing ticked = private. The card badge shows Private / Shared with N / All lecturers.
**Rules.** `Plan_Shares (Template_ID, Lecturer_ID)` holds the named lecturers; `Plan_Templates.Shared = 1` still means all lecturers. `GET /api/plan-lecturers` lists other active lecturers; `POST /api/plan-share {templateId, everyone, lecturerIds}` (owner only; ids that are not real other lecturers are dropped). A plan is visible, choosable and copyable for its owner, all lecturers when `Shared = 1`, or a named lecturer. Making a plan private keeps classes that already use it; deleting a plan also deletes its share rows.
**Tests.** `worker-blocks/plan-templates.mjs` (share list, owner-only, id filtering, named vs unnamed lecturer, clearing).
**Deploy.** Worker + site files. No secrets, no Apps Script change.


## Registration List edit/hide/delete and the Manage page (v280)
**What.** (1) Manage > Registration List keeps the add form for every lecturer; an Admin also sees every code below it with Edit, Hide/Show and Delete (`js/registration-list.js`, `worker/programs.js`). (2) The bottom tab and page formerly called "Admin" / "Admin Tools" are now **Manage** (lecturers all see it, not only Admins; element ids unchanged). The tiles are grouped by job: Classes (Create Course, Academic Term, Advance Year Level), Teaching (Course Plans, Accomplishment Report), People and lists (Manage Users, Registration List), On this device (Unsaved on Device), Admin only (Exam Photos, Site icon). Messages that said "Admin Tools >" now say "Manage >".
**Rules.** Rename changes `Users.course`, `Users.Program_Course` and `Courses.Target_Course` that carry the old code; a duplicate or empty code is refused. Hide (`Programs.Hidden = 1`) removes the code from the public `/api/programs` list (registration and class drop-downs) but keeps it for people who already have it. Delete only removes the list entry; people and classes keep their text. `ensurePrograms` now creates the `Programs` table if it is missing and adds `Hidden`. Admin routes answer 403 for anyone who is not an Admin.
**Tests.** `worker-blocks/programs.mjs`.
**Deploy.** Worker + site files. No secrets, no Apps Script change.


## Registration List: import a list (v282)
**What.** Manage > Registration List has an "Import a list" box: paste codes (one per line, or separated by commas, semicolons or tabs) or choose a CSV / text file (up to 200 KB; a header such as "code" or "program" is dropped). The result line says how many were added and how many were already there. Open to every lecturer, like adding one code.
**Rules.** `POST /api/programs-import {codes}`: up to 300 per call, trimmed and uppercased, repeats and blanks dropped, codes over 40 characters counted as skipped, codes already in the list (hidden ones too) counted as existing; never overwrites. Students get 403.
**Tests.** `worker-blocks/programs.mjs`. **Deploy.** Worker + site files; no secrets, no Apps Script change.


## Registration List: short code + full name (v283)
**What.** Each registration entry has two values: the short **code** (BSA, what is stored and used almost everywhere) and an optional **full name** (Bachelor of Science in Accountancy). The registration drop-down shows "BSA - Bachelor of Science in Accountancy" and saves the code; class and other drop-downs keep showing the code. The add form has a "Full name" field; the Admin's Edit has code + full name; the import box takes one line per entry as `CODE, Full name` (a code alone is fine; `BSIT, BSCS, BSA` is still three codes: a piece with a space is read as a full name).
**Rules.** `Programs.ProgramName` (added by `ensurePrograms`). Import fills a missing full name on a code already in the list but never replaces one that is set. Editing the full name does not touch students or classes (they hold the code). Max 120 characters.
**Tests.** `worker-blocks/programs.mjs`. **Deploy.** Worker + site files; no secrets, no Apps Script change.


## Registration: full program name only, and optional basic information (v284)
**What.** (1) The registration "Course" drop-down now shows only the full program name ("Bachelor of Science in Accountancy"; the code is shown only when an entry has no full name). The value saved is still the code. (2) Registration has a collapsed "More about you (optional)" section: birth date, sex (Female / Male / Prefer not to say), home address, parent / guardian name and contact number. The same fields appear on the student's profile (Edit), and in the lecturer's Edit student screen. Nothing is required.
**Rules.** Columns on `Users`: `Birth_Date` (YYYY-MM-DD, 1930 to today), `Sex`, `Home_Address` (200), `Guardian_Name` (120), `Guardian_Contact` (30), created by `ensureReactivationColumns`. `basicInfo()` / `saveBasicInfo()` in `worker/accounts.js` validate and save for register (snake_case keys), `update-details` and `admin-update-student` (camelCase keys); an omitted key is left alone, an empty one clears. Login and the user list return the fields. Lecturers and the student see them; nothing else reads them yet, so no new privacy exposure (README privacy rules still hold).
**Tests.** `worker.test.mjs` (registration, profile save/clear, too long, lecturer edit, login). **Deploy.** Worker + site files; no secrets, no Apps Script change.


## Registration as a 5-step wizard (v285)
**What.** The long registration form is now five short pages with a progress bar ("Step 2 of 5 · Contact") and Back / Next buttons: 1 About you (photo, given and last name, suffix, middle name, barangay), 2 Contact and school ID (Gmail, university email, student number, contact number), 3 Your program (course, year, section, eye condition, optional class code), 4 Create your login (username, password), 5 Almost done (optional birth date, sex, address, guardian; Terms; Create Account). Same field ids and the same submit code as before.
**Rules.** `js/register-steps.js`: Next validates only the fields of the current step (browser messages; step 1 also needs the photo); Enter means Next; only step 5 submits, and it re-checks earlier steps first. An error from the server jumps to the step it is about (`RegisterSteps.showFor`, a keyword match on the message). After a successful sign-up the form resets to step 1. The first step is shown by default in the markup, so the form works if the script has not loaded yet only on step 1 (the script is part of the app shell).
**Tests.** `phone-check.cjs` ("registration wizard"): step 1 blocks without a photo, step 2 follows, Back, last-step buttons, error jump, tap targets >= 44 px, no sideways scroll. **Deploy.** Site files only.


## "I have no middle name" check box and (optional) on every optional label (v286)
**What.** Registration, the profile and the lecturer's Edit student screen no longer ask people to type "N/A": the Middle name field has an **I have no middle name** check box. Unchecked = the field is required. Checked = the field is disabled and empty, and "N/A" is what is saved (the server, reports and class lists keep reading "N/A", so nothing else changed). A profile whose middle name is "N/A" shows the box ticked. In the profile the box follows Edit mode and Cancel restores it. Every optional field label now ends with "(optional)": suffix, contact number, university email, birth date, sex, home address, guardian name and contact, program full name; the Terms stay the only required item on the last registration step.
**Code.** `js/no-middle.js` (`NoMiddle.sync/value/init`, markup `data-no-middle data-for="<input id>"`); ids `regNoMiddle`, `udNoMiddle`, `esNoMiddle`. **Rule for new forms:** an optional field says "(optional)" in its label.
**Tests.** `phone-check.cjs` (wizard check: required by default, box disables and un-requires, labels). **Deploy.** Site files only; no Worker change.


## Accomplishment report PDF: "Report is ready" screen first (v287)
**What.** The PDF button no longer saves the file straight away. After the report is made, a "Report is ready" screen shows the file name and size with **View in browser** (opens the PDF in a new tab: the phone's or computer's own PDF viewer, so the dates, topics and screenshots can be checked), **Download** and Close. The Word file still downloads at once (a browser cannot show it).
**Rules.** Both buttons are real links to an in-memory blob (a tap, so pop-up blockers allow it); the blob is released five minutes after the screen is closed. The PDF is not embedded in the page on purpose: the app's CSP has `object-src 'none'`, which blocks the PDF viewer inside a frame, and phones show only page one there.
**Tests.** `phone-check.cjs` (no download before the choice, links are blob and `.pdf`, tap targets, Download saves a `.pdf`); `report-check.cjs` unchanged. **Deploy.** Site files only.

## Messages, phase 1: inbox and direct messages (v288)
- **What:** an envelope button (unread badge) beside the bell opens the Inbox: conversations, a New message picker, and the thread (bubbles, date separators, attach up to 3 files of 4 MB, Seen mark, delete own message). A student writes to lecturers of their enrolled classes; a lecturer to students of their own classes.
- **Rules:** one thread per student-lecturer pair, kept when a class is deleted or left (read only after that; sending needs a shared class). Text up to 4000 chars; file types images, PDF, Office, CSV, TXT, ZIP; 30 messages per minute. All text escaped on screen. Privacy rules are in README "Messages: Privacy Rules". Deviation from the design doc: no retention sweep yet.
- **Code:** `worker/messages.js`, `ensureMessaging` (`worker/schema.js`), `RULES` entries (`who: 'any'`, membership checked in the handler), `js/inbox.js`, envelope in `components-dashboard.js`. Class tag column is `Class_Tag` (not `Course_ID`) so delete-course leaves threads alone.
- **Tests:** `tools/tests/worker-blocks/messages.mjs`; phone-check opens the inbox, a thread and the picker.
- **Deploy:** Worker + site files. No secrets, no Apps Script change (uses the existing upload/read actions).

## Messages, phase 2: Bulletin (v289)
- **What:** a Bulletin tab in the Inbox. A lecturer posts an announcement (title, text, one class or all own classes, pin, "Hide after" date, up to 3 files) and sees "Seen by N of M", can pin/unpin and delete. A student sees read-only posts for their classes, pinned first, with "New" chips; opening the tab marks them read. The envelope badge = unread messages + unseen posts (`/api/inbox-unread` returns `messages` and `bulletin`).
- **Rules:** students never post; a class post shows only to students enrolled in that (non-archived) class; "all my classes" to students of the author's non-archived classes; expired and deleted posts disappear for students; only the author changes a post; files read back after the visibility check. Class posts carry `Course_ID`, so delete-course removes them (their `Ann_Reads`/`Ann_Files` rows and Drive files stay: known small leftover).
- **Code:** `worker/announcements.js`, `ensureBulletin`, `RULES` (`who: 'any'`, role checked in the handler), `js/bulletin.js`, `js/file-save.js`; file checks shared with messages (`checkFiles`/`storeFiles` in `worker/messages.js`).
- **Tests:** `tools/tests/worker-blocks/bulletin.mjs`; phone-check opens the tab and the form.
- **Deploy:** Worker + site files. No secrets, no Apps Script change.

## No iPhone zoom into fields (v290)
- **Why:** iPhone Safari zooms the page into any field under 16px. Fields were already 16px under 768px wide; the rule now also covers touch devices and widths up to 1024px (landscape phones, tablets) with `!important`, so no Tailwind `text-sm`/`text-xs` class can shrink a field.
- **Guard:** `js/ios-zoom-guard.js` (iOS only): if the page is still zoomed after a field loses focus, it snaps back to 100% for a moment (maximum-scale=1, then restored) so pinch-zoom still works.
- **Test:** phone-check scans every visible field on every screen it opens and reports any under 16px ("Fields under 16px: none"). Standing rule added to README.
- **Deploy:** site files only. Not verified on a real iPhone: if the zoom still happens, tell me which field and Safari or the installed app.

## Messages, phase 3: group chats with an open observer (v292)
- **What:** Groups screen > a "Group chat" switch per group set (Reporting or any set). On: one chat per group, in everyone's Inbox (violet group icon, class and set as the tag). Students write to their group. The class lecturer is an observer: reads, cannot write; the thread shows students "Your lecturer can read this chat" and the lecturer "The students can see that you can read it". "Join chat to write" posts the line "<name> (lecturer) joined the chat" for everyone and makes the lecturer a normal member.
- **Rules:** members follow the group (synced when the chat is switched on and, throttled to 10 s, whenever someone loads the Inbox or the badge). A student moved or removed leaves: reads up to the moment they left, no new messages, cannot write; moving to another group opens that group's chat. Observers get no unread badge. Switch off: chats stay readable, nobody can write. Deleting the class removes the switches (`Group_Chats_On.Course_ID`); the chats stay readable like direct threads. Renaming a group starts a new chat for that name (old one stays, members "left").
- **Code:** `worker/group-chats.js`, `ensureMessaging` (columns Group_Key, Set_ID, Group_Name, Grp_Course, Left_At, Messages.Kind), changes in `worker/messages.js` (group branch of send, read limit for who left, sender names), `js/inbox.js`, switch in `js/course-groups.js` + `components-class.js`. Group chat files use the same Drive path as direct messages.
- **Tests:** `tools/tests/worker-blocks/group-chats.mjs`; phone-check: group row, observer thread, Join button, switch.
- **Deploy:** Worker + site files. No secrets, no Apps Script change.

## Messages: typing like Messenger, avatars, iPhone zoom (v293)
- **Keyboard:** the Inbox/thread page is sized to `visualViewport` (top + height follow the keyboard), so the header stays and the latest messages stay above the composer; the thread sticks to the bottom when it was at the bottom, and on focusing the message box.
- **iPhone zoom:** on iOS the viewport gets `maximum-scale=1` (iOS ignores it for pinch-zoom but it stops the auto-zoom on focus); Android and desktop are unchanged. The 16px field rule and the guard stay.
- **Avatars:** Drive `uc?id=` photo links were shown raw and did not load. They go through `getLoadableAvatarSrc` + `safeUrl` like the dashboard; a photo that fails to load falls back to the initials.
- **Not verified on a real iPhone:** please check the keyboard fit and the zoom again.

## Inbox: one list, search bar, chat details, read receipts (v294)
- **One list:** chats and each class's announcements are rows of the same Inbox list (no tabs), newest activity first. An announcements row is "<class> announcements" with its unread count; a post "for all my classes" shows under every class of its lecturer (the Worker returns `appliesTo` per post for students, `courseId`/`allClasses` for lecturers). The "New message" button is gone: a Messenger-style search bar filters the list and, below it, finds people of your classes to start a chat. Lecturers get a megaphone button next to the search bar for a new announcement (class preselected when started from a class's announcements).
- **Chat details:** tap the chat header (group or direct) for a full-screen page: members (with "Lecturer - can read this chat" for the observer, and Read / Not yet for the latest message), all files of the chat (tap to download), and Report this chat (reason + details).
- **Read receipts:** under the newest message each other person has read, their small photo shows; tap it for the list "Seen by". Updated on every poll (`people[].read` in `/api/conversation`); observers count as readers, openly.
- **Group chat notice:** no banner in the thread. Each group chat opens with the system line "Group chat started. Your lecturer can read this chat." (members start with it already read) and the details page labels the lecturer. Disclosure stays; the banner is gone by request.
- **Reports:** `POST /api/message-report` (members, 10 per hour), Admin list `GET /api/message-reports` (reported message + the 3 before it) and `POST /api/message-report-handle`, screen `js/message-reports.js` (Manage > Message reports, Admin only).
- **Tests:** worker blocks messages / group-chats / bulletin extended; phone-check covers the list, search, announcements, thread receipts, details, report.
- **Deploy:** Worker + site files. No secrets, no Apps Script change.

## Silent lecturer observer, classmate chats, Terms section 5 (v295)
- **Silent observer (by request):** in group chats the class lecturer is no longer shown anywhere for the students: no "can read this chat" line (the v294 start line is deleted from existing chats by `ensureMessaging`), not in the members list or its count, and the lecturer's reading creates no read receipt or "Read" status (`people` and `otherRead` leave observers out unless the viewer is an observer). The lecturer's own screen still says "You - lecturer, can read this chat". "Join chat" is unchanged: it posts a visible line and the lecturer becomes a normal member.
- **Disclosure moved to the Terms:** `terms.html` is version 2 with a new section 5 "Messages and chats" (not private from lecturers, lecturers may read group and classmate chats without notice, be respectful, how to report). `TERMS_KEY` is now `terms_agreed_v2`, so each device asks for the tick again at the next sign-in. README standing rule updated.
- **Classmate chats:** a student can search a classmate by name (2+ letters; the class roster is not listed) and start a chat (`Conversations.Kind='peer'`). The lecturers of all classes the two share are added as silent observers (read-only; they see both names, e.g. "Ana Cruz & Ben Reyes", and a "Reading this conversation" footer). Sending needs a shared class; after that the thread stays readable. Lecturer to lecturer chat is still not available.
- **Tests:** group-chats block extended (no trace for students, observer not a reader, peer chat, observer read-only, stranger lecturer refused); the old "student to student is refused" check removed.
- **Deploy:** Worker + site files (including terms.html). No secrets, no Apps Script change.

## Floating label and search bar fit (v296)
- What: floating labels no longer rise above the field border (the label position was measured while its own translate was applied, so re-measures on focus/resize drifted by up to 10px). `measure()` in `js/form-ux.js` now reads the layout position with the transform off. The Inbox search field keeps its left padding on iOS (`type=search` appearance reset, inline `padding-left`), so the placeholder no longer sits on the magnifier icon.
- Tests: phone-check now fails when a floating label leaves its field box or a leading icon overlaps the text (reported with "Fields under 16px").
- Deploy: site files only.

## Colleagues and lecturer-to-lecturer chat (v297)
- What: a lecturer finds another lecturer (name, 2+ letters, or exact Gmail), sends a request; the other accepts or declines (a decline leaves no trace). Colleagues can message each other (same direct-thread screen, no class tag), and the Course Plan Share screen lists "My colleagues" first. Remove ends sending (old messages stay readable); Block hides both ways, stops requests and messages, and the blocked person is not told. An Admin may message any lecturer without a request unless that lecturer blocked them. Two lecturers asking each other connect at once. Max 20 waiting requests.
- Where: Inbox > colleagues button (red badge = requests waiting; they also count in the envelope badge via `requests` in `/api/inbox-unread`). Files: `worker/connections.js`, `ensureConnections` (`Connections`), `js/colleagues.js`, changes in `worker/messages.js` (start/send/contacts/unread), `js/inbox.js`, `js/plan-templates.js`.
- Tests: `tools/tests/worker-blocks/colleagues.mjs`; phone-check opens the Colleagues screen.
- Deploy: Worker + site files. No secrets, no Apps Script.

## Messages: search, reactions, plan cards (v298)
- Search: the Inbox search bar also lists "Messages" (words inside my chats, 2+ letters, newest 25, snippet; tap opens the chat). `GET /api/message-search`; deleted messages, system lines and chats I left are left out; the silent observer lecturer finds messages of chats they observe.
- Reactions: the smiley on a bubble opens six reactions (👍 ❤️ 😂 😮 😢 🙏); one per person per message, the same again removes it, another replaces it; chips under the bubble, tap to toggle. `POST /api/message-react`, table `Message_Reactions`; `/api/conversation` returns `reactions` for the newest 60 messages on every poll. Observers and people who left only read.
- Plan cards: in a chat between colleagues a lecturer taps the clipboard button and sends one of their own Course Plans. Sending shares it with that colleague (`Plan_Shares`); the card has "Copy to my plans" (`/api/plan-copy`). Only a plan you wrote; never in a student chat. `Messages.Plan_ID`; the inbox line reads "Shared a Course Plan".
- Tests: colleagues block (search, reactions, cards); phone-check shows chips, card and picker.
- Deploy: Worker + site files. Not built yet: push notifications, WebSocket live updates (see docs/TODO.md).

## Push notifications (v299)
- What: a phone or computer alert when someone writes to you in a chat (direct, classmate, group; not the silent observer, not someone who muted or left), and when a lecturer asks you to be a colleague. The alert shows only "<name> sent you a message" (or "Shared a Course Plan"), never the text, so nothing private appears on a locked screen. Tapping it opens the app and the Inbox. Each person turns it on per device in the Inbox (a "Turn on" row at the top of the list; "Turn off" when on). Up to 8 devices per person; a gone device (404/410) is forgotten.
- Off by default: it works only when the Worker has the variable `VAPID_PUBLIC_KEY` and the secret `VAPID_PRIVATE_KEY` (optional variable `VAPID_SUBJECT`, `mailto:you@school.edu`). Without them nothing shows and nothing changes. Make the pair once with `node tools/make-vapid.cjs`, add them in the Cloudflare dashboard (Worker > Settings > Variables and Secrets; `keep_vars = true` keeps them on deploy). Existing secrets are untouched. Do not change the pair later, or every device has to turn notifications on again.
- iPhone: alerts need the app added to the Home Screen (iOS 16.4+) and opened from there; the row says so when the app runs in Safari.
- Files: `worker/push.js` (routes `push-key`, `push-subscribe`, `push-unsubscribe`; `sendPush`; RFC 8291 aes128gcm encryption and VAPID signing with WebCrypto, no library), `Push_Subscriptions` (`ensurePush`), `js/push.js`, `sw.js` (push + notificationclick), calls in `worker/messages.js` and `worker/connections.js`. Not for the bulletin yet.
- Tests: `tools/tests/worker-blocks/push.mjs` encrypts, then decrypts like a browser, verifies the VAPID signature, checks who is notified, muted/410/500 cases. Not tried against a real phone: after setting the keys, turn it on from one phone and send a message from another.
- Deploy: Worker + site files + (to switch on) the two keys.

## Live updates (v300)
- What: new messages, "seen", reactions, deletes and colleague requests show on the phone at once instead of after the next check. While the live connection is up, the Inbox slows its own checks to a safety net (open chat every minute, list every minute, badge every 2 minutes); if live is off or drops, they go back to 5 s / 20 s / 30 s.
- How: the phone asks `POST /api/live-ticket` (normal sign-in), gets a 60-second ticket signed with `SESSION_SECRET` (no new secret), and opens `wss://<api>/api/live?t=ticket` (a WebSocket cannot send headers). The Worker checks the ticket and the Origin, and hands the socket to ONE Durable Object, `LiveHub`, which keeps all sockets tagged by user (max 6 per person). After a change the Worker calls `notifyLive(env, userIds, {t:'conv', convId} | {t:'inbox'})`; the hub sends that small event to those people's devices, the phone fetches what changed with the normal API. Events never carry message text. On (re)connect the hub sends `hello` and the phone refreshes once. Ping/pong is automatic and free; a link silent for 70 s is dropped and reopened (backoff 2 s to 60 s).
- Free plan: the hub is SQLite-backed and uses the Hibernation API, so idle sockets cost no running time; cost is about 1 Durable Object request per message sent plus 1 per connect (incoming socket messages count 1 per 20). Roughly 3,000 a day for 100 busy people against the free 100,000. If Cloudflare's daily limit is ever hit, live stops and the normal checks take over.
- Switch off: remove the `[[durable_objects.bindings]]` and `[[migrations]]` blocks from `worker/wrangler.toml` (or deploy without them): `liveEnabled(env)` is false, the ticket says `enabled:false`, the app polls as before. CSP: `_headers` `connect-src` now also lists `wss://2026-api.plv.workers.dev` (change it if the API host changes).
- Not live yet (they show on the next safety check or when the list is opened): bulletin posts, new group chats, plan shares from another screen. Logged in on two devices works (both get the event).
- Files: `worker/live.js`, `worker/live-hub.js`, `worker/wrangler.toml`, `worker/worker.js` (exports `LiveHub`), calls in `worker/messages.js` + `worker/connections.js`, `js/live.js`, `js/inbox.js`, `_headers`, `worker/auth.js` (`GET /api/live` public, ticket-protected).
- Tests: `tools/tests/worker-blocks/live.mjs` (ticket, origin, hub routing, who is notified, no text in events, off without binding); phone-check opens a fake socket, checks it connects and that an event refreshes the open chat. Not tried against the real Cloudflare hub: after deploying, open the app on two devices, send a message from one and watch the other.
- Deploy: Worker (with the new `wrangler.toml`, creates the Durable Object class on first deploy) + site files (including `_headers`).

## Messages: Back button and screen flicker (v301)
- Back / swipe-back: in the Inbox the phone's Back used to do nothing inside a chat (the dialog code only knew "Close" buttons). Now `js/a11y.js` `closeTop` clicks a `data-nav-back` button when the dialog has one, so Back goes details -> chat -> list, and only from the list it closes the Inbox. An open bottom sheet (reactions, seen by, plans) closes first. The history entry is kept while going back inside the dialog.
- Races fixed in `js/inbox.js`: only one chat request runs at a time (a live event, the timer and a send used to ask together; extra asks become one more run); opening a chat and pressing Back before it loaded no longer starts a timer for a chat that is not on screen; the list no longer starts its timer after you already left it. The list, reaction chips and "seen" marks are repainted only when they changed (no flash, the scroll place stays, a live event no longer blinks the screen).
- Tests: phone-check presses the browser Back through details, chat, list and closed.
- Deploy: site files only.

## Search bar label on top of the icon (v302)
- Cause: `js/form-ux.js` turned the hidden (`sr-only`) label of the Inbox search field ("Search chats and people") into a visible floating label, drawn over the magnifier icon. Earlier padding fixes could not help. Now labels with `sr-only` are never floated (also fixes the same on Colleagues search, the chat message box and any other field that uses a screen-reader-only label).
- Tests: phone-check fails if a screen-reader-only label becomes a floating label.
- Deploy: site files only.
