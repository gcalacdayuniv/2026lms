// js/course-exam-print.js
// Exam export (CSV), the Print dialog, printing an exam and its answer sheet.
// A slice of the CourseExam object (js/course-exam.js merges it in); methods call CourseExam.x at run time.
import { apiFetch } from './globals.js';
import { UI } from './ui-feedback.js';
import { ExamBuilder } from './exam-builder.js';
import { bindPaperSelect, savePaper } from './print-prefs.js';
import { fromExamData, toCsv } from './exam-builder-model.js';
import { buildExamPrintHtml } from './exam-print.js';
import { showPrintPreview } from './print-preview.js';
import { scannableItems, buildSets, buildSetsHtml, MAX_SETS } from './exam-sets.js';
import { buildScanSets } from './scan-items.js';
import { buildScanPaperHtml } from './scan-paper.js';
import { getSetCount, printExamAnswerSheet } from './sheet-print.js';
import { MAX_CHOICES } from './omr-sheet.js';

import { CourseExam } from './course-exam.js';

export const ExamPrintMethods = {
    exportExamCsv: (examId) => {
        const ex = CourseExam.exams.find(e => e.Exam_ID === examId);
        if (!ex) return;
        let rows = [];
        try { rows = JSON.parse(ex.ExamData || '[]'); } catch (e) { rows = []; }
        const name = (ex.Title || 'exam').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'exam';
        ExamBuilder.download(`${name}.csv`, toCsv(fromExamData(rows)));
    },

    // Prints the exam as a paper test (all question types) or, with withKey, its answer key.
    openPrintDialog: (examId) => {
        CourseExam.printingId = examId;
        let m = document.getElementById('printExamModal');
        if (!m) {
            m = document.createElement('div');
            m.id = 'printExamModal';
            m.className = 'fixed inset-0 z-[80] flex items-center justify-center p-4';
            m.setAttribute('role', 'dialog');
            m.setAttribute('aria-modal', 'true');
            m.setAttribute('aria-label', 'Print exam');
            m.innerHTML = `<div id="closePrintExamBg" class="absolute inset-0 bg-gray-900 bg-opacity-50"></div>
                <div class="relative bg-white rounded-lg shadow-xl w-full max-w-sm p-4">
                    <div class="flex items-center justify-between mb-3"><h4 class="font-bold text-gray-800">Print exam</h4>
                        <button type="button" id="closePrintExamBtn" aria-label="Close" class="text-gray-400 hover:text-gray-800"><i class="fa-solid fa-xmark text-xl" aria-hidden="true"></i></button></div>
                    <label for="printExamPaper" class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Paper size (questions, keys, answer sheet)</label>
                    <select id="printExamPaper" class="w-full px-2 py-2 border border-gray-300 rounded-md text-sm bg-white mb-3"><option value="a4">A4</option><option value="letter">Letter</option><option value="legal">Legal</option></select>
                    <label for="printExamSet" class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Set to print</label>
                    <select id="printExamSet" class="w-full px-2 py-2 border border-gray-300 rounded-md text-sm bg-white mb-3">
                        <option value="-1">No set (one paper)</option>${[...'ABCDEF'].map((l, k) => `<option value="${k}">Set ${l}</option>`).join('')}
                    </select>
                    <div class="grid grid-cols-2 gap-2">
                        <button type="button" id="printExamPapersBtn" class="bg-indigo-600 hover:bg-indigo-700 text-white px-3 py-2 rounded-md text-sm font-bold"><i class="fa-solid fa-print mr-1" aria-hidden="true"></i>Questions</button>
                        <button type="button" id="printExamKeysBtn" class="bg-white border border-gray-300 hover:bg-gray-50 text-gray-700 px-3 py-2 rounded-md text-sm font-bold"><i class="fa-solid fa-key mr-1" aria-hidden="true"></i>Answer keys</button>
                    </div>
                    <div id="printExamSheetWrap" class="hidden mt-3 pt-3 border-t border-gray-100">
                        <label for="printExamCopies" class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Answer sheets per paper</label>
                        <select id="printExamCopies" class="w-full px-2 py-2 border border-gray-300 rounded-md text-sm bg-white mb-2"><option value="1">1 (full page)</option><option value="2">2 (landscape, cut in half)</option></select>
                        <div class="flex items-end gap-2">
                            <button type="button" id="printExamSheetBtn" class="flex-1 bg-gray-800 hover:bg-gray-900 text-white px-3 py-2 rounded-md text-sm font-bold"><i class="fa-solid fa-table-cells mr-1" aria-hidden="true"></i>Answer sheet (bubbles)</button>
                        </div>
                        <p class="text-[11px] text-gray-500 mt-2">Students shade this sheet; scan it from Scan Answer Sheets. <span id="printExamSheetNote"></span></p>
                    </div>
                </div>`;
            document.body.appendChild(m);
        }
        const ex = CourseExam.exams.find(e => e.Exam_ID === examId);
        const probe = ex ? buildScanSets(ex.ExamData, { seed: ex.Exam_ID, count: 1 }) : { scannable: 0, manual: 0 };
        const items = new Array(probe.scannable).fill(0);
        let total = 0;
        try { total = JSON.parse((ex && ex.ExamData) || '[]').length; } catch (err) { total = 0; }
        CourseExam.printScannable = items.length > 0;
        const setCount = getSetCount(examId, 4);
        document.getElementById('printExamSet').value = setCount > 1 ? '0' : '-1';
        const note = document.getElementById('printExamSheetNote');
        if (note) note.textContent = setCount > 1 ? `The sheet has SET circles A-${'ABCDEF'[setCount - 1]} (change this in Scanner setup).` : 'The sheet has no SET circles (set the number of sets in Scanner setup).';
        document.getElementById('printExamSheetWrap').classList.toggle('hidden', !items.length);
        bindPaperSelect(document.getElementById('printExamPaper'));
        m.classList.remove('hidden');
    },

    closePrintDialog: () => {
        const m = document.getElementById('printExamModal');
        if (m) m.classList.add('hidden');
    },

    printExam: async (examId, withKey) => {
        const ex = CourseExam.exams.find(e => e.Exam_ID === examId);
        if (!ex) return;
        let rows = [];
        try { rows = JSON.parse(ex.ExamData || '[]'); } catch (e) { rows = []; }
        const questions = fromExamData(rows);
        if (!questions.length) { UI.warning('This exam has no questions to print.'); return; }
        // One picker: "No set" prints the exam as written without a SET label; a letter prints that set (labelled). Every set is built
        // from the exam ID + its letter only, so set A-D are the same whatever number of sets the Scanner setup has.
        const pick = Number((document.getElementById('printExamSet') || {}).value);
        const count = pick >= 0 ? MAX_SETS : 1;
        const set = pick >= 0 ? Math.min(MAX_SETS - 1, pick) : 0;
        const paperSize = (document.getElementById('printExamPaper') || {}).value || 'a4';
        savePaper(paperSize);
        const title = String(ex.Title || '');
        // First title line = the course line saved with the exam; exams without one use the name of the class open now.
        const courseId = window.location.hash.startsWith('#class-') ? window.location.hash.replace('#class-', '') : '';
        if (!String(ex.Course || '').trim() && courseId && CourseExam.courseTitleFor !== courseId) {
            try {
                const d = await apiFetch(`/api/course-details?courseId=${encodeURIComponent(courseId)}&_t=${Date.now()}`);
                CourseExam.courseTitle = (d.course && d.course.CourseTitle) || '';
                CourseExam.courseTitleFor = courseId;
            } catch (err) { CourseExam.courseTitle = ''; }
        }
        const course = String(ex.Course || '').trim() || (courseId && CourseExam.courseTitleFor === courseId ? CourseExam.courseTitle : '');
        if (CourseExam.printScannable) {
            const built = buildScanSets(ex.ExamData, { seed: ex.Exam_ID, count });
            const label = `${title}${count > 1 ? ' - Set ' + 'ABCDEF'[set] : ''}${withKey ? ' (key)' : ''}`;
            if (built.sets[0] && built.sets[0].items.some(i => i.t !== 'mc')) {
                showPrintPreview(buildScanPaperHtml({ title, course, built, set: Math.min(built.sets.length - 1, set), mode: withKey ? 'keys' : 'papers', paperSize }), label);
                return;
            }
            const sets = buildSets(scannableItems(ex.ExamData, MAX_CHOICES), { seed: ex.Exam_ID, count });
            showPrintPreview(buildSetsHtml({ title, course, sets, set: Math.min(sets.length - 1, set), mode: withKey ? 'keys' : 'papers', paperSize }), `${title}${count > 1 ? ' - Set ' + 'ABCDEF'[set] : ''}${withKey ? ' (key)' : ''}`);
            return;
        }
        showPrintPreview(buildExamPrintHtml({ title, course, questions, withKey, set, sets: count, seed: ex.Exam_ID, paperSize }), `${title}${count > 1 ? ' - Set ' + 'ABCDEF'[set] : ''}${withKey ? ' (key)' : ''}`);
    },

    // Title of the class that is open (used when an exam has no course line of its own).
    classCourseTitle: async () => {
        const courseId = window.location.hash.startsWith('#class-') ? window.location.hash.replace('#class-', '') : '';
        if (!courseId) return '';
        if (CourseExam.courseTitleFor !== courseId) {
            try {
                const d = await apiFetch(`/api/course-details?courseId=${encodeURIComponent(courseId)}&_t=${Date.now()}`);
                CourseExam.courseTitle = (d.course && d.course.CourseTitle) || '';
                CourseExam.courseTitleFor = courseId;
            } catch (err) { return ''; }
        }
        return CourseExam.courseTitle || '';
    },

    printSheet: async (examId) => {
        const ex = CourseExam.exams.find(e => e.Exam_ID === examId);
        if (!ex) return;
        const count = getSetCount(examId, 4);   // the sheet's SET circles follow the Scanner setup
        const paper = (document.getElementById('printExamPaper') || {}).value || 'a4';
        const copies = Number((document.getElementById('printExamCopies') || {}).value) === 2 ? 2 : 1;
        const err = await printExamAnswerSheet(ex, { sets: count, paper, copies, course: String(ex.Course || '').trim() || await CourseExam.classCourseTitle() });
        if (err) UI.warning(err);
    }
};
