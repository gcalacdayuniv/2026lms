// js/course-class.js
import { apiFetch, apiPost, AppState } from './globals.js';
import { Components, getLoadableAvatarSrc } from './components.js';
import { CourseAttendance } from './course-attendance.js';
import { RosterTools } from './course-roster-tools.js';
import { CoursePending } from './course-pending.js';
import { UI } from './ui-feedback.js';
import { Skeleton } from './skeletons.js';
import { escapeHtml, safeUrl, fileViewUrl } from './html-utils.js';
import { dayPoints, ruleOf } from './participation.js';
import { showPrintPreview } from './print-preview.js';
import { classIdentityBlock, fillClassCourseOptions } from './class-identity.js';
import { emptyState } from './empty-state.js';

// ---- Saved copy of the class screen, so reopening a class paints at once (see loadClassScreen). ----
const CLASS_CACHE_PREFIX = 'class_cache:';
const classCacheKey = (courseId) => `${CLASS_CACHE_PREFIX}${AppState.user.User_ID}:${courseId}`;
const readClassCache = (courseId) => {
    try { const raw = localStorage.getItem(classCacheKey(courseId)); return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
};
const writeClassCache = (courseId, data) => {
    try { localStorage.setItem(classCacheKey(courseId), JSON.stringify({ course: data.course, students: data.students })); } catch (e) { /* storage full or blocked */ }
};
export const clearClassCache = () => {
    try {
        Object.keys(localStorage).filter(k => k.startsWith(CLASS_CACHE_PREFIX) || k.startsWith('dash_cache:')).forEach(k => localStorage.removeItem(k));
    } catch (e) { /* storage blocked */ }
};
// A page, dialog or unsaved attendance would be lost if the screen were redrawn under the user.
const safeToRedraw = () => {
    if (CourseAttendance.isDirty()) return false;
    return ![...document.querySelectorAll('.fixed.inset-0:not(.hidden)')].some(el => el.getClientRects().length);
};

export const CourseClass = {
    currentSummaryData: null,
    currentStudents: [],
    currentCourse: null,
    fabIdleTimer: null,
    resetFabOpacity: null,

    updateManageStatusColor: (selectEl) => {
        const status = selectEl.value;
        selectEl.className = `w-full px-3 py-2 text-sm border rounded outline-none font-medium cursor-pointer transition ${
            status === 'Active' ? 'text-green-600 border-green-300 bg-green-50 focus:ring-green-500' :
            status === 'Inactive' ? 'text-gray-600 border-gray-300 bg-gray-50 focus:ring-gray-500' :
            status === 'Suspended' ? 'text-orange-600 border-orange-300 bg-orange-50 focus:ring-orange-500' :
            status === 'UD' ? 'text-red-600 border-red-300 bg-red-50 focus:ring-red-500' :
            status === 'Dropped' ? 'text-red-800 border-red-400 bg-red-100 focus:ring-red-500' : 'text-gray-600 border-gray-300 bg-gray-50'
        }`;
    },

    copyStudentEmails: async () => {
        if (!CourseClass.currentStudents || CourseClass.currentStudents.length === 0) {
            UI.warning("No students enrolled to copy emails.");
            return;
        }

        const emails = CourseClass.currentStudents
            .map(s => s.Email)
            .filter(email => email && email.trim() !== '');

        if (emails.length === 0) {
            UI.warning("No valid email addresses found for the enrolled students.");
            return;
        }

        const emailString = emails.join(', ');

        try {
            await navigator.clipboard.writeText(emailString);
            UI.success(`Copied ${emails.length} email address(es). Ready to paste into Google Calendar.`);
        } catch (err) {
            UI.error("Failed to copy to clipboard. Please grant clipboard permissions or copy manually.");
            console.error("Clipboard Error:", err);
        }
    },

    renderSubmissionsHistory: (submissions, containerId) => {
        const container = document.getElementById(containerId);
        if (!container) return;
        if (!submissions || submissions.length === 0) {
            container.innerHTML = emptyState({ icon: 'fa-regular fa-file-lines', title: 'No documents submitted yet', hint: 'Submitted files will appear here.', compact: true });
            return;
        }

        const isLecturer = AppState.user && AppState.user.role.toLowerCase() === 'lecturer';

        container.innerHTML = submissions.map(sub => {
            let descHtml = escapeHtml(sub.Description || '');
            descHtml = descHtml.replace(/\n/g, '<br>');
            descHtml = descHtml.replace(/\[Group Upload by: (.*?)\]/g, '<span class="block mt-1.5 text-[10px] text-purple-700 font-bold bg-purple-50 border border-purple-100 rounded px-1.5 py-0.5 inline-block"><i class="fa-solid fa-users mr-1"></i>Uploaded by: $1</span>');
            descHtml = descHtml.replace(/(<br>)*\[Uploaded by lecturer: .*?\]/g, '');   // older uploads carried this tag; it is no longer shown
            descHtml = descHtml.replace(/\[Included Members: (.*?)\]/g, '<span class="block text-gray-500 italic text-[9px] mt-0.5 leading-tight">Members: $1</span>');

            let gradingHtml = '';
            if (isLecturer) {
                gradingHtml = `
                <div class="mt-2 pt-2 border-t border-gray-100 flex flex-wrap items-center gap-2">
                    <div class="flex items-center gap-1">
                        <span class="text-[9px] font-bold text-gray-500 uppercase">Narrative:</span>
                        <input type="number" step="0.1" class="grade-narrative px-1.5 py-1 text-[10px] w-14 border border-gray-300 rounded bg-gray-50 outline-none focus:ring-1 focus:ring-blue-500" placeholder="---" value="${sub.Grade_Narrative !== null && sub.Grade_Narrative !== undefined ? sub.Grade_Narrative : ''}">
                    </div>
                    <div class="flex items-center gap-1">
                        <span class="text-[9px] font-bold text-gray-500 uppercase">Individual:</span>
                        <input type="number" step="0.1" class="grade-individual px-1.5 py-1 text-[10px] w-14 border border-gray-300 rounded bg-gray-50 outline-none focus:ring-1 focus:ring-blue-500" placeholder="---" value="${sub.Grade_Individual !== null && sub.Grade_Individual !== undefined ? sub.Grade_Individual : ''}">
                    </div>
                    <div class="flex items-center gap-1">
                        <span class="text-[9px] font-bold text-gray-500 uppercase">Report:</span>
                        <input type="number" step="0.1" class="grade-report px-1.5 py-1 text-[10px] w-14 border border-gray-300 rounded bg-gray-50 outline-none focus:ring-1 focus:ring-blue-500" placeholder="---" value="${sub.Grade_Report !== null && sub.Grade_Report !== undefined ? sub.Grade_Report : ''}">
                    </div>
                    <button type="button" class="save-grade-btn px-3 py-1 bg-blue-50 text-blue-600 border border-blue-200 rounded text-[10px] font-bold hover:bg-blue-100 transition shadow-sm ml-auto" data-sub-id="${sub.Submission_ID}" data-file-url="${sub.File_URL}">Save Grades</button>
                </div>
                `;
            } else {
                const hasGrades = sub.Grade_Narrative != null || sub.Grade_Individual != null || sub.Grade_Report != null;
                if (hasGrades) {
                    gradingHtml = `
                    <div class="mt-2 pt-2 border-t border-gray-100 flex flex-wrap items-center gap-2 text-[10px]">
                        <span class="font-bold text-gray-700">Grades:</span>
                        ${sub.Grade_Narrative != null ? `<span class="bg-gray-100 border border-gray-200 px-1.5 py-0.5 rounded text-gray-600 font-bold">Narrative: <span class="text-blue-600">${sub.Grade_Narrative}</span></span>` : ''}
                        ${sub.Grade_Individual != null ? `<span class="bg-gray-100 border border-gray-200 px-1.5 py-0.5 rounded text-gray-600 font-bold">Individual: <span class="text-blue-600">${sub.Grade_Individual}</span></span>` : ''}
                        ${sub.Grade_Report != null ? `<span class="bg-gray-100 border border-gray-200 px-1.5 py-0.5 rounded text-gray-600 font-bold">Report: <span class="text-blue-600">${sub.Grade_Report}</span></span>` : ''}
                    </div>
                    `;
                } else {
                    gradingHtml = `
                    <div class="mt-2 pt-2 border-t border-gray-100 flex flex-wrap items-center gap-2 text-[10px] text-gray-400 italic">
                        Not yet graded by lecturer
                    </div>
                    `;
                }
            }

            return `
            <div class="flex flex-col p-3 bg-white border border-gray-200 rounded hover:border-blue-300 transition shadow-sm">
                <div class="flex justify-between items-start">
                    <div class="flex-1 pr-2">
                        <div class="text-xs font-bold text-blue-700 break-words">${escapeHtml(sub.Title)} <span class="text-[9px] font-black uppercase tracking-wider bg-blue-100 text-blue-800 px-1.5 py-0.5 rounded ml-1">${escapeHtml(sub.Term)}</span></div>
                        <div class="text-[10px] text-gray-600 mt-1">${descHtml}</div>
                        <div class="text-[9px] text-gray-400 mt-1.5 font-medium uppercase"><i class="fa-regular fa-clock"></i> ${new Date(sub.Timestamp + 'Z').toLocaleString()}</div>
                    </div>
                    <div class="flex-shrink-0 flex flex-col gap-1 ml-2">
                    <a href="${safeUrl(fileViewUrl(sub.File_URL))}" target="_blank" rel="noopener noreferrer" class="px-3 py-1.5 bg-gray-50 border border-gray-300 rounded text-[10px] font-bold text-gray-700 hover:bg-gray-100 transition shadow-sm text-center">
                        <i class="fa-solid ${sub.Type === 'url' ? 'fa-link' : 'fa-download'} block text-sm mb-0.5"></i> View
                    </a>
                    ${isLecturer ? `<button type="button" class="edit-submission-btn px-3 py-1 bg-white border border-blue-200 text-blue-700 rounded text-[10px] font-bold hover:bg-blue-50 transition" data-sub-id="${escapeHtml(sub.Submission_ID)}"><i class="fa-solid fa-pen mr-1"></i>Edit</button>` : ''}
                    </div>
                </div>
                ${gradingHtml}
            </div>
            `;
        }).join('');
    },

    renderDetailsModal: (term, metric, data) => {
        const course = data.course || {};
        const records = data.records || [];

        let termStart = '';
        let termEnd = '';
        let titleTerm = '';

        if (term === 'midterm') {
            termStart = course.Midterm_Start || '';
            termEnd = course.Midterm_End || '';
            titleTerm = 'Mid Term';
        } else {
            termStart = course.Final_Start || '';
            termEnd = course.Final_End || '';
            titleTerm = 'Final Term';
        }

        const parseLocalDate = (dateStr) => {
            if (!dateStr) return null;
            if (dateStr.includes('-')) {
                const [y, m, d] = dateStr.split('-');
                return new Date(parseInt(y, 10), parseInt(m, 10) - 1, parseInt(d, 10));
            }
            const d = new Date(dateStr);
            return isNaN(d.getTime()) ? null : d;
        };

        const isSubmissionMetric = ['narrative', 'individual', 'report'].includes(metric);
        const titleMetric = isSubmissionMetric ? `${metric.charAt(0).toUpperCase() + metric.slice(1)} Breakdown` : (metric === 'attendance' ? 'Attendance Breakdown' : 'Participation Breakdown');

        document.getElementById('detailsModalTitle').textContent = `${titleTerm} | ${titleMetric}`;

        const scoreHeader = document.getElementById('detailsScoreHeader');
        if (metric === 'attendance') scoreHeader.textContent = "Attendance Score";
        else if (isSubmissionMetric) scoreHeader.textContent = "Grade";
        else scoreHeader.textContent = "Points";

        const tbody = document.getElementById('detailsTableBody');
        tbody.innerHTML = '';

        if (isSubmissionMetric) {
            const subTerm = term === 'midterm' ? 'MidTerm' : 'FinalTerm';
            const colName = metric === 'narrative' ? 'Grade_Narrative' : (metric === 'individual' ? 'Grade_Individual' : 'Grade_Report');

            const termSubmissions = (data.submissions || []).filter(s => s.Term === subTerm && s[colName] != null);

            if (termSubmissions.length === 0) {
                tbody.innerHTML = `<tr><td colspan="3" class="px-3 py-4 text-center text-gray-500 italic">No ${metric} grades found for this period.</td></tr>`;
                return;
            }

            tbody.innerHTML = termSubmissions.map(s => `
                <tr class="hover:bg-gray-50 transition">
                    <td class="px-3 py-2 whitespace-nowrap font-medium text-gray-700">${new Date(s.Timestamp + 'Z').toLocaleDateString()}</td>
                    <td class="px-3 py-2 text-center text-gray-600 truncate max-w-[150px]" title="${escapeHtml(s.Title)}">${escapeHtml(s.Title)}</td>
                    <td class="px-3 py-2 text-center font-mono font-bold text-blue-600">${escapeHtml(s[colName])}</td>
                </tr>
            `).join('');
            return;
        }

        if (!termStart || !termEnd) {
            tbody.innerHTML = `<tr><td colspan="3" class="px-3 py-4 text-center text-gray-500 italic">Term dates are not set for this course.</td></tr>`;
            return;
        }

        const tStart = parseLocalDate(termStart);
        const tEnd = parseLocalDate(termEnd);

        const termRecords = records.filter(r => {
            const rDate = parseLocalDate(r.Date);
            if (!rDate || !tStart || !tEnd) return false;
            return rDate >= tStart && rDate <= tEnd;
        });

        if (termRecords.length === 0) {
            tbody.innerHTML = `<tr><td colspan="3" class="px-3 py-4 text-center text-gray-500 italic">No records found for this period.</td></tr>`;
            return;
        }

        const rowsHtml = termRecords.map(r => {
            let statusColor = 'text-gray-600';
            let attScore = 0;

            if (r.Status === 'Present') { statusColor = 'text-green-600 font-bold'; attScore = 1; }
            else if (r.Status === 'Late') { statusColor = 'text-yellow-600 font-bold'; attScore = 0.5; }
            else if (r.Status === 'Excused') { statusColor = 'text-purple-600 font-bold'; attScore = 0; }
            else if (r.Status === 'Absent') { statusColor = 'text-red-600 font-bold'; attScore = 0; }

            const displayScore = metric === 'attendance' ? attScore : dayPoints(r.Status, r.Performance_Points, ruleOf(CourseClass.currentCourse));

            return `
                <tr class="hover:bg-gray-50 transition">
                    <td class="px-3 py-2 whitespace-nowrap font-medium text-gray-700">${r.Date}</td>
                    <td class="px-3 py-2 text-center ${statusColor}">${r.Status || 'N/A'}</td>
                    <td class="px-3 py-2 text-center font-mono font-bold text-gray-800">${displayScore}</td>
                </tr>
            `;
        }).join('');

        tbody.innerHTML = rowsHtml;
    },

    exportRoster: async (courseId) => {
        try {
            const ts = new Date().getTime();
            const data = await apiFetch(`/api/course-details?courseId=${courseId}&_t=${ts}`);
            const students = data.students;

            const eyeOrder = { 'Legally Blind': 0, 'Near Sighted': 1, 'No Eye Condition': 2, 'Far Sighted': 3 };
            students.sort((a, b) => {
                const seatAStr = (a.Seat_Number || '').toString().trim();
                const seatBStr = (b.Seat_Number || '').toString().trim();
                const hasSeatA = seatAStr !== '';
                const hasSeatB = seatBStr !== '';
                if (hasSeatA && !hasSeatB) return -1;
                if (!hasSeatA && hasSeatB) return 1;
                if (hasSeatA && hasSeatB) {
                    const numA = parseFloat(seatAStr);
                    const numB = parseFloat(seatBStr);
                    if (!isNaN(numA) && !isNaN(numB)) {
                        if (numA !== numB) return numA - numB;
                    } else {
                        if (seatAStr !== seatBStr) return seatAStr.localeCompare(seatBStr);
                    }
                }
                const eyeA = eyeOrder[a.eye_condition] !== undefined ? eyeOrder[a.eye_condition] : 4;
                const eyeB = eyeOrder[b.eye_condition] !== undefined ? eyeOrder[b.eye_condition] : 4;
                if (eyeA !== eyeB) return eyeA - eyeB;
                const nameA = a.Name || '';
                const nameB = b.Name || '';
                return nameA.localeCompare(nameB);
            });

            const html = `
                <!DOCTYPE html>
                <html lang="en">
                <head>
                    <meta charset="UTF-8">
                    <title>Class Roster | ${escapeHtml(data.course.CourseCode)}</title>
                    <style>
                        @page { size: letter; margin: 0.5in; }
                        body { font-family: 'Arial', sans-serif; font-size: 10pt; color: #333; margin: 0; padding: 0; }
                        .header { text-align: center; margin-bottom: 20px; }
                        h1 { font-size: 18pt; margin: 0 0 5px 0; color: #000; }
                        h3 { font-size: 12pt; margin: 0; color: #555; font-weight: normal; }
                        table { width: 100%; border-collapse: collapse; margin-top: 10px; }
                        th, td { border: 1px solid #000; padding: 6px; text-align: left; vertical-align: middle; }
                        th { background-color: #f0f0f0; font-weight: bold; font-size: 10pt; }
                        td { font-size: 9.5pt; }
                        .photo-cell { width: 1in; text-align: center; }
                        .photo { width: 1in; height: 1in; object-fit: cover; border: 1px solid #ccc; display: block; margin: 0 auto; }
                        .center { text-align: center; }
                    </style>
                </head>
                <body>
                    <div class="header">
                        <h1>${escapeHtml(data.course.CourseCode)} | ${escapeHtml(data.course.CourseTitle)}</h1>
                        <h3>Schedule: ${escapeHtml(data.course.ScheduleDay)} | ${escapeHtml(data.course.TimePeriod)}${data.course.Room ? ' | Room: ' + escapeHtml(data.course.Room) : ''}</h3>
                    </div>
                    <table>
                        <thead>
                            <tr>
                                <th>Photo</th>
                                <th class="center">Seat No.</th>
                                <th>Student No.</th>
                                <th>Name</th>
                                <th>Program</th>
                                <th>Email Address</th>
                                <th>Group Name</th>
                                <th>Assigned Topic</th>
                                <th>Contact</th>
                                <th>Barangay</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${students.map(s => {
                                const avatarSrc = getLoadableAvatarSrc(s.Avatar);
                                const imgTag = avatarSrc ? `<img src="${avatarSrc}" class="photo" alt="Photo">` : `<div style="width:1in; height:1in; line-height:1in; text-align:center; background:#eee; font-size:8pt; color:#999; margin:0 auto;">No Photo</div>`;
                                return `
                                <tr>
                                    <td class="photo-cell">${imgTag}</td>
                                    <td class="center"><strong>${escapeHtml(s.Seat_Number || '')}</strong></td>
                                    <td>${escapeHtml(s.Student_Number)}</td>
                                    <td><strong>${escapeHtml(s.Name)}</strong>${s.Middle_Name ? `<br><span style="font-size:8pt;color:#555">Middle: ${escapeHtml(s.Middle_Name)}</span>` : ''}</td>
                                    <td>${escapeHtml(`${s.Program_Course || ''} ${s.Program_Year || ''} ${s.Program_Section ? '- ' + s.Program_Section : ''}`.trim())}</td>
                                    <td><a href="mailto:${escapeHtml(s.Email)}" style="color: #000; text-decoration: none;">${escapeHtml(s.Email)}</a></td>
                                    <td>${escapeHtml(s.Group_Name)}</td>
                                    <td>${escapeHtml(s.Assigned_Topic || '')}</td>
                                    <td>${escapeHtml(s.Contact_Number || '')}</td>
                                    <td>${escapeHtml(s.Barangay || '')}</td>
                                </tr>
                                `;
                            }).join('')}
                        </tbody>
                    </table>
                    <script>
                        window.onload = function() {
                            setTimeout(function() {
                                window.print();
                            }, 500);
                        };
                    </script>
                </body>
                </html>
            `;

            showPrintPreview(html.replace(/<script>[\s\S]*?<\/script>/g, ''), `Class roster - ${data.course.CourseCode}`);

        } catch (err) {
            UI.error('Failed to generate export: ' + err.message);
        }
    },

    loadUnenrolledStudents: async (courseId) => {
        const listContainer = document.getElementById('unenrolledStudentsList');
        if (!listContainer) return;

        const filterStatus = document.getElementById('filterStatus')?.value ?? 'Active';
        const filterCourse = document.getElementById('filterCourse')?.value || '';
        const filterYear = document.getElementById('filterYear')?.value || '';
        const filterSection = document.getElementById('filterSection')?.value || '';

        listContainer.innerHTML = Skeleton.list('Loading students…', 6);

        try {
            let url = `/api/unenrolled-students?courseId=${courseId}`;
            if (filterStatus) url += `&statusFilter=${encodeURIComponent(filterStatus)}`;
            if (filterCourse) url += `&courseFilter=${encodeURIComponent(filterCourse)}`;
            if (filterYear) url += `&yearFilter=${encodeURIComponent(filterYear)}`;
            if (filterSection) url += `&sectionFilter=${encodeURIComponent(filterSection)}`;

            const ts = new Date().getTime();
            const data = await apiFetch(`${url}&_t=${ts}`);

            if (!data.students || data.students.length === 0) {
                listContainer.innerHTML = '<div class="p-8 text-center text-gray-500 bg-white border border-gray-200 rounded-md shadow-sm">No new students available to enroll matching criteria.</div>';
                return;
            }

            // Sort order chosen in the list header ('' keeps the server's order).
            const sortMode = (document.getElementById('enrollSort') || {}).value || '';
            if (sortMode) {
                const col = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
                const keyOf = (s) => String(sortMode === 'number' ? s.Student_Number : s.Name || '').trim();
                data.students = data.students.slice().sort((a, b) => {
                    const ka = keyOf(a), kb = keyOf(b);
                    if (!ka && kb) return 1;
                    if (ka && !kb) return -1;
                    return col.compare(ka, kb) || col.compare(String(a.Name || ''), String(b.Name || ''));
                });
            }

            const html = data.students.map(s => {
                const displayProgram = `${s.Program_Course || ''} ${s.Program_Year || ''} ${s.Program_Section ? '- ' + s.Program_Section : ''}`.trim();
                const statusBadge = `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${
                    s.account_status === 'Active' ? 'text-green-600 border-green-200 bg-green-50' :
                    s.account_status === 'Inactive' ? 'text-gray-500 border-gray-200 bg-gray-50' :
                    s.account_status === 'Suspended' ? 'text-orange-500 border-orange-200 bg-orange-50' :
                    s.account_status === 'UD' ? 'text-red-500 border-red-200 bg-red-50' :
                    s.account_status === 'Dropped' ? 'text-red-700 border-red-300 bg-red-100' : 'text-gray-500 border-gray-200 bg-gray-50'
                }">${s.account_status || 'Inactive'}</span>${s.Reactivation_Requested ? '<span class="ml-1 text-[9px] bg-blue-600 text-white px-1.5 py-0.5 rounded font-black uppercase" title="Asked to be reactivated at the login screen">Reactivation requested</span>' : ''}`;

                return `
                    <div class="student-enroll-item flex items-center justify-between p-3 bg-white border border-gray-200 rounded-md shadow-sm hover:border-blue-300 transition">
                        <div>
                            <div class="font-bold text-gray-800 text-sm flex items-center gap-2">
                                ${escapeHtml(s.Name)} ${statusBadge}
                            </div>
                            <div class="text-[11px] text-gray-500 mt-0.5">
                                <span class="font-bold text-gray-700">${escapeHtml(s.Student_Number || 'N/A')}</span> &bull; <span class="text-blue-700 font-medium"><i class="fa-solid fa-graduation-cap mr-1" aria-hidden="true"></i>${escapeHtml(displayProgram || 'No program set')}</span>
                            </div>
                        </div>
                        <button type="button" data-student-id="${s.User_ID}" class="lecturer-enroll-btn bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-600 hover:text-white px-3 py-1.5 rounded text-xs font-bold transition">
                            Enroll
                        </button>
                    </div>
                `;
            }).join('');

            listContainer.innerHTML = html;

            const searchInput = document.getElementById('studentSearchInput');
            if (searchInput && searchInput.value) {
                searchInput.dispatchEvent(new Event('input', { bubbles: true }));
            }

        } catch (err) {
            listContainer.innerHTML = `<div class="p-4 bg-red-50 text-red-600 rounded text-sm font-medium border border-red-200 text-center">${escapeHtml(err.message)}</div>`;
        }
    },

    loadClassScreen: async (courseId, skipSpinner = false) => {
        const root = document.getElementById('app-root');
        if (!root || !AppState.user) return;

        let modalWasOpen = false;
        let searchVal = '';
        let statusVal = 'Active';
        let courseVal = '';
        let yearVal = '';
        let sectionVal = '';

        const modal = document.getElementById('addStudentModal');
        if (modal && !modal.classList.contains('hidden')) {
            modalWasOpen = true;
            searchVal = document.getElementById('studentSearchInput')?.value || '';
            statusVal = document.getElementById('filterStatus')?.value || 'Active';
            courseVal = document.getElementById('filterCourse')?.value || '';
            yearVal = document.getElementById('filterYear')?.value || '';
            sectionVal = document.getElementById('filterSection')?.value || '';
        }

        // Opening a class (not a refresh after an action): paint the saved copy at once, then update it.
        const cached = (!skipSpinner && !modalWasOpen) ? readClassCache(courseId) : null;
        let earlyAttendance = null;
        if (cached) {
            CourseClass.currentStudents = cached.students;
            CourseClass.currentCourse = cached.course;
            root.innerHTML = Components.renderClassScreen(cached.course, cached.students);
            RosterTools.apply();
            const d = document.getElementById('attendanceDate');
            if (d) earlyAttendance = CourseAttendance.loadAttendanceData(courseId, d.value);
        } else if (!skipSpinner) {
            root.innerHTML = Skeleton.classScreen();
        }

        try {
            const ts = new Date().getTime();
            const data = await apiFetch(`/api/course-details?courseId=${courseId}&_t=${ts}`);
            writeClassCache(courseId, data);

            let redrawn = true;
            if (cached) {
                const same = JSON.stringify({ course: data.course, students: data.students }) === JSON.stringify(cached);
                if (same) redrawn = false;
                else if (!safeToRedraw()) {
                    redrawn = false;
                    UI.info('Class was updated. Pull down to refresh.');
                }
            }
            if (redrawn) {
                CourseClass.currentStudents = data.students;
                CourseClass.currentCourse = data.course;
                root.innerHTML = Components.renderClassScreen(data.course, data.students);
                RosterTools.apply();
            }

            const dateInput = document.getElementById('attendanceDate');
            if (earlyAttendance && !redrawn) {
                await earlyAttendance;
            } else if (dateInput) {
                await CourseAttendance.loadAttendanceData(courseId, dateInput.value);
            }

            if (modalWasOpen) {
                document.getElementById('addStudentModal').classList.remove('hidden');

                const filterCourseSelect = document.getElementById('filterCourse');
                if (filterCourseSelect) {
                    try {
                        const programsData = await apiFetch(`/api/programs?_t=${ts}`);
                        if (programsData.programs) {
                            filterCourseSelect.innerHTML = '<option value="">Course (All)</option>' +
                                programsData.programs.map(p => `<option value="${escapeHtml(p.ProgramCode)}">${escapeHtml(p.ProgramCode)}</option>`).join('');
                        }
                    } catch(e) {}
                }

                if (document.getElementById('studentSearchInput')) document.getElementById('studentSearchInput').value = searchVal;
                if (document.getElementById('filterStatus')) document.getElementById('filterStatus').value = statusVal;
                if (document.getElementById('filterCourse')) document.getElementById('filterCourse').value = courseVal;
                if (document.getElementById('filterYear')) document.getElementById('filterYear').value = yearVal;
                if (document.getElementById('filterSection')) document.getElementById('filterSection').value = sectionVal;

                CourseClass.loadUnenrolledStudents(courseId);
            }

            const fab = document.getElementById('classFab');
            if (fab) {
                if (CourseClass.fabIdleTimer) clearTimeout(CourseClass.fabIdleTimer);
                if (CourseClass.resetFabOpacity) {
                    document.removeEventListener('mousemove', CourseClass.resetFabOpacity);
                    document.removeEventListener('keydown', CourseClass.resetFabOpacity);
                    document.removeEventListener('touchstart', CourseClass.resetFabOpacity);
                }

                CourseClass.resetFabOpacity = () => {
                    const currentFab = document.getElementById('classFab');
                    if (currentFab) {
                        currentFab.style.opacity = '1';
                        clearTimeout(CourseClass.fabIdleTimer);
                        CourseClass.fabIdleTimer = setTimeout(() => {
                            if (document.getElementById('classFab')) {
                                document.getElementById('classFab').style.opacity = '0.5';
                            }
                        }, 10000);
                    }
                };

                document.addEventListener('mousemove', CourseClass.resetFabOpacity);
                document.addEventListener('keydown', CourseClass.resetFabOpacity);
                document.addEventListener('touchstart', CourseClass.resetFabOpacity);
                CourseClass.resetFabOpacity();
            }

            // Ask the server whether the drafts kept on this device are already recorded.
            setTimeout(() => CoursePending.check(courseId, { quiet: true }), 1200);

            // NOTE: the .view-summary-trigger click is handled by the delegated
            // listener in course.js. Do not bind it here, or it fires twice.

        } catch (err) {
            root.innerHTML = `<div class="p-8 text-center mt-20"><div class="text-red-500 mb-4 text-4xl"><i class="fa-solid fa-triangle-exclamation"></i></div><p class="text-gray-800 font-bold mb-4">${escapeHtml(err.message)}</p><a href="#dashboard" class="text-blue-600 underline font-bold">Back to Dashboard</a></div>`;
        }
    }
};

// Lecturer edits the details of a class (code, title, schedule, room, target audience) from the class page.
const FIELD = 'w-full border border-gray-300 p-2 rounded-md mt-1 focus:ring-2 focus:ring-blue-500 outline-none bg-gray-50 text-sm';
const LABEL = 'block text-xs font-bold text-gray-500 uppercase tracking-wider';

const closeEditClass = () => UI.closeOverlay('editClassModal');

const openEditClass = async (btn) => {
    closeEditClass();
    const d = btn.dataset;
    const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
    UI.overlay({ id: 'editClassModal', label: 'Edit class details', z: 70, padClass: 'p-0 sm:p-4', panelClass: 'bg-white rounded-none sm:rounded-lg shadow-xl sm:max-w-lg h-full sm:h-auto p-4 sm:p-6 max-h-full sm:max-h-[90vh] overflow-y-auto', html: `<div class="flex items-center gap-3 mb-5 border-b pb-3">
                <h3 class="min-w-0 flex-1 truncate text-lg font-bold text-gray-800"><i class="fa-solid fa-pen-to-square text-blue-600 mr-2"></i>Edit Class Details</h3>
                <button id="closeEditClassBtn" type="button" aria-label="Back" class="text-gray-400 hover:text-gray-800"><i class="fa-solid fa-xmark text-xl" aria-hidden="true"></i></button>
            </div>
            <form id="editClassForm" class="space-y-4">
                <div id="ecError" class="hidden bg-red-100 text-red-700 p-3 rounded text-sm font-medium"></div>
                <div><label class="${LABEL}" for="ecCode">Course Code</label><input type="text" id="ecCode" required maxlength="40" class="${FIELD}" value="${escapeHtml(d.code)}"></div>
                <div><label class="${LABEL}" for="ecTitle">Course Title</label><input type="text" id="ecTitle" required maxlength="200" class="${FIELD}" value="${escapeHtml(d.title)}"></div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div><label class="${LABEL}" for="ecAY">Academic Year</label><input type="text" id="ecAY" maxlength="9" inputmode="numeric" pattern="\\d{4}-\\d{4}" class="${FIELD}" value="${escapeHtml(d.academicYear || '')}" placeholder="2026-2027"></div>
                    <div><label class="${LABEL}" for="ecSemester">Semester</label>
                        <select id="ecSemester" class="${FIELD}"><option value="">Not set</option>${['1st Semester', '2nd Semester', 'Summer'].map(x => `<option${x === d.semester ? ' selected' : ''}>${x}</option>`).join('')}</select></div>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div><label class="${LABEL}" for="ecDay">Schedule Day</label>
                        <select id="ecDay" class="${FIELD}">${days.map(x => `<option${x === d.day ? ' selected' : ''}>${x}</option>`).join('')}</select></div>
                    <div><label class="${LABEL}" for="ecTime">Time Period</label><input type="text" id="ecTime" required maxlength="60" class="${FIELD}" value="${escapeHtml(d.time)}" placeholder="9:00 AM - 12:00 PM"></div>
                </div>
                <div><label class="${LABEL}" for="ecRoom">Classroom <span class="font-normal normal-case text-gray-400">(optional)</span></label><input type="text" id="ecRoom" maxlength="60" class="${FIELD}" value="${escapeHtml(d.room)}"></div>
                <div><label class="${LABEL}" for="ecUnit">College / department <span class="font-normal normal-case text-gray-400">(for the accomplishment report)</span></label><select id="ecUnit" class="${FIELD}" data-unit=""><option value="">Loading...</option></select></div>
                <div class="rounded-md border border-purple-200 bg-purple-50 p-3">
                    <p class="text-xs font-bold text-purple-800 uppercase tracking-wider mb-2">Participation points</p>
                    <div class="grid grid-cols-2 gap-3">
                        <div><label class="${LABEL}" for="ecPartBase">Per class attended</label><input type="number" id="ecPartBase" inputmode="numeric" min="0" max="20" step="1" required class="${FIELD}" value="${escapeHtml(d.partBase || '2')}"></div>
                        <div><label class="${LABEL}" for="ecPartMax">Most in one day</label><input type="number" id="ecPartMax" inputmode="numeric" min="0" max="20" step="1" required class="${FIELD}" value="${escapeHtml(d.partMax || '4')}"></div>
                    </div>
                    <p class="text-[11px] text-purple-700 mt-2">Present or Late earns the first number. Points you add in class count up to the second number. Applies to every day of this class.</p>
                </div>
                ${classIdentityBlock({ course: 'ecTargetCourse', year: 'ecTargetYear', section: 'ecTargetSection' }, { course: d.targetCourse, year: d.targetYear, section: d.targetSection }, { field: FIELD, label: LABEL })}
                <button type="submit" id="ecSaveBtn" data-course-id="${escapeHtml(d.courseId)}" class="w-full bg-blue-600 text-white py-2.5 px-4 rounded-md hover:bg-blue-700 shadow-sm font-bold transition-colors">Save changes</button>
                <button type="button" id="ecDeleteBtn" data-course-id="${escapeHtml(d.courseId)}" class="w-full min-h-[44px] mt-2 border border-red-300 text-red-700 bg-white rounded-md font-bold"><i class="fa-solid fa-trash mr-1" aria-hidden="true"></i>Delete this class for good</button>
            </form>` });
    fillClassCourseOptions('ecTargetCourse', d.targetCourse || '');
    loadUnitSelect(d.courseId);
};

// College / department of the class (used to sort the accomplishment report); the choices are the ones saved in Admin Tools > Accomplishment Report.
const loadUnitSelect = async (courseId) => {
    const sel = document.getElementById('ecUnit');
    if (!sel) return;
    try {
        const [prof, cur] = await Promise.all([
            apiFetch(`/api/report-profile?lecturerId=${encodeURIComponent(AppState.user.User_ID)}&_t=${Date.now()}`),
            apiFetch(`/api/report-course-unit?courseId=${encodeURIComponent(courseId)}&_t=${Date.now()}`)
        ]);
        const units = prof.units || [];
        const label = (u) => [u.college, u.department].filter(Boolean).join(' - ');
        sel.innerHTML = `<option value="">${units.length ? 'Not set' : 'Add colleges in Admin Tools > Accomplishment Report first'}</option>` + units.map(u => `<option value="${escapeHtml(u.unitId)}"${u.unitId === cur.unitId ? ' selected' : ''}>${escapeHtml(label(u))}</option>`).join('');
        sel.dataset.unit = cur.unitId || '';
        sel.dataset.ready = '1';
    } catch (e) { sel.innerHTML = '<option value="">Could not load</option>'; }
};

const saveEditClass = async (form) => {
    const btn = document.getElementById('ecSaveBtn');
    const err = document.getElementById('ecError');
    const v = (id) => document.getElementById(id).value.trim();
    err.classList.add('hidden');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    const courseId = btn.dataset.courseId;
    try {
        await apiFetch('/api/update-course', {
            method: 'POST',
            body: JSON.stringify({
                courseId, lecturerId: AppState.user.User_ID,
                courseCode: v('ecCode'), courseTitle: v('ecTitle'), scheduleDay: document.getElementById('ecDay').value, timePeriod: v('ecTime'),
                room: v('ecRoom'), targetCourse: v('ecTargetCourse'), targetYear: v('ecTargetYear'), targetSection: v('ecTargetSection'),
                academicYear: v('ecAY'), semester: document.getElementById('ecSemester').value,
                partBase: v('ecPartBase'), partMax: v('ecPartMax')
            })
        });
        const unitSel = document.getElementById('ecUnit');
        if (unitSel && unitSel.dataset.ready && unitSel.value !== unitSel.dataset.unit) await apiFetch('/api/report-course-unit', { method: 'POST', body: JSON.stringify({ courseId, unitId: unitSel.value }) });
        try { localStorage.removeItem(classCacheKey(courseId)); } catch (e) { /* storage blocked */ }
        closeEditClass();
        UI.success('Class details saved');
        await CourseClass.loadClassScreen(courseId, true);
    } catch (e) {
        err.textContent = e.message || 'Could not save the class details';
        err.classList.remove('hidden');
        btn.disabled = false;
        btn.textContent = 'Save changes';
    }
};

// Delete a class (meant for test classes) with all its data. The lecturer's password confirms it.
const askDeleteClass = (courseId) => {
    const o = UI.overlay({
        id: 'deleteClassModal', label: 'Delete this class', z: 200,
        html: `<div class="p-4 max-w-md mx-auto"><h3 class="text-lg font-black text-red-700 mb-2">Delete this class for good?</h3>
            <p class="text-sm text-gray-700 mb-3">This removes the class and everything in it: students in the class, attendance, scores, uploads, groups, notes, exams given to it, the course plan, online class days and their screenshots. It cannot be undone. Your exams in the exam bank stay.</p>
            <label class="block text-xs font-bold text-gray-600 mb-3" for="dcPassword">Your password<input id="dcPassword" type="password" autocomplete="current-password" style="font-size:16px" class="min-h-[44px] mt-1 w-full px-3 border border-gray-300 rounded-lg text-base font-normal"></label>
            <div class="grid grid-cols-2 gap-2"><button type="button" data-overlay-close class="min-h-[48px] rounded-md border border-gray-300 bg-white font-bold text-gray-700">Cancel</button>
            <button type="button" id="dcConfirm" class="min-h-[48px] rounded-md bg-red-600 text-white font-bold">Delete class</button></div></div>`
    });
    const pw = document.getElementById('dcPassword');
    pw.focus();
    const go = async () => {
        const btn = document.getElementById('dcConfirm');
        if (!pw.value) { UI.fieldError(pw, 'Enter your password to confirm.'); return; }
        btn.disabled = true;
        try {
            const r = await apiPost('/api/delete-course', { courseId, password: pw.value });
            o.close(); closeEditClass();
            try { localStorage.removeItem(classCacheKey(courseId)); } catch (e) { /* storage blocked */ }
            document.dispatchEvent(new CustomEvent('course-deleted', { detail: { courseId } }));
            window.location.hash = 'dashboard';
            UI.success(r.driveNote ? `Class deleted. ${r.driveNote}` : 'Class deleted.', r.driveNote ? 8000 : undefined);
        } catch (err) { btn.disabled = false; UI.fieldError(pw, err.message || 'Could not delete the class.'); }
    };
    document.getElementById('dcConfirm').addEventListener('click', go);
    pw.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
};

document.addEventListener('click', (e) => {
    const del = e.target.closest('#ecDeleteBtn');
    if (del) { askDeleteClass(del.dataset.courseId); return; }
    const btn = e.target.closest('#editRoomBtn');
    if (btn) { openEditClass(btn); return; }
    if (e.target.closest('#closeEditClassBtn')) closeEditClass();
});
document.addEventListener('submit', (e) => {
    if (e.target.id === 'editClassForm') { e.preventDefault(); saveEditClass(e.target); }
});
