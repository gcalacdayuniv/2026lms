// js/course-exam.js
import { apiFetch, AppState, apiPost } from './globals.js';
import { CourseClass } from './course-class.js';
import { UI } from './ui-feedback.js';
import { ExamBuilder } from './exam-builder.js';
import { ExamShare } from './exam-share.js';
import { toInputValue, formatSchedule } from './schedule-time.js';
import { fromExamData, pointsOf } from './exam-builder-model.js';
import { ExamReview } from './exam-review.js';
import { escapeHtml as esc } from './html-utils.js';
import { ExamSecure } from './exam-secure.js';
import { ExamPhotoReview } from './exam-photo-review.js';
import { emptyState } from './empty-state.js';
import { ExamResultsMethods } from './course-exam-results.js';
import { ExamPrintMethods } from './course-exam-print.js';
import { ExamPresentMethods } from './course-exam-present.js';
import { ExamAccessibleMethods } from './course-exam-accessible.js';

window.addEventListener('app:session-ended', () => {
    if (CourseExam.accExam) { ExamSecure.end(); CourseExam.stopDraftSync(); CourseExam.stopTimer(); document.getElementById('accessibleExamOverlay')?.classList.add('hidden'); CourseExam.accExam = null; CourseExam.accSubmitting = false; }
});

