# Open ideas (not built yet)

Kept here so a new session can pick them up. Newest thinking first; delete a line when it is done.

- Toasts/forms: floating labels and blur checks on a real phone for every form (Register, Record Scores, exam builder); exam builder and requirement forms still use their own top-of-form error boxes (could use the summary).
- Class Grade view vs a real exported Excel file for a real class (checked only with generated test data so far).
- Axe (accessibility) scan of the exam-taking screen (the Seat Plan is done).
- Scan review: written/essay crops use the planned positions, not the detected ones.
- Dependency check (npm audit / outdated libraries loaded from CDNs).
- Real-phone check of the newer screens (Record Score forms, Class Grade view, Not for grading, Close requirement, exam screens after the file split).

- Seat Plan list on a phone: a search box for big classes (drag is off while filtering) and a shorter row (arrows and lock sit on a second line); the floor plan is landscape-only by design (turned sideways when the phone is upright).
- Upkeep (reorganizing): (1) put a short index by job (Class setup / Teaching / Assessments / Grades / Reports and admin) at the top of `docs/FEATURES.md`; (2) split files over ~800 lines by job, likely `components-class.js` and `course-dashboard.js` (sizes not checked); (3) group the phone-check and Worker test blocks by the same jobs; (4) one source of truth for class details (college, Meet link, schedule, online days), dates (plan topics, attendance, report days) and student contact; (5) reuse the half-month period picker, collapsible groups, profile-card fields and Previous/Next detail pages on the other screens (Attendance Dates, Class Summary, Submissions filters, Requirements).
- **Messaging phase 5 rest (live + push for bulletin posts, group-chat creation and plan shares; built: direct messages, bulletin, group chats, colleagues + lecturer chat, message search, reactions, plan cards; a Communicate tile in Course Actions for the bulletin and group chats is not; group chats do not yet survive a group rename (a new chat starts) and have no mute; reports exist (Manage > Message reports) but a report does not notify anyone, the Admin must open the list):** Plan, tables and phases in `docs/MESSAGING-DESIGN.md`; four decisions listed at its end.
- Colleagues: chat requests only reach lecturers who open the Inbox (no push); no group chat of several colleagues; the Share screen still lists every lecturer under "Other lecturers".
