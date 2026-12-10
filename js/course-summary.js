// js/course-summary.js
import { apiFetch } from './globals.js';
import { getLoadableAvatarSrc } from './components-utils.js';
import { UI } from './ui-feedback.js';
import { parseLocalDate, getLocalDateString } from './date-utils.js';
import { escapeHtml as esc } from './html-utils.js';
import { csvCell, downloadCsv } from './download-utils.js';
import { dayPoints, termPoints, ruleOf } from './participation.js';

const STATUS_BADGE = {
    'Active': 'text-green-600 border-green-200 bg-green-50',
    'Inactive': 'text-gray-500 border-gray-200 bg-gray-50',
    'Suspended': 'text-orange-500 border-orange-200 bg-orange-50',
    'UD': 'text-red-500 border-red-200 bg-red-50',
    'Dropped': 'text-red-700 border-red-300 bg-red-100'
};

const SCORE_CATEGORIES = ['Written', 'Narrative', 'Individual', 'Performance', 'Report', 'MajorExam'];

export const CourseSummary = {
    course: null,
    sessions: [],
    rows: [],
    visibleRows: [],
    currentTerm: 'midterm',

    init: () => {
        document.addEventListener('click', CourseSummary.handleClicks);
        document.addEventListener('change', CourseSummary.handleChanges);
        document.addEventListener('input', CourseSummary.handleInput);
    },

    handleClicks: async (e) => {
        if (e.target.closest('#openClassSummaryBtn')) {
            document.getElementById('courseMenuModal')?.classList.add('hidden');
            document.getElementById('classSummaryModal').classList.remove('hidden');
            const courseId = window.location.hash.replace('#class-', '');
            await CourseSummary.load(courseId);
        }

        if (e.target.closest('#closeClassSummaryBtn') || e.target.id === 'closeClassSummaryBg') {
            document.getElementById('classSummaryModal').classList.add('hidden');
        }

        if (e.target.closest('#csExportCsvBtn')) {
            CourseSummary.exportCsv();
        }

        if (e.target.closest('#csGradeViewBtn')) {
            CourseSummary.viewGrade();
        }

        if (e.target.closest('#csExportGradeBtn')) {
            CourseSummary.exportGrade();
        }
    },

    handleChanges: (e) => {
        if (e.target.id === 'csTermSelect') {
            CourseSummary.currentTerm = e.target.value;
            CourseSummary.render();
        }
    },

    handleInput: (e) => {
        if (e.target.id === 'csSearchInput') {
            CourseSummary.render();
        }
    },

    sortStudents: (students) => {
        const eyeOrder = { 'Legally Blind': 0, 'Near Sighted': 1, 'No Eye Condition': 2, 'Far Sighted': 3 };
        return [...students].sort((a, b) => {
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
                } else if (seatAStr !== seatBStr) {
                    return seatAStr.localeCompare(seatBStr);
                }
            }
            const eyeA = eyeOrder[a.eye_condition] !== undefined ? eyeOrder[a.eye_condition] : 4;
            const eyeB = eyeOrder[b.eye_condition] !== undefined ? eyeOrder[b.eye_condition] : 4;
            if (eyeA !== eyeB) return eyeA - eyeB;
            return (a.Name || '').localeCompare(b.Name || '');
        });
    },

    load: async (courseId) => {
        const loading = document.getElementById('csLoading');
        const loadingText = document.getElementById('csLoadingText');
        const errorDiv = document.getElementById('csError');
        const content = document.getElementById('csContent');
        const exportBtn = document.getElementById('csExportCsvBtn');

        loading.classList.remove('hidden');
        errorDiv.classList.add('hidden');
        content.classList.add('hidden');
        exportBtn.disabled = true;
        document.getElementById('csExportGradeBtn').disabled = true;
        const gv = document.getElementById('csGradeViewBtn'); if (gv) gv.disabled = true;
        loadingText.textContent = 'Loading class list...';

        try {
            const ts = new Date().getTime();
            const details = await apiFetch(`/api/course-details?courseId=${courseId}&_t=${ts}`);
            CourseSummary.course = details.course;
            const students = CourseSummary.sortStudents(details.students || []);

            let results = new Array(students.length);
            let bulk = null;
            try {
                // One request for the whole class. An older Worker without it falls back to one request per student.
                bulk = await apiFetch(`/api/class-summary?courseId=${courseId}&_t=${ts}`);
            } catch (err) {
                bulk = null;
            }

            if (bulk && bulk.students) {
                results = students.map(s => {
                    const one = bulk.students[s.User_ID] || { records: [], assessments: [] };
                    return { sessions: bulk.sessions, course: bulk.course, records: one.records, assessments: one.assessments };
                });
            } else {
                let next = 0;
                let done = 0;

                const worker = async () => {
                    while (next < students.length) {
                        const i = next++;
                        try {
                            results[i] = await apiFetch(`/api/student-summary?courseId=${courseId}&studentId=${students[i].User_ID}&_t=${ts}`);
                        } catch (err) {
                            results[i] = { error: err.message, records: [] };
                        }
                        done++;
                        loadingText.textContent = `Loading performance data... ${done} / ${students.length}`;
                    }
                };
                await Promise.all(Array.from({ length: Math.min(6, students.length) }, worker));
            }

            const firstOk = results.find(r => r && !r.error);
            CourseSummary.sessions = firstOk ? (firstOk.sessions || []) : [];
            if (firstOk && firstOk.course) {
                CourseSummary.course = { ...CourseSummary.course, ...firstOk.course };
            }

            CourseSummary.rows = students.map((s, i) => ({
                student: s,
                records: results[i].records || [],
                assessments: results[i].assessments || [],
                failed: !!results[i].error
            }));

            document.getElementById('csCourseTitle').textContent = `${details.course.CourseCode} | ${details.course.CourseTitle}`;
            loading.classList.add('hidden');
            content.classList.remove('hidden');
            exportBtn.disabled = false;
            document.getElementById('csExportGradeBtn').disabled = false;
            const gvb = document.getElementById('csGradeViewBtn'); if (gvb) gvb.disabled = false;
            CourseSummary.render();
        } catch (err) {
            loading.classList.add('hidden');
            errorDiv.textContent = err.message || 'Failed to load class summary.';
            errorDiv.classList.remove('hidden');
        }
    },

    computeTerm: (records, termKey) => {
        const course = CourseSummary.course || {};
        const sessions = CourseSummary.sessions || [];
        const start = termKey === 'midterm' ? course.Midterm_Start : course.Final_Start;
        const end = termKey === 'midterm' ? course.Midterm_End : course.Final_End;

        const stats = { present: 0, late: 0, excused: 0, absent: 0, classDays: 0, pct: 0, points: 0, records: [] };
        if (!start || !end) return stats;

        const tStart = parseLocalDate(start);
        const tEnd = parseLocalDate(end);
        if (!tStart || !tEnd) return stats;

        const dayMap = { sunday: 0, monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6 };
        const targetDay = dayMap[(course.ScheduleDay || '').trim().toLowerCase()];

        let theoreticalDays = 0;
        if (targetDay !== undefined) {
            const cur = new Date(tStart.getFullYear(), tStart.getMonth(), tStart.getDate());
            const endDate = new Date(tEnd.getFullYear(), tEnd.getMonth(), tEnd.getDate());
            while (cur <= endDate) {
                if (cur.getDay() === targetDay) theoreticalDays++;
                cur.setDate(cur.getDate() + 1);
            }
        }

        let noClassCount = 0;
        sessions.forEach(s => {
            if (s.Is_No_Class === 1) {
                const sDate = parseLocalDate(s.Date);
                if (sDate && sDate >= tStart && sDate <= tEnd && sDate.getDay() === targetDay) noClassCount++;
            }
        });

        const termRecords = records.filter(r => {
            const rDate = parseLocalDate(r.Date);
            return rDate && rDate >= tStart && rDate <= tEnd;
        });

        termRecords.forEach(r => {
            if (r.Status === 'Present') stats.present++;
            else if (r.Status === 'Late') stats.late++;
            else if (r.Status === 'Excused') stats.excused++;
            else if (r.Status === 'Absent') stats.absent++;
        });

        stats.records = termRecords;
        stats.points = termPoints(termRecords, theoreticalDays - noClassCount, ruleOf(course));
        stats.classDays = Math.max(0, theoreticalDays - noClassCount - stats.excused);
        return stats;
    },

    computeStats: (records, term) => {
        let stats;
        if (term === 'all') {
            const m = CourseSummary.computeTerm(records, 'midterm');
            const f = CourseSummary.computeTerm(records, 'finalterm');
            stats = {
                present: m.present + f.present,
                late: m.late + f.late,
                excused: m.excused + f.excused,
                absent: m.absent + f.absent,
                classDays: m.classDays + f.classDays,
                points: m.points + f.points,
                records: [...m.records, ...f.records],
                pct: 0
            };
        } else {
            stats = CourseSummary.computeTerm(records, term);
        }
        const score = stats.present + (stats.late * 0.5);
        stats.pct = stats.classDays > 0 ? ((score / stats.classDays) * 100).toFixed(1) : '0.0';
        return stats;
    },

    computeScores: (assessments, term) => {
        const terms = term === 'midterm' ? ['MidTerm'] : (term === 'finalterm' ? ['FinalTerm'] : ['MidTerm', 'FinalTerm']);
        const out = { items: [] };
        SCORE_CATEGORIES.forEach(c => { out[c] = { score: 0, max: 0, count: 0 }; });
        (assessments || []).forEach(a => {
            if (!terms.includes(a.Term) || !SCORE_CATEGORIES.includes(a.Category)) return;
            if (a.Score === null || a.Score === undefined) return;
            out[a.Category].score += a.Score;
            out[a.Category].max += a.Max_Score;
            out[a.Category].count++;
            out.items.push(a);
        });
        return out;
    },

    scoreText: (c) => {
        if (!c.count) return '---';
        const n = (v) => Number(v.toFixed(2));
        return `${n(c.score)}/${n(c.max)}`;
    },

    termLabel: (term) => term === 'midterm' ? 'Mid Term' : (term === 'finalterm' ? 'Final Term' : 'Mid + Final Term'),

    render: () => {
        const tbody = document.getElementById('csTableBody');
        if (!tbody) return;

        const term = document.getElementById('csTermSelect').value;
        const search = (document.getElementById('csSearchInput').value || '').toLowerCase().trim();
        CourseSummary.currentTerm = term;

        const computed = CourseSummary.rows.map(r => ({ ...r, stats: CourseSummary.computeStats(r.records, term), scores: CourseSummary.computeScores(r.assessments, term) }));

        const filtered = computed.filter(r => {
            if (!search) return true;
            const s = r.student;
            return [s.Name, s.Student_Number, s.Email, s.Contact_Number, s.Group_Name, s.Assigned_Topic, s.account_status]
                .some(v => (v || '').toString().toLowerCase().includes(search));
        });

        CourseSummary.visibleRows = filtered;
        document.getElementById('csCount').textContent = `${filtered.length} of ${computed.length} students | ${CourseSummary.termLabel(term)}`;

        const course = CourseSummary.course || {};
        const hasDates = term === 'midterm' ? (course.Midterm_Start && course.Midterm_End)
            : term === 'finalterm' ? (course.Final_Start && course.Final_End)
            : (course.Midterm_Start && course.Midterm_End) || (course.Final_Start && course.Final_End);
        const warn = document.getElementById('csTermWarning');
        if (hasDates) warn.classList.add('hidden');
        else warn.classList.remove('hidden');

        if (filtered.length === 0) {
            tbody.innerHTML = '<tr><td colspan="17" class="px-3 py-8 text-center text-gray-500 italic">No students found.</td></tr>';
            return;
        }

        tbody.innerHTML = filtered.map((r, idx) => {
            const s = r.student;
            const st = r.stats;
            const avatarSrc = getLoadableAvatarSrc(s.Avatar);
            const avatar = avatarSrc
                ? `<img src="${esc(avatarSrc)}" class="w-10 h-10 rounded-full object-cover border border-gray-200 flex-shrink-0" alt="">`
                : '<i class="fa-solid fa-circle-user text-[40px] text-gray-300 flex-shrink-0"></i>';
            const sc = r.scores;
            const scoreBlock = sc.items.length === 0 ? '' : `
                                <div class="flex justify-between gap-3 pt-2 mt-2 border-t border-gray-300 font-bold text-gray-500 uppercase"><span>Assessment</span><span>Score</span></div>
                                ${sc.items.map(a => `<div class="flex justify-between gap-3 py-0.5 border-b border-gray-100 last:border-0"><span class="font-medium text-gray-700">${esc(a.Title)} <span class="text-gray-400">(${esc(a.Category)},${esc(a.Term === 'MidTerm' ? 'Mid' : 'Final')})</span></span><span class="font-mono font-bold text-blue-600">${esc(Number(a.Score.toFixed(2)))}/${esc(Number(a.Max_Score.toFixed(2)))}</span></div>`).join('')}`;
            const statusText = s.account_status || 'Inactive';
            const badge = `<span class="px-1.5 py-0.5 rounded text-[9px] font-bold uppercase border ${STATUS_BADGE[statusText] || STATUS_BADGE['Inactive']}">${esc(statusText)}</span>`;

            const logItems = st.records.length === 0
                ? '<div class="text-gray-400 italic">No records.</div>'
                : st.records.map(rec => `<div class="flex justify-between gap-3 py-0.5 border-b border-gray-100 last:border-0"><span class="font-medium text-gray-700">${esc(rec.Date)}</span><span class="text-gray-600">${esc(rec.Status || 'N/A')}</span><span class="font-mono font-bold text-blue-600">${esc(dayPoints(rec.Status, rec.Performance_Points, ruleOf(CourseSummary.course)))}</span></div>`).join('');

            return `
                <tr class="group hover:bg-gray-50 align-top">
                    <td class="px-1 py-2 w-8 min-w-[2rem] sm:w-12 sm:min-w-[3rem] text-center text-gray-400 font-bold sm:sticky sm:left-0 z-10 bg-white group-hover:bg-gray-50">${idx + 1}</td>
                    <td class="px-2 sm:px-3 py-2 min-w-[118px] max-w-[118px] sm:min-w-[220px] sm:max-w-none sticky left-0 sm:left-12 z-10 bg-white group-hover:bg-gray-50 pin-edge">
                        <div class="flex items-center gap-2">
                            <span class="hidden sm:block flex-shrink-0">${avatar}</span>
                            <div class="min-w-0">
                                <div class="font-bold text-gray-800 text-[11px] leading-tight sm:text-xs">${esc(s.Name)}</div>
                                <div class="text-[10px] text-gray-500">${esc(s.Student_Number || 'N/A')}${(() => { const prog = `${s.Program_Course || ''} ${s.Program_Year || ''} ${s.Program_Section ? '- ' + s.Program_Section : ''}`.trim(); return prog ? ' &bull; <span class="text-blue-700 font-medium" title="Program">' + esc(prog) + '</span>' : ''; })()}${r.failed ? ' <span class="text-red-500 font-bold">(failed to load records)</span>' : ''}</div>
                            </div>
                        </div>
                    </td>
                    <td class="px-3 py-2 text-center font-bold">${esc(s.Seat_Number || '')}</td>
                    <td class="px-3 py-2 break-all">${s.Email ? `<a href="mailto:${esc(s.Email)}" class="text-blue-600 hover:underline">${esc(s.Email)}</a>` : ''}</td>
                    <td class="px-3 py-2 whitespace-nowrap">${esc(s.Contact_Number || '')}</td>
                    <td class="px-3 py-2 text-center">${badge}</td>
                    <td class="px-3 py-2">${esc(s.Group_Name || '')}</td>
                    <td class="px-3 py-2">${esc(s.Assigned_Topic || '')}</td>
                    <td class="px-3 py-2 text-center">
                        <div class="font-black text-blue-700 text-sm">${st.pct}%</div>
                        <div class="text-[10px] text-gray-600">${st.present}P, ${st.late}L, ${st.excused}E, ${st.absent}A</div>
                        <div class="text-[9px] text-gray-400 uppercase font-bold">Days: ${st.classDays}</div>
                    </td>
                    <td class="px-3 py-2 text-center font-black text-blue-700 text-sm">${st.points}</td>
                    <td class="px-3 py-2 text-center font-mono font-bold text-gray-800">${CourseSummary.scoreText(sc.Written)}</td>
                    <td class="px-3 py-2 text-center font-mono font-bold text-gray-800">${CourseSummary.scoreText(sc.Narrative)}</td>
                    <td class="px-3 py-2 text-center font-mono font-bold text-gray-800">${CourseSummary.scoreText(sc.Individual)}</td>
                    <td class="px-3 py-2 text-center font-mono font-bold text-gray-800">${CourseSummary.scoreText(sc.Report)}</td>
                    <td class="px-3 py-2 text-center font-mono font-bold text-gray-800">${CourseSummary.scoreText(sc.Performance)}</td>
                    <td class="px-3 py-2 text-center font-mono font-bold text-gray-800">${CourseSummary.scoreText(sc.MajorExam)}</td>
                    <td class="px-3 py-2">
                        <details>
                            <summary class="cursor-pointer text-blue-600 font-bold text-[11px]">View (${st.records.length})</summary>
                            <div class="mt-1 max-h-40 overflow-y-auto text-[10px] bg-gray-50 border border-gray-200 rounded p-2 min-w-[200px]">
                                <div class="flex justify-between gap-3 pb-1 mb-1 border-b border-gray-300 font-bold text-gray-500 uppercase"><span>Date</span><span>Status</span><span>Pts</span></div>
                                ${logItems}${scoreBlock}
                            </div>
                        </details>
                    </td>
                </tr>
            `;
        }).join('');
    },

    // The class rows with attendance and participation per term, as the Class Grade file and screen need them.
    gradeRows: () => CourseSummary.rows.map(row => {
        const attendance = {};
        [['MidTerm', 'midterm'], ['FinalTerm', 'finalterm']].forEach(([term, key]) => {
            const s = CourseSummary.computeTerm(row.records || [], key);
            attendance[term] = { score: s.present + s.late * 0.5 + s.excused, max: s.classDays + s.excused, points: s.points };
        });
        return { ...row, attendance };
    }),

    // The Summary of the Class Grade file on screen: Midterm, Final term, Final grade and the PLV 1-5 conversion, sortable.
    viewGrade: async () => {
        if (!CourseSummary.rows.length) return;
        const { openClassGradeView } = await import('./class-grade-view.js');
        openClassGradeView(CourseSummary.course, CourseSummary.gradeRows());
    },

    // Downloads the CLASS GRADE workbook (midterm, final term and summary blocks) for every student in the class.
    exportGrade: async () => {
        const btn = document.getElementById('csExportGradeBtn');
        const label = document.getElementById('csExportGradeLabel');
        if (!btn || btn.disabled || !CourseSummary.rows.length) return;
        btn.disabled = true;
        label.textContent = 'Preparing...';
        try {
            const { exportClassGrade } = await import('./class-grade-export.js');   // loaded only when used
            // Attendance and participation per term: attendance = present + half of late + excused, out of the term's class days
            // (excused days count as attended so they never lower a student's rating).
            const rows = CourseSummary.gradeRows();
            const { warnings } = await exportClassGrade(CourseSummary.course, rows);
            UI.success('Class grade downloaded');
            warnings.forEach(w => UI.warning(w, 8000));
        } catch (err) {
            UI.error(err.message || 'Could not create the class grade file.');
        } finally {
            label.textContent = 'Class Grade (.xlsx)';
            btn.disabled = false;
        }
    },

    exportCsv: () => {
        const rows = CourseSummary.visibleRows;
        if (!rows || rows.length === 0) {
            UI.warning('No students to export.');
            return;
        }

        const course = CourseSummary.course || {};
        const term = CourseSummary.currentTerm;
        const termLabel = CourseSummary.termLabel(term);

        const header = [
            'Seat No.', 'Student No.', 'Name', 'Email', 'Contact Number', 'Account Status', 'Program Course/Year/Section', 'Group', 'Assigned Topic',
            'Term', 'Present', 'Late', 'Excused', 'Absent', 'Class Days', 'Attendance %', 'Participation Points',
            'Written Score', 'Written Max', 'Narrative Score', 'Narrative Max', 'Individual Score', 'Individual Max',
            'Report Score', 'Report Max', 'Task Score', 'Task Max', 'Major Exam Score', 'Major Exam Max',
            'Attendance & Participation Log', 'Assessment Scores'
        ];

        const lines = [header.map(csvCell).join(',')];

        rows.forEach(r => {
            const s = r.student;
            const st = r.stats;
                        const prog = `${s.Program_Course || ''} ${s.Program_Year || ''} ${s.Program_Section ? '- ' + s.Program_Section : ''}`.trim();
            const log = st.records.map(rec => `${rec.Date}: ${rec.Status || 'N/A'} (${dayPoints(rec.Status, rec.Performance_Points, ruleOf(CourseSummary.course))} pts)`).join('; ');
            const sc = r.scores;
            const blank = (c) => c.count ? [Number(c.score.toFixed(2)), Number(c.max.toFixed(2))] : ['', ''];
            const scoreLog = sc.items.map(a => `${a.Title} [${a.Category}, ${a.Term === 'MidTerm' ? 'Mid' : 'Final'}]: ${Number(a.Score.toFixed(2))}/${Number(a.Max_Score.toFixed(2))}`).join('; ');
            lines.push([
                s.Seat_Number || '', s.Student_Number || '', s.Name || '', s.Email || '', s.Contact_Number || '', s.account_status || 'Inactive', prog,
                s.Group_Name || '', s.Assigned_Topic || '', termLabel,
                st.present, st.late, st.excused, st.absent, st.classDays, st.pct, st.points,
                ...blank(sc.Written), ...blank(sc.Narrative), ...blank(sc.Individual),
                ...blank(sc.Report), ...blank(sc.Performance), ...blank(sc.MajorExam),
                log, scoreLog
            ].map(csvCell).join(','));
        });

        const safeCode = (course.CourseCode || 'class').replace(/[^a-zA-Z0-9_-]/g, '_');
        const safeTerm = term === 'all' ? 'all-terms' : term;
        downloadCsv(`${safeCode}_summary_${safeTerm}_${getLocalDateString()}.csv`, lines.join('\r\n'));
    }
};
