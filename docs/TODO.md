# Open ideas (not built yet)

Kept here so a new session can pick them up. Newest thinking first; delete a line when it is done.

- Toasts/forms: move the remaining blocking `UI.error` messages next to their fields (about 20 left: Submissions, requirement forms, exam builder, practical criteria); a setting to turn toast sound/vibration off (`UI.toastFeedback(false)` exists, no screen yet); sticky Save bars inside dialogs can still sit under a toast for a few seconds; real-phone check of floating labels on every form.
- Default Record Score per requirement: uploads linked to "Report 1" pick its Record Score without the lecturer choosing (the requirement already stores the links; the Uploads tab could preselect them for unlinked uploads).
- Class Grade view vs a real exported Excel file for a real class (checked only with generated test data so far).
- Bell: "Submitted on time / late" under "Seen earlier" for students.
- Seat Plan: phone improvements.
- Axe (accessibility) scan of the exam-taking screen and the Seat Plan.
- Written exam answers waiting to be marked (essay marking list in the bell).
- Scan review: written/essay crops use the planned positions, not the detected ones.
- Store 0 for "not submitted" (so the Class Grade counts a missing upload as 0 instead of leaving it empty).
- Dependency check (npm audit / outdated libraries loaded from CDNs).
- Real-phone check of the newer screens (Record Score forms, Class Grade view, Not for grading, Close requirement, exam screens after the file split).
