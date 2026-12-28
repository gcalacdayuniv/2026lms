// js/course-menu-model.js
// The tiles of "Course Actions", grouped by the lecturer's job. One list for both places that show it:
// the menu on the class screen (components-class.js) and the "More" sheet on a dashboard card (card-more.js).
// `id` is the id of the button on the class screen (the dashboard sheet opens the class and presses it).
export const COURSE_MENU = [
    { title: 'Class setup', tiles: [
        { id: 'openAddStudentModalBtn', icon: 'fa-solid fa-user-plus', tone: 'bg-green-100 text-green-700', label: 'Enroll Student' },
        { id: 'openInviteBtn', icon: 'fa-solid fa-key', tone: 'bg-amber-100 text-amber-700', label: 'Invite Code', invite: true },
        { id: 'copyEmailsBtn', icon: 'fa-regular fa-copy', tone: 'bg-blue-100 text-blue-700', label: 'Copy Emails' },
        { id: 'exportRosterBtn', icon: 'fa-solid fa-print', tone: 'bg-gray-200 text-gray-800', label: 'Print Roster', needsCourseId: true },
        { id: 'openSeatPlanBtn', icon: 'fa-solid fa-chair', tone: 'bg-sky-100 text-sky-700', label: 'Seat Plan' },
        { id: 'openGroupsBtn', icon: 'fa-solid fa-people-group', tone: 'bg-violet-100 text-violet-700', label: 'Groups' },
    ] },
    { title: 'Teaching', tiles: [
        { id: 'openCoursePlanBtn', icon: 'fa-solid fa-book-open', tone: 'bg-emerald-100 text-emerald-700', label: 'Course Plan' },
        { id: 'openAttendanceDatesBtn', icon: 'fa-solid fa-calendar-check', tone: 'bg-sky-100 text-sky-700', label: 'Attendance Dates' },
        { id: 'openNoClassModalBtn', icon: 'fa-solid fa-calendar-xmark', tone: 'bg-orange-100 text-orange-700', label: 'No Class Days' },
    ] },
    { title: 'Assessments', tiles: [
        { id: 'openUploadGradingBtn', icon: 'fa-solid fa-file-circle-check', tone: 'bg-blue-100 text-blue-700', label: 'Submissions' },
        { id: 'openExamManagerBtn', icon: 'fa-solid fa-file-contract', tone: 'bg-indigo-100 text-indigo-700', label: 'Manage Exams' },
        { id: 'openScannerBtn', icon: 'fa-solid fa-camera', tone: 'bg-rose-100 text-rose-700', label: 'Scan Sheets' },
    ] },
    { title: 'Grades', tiles: [
        { id: 'openScoresModalBtn', icon: 'fa-solid fa-pen-to-square', tone: 'bg-teal-100 text-teal-700', label: 'Record Scores' },
        { id: 'openClassSummaryBtn', icon: 'fa-solid fa-table-list', tone: 'bg-purple-100 text-purple-700', label: 'Class Summary' },
    ] },
];