export const CourseExam = {
    exams: [],
    classExams: [],
    classAssignments: [],
    activeConfigExamId: null,
    activeBonusExamId: null,
    activeBonusData: [],

    // Lecturer Presentation State
    quizData: [],
    current: 0,
    revealed: false,
    zoom: 1,

    // Student Dashboard & Accessible Exam State
    studentAssignedExams: [],
    accExam: null,
    accStudent: null,
    accAnswers: [],
    accIndex: 0,
    accSubmitting: false,
    accOnComplete: null,
    lastEnterSpaceTime: 0,

    init: () => {
        document.addEventListener('click', CourseExam.handleClicks);
        document.addEventListener('change', CourseExam.handleChanges);
        document.addEventListener('input', CourseExam.handleInput);
        document.addEventListener('keydown', CourseExam.handleKeydown);
        document.addEventListener('focusin', CourseExam.handleFocus);
    },

    // Read-aloud and the audio-driven keyboard flow are for Legally Blind students only.
    isVoiceUser: () => AppState.user?.eye_condition === 'Legally Blind',

    // Fields of the student exam that take typing or a drop-down choice: the answer box, essay box, enumeration boxes and the order / match selects.
    isTextField: (el) => Boolean(el && (el.id === 'accExamTextAnswerInput' || el.id === 'accExamEssayInput' || (el.classList && (el.classList.contains('acc-exam-enum-input') || el.classList.contains('acc-exam-sel'))))),

    // An answer is '' (none), a text, or for an enumeration an array of the items typed so far.
    isAnswered: (a) => (Array.isArray(a) ? a.some(x => String(x).trim() !== '') : a !== '' && a != null),
    answerText: (a) => (Array.isArray(a) ? a.map(x => String(x).trim()).filter(Boolean).join(', ') : String(a ?? '')),

    speak: (text) => {
        if (!CourseExam.isVoiceUser()) return;
        if (!('speechSynthesis' in window)) return;
        try {
            window.speechSynthesis.cancel();
            const utterance = new SpeechSynthesisUtterance(text);
            utterance.rate = 0.98;
            utterance.pitch = 1;
            window.speechSynthesis.speak(utterance);
        } catch (e) {
            console.error('Speech synthesis error:', e);
        }
    },

    handleFocus: (e) => {
        if (!CourseExam.isVoiceUser()) return;
        const accOverlay = document.getElementById('accessibleExamOverlay');
        if (accOverlay && !accOverlay.classList.contains('hidden') && CourseExam.accExam) {
            if (e.target.id === 'accExamQuestionText') {
                CourseExam.speak("Question: " + e.target.textContent);
            } else if (e.target.classList.contains('acc-exam-choice-btn')) {
                const idx = parseInt(e.target.dataset.choiceIndex, 10);
                const letter = String.fromCharCode(65 + idx);
                const q = CourseExam.accExam.questions[CourseExam.accIndex];
                if (q && q.choices && q.choices[idx]) {
                    CourseExam.speak(`You have selected Choice ${idx + 1}, ${letter}. ${q.choices[idx]}. Press Space or Enter to lock that answer.`);
                }
            } else if (e.target.id === 'accExamPrevBtn') {
                CourseExam.speak("Previous button. Double press the space or enter key to go to the previous question, or press the left arrow key.");
            } else if (e.target.id === 'accExamNextBtn') {
                CourseExam.speak("Next button. Double press the space or enter key to go to the next question, or press the right arrow key.");
            } else if (e.target.id === 'accExamSubmitBtn') {
                CourseExam.speak("Submit button. Double press the space or enter key to submit your answer.");
            } else if (e.target.id === 'accExamExitBtn') {
                CourseExam.speak("Exit Exam Button");
            } else if (e.target.id === 'accExamRepeatAudioBtn') {
                CourseExam.speak("Read Question Again Button");
            } else if (e.target.id === 'accExamTextAnswerInput') {
                CourseExam.speak("Text Answer Input. Type your answer here, then press Enter.");
            } else if (e.target.id === 'accExamEssayInput') {
                CourseExam.speak("Essay answer box. Type your answer. Press Tab when you are done.");
            } else if (e.target.classList.contains('acc-exam-sel')) {
                CourseExam.speak(`${e.target.getAttribute('aria-label') || 'Choice list'}. Use the up and down arrow keys to choose.`);
            } else if (e.target.classList.contains('acc-exam-enum-input')) {
                const total = CourseExam.accExam.questions[CourseExam.accIndex]?.itemCount || 0;
                CourseExam.speak(`Item ${parseInt(e.target.dataset.i, 10) + 1} of ${total}. Type it, then press Enter for the next item.`);
            }
        }
    },

    // The sample file has one example of every question type, in the same columns as the builder's spreadsheet view.
    downloadCsvTemplate: () => ExamBuilder.downloadTemplate(),

    announceDashboardExams: () => {
        if (!CourseExam.isVoiceUser()) return;
        const exams = CourseExam.studentAssignedExams || [];
        const userName = AppState.user?.Name || 'Student';
        if (exams.length === 0) {
            CourseExam.speak(`Hello ${userName}. You currently have no active exams assigned to you.`);
            return;
        }

        const pending = exams.filter(e => e.status !== 'Completed');
        let msg = `Hello ${userName}. You have ${exams.length} assigned exam${exams.length > 1 ? 's' : ''} on your dashboard. `;
        if (pending.length > 0) {
            pending.forEach((ex, i) => {
                msg += `Exam ${i + 1}: ${ex.examTitle} for ${ex.courseCode}, with ${ex.regularCount} regular questions${ex.bonusCount > 0 ? ` and ${ex.bonusCount} bonus questions` : ''}. Press the Enter Exam button for ${ex.examTitle} to begin. `;
            });
        } else {
            msg += `All of your assigned exams have already been submitted.`;
        }
        CourseExam.speak(msg);
    },

    handleClicks: async (e) => {
        if (e.target.closest('#readDashboardExamsBtn')) {
            CourseExam.announceDashboardExams();
        }

        if (e.target.closest('.exam-more-btn')) {
            CourseExam.openActionSheet(e.target.closest('.exam-more-btn'));
            return;
        }

        if (e.target.closest('.review-exam-btn')) {
            ExamReview.open(e.target.closest('.review-exam-btn').dataset.assignmentId, AppState.user.User_ID);
            return;
        }
        if (e.target.closest('#closeExamReviewBtn') || e.target.id === 'closeExamReviewBg') ExamReview.close();

        const contBtn = e.target.closest('.er-continue-btn');
        if (contBtn) {
            await CourseExam.continueStudentExam(CourseExam.resultsData.classExamId, contBtn.dataset.studentId, contBtn.dataset.name);
            return;
        }

        if (e.target.closest('#erPhotosBtn')) {
            await ExamPhotoReview.open({ classExamId: CourseExam.resultsData.classExamId });
            return;
        }

        const photosBtn = e.target.closest('.er-photos-btn');
        if (photosBtn) {
            await ExamPhotoReview.open({ classExamId: CourseExam.resultsData.classExamId, focusStudentId: photosBtn.dataset.studentId, name: photosBtn.dataset.name });
            return;
        }

        if (e.target.closest('.er-adjust-btn')) {
            await CourseExam.adjustQuestion(e.target.closest('.er-adjust-btn'));
            return;
        }

        if (e.target.closest('.start-accessible-exam-btn')) {
            const btn = e.target.closest('.start-accessible-exam-btn');
            const assignmentId = btn.dataset.assignmentId;
            const examObj = (CourseExam.studentAssignedExams || []).find(ex => ex.assignmentId === assignmentId);
            if (examObj && AppState.user) {
                CourseExam.startAccessibleExam(examObj, AppState.user, () => {
                    window.dispatchEvent(new Event('hashchange'));
                });
            }
        }

        if (e.target.closest('#openExamManagerBtn')) {
            document.getElementById('courseMenuModal')?.classList.add('hidden');
            document.getElementById('examManagerModal').classList.remove('hidden');
            CourseExam.showMainManagerView();
            await CourseExam.loadExams();
        }

        if (e.target.closest('#closeExamManagerBtn') || e.target.id === 'closeExamManagerBg') {
            document.getElementById('examManagerModal').classList.add('hidden');
        }

        if (e.target.closest('#openExamBuilderBtn')) {
            await ExamBuilder.open({ classLink: CourseExam.classLinkFor(null), onSaved: CourseExam.afterBuilderSave });
        }

        if (e.target.closest('.edit-exam-builder-btn')) {
            const btn = e.target.closest('.edit-exam-builder-btn');
            await ExamBuilder.open({ examId: btn.dataset.examId, title: btn.dataset.title, course: btn.dataset.course || '', classLink: CourseExam.classLinkFor(btn.dataset.examId), onSaved: CourseExam.afterBuilderSave });
        }

        if (e.target.closest('.export-exam-csv-btn')) {
            CourseExam.exportExamCsv(e.target.closest('.export-exam-csv-btn').dataset.examId);
        }

        if (e.target.closest('.print-exam-btn')) {
            CourseExam.openPrintDialog(e.target.closest('.print-exam-btn').dataset.examId);
        }
        if (e.target.closest('#closePrintExamBtn') || e.target.id === 'closePrintExamBg') CourseExam.closePrintDialog();
        if (e.target.closest('#printExamPapersBtn')) CourseExam.printExam(CourseExam.printingId, false);
        if (e.target.closest('#printExamKeysBtn')) CourseExam.printExam(CourseExam.printingId, true);
        if (e.target.closest('#printExamSheetBtn')) await CourseExam.printSheet(CourseExam.printingId);

        if (e.target.closest('#toggleArchivedBtn')) {
            CourseExam.showArchived = !CourseExam.showArchived;
            CourseExam.renderExamList();
            return;
        }
        if (e.target.closest('.archive-exam-btn')) {
            const b = e.target.closest('.archive-exam-btn');
            await CourseExam.archiveExam(b.dataset.examId, b.dataset.archive === '1');
            return;
        }
        if (e.target.closest('.delete-exam-btn')) {
            await CourseExam.deleteExam(e.target.closest('.delete-exam-btn').dataset.examId);
            return;
        }

        if (e.target.closest('.share-exam-btn')) {
            const b = e.target.closest('.share-exam-btn');
            await ExamShare.open(b.dataset.examId, b.dataset.title, () => CourseExam.loadExams());
            return;
        }

        if (e.target.closest('.duplicate-exam-btn')) {
            await CourseExam.duplicateExam(e.target.closest('.duplicate-exam-btn').dataset.examId);
        }

        if (e.target.closest('.present-exam-btn')) {
            const btn = e.target.closest('.present-exam-btn');
            await CourseExam.startPresentation(btn.dataset.examId, btn.dataset.title);
        }

        if (e.target.closest('.exam-results-btn')) {
            const btn = e.target.closest('.exam-results-btn');
            await CourseExam.openResultsView(btn.dataset.classExamId, btn.dataset.title);
            return;
        }
        if (e.target.closest('.er-sort-btn')) {
            CourseExam.resultsSort = e.target.closest('.er-sort-btn').dataset.sort;
            CourseExam.renderResults();
            return;
        }
        if (e.target.closest('#erExportBtn')) {
            CourseExam.exportResultsCsv();
            return;
        }
        if (e.target.closest('#erReviewFilterBtn')) {
            CourseExam.resultsOnlyReview = !CourseExam.resultsOnlyReview;
            CourseExam.renderResults();
            return;
        }
        if (e.target.closest('#erContinueAllBtn')) {
            await CourseExam.continueAll();
            return;
        }

        if (e.target.closest('.grade-essays-btn')) {
            const btn = e.target.closest('.grade-essays-btn');
            await CourseExam.openEssayView(btn.dataset.classExamId, btn.dataset.title);
            return;
        }
        if (e.target.closest('.eev-save-btn')) {
            await CourseExam.saveEssayMarks(e.target.closest('.eev-save-btn'));
            return;
        }

        if (e.target.closest('.assign-class-exam-btn')) {
            const btn = e.target.closest('.assign-class-exam-btn');
            await CourseExam.openClassAssignView(btn.dataset.examId, btn.dataset.title);
        }

        if (e.target.closest('.manage-bonus-exam-btn')) {
            const btn = e.target.closest('.manage-bonus-exam-btn');
            await CourseExam.openBonusView(btn.dataset.examId, btn.dataset.title);
        }

        if (e.target.closest('#backFromExamAssignBtn') || e.target.closest('#backFromExamBonusBtn') || e.target.closest('#backFromExamEssayBtn') || e.target.closest('#backFromExamResultsBtn')) {
            CourseExam.showMainManagerView();
            await CourseExam.loadExams();
        }

        if (e.target.closest('#ecaSelectBlindBtn')) {
            document.querySelectorAll('.eca-student-checkbox').forEach(cb => {
                cb.checked = cb.dataset.eye === 'Legally Blind';
            });
        }

        if (e.target.closest('#ecaSelectAllBtn')) {
            document.querySelectorAll('.eca-student-checkbox').forEach(cb => {
                cb.checked = true;
            });
        }

        if (e.target.closest('#ecaUnselectAllBtn')) {
            document.querySelectorAll('.eca-student-checkbox').forEach(cb => {
                cb.checked = false;
            });
        }

        if (e.target.closest('#saveExamClassAssignBtn')) {
            await CourseExam.saveClassExamAssignment();
        }

        const listCont = e.target.closest('.list-continue-btn');
        if (listCont) {
            await CourseExam.continueStudentExam(listCont.dataset.classExamId, listCont.dataset.studentId, listCont.dataset.name, true);
            return;
        }

        if (e.target.closest('.reset-student-exam-btn')) {
            const btn = e.target.closest('.reset-student-exam-btn');
            await CourseExam.resetStudentAttempt(btn.dataset.classExamId, btn.dataset.studentId, btn.dataset.name);
        }

        if (e.target.closest('#addBonusQuestionBtn')) {
            await CourseExam.addBonusQuestion();
        }

        if (e.target.closest('.delete-exam-question-btn')) {
            const btn = e.target.closest('.delete-exam-question-btn');
            const idx = parseInt(btn.dataset.index, 10);
            await CourseExam.deleteExamQuestion(idx);
        }

        if (e.target.closest('#closeExamPresentationBtn')) {
            CourseExam.closePresentation();
        }

        if (e.target.closest('#examPrevBtn')) CourseExam.navigate(-1);
        if (e.target.closest('#examNextBtn')) CourseExam.navigate(1);
        if (e.target.closest('#examRevealBtn')) CourseExam.toggleAnswer();
        if (e.target.closest('#examRestartBtn')) CourseExam.restart();

        if (e.target.closest('.acc-exam-choice-btn')) {
            const btn = e.target.closest('.acc-exam-choice-btn');

            // Single tap mouse/touch logic for locking the answer explicitly
            const choiceIndex = parseInt(btn.dataset.choiceIndex, 10);
            CourseExam.selectAccessibleChoice(choiceIndex);
        }

        if (e.target.closest('#accExamPrevBtn')) CourseExam.navigateAccessible(-1);
        if (e.target.closest('#accExamNextBtn')) CourseExam.navigateAccessible(1);
        if (e.target.closest('#accExamRepeatAudioBtn')) CourseExam.readCurrentAccessibleQuestion();
        if (e.target.closest('#accExamSubmitBtn')) await CourseExam.submitAccessibleExam();
        if (e.target.closest('#accExamExitBtn')) CourseExam.closeAccessibleExam();
    },

    // Stores the answer of the current question and keeps the draft on this device.
    saveAccAnswer: (value) => {
        if (!CourseExam.accExam) return;
        CourseExam.accAnswers[CourseExam.accIndex] = value;
        try { localStorage.setItem('acc_exam_draft_' + CourseExam.accExam.assignmentId, JSON.stringify(CourseExam.accAnswers)); } catch (err) { /* storage blocked */ }
        CourseExam.updateAccessibleAnsweredBadge();
    },

    // Essays are long: keep the draft while the student types.
    handleInput: (e) => {
        if (e.target.id === 'accExamEssayInput' && CourseExam.accExam) CourseExam.saveAccAnswer(e.target.value);
    },

    handleChanges: async (e) => {
        if (e.target.classList && e.target.classList.contains('list-secure-sel')) {
            const sel = e.target;
            try {
                await apiPost('/api/exam-secure-setting', { classExamId: sel.dataset.classExamId, studentId: sel.dataset.studentId, examSecure: sel.value });
                const rec = (CourseExam.classAssignments || []).find(a => a.Class_Exam_ID === sel.dataset.classExamId && a.Student_ID === sel.dataset.studentId);
                if (rec) rec.Exam_Secure = sel.value || null;
                UI.success('Secure exam setting saved.');
            } catch (err) { UI.error('Could not save: ' + err.message); }
            return;
        }
        if (e.target.id === 'erReleaseToggle' && CourseExam.resultsData) {
            const on = e.target.checked;
            try {
                const res = await apiPost('/api/exam-release', { classExamId: CourseExam.resultsData.classExamId, release: on });
                if (!res.success) throw new Error(res.error || 'Could not change this.');
                CourseExam.resultsData.release = on;
                UI.success(on ? 'Students can now review their answers.' : 'Answers are hidden from students.');
            } catch (err) {
                e.target.checked = !on;
                UI.error(err.message || 'Could not change this.');
            }
            return;
        }

        if (e.target.classList.contains('toggle-question-bonus-cb')) {
            const idx = parseInt(e.target.dataset.index, 10);
            await CourseExam.toggleQuestionBonus(idx, e.target.checked);
        }

        if (e.target.classList.contains('acc-exam-enum-input') && CourseExam.accExam) {
            const q = CourseExam.accExam.questions[CourseExam.accIndex];
            const list = Array.isArray(CourseExam.accAnswers[CourseExam.accIndex])
                ? CourseExam.accAnswers[CourseExam.accIndex].slice()
                : new Array(q.itemCount).fill('');
            list[parseInt(e.target.dataset.i, 10)] = e.target.value.trim();
            CourseExam.accAnswers[CourseExam.accIndex] = list.some(Boolean) ? list : '';
            localStorage.setItem('acc_exam_draft_' + CourseExam.accExam.assignmentId, JSON.stringify(CourseExam.accAnswers));
            CourseExam.updateAccessibleAnsweredBadge();
            if (e.target.value.trim() && CourseExam.isVoiceUser()) {
                const msg = `Item ${parseInt(e.target.dataset.i, 10) + 1}: ${e.target.value.trim()}.`;
                document.getElementById('accExamLiveFeedback').textContent = msg;
                CourseExam.speak(msg);
            }
        }

        if (e.target.id === 'eevOnlyUnmarked') {
            CourseExam.renderEssayList();
            return;
        }

        if (e.target.classList.contains('acc-exam-sel') && CourseExam.accExam) {
            const q = CourseExam.accExam.questions[CourseExam.accIndex];
            const size = q.type === 'match' ? (q.lefts || []).length : q.itemCount;
            const prev = Array.isArray(CourseExam.accAnswers[CourseExam.accIndex]) ? CourseExam.accAnswers[CourseExam.accIndex].slice() : new Array(size).fill('');
            const at = parseInt(e.target.dataset.i, 10);
            prev[at] = e.target.value;
            CourseExam.saveAccAnswer(prev.some(Boolean) ? prev : '');
            if (e.target.value && CourseExam.isVoiceUser()) {
                const msg = q.type === 'match' ? `${q.lefts[at]} matched with ${e.target.value}.` : `Position ${at + 1}: ${e.target.value}.`;
                document.getElementById('accExamLiveFeedback').textContent = msg;
                CourseExam.speak(msg);
            }
        }

        if (e.target.id === 'accExamEssayInput' && CourseExam.accExam) {
            CourseExam.saveAccAnswer(e.target.value);
            return;
        }

        if (e.target.id === 'accExamTextAnswerInput') {
            const val = e.target.value.trim();
            CourseExam.accAnswers[CourseExam.accIndex] = val;
            if (CourseExam.accExam) {
                localStorage.setItem('acc_exam_draft_' + CourseExam.accExam.assignmentId, JSON.stringify(CourseExam.accAnswers));
            }
            CourseExam.updateAccessibleAnsweredBadge();
            if (val && CourseExam.isVoiceUser()) {
                const msg = `You typed ${val} as your answer for Question ${CourseExam.accIndex + 1}.`;
                document.getElementById('accExamLiveFeedback').textContent = msg;
                CourseExam.speak(msg);
            }
        }
    },

    handleKeydown: (e) => {
        const accOverlay = document.getElementById('accessibleExamOverlay');

        // 1. Accessible Exam Overlay Logic
        if (accOverlay && !accOverlay.classList.contains('hidden') && CourseExam.accExam) {

            // Sighted students use normal mouse/keyboard behavior: no audio-driven key handling.
            if (!CourseExam.isVoiceUser()) return;

            // Allow normal typing in text input, but let Enter register as a submit/blur
            if (CourseExam.isTextField(document.activeElement)) {
                if (e.key === ' ') return; // Let space type space normally inside text box
            } else {
                if (e.key === ' ') e.preventDefault(); // Prevent page scroll for space globally in exam
            }

            // Custom Tab Cycling (Trap focus strictly to Question, Choices, Nav Buttons)
            if (e.key === 'Tab') {
                e.preventDefault();
                const focusables = Array.from(document.querySelectorAll('#accExamQuestionText, .acc-exam-choice-btn, #accExamPrevBtn, #accExamNextBtn:not(.hidden), #accExamSubmitBtn:not(.hidden), #accExamTextAnswerInput, #accExamEssayInput, .acc-exam-enum-input, .acc-exam-sel'))
                    .filter(el => !el.disabled && el.offsetParent !== null);

                const currIdx = focusables.indexOf(document.activeElement);
                let nextIdx = e.shiftKey ? currIdx - 1 : currIdx + 1;

                if (nextIdx >= focusables.length) nextIdx = 0;
                if (nextIdx < 0) nextIdx = focusables.length - 1;

                focusables[nextIdx].focus();
                return;
            }

            // Enumeration: Enter moves to the next item box (the last one just saves). It never counts as a double press.
            if (e.key === 'Enter' && document.activeElement && document.activeElement.classList.contains('acc-exam-enum-input')) {
                e.preventDefault();
                CourseExam.lastEnterSpaceTime = 0;
                const inputs = Array.from(document.querySelectorAll('.acc-exam-enum-input'));
                const at = inputs.indexOf(document.activeElement);
                if (at >= 0 && at < inputs.length - 1) inputs[at + 1].focus();
                else document.activeElement.blur();
                return;
            }

            // Essay box: Enter makes a new line and the arrow keys move the cursor.
            if (document.activeElement && document.activeElement.id === 'accExamEssayInput') return;
            // Drop-downs keep their own arrow keys.
            if (document.activeElement && document.activeElement.classList.contains('acc-exam-sel') && /^Arrow/.test(e.key)) return;

            // Enter & Space Double Tap Logic
            if (e.key === 'Enter' || e.key === ' ') {
                const now = Date.now();
                if (now - (CourseExam.lastEnterSpaceTime || 0) < 600) {
                    // Double press detected - Trigger Navigation
                    e.preventDefault();
                    CourseExam.lastEnterSpaceTime = 0;
                    const isLast = CourseExam.accIndex === CourseExam.accExam.questions.length - 1;
                    if (isLast) {
                        CourseExam.submitAccessibleExam();
                    } else {
                        CourseExam.navigateAccessible(1);
                    }
                    return;
                } else {
                    CourseExam.lastEnterSpaceTime = now;
                    // Single Press Detected - Lock Answer if on a choice
                    const activeEl = document.activeElement;
                    const isChoice = activeEl && activeEl.classList.contains('acc-exam-choice-btn');

                    if ((e.key === ' ' || e.key === 'Enter') && isChoice) {
                        e.preventDefault();
                        const idx = parseInt(activeEl.dataset.choiceIndex, 10);
                        CourseExam.selectAccessibleChoice(idx);
                    } else if (e.key === 'Enter' && CourseExam.isTextField(activeEl)) {
                        activeEl.blur(); // Save text input on single enter
                    } else if (!isChoice && !CourseExam.isTextField(activeEl)) {
                        // General hint if pressing space randomly
                        const isLast = CourseExam.accIndex === CourseExam.accExam.questions.length - 1;
                        const action = isLast ? "submit the exam" : "go to the next question";
                        CourseExam.speak(`Double press Enter or Space to ${action}.`);
                    }
                }
            }

            // Arrow Up/Down for Focus Navigation
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                const focusables = Array.from(document.querySelectorAll('#accessibleExamOverlay [tabindex="0"], #accessibleExamOverlay button, #accessibleExamOverlay input')).filter(el => !el.disabled && el.offsetParent !== null);
                const currIdx = focusables.indexOf(document.activeElement);
                if (currIdx > -1) {
                    e.preventDefault();
                    const nextIdx = e.key === 'ArrowDown' ? currIdx + 1 : currIdx - 1;
                    if (nextIdx >= 0 && nextIdx < focusables.length) {
                        focusables[nextIdx].focus();
                    }
                }
            }

            // While typing in a text box the remaining keys (R, Q, digits, A-D, Left/Right) belong to the text.
            if (CourseExam.isTextField(document.activeElement)) return;

            // Right/Left for Fast Question Navigation
            if (e.key === 'ArrowRight') {
                e.preventDefault();
                CourseExam.navigateAccessible(1);
            } else if (e.key === 'ArrowLeft') {
                e.preventDefault();
                CourseExam.navigateAccessible(-1);
            }

            // Hotkeys for Audio and Direct Focus
            if (e.key === 'r' || e.key === 'R') {
                e.preventDefault();
                CourseExam.readCurrentAccessibleQuestion();
            } else if (e.key === 'q' || e.key === 'Q') {
                e.preventDefault();
                document.getElementById('accExamQuestionText')?.focus();
            } else if (/^[1-9]$/.test(e.key)) { e.preventDefault(); const idx = parseInt(e.key, 10) - 1; const choices = document.querySelectorAll('.acc-exam-choice-btn'); if (choices[idx]) { choices[idx].focus(); } } else if (/^[a-dA-D]$/.test(e.key)) {
                e.preventDefault();
                const idx = e.key.toUpperCase().charCodeAt(0) - 65;
                const choices = document.querySelectorAll('.acc-exam-choice-btn');
                if (choices[idx]) {
                    choices[idx].focus();
                }
            }
            return;
        }

        // 2. Lecturer Presentation Keyboard Shortcuts
        const overlay = document.getElementById('examPresentationOverlay');
        if (!overlay || overlay.classList.contains('hidden')) return;

        if (e.key === "Home") CourseExam.restart();
        else if (e.key === "ArrowRight") CourseExam.navigate(1);
        else if (e.key === "ArrowLeft") CourseExam.navigate(-1);
        else if (e.key === " " && document.activeElement.tagName !== "BUTTON") {
            e.preventDefault();
            CourseExam.toggleAnswer();
        }
    },

    showMainManagerView: () => {
        document.getElementById('examManagerMainView')?.classList.remove('hidden');
        document.getElementById('examClassAssignView')?.classList.add('hidden');
        document.getElementById('examBonusView')?.classList.add('hidden');
        document.getElementById('examEssayView')?.classList.add('hidden');
        document.getElementById('examResultsView')?.classList.add('hidden');
    },

    // The list is kept on this device: it opens at once from the last copy, then refreshes from the server.
    // When the server cannot be reached the saved copy stays on screen.
    loadExams: async () => {
        const container = document.getElementById('examListContainer');
        if (!container) return;

        const courseId = window.location.hash.startsWith('#class-') ? window.location.hash.replace('#class-', '') : '';
        const lecturerId = AppState.user.User_ID;
        const cacheKey = `lms_exam_list:${lecturerId}:${courseId}`;
        const apply = (data) => {
            CourseExam.exams = data.exams || [];
            CourseExam.classExams = data.classExams || [];
            CourseExam.classAssignments = data.classAssignments || [];
        };

        let shownFromCache = false;
        try {
            const cached = JSON.parse(localStorage.getItem(cacheKey) || 'null');
            if (cached && Array.isArray(cached.exams)) {
                apply(cached);
                CourseExam.renderExamList();
                shownFromCache = true;
            }
        } catch (err) { /* no usable saved copy */ }
        if (!shownFromCache) {
            container.innerHTML = '<div class="text-center py-6 text-gray-500"><i class="fa-solid fa-spinner fa-spin text-2xl"></i></div>';
        }

        try {
            const ts = new Date().getTime();
            const requests = [apiFetch(`/api/exams?lecturerId=${lecturerId}${courseId ? `&courseId=${encodeURIComponent(courseId)}` : ''}&_t=${ts}`)];
            if (courseId) {
                requests.push(apiFetch(`/api/class-exams?courseId=${courseId}&_t=${ts}`));
            }

            const [examRes, classExamRes] = await Promise.all(requests);
            const fresh = {
                exams: examRes.exams || [],
                classExams: classExamRes ? (classExamRes.classExams || []) : [],
                classAssignments: classExamRes ? (classExamRes.assignments || []) : []
            };
            apply(fresh);
            try { localStorage.setItem(cacheKey, JSON.stringify(fresh)); } catch (err) { /* storage full or blocked */ }
            CourseExam.renderExamList();
        } catch (err) {
            if (shownFromCache) {
                const countEl = document.getElementById('examCountLabel');
                if (countEl) countEl.textContent += ' - saved copy (offline)';
            } else {
                container.innerHTML = `<div class="text-red-500 font-bold text-sm text-center py-4">${esc(err.message)}</div>`;
            }
        }
    },

    renderExamList: () => {
        const container = document.getElementById('examListContainer');
        if (!container) return;
        const courseId = window.location.hash.startsWith('#class-') ? window.location.hash.replace('#class-', '') : '';
        const archivedCount = CourseExam.exams.filter(e => Number(e.Archived) === 1).length;
        const shown = CourseExam.exams.filter(e => CourseExam.showArchived || Number(e.Archived) !== 1);
        const countEl0 = document.getElementById('examCountLabel');
        if (CourseExam.exams.length === 0) {
            container.innerHTML = emptyState({ icon: 'fa-regular fa-file-lines', title: 'No exams yet', hint: 'Tap Create Exam above, or build one from a Template and Import it.' });
            if (countEl0) countEl0.textContent = '';
            return;
        }
        const archiveBar = archivedCount ? `<div class="flex justify-end"><button type="button" id="toggleArchivedBtn" class="text-xs font-bold text-gray-600 hover:text-indigo-700 underline" aria-pressed="${CourseExam.showArchived ? 'true' : 'false'}"><i class="fa-solid fa-box-archive mr-1" aria-hidden="true"></i>${CourseExam.showArchived ? 'Hide' : 'Show'} archived (${archivedCount})</button></div>` : '';
        const emptyNote = shown.length ? '' : '<div class="text-center py-8 px-4 text-sm text-gray-500">All exams are archived. Use "Show archived" to see them.</div>';

        container.innerHTML = archiveBar + emptyNote + shown.map(ex => {
            const archived = Number(ex.Archived) === 1;
            const shared = Number(ex.Shared) === 1;   // another lecturer's exam, shared with me (read-only)
            let parsed = [];
            try { parsed = JSON.parse(ex.ExamData || '[]'); } catch (e) { parsed = []; }
            const rows = fromExamData(parsed);
            const regCount = rows.filter(q => !q.bonus).length;
            const bonusCount = rows.filter(q => q.bonus).length;
            const points = rows.filter(q => !q.bonus).reduce((sum, q) => sum + pointsOf(q), 0);
            const typeChip = (key, label, color) => {
                const n = rows.filter(q => q.type === key).length;
                return n ? `<span class="text-[10px] ${color} px-1.5 py-0.5 rounded font-bold">${label} ${n}</span>` : '';
            };
            const typeChips = typeChip('mc', 'Multiple choice', 'bg-blue-50 text-blue-700 border border-blue-100')
                + typeChip('multi', 'Multiple answer', 'bg-sky-50 text-sky-700 border border-sky-100')
                + typeChip('tf', 'True/False', 'bg-teal-50 text-teal-700 border border-teal-100')
                + typeChip('id', 'Identification', 'bg-orange-50 text-orange-700 border border-orange-100')
                + typeChip('num', 'Numeric', 'bg-lime-50 text-lime-800 border border-lime-200')
                + typeChip('enum', 'Enumeration', 'bg-indigo-50 text-indigo-700 border border-indigo-100')
                + typeChip('order', 'Ordering', 'bg-violet-50 text-violet-700 border border-violet-100')
                + typeChip('match', 'Matching', 'bg-pink-50 text-pink-700 border border-pink-100')
                + typeChip('essay', 'Essay', 'bg-rose-50 text-rose-700 border border-rose-100');
            const essayRows = rows.map((q, i) => (q.type === 'essay' ? i : -1)).filter(i => i >= 0);

            const linked = CourseExam.classExams.find(ce => ce.Exam_ID === ex.Exam_ID);
            const enabledStudentsCount = linked
                ? CourseExam.classAssignments.filter(a => a.Class_Exam_ID === linked.Class_Exam_ID && a.Is_Enabled === 1).length
                : 0;

            let essayPending = 0;
            if (linked && essayRows.length) {
                CourseExam.classAssignments.filter(a => a.Class_Exam_ID === linked.Class_Exam_ID && a.Status === 'Completed').forEach(a => {
                    let marks = {};
                    try { marks = JSON.parse(a.Manual_Marks || '{}') || {}; } catch (err) { marks = {}; }
                    if (essayRows.some(i => !Object.prototype.hasOwnProperty.call(marks, i))) essayPending++;
                });
            }

            const linkBadge = linked && linked.Is_Active
                ? `<span class="text-[10px] bg-green-100 text-green-800 border border-green-300 font-bold px-2 py-0.5 rounded">Linked (${enabledStudentsCount} student${enabledStudentsCount === 1 ? '' : 's'}) | ${esc(formatSchedule(linked.From_Date, false))} to ${esc(formatSchedule(linked.To_Date, true))}</span>`
                : `<span class="text-[10px] bg-gray-100 text-gray-600 border border-gray-200 font-medium px-2 py-0.5 rounded">Not linked to this class</span>`;

            return `
                <div data-exam-card data-exam-title="${esc(ex.Title)}" class="bg-white p-3 border border-gray-200 rounded-xl shadow-sm hover:border-indigo-300 transition">
                    <div class="flex flex-wrap items-start justify-between gap-x-3 gap-y-1">
                        <div class="font-black text-gray-800 text-sm min-w-0 break-words">${esc(ex.Title)}${archived ? ' <span class="ml-1 text-[10px] bg-gray-200 text-gray-700 font-bold px-1.5 py-0.5 rounded align-middle">Archived</span>' : ''}${shared ? ` <span class="ml-1 text-[10px] bg-indigo-50 text-indigo-700 border border-indigo-200 font-bold px-1.5 py-0.5 rounded align-middle">Shared by ${esc(ex.OwnerName || 'another lecturer')}</span>` : ''}</div>
                        <div class="text-[11px] font-bold text-gray-500 whitespace-nowrap">${regCount} question${regCount === 1 ? '' : 's'}${points !== regCount ? ` &bull; ${points} points` : ''}${bonusCount > 0 ? ` &bull; ${bonusCount} bonus` : ''}</div>
                    </div>
                    <div class="mt-1.5 flex flex-wrap items-center gap-1.5">${typeChips}</div>
                    <div class="mt-1.5">${linkBadge}</div>
                    <div class="mt-3 grid grid-cols-2 sm:flex sm:flex-wrap sm:items-center sm:justify-end gap-1.5">
                        ${courseId ? `
                            <button type="button" class="min-h-[44px] assign-class-exam-btn col-span-2 sm:col-span-1 bg-indigo-600 text-white hover:bg-indigo-700 px-3 py-2 rounded-md text-xs font-bold transition shadow-sm" data-exam-id="${esc(ex.Exam_ID)}" data-title="${esc(ex.Title)}">
                                <i class="fa-solid fa-universal-access mr-1" aria-hidden="true"></i> Link &amp; Assign Students
                            </button>
                        ` : ''}
                        ${linked && essayRows.length ? `
                            <button type="button" class="min-h-[44px] grade-essays-btn bg-rose-50 text-rose-700 hover:bg-rose-100 border border-rose-200 px-3 py-2 rounded-md text-xs font-bold transition" data-class-exam-id="${esc(linked.Class_Exam_ID)}" data-title="${esc(ex.Title)}">
                                <i class="fa-solid fa-pen-ruler mr-1" aria-hidden="true"></i> Grade Essays${essayPending ? ` (${essayPending} to mark)` : ''}
                            </button>` : ''}
                        ${linked ? `
                            <button type="button" class="min-h-[44px] exam-results-btn bg-teal-50 text-teal-700 hover:bg-teal-100 border border-teal-200 px-3 py-2 rounded-md text-xs font-bold transition" data-class-exam-id="${esc(linked.Class_Exam_ID)}" data-title="${esc(ex.Title)}">
                                <i class="fa-solid fa-chart-column mr-1" aria-hidden="true"></i> Results
                            </button>` : ''}
                        ${shared ? '' : `<button type="button" class="min-h-[44px] edit-exam-builder-btn bg-white text-indigo-700 hover:bg-indigo-50 border border-indigo-200 px-3 py-2 rounded-md text-xs font-bold transition" data-exam-id="${esc(ex.Exam_ID)}" data-title="${esc(ex.Title)}" data-course="${esc(ex.Course || '')}">
                            <i class="fa-solid fa-pen-to-square mr-1" aria-hidden="true"></i> Edit
                        </button>`}
                        <button type="button" class="min-h-[44px] print-exam-btn bg-white text-gray-700 hover:bg-gray-50 border border-gray-300 px-3 py-2 rounded-md text-xs font-bold transition" data-exam-id="${esc(ex.Exam_ID)}" aria-label="Print ${esc(ex.Title)}">
                            <i class="fa-solid fa-print mr-1" aria-hidden="true"></i> Print
                        </button>
                        <button type="button" class="min-h-[44px] exam-more-btn bg-white text-gray-700 hover:bg-gray-50 border border-gray-300 px-3 py-2 rounded-md text-xs font-bold transition" aria-haspopup="dialog" aria-label="More actions for ${esc(ex.Title)}">
                            <i class="fa-solid fa-ellipsis mr-1" aria-hidden="true"></i> More
                        </button>
                        <div class="exam-more-panel hidden" aria-hidden="true">
                        <button type="button" class="present-exam-btn bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 px-3 py-2 rounded-md text-xs font-bold transition" data-exam-id="${esc(ex.Exam_ID)}" data-title="${esc(ex.Title)}">
                            <i class="fa-solid fa-play mr-1" aria-hidden="true"></i> Present
                        </button>
                        ${shared ? `                        <button type="button" class="export-exam-csv-btn bg-white text-gray-700 hover:bg-gray-50 border border-gray-300 px-3 py-2 rounded-md text-xs font-bold transition" data-exam-id="${esc(ex.Exam_ID)}" aria-label="Export ${esc(ex.Title)} as CSV">
                            <i class="fa-solid fa-file-export mr-1" aria-hidden="true"></i> Export
                        </button>` : ''}
                        ${shared ? '' : `<button type="button" class="share-exam-btn bg-white text-gray-700 hover:bg-gray-50 border border-gray-300 px-3 py-2 rounded-md text-xs font-bold transition" data-exam-id="${esc(ex.Exam_ID)}" data-title="${esc(ex.Title)}" aria-label="Share ${esc(ex.Title)} with other lecturers">
                            <i class="fa-solid fa-user-group mr-1" aria-hidden="true"></i> Share${Number(ex.ShareCount) ? ` (${Number(ex.ShareCount)})` : ''}
                        </button>`}
                        <button type="button" class="duplicate-exam-btn bg-white text-gray-700 hover:bg-gray-50 border border-gray-300 px-3 py-2 rounded-md text-xs font-bold transition" data-exam-id="${esc(ex.Exam_ID)}" aria-label="Duplicate ${esc(ex.Title)}">
                            <i class="fa-regular fa-copy mr-1" aria-hidden="true"></i> Copy
                        </button>
                        ${shared ? '' : `<button type="button" class="archive-exam-btn bg-white text-gray-700 hover:bg-gray-50 border border-gray-300 px-3 py-2 rounded-md text-xs font-bold transition" data-exam-id="${esc(ex.Exam_ID)}" data-archive="${archived ? '0' : '1'}" aria-label="${archived ? 'Restore' : 'Archive'} ${esc(ex.Title)}">
                            <i class="fa-solid ${archived ? 'fa-box-open' : 'fa-box-archive'} mr-1" aria-hidden="true"></i> ${archived ? 'Restore' : 'Archive'}
                        </button>`}
                        ${shared ? '' : `<button type="button" class="delete-exam-btn bg-white text-red-600 hover:bg-red-50 border border-red-200 px-3 py-2 rounded-md text-xs font-bold transition" data-exam-id="${esc(ex.Exam_ID)}" aria-label="Delete ${esc(ex.Title)}">
                            <i class="fa-regular fa-trash-can mr-1" aria-hidden="true"></i> Delete
                        </button>`}
                        </div>
                    </div>
                </div>
            `;
        }).join('');
        const countEl = document.getElementById('examCountLabel');
        const active = CourseExam.exams.length - archivedCount;
        if (countEl) countEl.textContent = `${active} exam${active === 1 ? '' : 's'}${archivedCount ? ` (+${archivedCount} archived)` : ''}`;

    },

    openClassAssignView: async (examId, title) => {
        CourseExam.activeConfigExamId = examId;
        document.getElementById('examManagerMainView').classList.add('hidden');
        document.getElementById('examBonusView').classList.add('hidden');
        document.getElementById('examEssayView')?.classList.add('hidden');
        document.getElementById('examResultsView')?.classList.add('hidden');
        document.getElementById('examClassAssignView').classList.remove('hidden');

        document.getElementById('ecaExamTitle').textContent = title;
        const alertBox = document.getElementById('ecaAlert');
        alertBox.classList.add('hidden');

        const linked = CourseExam.classExams.find(ce => ce.Exam_ID === examId);
        document.getElementById('ecaIsActive').checked = linked ? Boolean(linked.Is_Active) : true;
        document.getElementById('ecaTerm').value = linked?.Term || 'MidTerm';
        document.getElementById('ecaCategory').value = linked?.Category || 'MajorExam';
        document.getElementById('ecaFromDate').value = toInputValue(linked?.From_Date, false);
        document.getElementById('ecaToDate').value = toInputValue(linked?.To_Date, true);
        document.getElementById('ecaTimeLimit').value = linked?.Time_Limit || '';

        const listEl = document.getElementById('ecaStudentList');
        const students = CourseClass.currentStudents || [];

        if (students.length === 0) {
            listEl.innerHTML = '<div class="text-center py-8 text-xs text-gray-500 italic">No students enrolled in this class yet.</div>';
            return;
        }

        const assignMap = {};
        if (linked) {
            CourseExam.classAssignments
                .filter(a => a.Class_Exam_ID === linked.Class_Exam_ID)
                .forEach(a => { assignMap[a.Student_ID] = a; });
        }

        listEl.innerHTML = students.map(s => {
            const record = assignMap[s.User_ID];
            const isBlind = s.eye_condition === 'Legally Blind';
            const isChecked = record ? record.Is_Enabled === 1 : isBlind;

            const eyeBadge = isBlind
                ? `<span class="px-2 py-0.5 text-[10px] font-black bg-amber-100 text-amber-900 border border-amber-300 rounded"><i class="fa-solid fa-universal-access mr-1"></i>Legally Blind</span>`
                : (s.eye_condition ? `<span class="px-1.5 py-0.5 text-[10px] bg-gray-100 text-gray-600 border border-gray-200 rounded">${esc(s.eye_condition)}</span>` : '');

            let statusHtml = `<span class="text-[10px] text-gray-400 font-medium">Not Taken</span>`;
            if (record && record.Status === 'Completed') {
                statusHtml = `
                    <span class="text-[10px] bg-green-100 text-green-800 border border-green-300 px-2 py-0.5 rounded font-black">
                        Score: ${record.Final_Score} / ${record.Max_Score || '-'}
                    </span>
                    <button type="button" class="reset-student-exam-btn text-[10px] bg-red-50 hover:bg-red-100 text-red-600 border border-red-200 px-2 py-0.5 rounded font-bold transition"
                        data-class-exam-id="${esc(linked.Class_Exam_ID)}"
                        data-student-id="${esc(s.User_ID)}"
                        data-name="${esc(s.Name)}">
                        <i class="fa-solid fa-folder-open mr-1"></i> Re-open Exam (Reset)
                    </button>
                `;
                if (record.Submit_Reason && record.Submit_Reason !== 'time') {
                    statusHtml += `
                    <span class="text-[10px] font-bold text-red-700">Auto-submitted</span>
                    <button type="button" class="list-continue-btn text-[10px] bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 px-2 py-0.5 rounded font-bold transition"
                        data-class-exam-id="${esc(linked.Class_Exam_ID)}" data-student-id="${esc(s.User_ID)}" data-name="${esc(s.Name)}">
                        <i class="fa-solid fa-play mr-1"></i> Let continue
                    </button>`;
                }
            }
            const secureSel = record ? `<label class="text-[10px] text-gray-500 font-bold flex items-center gap-1">Secure exam
                    <select class="list-secure-sel border border-gray-300 rounded text-[11px] py-0.5 px-1 bg-white" data-class-exam-id="${esc(linked.Class_Exam_ID)}" data-student-id="${esc(s.User_ID)}" aria-label="Secure exam mode for ${esc(s.Name)}">
                        ${[['', 'Default'], ['on', 'On'], ['off', 'Off']].map(([v, t]) => `<option value="${v}" ${(record.Exam_Secure || '') === v ? 'selected' : ''}>${t}</option>`).join('')}
                    </select></label>` : '';

            return `
                <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center p-2.5 bg-white border ${isBlind ? 'border-amber-300 bg-amber-50/30' : 'border-gray-200'} rounded-md gap-2">
                    <label class="flex items-center space-x-3 cursor-pointer flex-1">
                        <input type="checkbox" class="eca-student-checkbox w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500"
                            value="${esc(s.User_ID)}"
                            data-eye="${esc(s.eye_condition || '')}"
                            ${isChecked ? 'checked' : ''}>
                        <div>
                            <div class="text-xs font-bold text-gray-800 flex flex-wrap items-center gap-1.5">
                                <span>${esc(s.Name)}</span>
                                <span class="text-[10px] text-gray-500 font-mono">(${esc(s.Student_Number || 'N/A')})</span>
                                ${eyeBadge}
                            </div>
                        </div>
                    </label>
                    <div class="flex flex-wrap items-center gap-2 self-end sm:self-center">
                        ${secureSel}${statusHtml}
                    </div>
                </div>
            `;
        }).join('');
    },

    // Record Scores settings for the builder, or null when no class is open (the builder is then used on its own).
    classLinkFor: (examId) => {
        const courseId = window.location.hash.startsWith('#class-') ? window.location.hash.replace('#class-', '') : '';
        if (!courseId) return null;
        const linked = examId ? (CourseExam.classExams || []).find(ce => ce.Exam_ID === examId) : null;
        return {
            courseId,
            linked: Boolean(linked),
            enabled: linked ? Boolean(linked.Is_Active) : false,
            term: linked?.Term || 'MidTerm',
            category: linked?.Category || 'MajorExam',
            fromDate: toInputValue(linked?.From_Date, false),
            toDate: toInputValue(linked?.To_Date, true),
            timeLimit: linked?.Time_Limit || '',
            audience: linked ? 'keep' : 'blind'
        };
    },

    // Runs after the builder saved. When "Link & enable for this class" was ticked, it links the exam like Link & Assign Students does.
    afterBuilderSave: async (result) => {
        const link = result && result.link;
        if (link && result.examId) {
            try {
                const existing = (CourseExam.classExams || []).find(ce => ce.Exam_ID === result.examId);
                const have = {};
                if (existing) {
                    (CourseExam.classAssignments || []).filter(a => a.Class_Exam_ID === existing.Class_Exam_ID).forEach(a => { have[a.Student_ID] = a.Is_Enabled === 1; });
                }
                const assignments = (CourseClass.currentStudents || []).map(st => {
                    const blind = st.eye_condition === 'Legally Blind';
                    let on;
                    if (link.audience === 'all') on = true;
                    else if (link.audience === 'keep' && st.User_ID in have) on = have[st.User_ID];
                    else on = blind;
                    return { studentId: st.User_ID, isEnabled: on };
                });
                if (link.fromDate && link.toDate && link.fromDate > link.toDate) {
                    UI.error('Exam saved, but not linked: From date is later than To date.');
                } else {
                    await apiFetch('/api/class-exams', {
                        method: 'POST',
                        body: JSON.stringify({
                            courseId: link.courseId,
                            examId: result.examId,
                            term: link.term,
                            category: link.category,
                            isActive: true,
                            fromDate: link.fromDate || '',
                            toDate: link.toDate || '',
                            timeLimit: parseInt(link.timeLimit, 10) || null,
                            assignments
                        })
                    });
                    UI.success('Exam saved and linked to this class');
                }
            } catch (err) {
                UI.error('Exam saved, but linking failed: ' + err.message);
            }
        }
        await CourseExam.loadExams();
    },

    saveClassExamAssignment: async () => {
        const courseId = window.location.hash.replace('#class-', '');
        const examId = CourseExam.activeConfigExamId;
        const btn = document.getElementById('saveExamClassAssignBtn');
        const alertBox = document.getElementById('ecaAlert');

        if (!courseId || !examId) return;

        const isActive = document.getElementById('ecaIsActive').checked;
        const term = document.getElementById('ecaTerm').value;
        const category = document.getElementById('ecaCategory').value;
        const fromDate = document.getElementById('ecaFromDate').value;
        const toDate = document.getElementById('ecaToDate').value;
        const timeLimit = parseInt(document.getElementById('ecaTimeLimit').value, 10) || null;

        if (fromDate && toDate && fromDate > toDate) {
            alertBox.textContent = "The opening time must be before the closing time.";
            alertBox.className = "mb-3 p-2 rounded text-xs font-bold bg-red-100 text-red-700 block";
            return;
        }

        const assignments = Array.from(document.querySelectorAll('.eca-student-checkbox')).map(cb => ({
            studentId: cb.value,
            isEnabled: cb.checked
        }));

        const originalHtml = btn.innerHTML;
        btn.disabled = true;
        btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-2"></i> Saving...';

        try {
            await apiFetch('/api/class-exams', {
                method: 'POST',
                body: JSON.stringify({
                    courseId,
                    examId,
                    term,
                    category,
                    isActive,
                    fromDate,
                    toDate,
                    timeLimit,
                    assignments
                })
            });

            alertBox.textContent = "Class link, schedule dates, assessment link, and student permissions saved!";
            alertBox.className = "mb-3 p-2 rounded text-xs font-bold bg-green-100 text-green-800 block";

            const ts = new Date().getTime();
            const classExamRes = await apiFetch(`/api/class-exams?courseId=${courseId}&_t=${ts}`);
            CourseExam.classExams = classExamRes.classExams || [];
            CourseExam.classAssignments = classExamRes.assignments || [];
        } catch (err) {
            alertBox.textContent = err.message;
            alertBox.className = "mb-3 p-2 rounded text-xs font-bold bg-red-100 text-red-700 block";
        } finally {
            btn.disabled = false;
            btn.innerHTML = originalHtml;
        }
    },

    // Lecturer: reopen an auto-submitted exam. The answers come back and the time already used stays used.
    continueStudentExam: async (classExamId, studentId, studentName, fromList = false) => {
        const ok = await UI.confirm({ title: 'Let student continue', message: `Re-open the exam for ${studentName}? Their saved answers come back and they continue with the time they had left. The submitted score is removed until they submit again.`, confirmText: 'Let continue' });
        if (!ok) return;
        try {
            await apiPost('/api/exam-continue', { classExamId, studentId });
            UI.success(`${studentName} can continue the exam.`);
            if (fromList) {
                const courseId = window.location.hash.replace('#class-', '');
                const classExamRes = await apiFetch(`/api/class-exams?courseId=${courseId}&_t=${Date.now()}`);
                CourseExam.classExams = classExamRes.classExams || [];
                CourseExam.classAssignments = classExamRes.assignments || [];
                await CourseExam.openClassAssignView(CourseExam.activeConfigExamId, document.getElementById('ecaExamTitle').textContent);
            } else {
                await CourseExam.openResultsView(classExamId, CourseExam.resultsData.title);
            }
        } catch (err) {
            UI.error('Could not re-open the exam: ' + err.message);
        }
    },

    // Lecturer: let every auto-submitted attempt of this exam continue.
    continueAll: async () => {
        const d = CourseExam.resultsData;
        if (!d) return;
        const ok = await UI.confirm({ title: 'Let everyone continue', message: `Re-open the exam for all ${d.continuable} students that were submitted automatically? Their saved answers come back and each continues with the time they had left. Their submitted scores are removed until they submit again.`, confirmText: 'Let all continue' });
        if (!ok) return;
        try {
            const r = await apiPost('/api/exam-continue-all', { classExamId: d.classExamId });
            UI.success(`${r.count} student${r.count === 1 ? '' : 's'} can continue the exam.`);
            await CourseExam.openResultsView(d.classExamId, d.title);
        } catch (err) {
            UI.error('Could not re-open the exams: ' + err.message);
        }
    },

    resetStudentAttempt: async (classExamId, studentId, studentName) => {
        const ok = await UI.confirm({ title: 'Reset exam attempt', message: `Reset and re-open the exam submission for ${studentName} so they can take it again?`, confirmText: 'Reset', danger: true });
        if (!ok) return;

        try {
            await apiFetch('/api/reset-exam-attempt', {
                method: 'POST',
                body: JSON.stringify({ classExamId, studentId })
            });
            const courseId = window.location.hash.replace('#class-', '');
            const ts = new Date().getTime();
            const classExamRes = await apiFetch(`/api/class-exams?courseId=${courseId}&_t=${ts}`);
            CourseExam.classExams = classExamRes.classExams || [];
            CourseExam.classAssignments = classExamRes.assignments || [];
            const title = document.getElementById('ecaExamTitle').textContent;
            await CourseExam.openClassAssignView(CourseExam.activeConfigExamId, title);
        } catch (err) {
            UI.error('Failed to reset attempt: ' + err.message);
        }
    },

    openBonusView: async (examId, title) => {
        CourseExam.activeBonusExamId = examId;
        document.getElementById('examManagerMainView').classList.add('hidden');
        document.getElementById('examClassAssignView').classList.add('hidden');
        document.getElementById('examEssayView')?.classList.add('hidden');
        document.getElementById('examResultsView')?.classList.add('hidden');
        document.getElementById('examBonusView').classList.remove('hidden');

        document.getElementById('ebvExamTitle').textContent = title;
        document.getElementById('ebvAlert').classList.add('hidden');

        const listEl = document.getElementById('ebvQuestionsList');
        listEl.innerHTML = '<div class="text-center py-6 text-gray-500"><i class="fa-solid fa-spinner fa-spin"></i></div>';

        try {
            const data = await apiFetch(`/api/exam-data?examId=${examId}&_t=${Date.now()}`);
            CourseExam.activeBonusData = JSON.parse(data.exam.ExamData || '[]');
            CourseExam.renderBonusQuestionsList();
        } catch (err) {
            listEl.innerHTML = `<div class="text-red-500 text-xs font-bold p-4 text-center">${esc(err.message)}</div>`;
        }
    },

    renderBonusQuestionsList: () => {
        const listEl = document.getElementById('ebvQuestionsList');
        if (!listEl) return;

        if (CourseExam.activeBonusData.length === 0) {
            listEl.innerHTML = '<div class="text-center py-6 text-xs text-gray-500 italic">No questions in this exam.</div>';
            return;
        }

        listEl.innerHTML = CourseExam.activeBonusData.map((q, idx) => {
            const isBonus = Boolean(q[5]);
            const isEnum = q[6] === 'enum' || Array.isArray(q[3]);
            const choicesText = isEnum ? `Enumeration (${(Array.isArray(q[3]) ? q[3].length : 0)} items${q[7] ? ', in order' : ''})` : (Array.isArray(q[2]) && q[2].length > 0 ? q[2].join(' | ') : 'Identification / No choices');
            const answerText = Array.isArray(q[3]) ? q[3].join(' | ') : String(q[3] ?? '');

            return `
                <div class="flex flex-col sm:flex-row justify-between items-start sm:items-center p-2.5 bg-white border ${isBonus ? 'border-amber-400 bg-amber-50/40' : 'border-gray-200'} rounded-md gap-2">
                    <div class="flex-1 pr-2">
                        <div class="text-xs font-bold text-gray-800">
                            <span class="text-blue-600 font-black mr-1">#${idx + 1}</span>
                            ${isBonus ? '<span class="px-1.5 py-0.5 text-[9px] font-black uppercase bg-amber-200 text-amber-900 rounded mr-1">BONUS</span>' : ''}
                            ${esc(q[1])}
                        </div>
                        <div class="text-[10px] text-gray-500 mt-0.5">Choices: ${esc(choicesText)} &bull; <span class="font-bold text-green-700">Ans: ${esc(answerText)}</span></div>
                    </div>
                    <div class="flex items-center gap-3 self-end sm:self-center flex-shrink-0">
                        <label class="flex items-center space-x-1.5 text-xs font-bold ${isBonus ? 'text-amber-800' : 'text-gray-600'} cursor-pointer">
                            <input type="checkbox" class="toggle-question-bonus-cb rounded text-amber-600 focus:ring-amber-500" data-index="${idx}" ${isBonus ? 'checked' : ''}>
                            <span>Bonus</span>
                        </label>
                        <button type="button" class="delete-exam-question-btn text-red-500 hover:text-red-700 px-2 py-1 bg-red-50 hover:bg-red-100 rounded text-xs font-bold transition" data-index="${idx}" title="Delete Question">
                            <i class="fa-solid fa-trash"></i>
                        </button>
                    </div>
                </div>
            `;
        }).join('');
    },

    addBonusQuestion: async () => {
        const qText = document.getElementById('ebvQuestion').value.trim();
        const choicesStr = document.getElementById('ebvChoices').value.trim();
        const ans = document.getElementById('ebvAnswer').value.trim();
        const expl = document.getElementById('ebvExplanation').value.trim();
        const alertBox = document.getElementById('ebvAlert');

        if (!qText || !ans) {
            alertBox.textContent = "Bonus Question text and Exact Correct Answer are required.";
            alertBox.className = "mb-3 p-2 rounded text-xs font-bold bg-red-100 text-red-700 block";
            return;
        }

        const choices = choicesStr ? choicesStr.split('|').map(c => c.trim()).filter(Boolean) : [];
        const maxPart = CourseExam.activeBonusData.reduce((m, r) => Math.max(m, parseInt(r[0], 10) || 0), 0);

        CourseExam.activeBonusData.push([maxPart, qText, choices, ans, expl, true]);

        try {
            await apiFetch('/api/exams/update', {
                method: 'POST',
                body: JSON.stringify({
                    examId: CourseExam.activeBonusExamId,
                    examData: CourseExam.activeBonusData
                })
            });

            document.getElementById('ebvQuestion').value = '';
            document.getElementById('ebvChoices').value = '';
            document.getElementById('ebvAnswer').value = '';
            document.getElementById('ebvExplanation').value = '';

            alertBox.textContent = "Bonus question appended and saved!";
            alertBox.className = "mb-3 p-2 rounded text-xs font-bold bg-green-100 text-green-800 block";
            CourseExam.renderBonusQuestionsList();
        } catch (err) {
            alertBox.textContent = err.message;
            alertBox.className = "mb-3 p-2 rounded text-xs font-bold bg-red-100 text-red-700 block";
        }
    },

    toggleQuestionBonus: async (idx, isBonus) => {
        if (!CourseExam.activeBonusData[idx]) return;
        CourseExam.activeBonusData[idx][5] = Boolean(isBonus);

        try {
            await apiFetch('/api/exams/update', {
                method: 'POST',
                body: JSON.stringify({
                    examId: CourseExam.activeBonusExamId,
                    examData: CourseExam.activeBonusData
                })
            });
            CourseExam.renderBonusQuestionsList();
        } catch (err) {
            UI.error('Failed to update bonus status: ' + err.message);
        }
    },

    deleteExamQuestion: async (idx) => {
        const data = CourseExam.activeBonusData, examId = CourseExam.activeBonusExamId;
        if (idx < 0 || idx >= data.length) return;
        // The whole question list is saved at the end of the Undo window (and again if Undo puts one back), so server and screen stay equal.
        const save = () => apiFetch('/api/exams/update', { method: 'POST', body: JSON.stringify({ examId, examData: data }) });
        const [removed] = data.splice(idx, 1);
        CourseExam.renderBonusQuestionsList();
        UI.deferred(`Question #${idx + 1} deleted.`, {
            restore: () => {
                data.splice(Math.min(idx, data.length), 0, removed);
                if (CourseExam.activeBonusData === data) CourseExam.renderBonusQuestionsList();
                save().catch(err => UI.error('Could not save the restored question: ' + err.message));
            },
            commit: save
        });
    },

    archiveExam: async (examId, archived) => {
        try {
            await apiPost('/api/exams/archive', { examId, lecturerId: AppState.user.User_ID, archived });
            UI.success(archived ? 'Exam archived' : 'Exam restored');
            await CourseExam.loadExams();
        } catch (err) {
            UI.error(err.message || 'Could not update the exam.');
        }
    },

    // Only an exam that was never assigned to a class can be deleted (the server checks this too).
    deleteExam: async (examId) => {
        const ex = CourseExam.exams.find(e => e.Exam_ID === examId);
        if (!ex) return;
        const used = Number(ex.Uses) > 0;
        const ok = await UI.confirm({
            title: 'Delete exam',
            message: used
                ? `Delete "${ex.Title}" permanently? It is used in ${ex.Uses} class record${Number(ex.Uses) === 1 ? '' : 's'}. The exam, its class links and the students' answers are removed, but every student score stays in the class records. This cannot be undone.`
                : `Delete "${ex.Title}" permanently? This exam has no class records. This cannot be undone.`,
            confirmText: 'Delete', danger: true
        });
        if (!ok) return;
        try {
            await apiPost('/api/exams/delete', { examId, lecturerId: AppState.user.User_ID, force: used });
            UI.success('Exam deleted');
            await CourseExam.loadExams();
        } catch (err) {
            UI.error(err.message || 'Could not delete the exam.');
        }
    },

    duplicateExam: async (examId) => {
        const ex = CourseExam.exams.find(e => e.Exam_ID === examId);
        if (!ex) return;
        let rows = [];
        try { rows = JSON.parse(ex.ExamData || '[]'); } catch (e) { rows = []; }
        try {
            await apiFetch('/api/exams', {
                method: 'POST',
                body: JSON.stringify({ lecturerId: AppState.user.User_ID, title: `${ex.Title} (copy)`, course: ex.Course || '', examData: rows })
            });
            UI.success('Exam duplicated');
            await CourseExam.loadExams();
        } catch (err) {
            UI.error(err.message || 'Could not duplicate the exam.');
        }
    },
};

// The Results, Print, Presentation and Accessible-exam parts live in their own files; they are merged in here.
Object.assign(CourseExam, ExamResultsMethods, ExamPrintMethods, ExamPresentMethods, ExamAccessibleMethods);
