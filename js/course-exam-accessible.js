// js/course-exam-accessible.js
// Student full-screen accessible exam (voice, timer, draft sync, submit).
// A slice of the CourseExam object (js/course-exam.js merges it in); methods call CourseExam.x at run time.
import { apiFetch } from './globals.js';
import { UI } from './ui-feedback.js';
import { escapeHtml as esc } from './html-utils.js';
import { ExamSecure } from './exam-secure.js';

import { CourseExam } from './course-exam.js';

export const ExamAccessibleMethods = {
    // ---------- Student Full-Screen Accessible Exam Overlay ----------

    // ---- Time limit ----
    timer: null,

    formatClock: (secs) => {
        const t = Math.max(0, Math.round(secs));
        const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), sec = t % 60;
        return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
    },

    spokenTime: (secs) => {
        const m = Math.floor(secs / 60), sec = secs % 60;
        if (m > 0 && sec === 0) return `${m} minute${m === 1 ? '' : 's'}`;
        if (m > 0) return `${m} minute${m === 1 ? '' : 's'} ${sec} seconds`;
        return `${sec} seconds`;
    },

    stopTimer: () => {
        if (CourseExam.timer && CourseExam.timer.id) clearInterval(CourseExam.timer.id);
        CourseExam.timer = null;
        document.getElementById('accExamTimer')?.classList.add('hidden');
    },

    startTimer: (remainingSeconds) => {
        CourseExam.stopTimer();
        const box = document.getElementById('accExamTimer');
        const text = document.getElementById('accExamTimerText');
        if (!box || !text) return;
        const endsAt = Date.now() + remainingSeconds * 1000;
        const told = new Set();
        const state = { endsAt, id: null };
        CourseExam.timer = state;
        box.classList.remove('hidden');

        const tick = () => {
            if (CourseExam.timer !== state) return;
            const left = Math.max(0, Math.round((endsAt - Date.now()) / 1000));
            text.textContent = CourseExam.formatClock(left);
            const low = left <= 60, mid = left <= 300;
            box.className = `px-4 py-2 rounded-lg border-2 font-black text-lg sm:text-2xl tabular-nums ${low ? 'border-red-500 bg-red-600 text-white animate-pulse' : mid ? 'border-amber-400 bg-amber-100 text-amber-900' : 'border-white bg-white text-blue-800'}`;
            box.setAttribute('aria-label', `Time left: ${CourseExam.spokenTime(left)}`);

            // spoken and screen reader warnings
            const marks = [600, 300, 60, 30, 10];
            const hit = marks.find(m => left <= m && !told.has(m) && (m === marks[0] || left > m - 20));
            if (hit !== undefined && left > 0) {
                marks.filter(m => m >= hit).forEach(m => told.add(m));
                const msg = `${CourseExam.spokenTime(left)} left.`;
                const live = document.getElementById('accExamTimerAnnounce');
                if (live) live.textContent = msg;
                CourseExam.speak(msg);
            }

            if (left <= 0) {
                CourseExam.stopTimer();
                CourseExam.speak('Time is up. Submitting your answers now.');
                CourseExam.submitAccessibleExam(true, 'time');
            }
        };
        tick();
        state.id = setInterval(tick, 1000);
    },

    startAccessibleExam: async (examObj, student, onComplete) => {
        let remaining = null;
        // Secure mode (every exam, except students the lecturer exempted): notice and camera first.
        const secure = !!student.secure;
        if (secure && !(await ExamSecure.prepare())) return;
        if (examObj.timeLimit) {
            if (!examObj.startedAt) {
                const msg = `This exam has a time limit of ${examObj.timeLimit} minute${examObj.timeLimit === 1 ? '' : 's'}. The clock starts now and keeps running even if you leave. Start the exam?`;
                CourseExam.speak(msg);
                if (!(await UI.confirm({ title: 'Start the exam?', message: msg, confirmText: 'Start' }))) { ExamSecure.release(); return; }
            }
            try {
                const res = await apiFetch('/api/start-accessible-exam', {
                    method: 'POST',
                    body: JSON.stringify({ assignmentId: examObj.assignmentId, studentId: student.User_ID })
                });
                remaining = res.remainingSeconds;
                examObj.startedAt = res.startedAt;
                examObj.serverDraft = Array.isArray(res.draft) ? res.draft : null;
            } catch (err) {
                UI.error('Could not start the exam: ' + err.message);
                ExamSecure.release();
                return;
            }
        }
        CourseExam.accExam = examObj;
        CourseExam.accStudent = student;
        CourseExam.accIndex = 0;
        CourseExam.accSubmitting = false;
        CourseExam.accOnComplete = onComplete || null;

        let cachedDraft = null;
        try { cachedDraft = localStorage.getItem('acc_exam_draft_' + examObj.assignmentId); } catch (e) { /* storage blocked */ }
        if (!cachedDraft && examObj.serverDraft) cachedDraft = JSON.stringify(examObj.serverDraft);   // continued by the lecturer, or opened on this device after a reload
        if (cachedDraft) {
            try {
                CourseExam.accAnswers = JSON.parse(cachedDraft);
            } catch(e) {
                CourseExam.accAnswers = new Array(examObj.questions.length).fill('');
            }
        } else {
            CourseExam.accAnswers = new Array(examObj.questions.length).fill('');
        }

        const overlay = document.getElementById('accessibleExamOverlay');
        if (!overlay) return;

        const voice = CourseExam.isVoiceUser();

        document.getElementById('accExamHeaderTitle').textContent = examObj.examTitle;
        document.getElementById('accExamCourseBadge').textContent = `${examObj.courseCode} - ${student.Name}`;

        // Sighted students: no read-aloud controls.
        document.getElementById('accExamRepeatAudioBtn')?.classList.toggle('hidden', !voice);
        const feedback = document.getElementById('accExamLiveFeedback');
        if (feedback) {
            feedback.classList.toggle('hidden', !voice);
            if (voice) feedback.textContent = 'Select an answer choice below or press number keys 1 to 4.';
        }

        overlay.classList.remove('hidden');

        CourseExam.renderAccessibleQuestion(true);
        if (remaining !== null) CourseExam.startTimer(remaining);
        else CourseExam.stopTimer();
        if (secure) ExamSecure.begin(examObj, student, {
            getAnswers: () => CourseExam.accAnswers,
            onLeave: (reason) => CourseExam.submitAccessibleExam(true, reason),
            onSubmitted: (reason) => CourseExam.submittedByServer(reason)
        });
        CourseExam.startDraftSync();
    },

    closeAccessibleExam: async () => {
        if (CourseExam.accExam && !CourseExam.accSubmitting) {
            const timed = CourseExam.timer ? ' The clock keeps running while you are away.' : '';
            ExamSecure.pause();
            const confirmExit = await UI.confirm({ title: 'Exit the exam?', message: 'Are you sure you want to exit the exam without submitting?' + timed, confirmText: 'Exit', cancelText: 'Stay', danger: true });
            ExamSecure.resume();
            if (!confirmExit) return;
        }
        ExamSecure.end();
        CourseExam.stopDraftSync();
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        CourseExam.stopTimer();
        document.getElementById('accessibleExamOverlay')?.classList.add('hidden');
        CourseExam.accExam = null;
    },

    // The answers go to the server every 30 seconds when something changed, so an exam that has to be submitted
    // for the student (stayed away too long, signed in on another device) is graded from what they had answered.
    startDraftSync: () => {
        CourseExam.stopDraftSync();
        CourseExam.lastDraftSent = JSON.stringify(CourseExam.accAnswers || []);
        CourseExam.draftTimer = setInterval(async () => {
            if (!CourseExam.accExam || !CourseExam.accStudent || CourseExam.accSubmitting) return;
            const now = JSON.stringify(CourseExam.accAnswers || []);
            if (now === CourseExam.lastDraftSent) return;
            try {
                const r = await apiFetch('/api/exam-draft', { method: 'POST', timeoutMs: 10000, body: JSON.stringify({ assignmentId: CourseExam.accExam.assignmentId, studentId: CourseExam.accStudent.User_ID, answers: CourseExam.accAnswers }) });
                CourseExam.lastDraftSent = now;
                if (r && r.closed) CourseExam.submittedByServer(null);   // already submitted (for example by the other device)
            } catch (e) { /* offline for a moment: try again in 30 seconds */ }
        }, 30000);
    },
    stopDraftSync: () => { clearInterval(CourseExam.draftTimer); CourseExam.draftTimer = null; },

    // The server already submitted this attempt (away too long, or another device signed in).
    submittedByServer: async (reason) => {
        if (!CourseExam.accExam) return;
        ExamSecure.end();
        CourseExam.stopDraftSync();
        CourseExam.stopTimer();
        if ('speechSynthesis' in window) window.speechSynthesis.cancel();
        try { localStorage.removeItem('acc_exam_draft_' + CourseExam.accExam.assignmentId); } catch (e) { /* storage blocked */ }
        document.getElementById('accessibleExamOverlay')?.classList.add('hidden');
        const callback = CourseExam.accOnComplete;
        CourseExam.accExam = null;
        CourseExam.accSubmitting = false;
        await UI.notice({ title: 'Exam submitted', tone: 'warning', message: reason === 'away' ? 'You were away from the exam for too long, so your exam was submitted automatically. Your lecturer can let you continue if this was a mistake.' : 'Your exam was already submitted.' });
        if (typeof callback === 'function') callback();
    },

    updateAccessibleAnsweredBadge: () => {
        const statusEl = document.getElementById('accExamAnsweredStatus');
        if (!statusEl || !CourseExam.accExam) return;
        const currentAns = CourseExam.accAnswers[CourseExam.accIndex];
        const answeredCount = CourseExam.accAnswers.filter(a => CourseExam.isAnswered(a)).length;
        const total = CourseExam.accExam.questions.length;

        if (CourseExam.isAnswered(currentAns)) {
            const shown = CourseExam.answerText(currentAns);
            statusEl.textContent = `${shown.length > 60 ? 'Answered' : `Selected: ${shown}`} (${answeredCount}/${total} Answered)`;
            statusEl.className = "text-sm sm:text-base font-black px-4 py-1 rounded-full bg-green-100 text-green-800 border-2 border-green-500";
        } else {
            statusEl.textContent = `Not Answered Yet (${answeredCount}/${total} Answered)`;
            statusEl.className = "text-sm sm:text-base font-bold px-4 py-1 rounded-full bg-white text-gray-600 border border-gray-300";
        }
    },

    renderAccessibleQuestion: (autoSpeak = true) => {
        if (!CourseExam.accExam) return;
        const questions = CourseExam.accExam.questions;
        const total = questions.length;
        const q = questions[CourseExam.accIndex];
        if (!q) return;

        const pct = ((CourseExam.accIndex + 1) / total) * 100;
        document.getElementById('accExamProgressBar').style.width = `${pct}%`;

        const bonusBadge = q.isBonus
            ? ` <span class="ml-2 px-3 py-0.5 bg-amber-300 text-amber-950 rounded-full text-sm sm:text-lg font-black uppercase">Bonus Question</span>`
            : '';
        const pointsBadge = q.points ? ` <span class="ml-2 px-3 py-0.5 bg-blue-50 text-blue-800 border border-blue-300 rounded-full text-sm sm:text-lg font-black">${q.points} point${q.points === 1 ? '' : 's'}</span>` : '';
        document.getElementById('accExamQuestionCounter').innerHTML = `Question ${CourseExam.accIndex + 1} of ${total}${bonusBadge}${pointsBadge}`;

        // Add tabindex="0" so the question text itself can receive focus naturally.
        document.getElementById('accExamQuestionText').setAttribute('tabindex', '0');
        document.getElementById('accExamQuestionText').textContent = q.question;

        CourseExam.updateAccessibleAnsweredBadge();

        const choicesContainer = document.getElementById('accExamChoicesContainer');
        const currentAnswer = CourseExam.accAnswers[CourseExam.accIndex];

        const SEL = 'acc-exam-sel w-full min-w-0 px-4 py-3 text-lg sm:text-xl font-bold bg-white text-gray-900 border-2 border-gray-300 rounded-xl focus:outline-none focus:border-blue-600';
        const options = (list, chosen) => `<option value="">- choose -</option>` + list.map(o => `<option value="${esc(o)}" ${o === chosen ? 'selected' : ''}>${esc(o)}</option>`).join('');
        const panel = (hint, inner) => `<div class="bg-white p-5 sm:p-6 rounded-2xl border-2 border-blue-300 shadow-sm space-y-3"><p class="text-lg font-bold text-blue-800">${hint}</p>${inner}</div>`;

        if (q.choices && q.choices.length > 0) {
            const multi = q.type === 'multi';
            const picked = multi && Array.isArray(currentAnswer) ? currentAnswer : [];
            const hint = multi
                ? `<p class="text-lg font-bold text-blue-800 px-1">Select all the correct answers${q.mode === 'all' ? ' (all or nothing)' : ''}. Tap a choice again to remove it.</p>`
                : '';
            choicesContainer.innerHTML = hint + q.choices.map((choiceText, idx) => {
                const letter = String.fromCharCode(65 + idx);
                const isSelected = multi ? picked.includes(choiceText) : currentAnswer === choiceText;
                return `
                    <button type="button"
                        class="acc-exam-choice-btn w-full text-left p-5 sm:p-6 rounded-2xl border-4 transition flex items-center justify-between gap-4 focus:outline-none focus:ring-4 focus:ring-blue-300 ${
                            isSelected
                                ? 'bg-blue-600 text-white border-blue-800 font-black shadow-xl'
                                : 'bg-white hover:bg-blue-50 text-gray-900 border-gray-300 font-bold'
                        }"
                        data-choice-index="${idx}"
                        role="${multi ? 'checkbox' : 'option'}"
                        ${multi ? `aria-checked="${isSelected}"` : `aria-selected="${isSelected}"`}>
                        <span class="text-xl sm:text-2xl leading-snug">
                            <span class="inline-block w-10 font-black ${isSelected ? 'text-white' : 'text-blue-700'}">${idx + 1} (${letter}).</span>
                            ${esc(choiceText)}
                        </span>
                        ${isSelected ? '<i class="fa-solid fa-circle-check text-2xl sm:text-3xl text-white flex-shrink-0"></i>' : ''}
                    </button>
                `;
            }).join('');
        } else if (q.type === 'enum') {
            const saved = Array.isArray(currentAnswer) ? currentAnswer : [];
            const boxes = Array.from({ length: q.itemCount }, (_, i) => `
                <div class="flex items-center gap-3">
                    <label for="accExamEnumInput${i}" class="w-10 shrink-0 text-right text-xl font-black text-blue-700">${i + 1}.</label>
                    <input type="text" id="accExamEnumInput${i}" data-i="${i}" value="${esc(saved[i] || '')}" autocomplete="off"
                        class="acc-exam-enum-input flex-1 min-w-0 px-4 py-3 text-xl sm:text-2xl font-bold bg-white text-gray-900 border-2 border-gray-300 rounded-xl focus:outline-none focus:border-blue-600"
                        placeholder="Item ${i + 1}">
                </div>`).join('');
            choicesContainer.innerHTML = panel(`List ${q.itemCount} item${q.itemCount === 1 ? '' : 's'}${q.ordered ? ', in the correct order' : ', in any order'}. Press Enter to go to the next box.`, boxes);
        } else if (q.type === 'order') {
            const saved = Array.isArray(currentAnswer) ? currentAnswer : [];
            const items = (q.items || []).map(it => `<li class="text-lg sm:text-xl font-bold text-gray-900">${esc(it)}</li>`).join('');
            const rows = Array.from({ length: (q.items || []).length }, (_, i) => `
                <div class="flex items-center gap-3">
                    <label for="accExamOrderSel${i}" class="w-24 shrink-0 text-right text-lg font-black text-blue-700">Position ${i + 1}</label>
                    <select id="accExamOrderSel${i}" data-i="${i}" aria-label="Position ${i + 1} of ${q.items.length}" class="${SEL}">${options(q.items, saved[i] || '')}</select>
                </div>`).join('');
            choicesContainer.innerHTML = panel(`Put these in the correct order${q.mode === 'all' ? ' (all or nothing)' : ''}:`, `<ul class="list-disc pl-8 space-y-1">${items}</ul>${rows}`);
        } else if (q.type === 'match') {
            const saved = Array.isArray(currentAnswer) ? currentAnswer : [];
            const rows = (q.lefts || []).map((left, i) => `
                <div class="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
                    <label for="accExamMatchSel${i}" class="sm:w-2/5 text-lg sm:text-xl font-black text-gray-900">${i + 1}. ${esc(left)}</label>
                    <select id="accExamMatchSel${i}" data-i="${i}" aria-label="Match for ${esc(left)}" class="${SEL}">${options(q.rights || [], saved[i] || '')}</select>
                </div>`).join('');
            choicesContainer.innerHTML = panel('Match each item on the left with its partner.', rows);
        } else if (q.type === 'essay') {
            choicesContainer.innerHTML = `
                <div class="bg-white p-5 sm:p-6 rounded-2xl border-2 border-blue-300 shadow-sm">
                    <label for="accExamEssayInput" class="block text-lg font-bold text-blue-800 mb-2">Write your answer. Your lecturer will score it.</label>
                    <textarea id="accExamEssayInput" rows="8" maxlength="10000" autocomplete="off"
                        class="w-full px-4 py-4 text-xl font-semibold bg-white text-gray-900 border-2 border-gray-300 rounded-xl focus:outline-none focus:border-blue-600"
                        placeholder="Type your answer here...">${esc(currentAnswer)}</textarea>
                </div>`;
        } else {
            const isNum = q.type === 'num';
            choicesContainer.innerHTML = `
                <div class="bg-white p-6 rounded-2xl border-2 border-blue-300 shadow-sm">
                    <label for="accExamTextAnswerInput" class="block text-lg font-bold text-blue-800 mb-2">${isNum ? 'Type the number and press Tab or Enter:' : 'Type your answer below and press Tab or Enter:'}</label>
                    <input type="text" id="accExamTextAnswerInput" ${isNum ? 'inputmode="decimal"' : ''} value="${esc(currentAnswer)}" autocomplete="off"
                        class="w-full px-4 py-4 text-2xl font-bold bg-white text-gray-900 border-2 border-gray-300 rounded-xl focus:outline-none focus:border-blue-600"
                        placeholder="${isNum ? 'Type a number...' : 'Type your answer here...'}">
                </div>
            `;
        }

        const isLastQuestion = CourseExam.accIndex === total - 1;
        document.getElementById('accExamPrevBtn').disabled = CourseExam.accIndex === 0;
        document.getElementById('accExamNextBtn').classList.toggle('hidden', isLastQuestion);
        document.getElementById('accExamSubmitBtn').classList.toggle('hidden', !isLastQuestion);

        document.getElementById('accExamBody').scrollTop = 0;

        if (autoSpeak) {
            CourseExam.readCurrentAccessibleQuestion();
        }
    },

    readCurrentAccessibleQuestion: () => {
        if (!CourseExam.accExam || !CourseExam.isVoiceUser()) return;
        const questions = CourseExam.accExam.questions;
        const total = questions.length;
        const q = questions[CourseExam.accIndex];
        if (!q) return;

        const currentAns = CourseExam.accAnswers[CourseExam.accIndex];
        let speech = "";

        if (CourseExam.isAnswered(currentAns)) {
            speech += "Answered question. ";
        }

        speech += `Question ${CourseExam.accIndex + 1} of ${total}. `;
        if (q.isBonus) {
            speech += `This is a bonus question. `;
        }
        speech += `${q.question}. `;

        if (CourseExam.isAnswered(currentAns)) {
            speech += `Your answer so far is ${CourseExam.answerText(currentAns)}. `;
        }

        if (q.choices && q.choices.length > 0) {
            if (q.type === 'multi') speech += `This question has more than one correct answer${q.mode === 'all' ? ', all or nothing' : ''}. Select every correct choice; select a choice again to remove it. `;
            speech += `The choices are: `;
            q.choices.forEach((c, idx) => {
                const letter = String.fromCharCode(65 + idx);
                speech += `Choice ${idx + 1}, ${letter}: ${c}. `;
            });
            speech += `Press R to repeat the question. Press Enter or Space for the selected answer. `;
        } else if (q.type === 'enum') {
            speech += `This is an enumeration question. List ${q.itemCount} item${q.itemCount === 1 ? '' : 's'}${q.ordered ? ', in the correct order' : ', in any order'}. There are ${q.itemCount} text boxes. Type an item, then press Enter to go to the next box. Press R to repeat the question. `;
        } else if (q.type === 'order') {
            speech += `This is an ordering question. Put these items in the correct order: ${(q.items || []).map((it, i) => `${i + 1}, ${it}`).join('. ')}. There is a list box for each position. Choose the item for position 1, then Tab to the next position. Press R to repeat the question. `;
        } else if (q.type === 'match') {
            speech += `This is a matching question. There are ${(q.lefts || []).length} items. Each has a list box. The partners to choose from are: ${(q.rights || []).join('. ')}. The items are: ${(q.lefts || []).map((l, i) => `${i + 1}, ${l}`).join('. ')}. Press R to repeat the question. `;
        } else if (q.type === 'essay') {
            speech += `This is an essay question. Type your answer in the large text box. Your lecturer will score it. Press R to repeat the question. `;
        } else if (q.type === 'num') {
            speech += `This is a numeric question. Please type a number in the text box. Press R to repeat the question. `;
        } else {
            speech += `This is an identification question. Please type your answer in the text box. Press R to repeat the question. `;
        }

        const isLast = CourseExam.accIndex === total - 1;
        if (isLast) {
            speech += `You are on the final question. Double press Enter or Space to submit the exam.`;
        } else {
            speech += `Double press Enter or Space to go to the next question.`;
        }

        document.getElementById('accExamLiveFeedback').textContent = CourseExam.isAnswered(currentAns)
            ? `Current Answer: ${CourseExam.answerText(currentAns)}`
            : `Listening... Choose an option or press 1 to ${q.choices?.length || 4}.`;

        CourseExam.speak(speech);
    },

    selectAccessibleChoice: (choiceIndex) => {
        if (!CourseExam.accExam) return;
        const q = CourseExam.accExam.questions[CourseExam.accIndex];
        if (!q || !q.choices || choiceIndex < 0 || choiceIndex >= q.choices.length) return;

        const chosenText = q.choices[choiceIndex];
        let speechAnswer = chosenText;
        let removed = false;
        if (q.type === 'multi') {
            const had = Array.isArray(CourseExam.accAnswers[CourseExam.accIndex]) ? CourseExam.accAnswers[CourseExam.accIndex].slice() : [];
            removed = had.includes(chosenText);
            const next = removed ? had.filter(x => x !== chosenText) : had.concat(chosenText);
            CourseExam.accAnswers[CourseExam.accIndex] = next.length ? next : '';
            speechAnswer = chosenText;
        } else {
            CourseExam.accAnswers[CourseExam.accIndex] = chosenText;
        }

        localStorage.setItem('acc_exam_draft_' + CourseExam.accExam.assignmentId, JSON.stringify(CourseExam.accAnswers));
        CourseExam.renderAccessibleQuestion(false);
        // keep the keyboard on the choice that was just pressed
        document.querySelector(`.acc-exam-choice-btn[data-choice-index="${choiceIndex}"]`)?.focus({ preventScroll: true });

        if (!CourseExam.isVoiceUser()) return;

        const total = CourseExam.accExam.questions.length;
        const navHint = CourseExam.accIndex < total - 1
            ? "Double press Enter or Space to go to the next question."
            : "This is the last question. Double press Enter or Space to submit the exam.";

        const confirmSpeech = q.type === 'multi'
            ? `${removed ? 'Removed' : 'Selected'} ${speechAnswer}. ${CourseExam.answerText(CourseExam.accAnswers[CourseExam.accIndex]) ? `You have selected ${CourseExam.answerText(CourseExam.accAnswers[CourseExam.accIndex])}.` : 'Nothing is selected.'} ${navHint}`
            : `You have selected ${chosenText} as your answer. ${navHint}`;
        document.getElementById('accExamLiveFeedback').textContent = confirmSpeech;
        CourseExam.speak(confirmSpeech);
    },

    navigateAccessible: (dir) => {
        if (!CourseExam.accExam) return;
        const total = CourseExam.accExam.questions.length;
        const nextIdx = CourseExam.accIndex + dir;

        if (nextIdx < 0) {
            CourseExam.speak("You are already on Question 1.");
            return;
        }
        if (nextIdx >= total) {
            CourseExam.speak("You have reached the last question. Press the Submit Exam button to finish and record your score.");
            return;
        }

        CourseExam.accIndex = nextIdx;
        CourseExam.renderAccessibleQuestion(true);
    },

    submitAccessibleExam: async (force = false, reason = null) => {
        if (!CourseExam.accExam || !CourseExam.accStudent || CourseExam.accSubmitting) return;

        const unanswered = CourseExam.accAnswers
            .map((a, i) => (!CourseExam.isAnswered(a) ? i + 1 : null))
            .filter(Boolean);

        if (force) CourseExam.stopTimer();
        let promptMsg = `Are you sure you want to submit ${CourseExam.accExam.examTitle}?`;
        if (unanswered.length > 0) {
            promptMsg = `You have ${unanswered.length} unanswered question(s): Question ${unanswered.join(', ')}. Do you still want to submit your exam now?`;
        }

        if (!force) CourseExam.speak(promptMsg);
        if (!force) ExamSecure.pause();
        const confirmed = force ? true : await UI.confirm({ title: 'Submit your exam?', message: promptMsg, confirmText: 'Submit', cancelText: 'Keep working' });
        if (!force) ExamSecure.resume();
        if (!confirmed) {
            CourseExam.speak("Submission cancelled. You may continue reviewing your answers.");
            return;
        }

        CourseExam.accSubmitting = true;
        const submitBtn = document.getElementById('accExamSubmitBtn');
        const originalHtml = submitBtn.innerHTML;
        submitBtn.disabled = true;
        submitBtn.innerHTML = '<i class="fa-solid fa-spinner fa-spin mr-2"></i> Submitting...';
        CourseExam.speak("Submitting your exam and recording your score. Please wait.");

        try {
            const res = await apiFetch('/api/submit-accessible-exam', {
                method: 'POST',
                body: JSON.stringify({
                    assignmentId: CourseExam.accExam.assignmentId,
                    studentId: CourseExam.accStudent.User_ID,
                    answers: CourseExam.accAnswers,
                    reason: reason || (force ? 'time' : null)
                })
            });
            ExamSecure.end();
            CourseExam.stopDraftSync();

            localStorage.removeItem('acc_exam_draft_' + CourseExam.accExam.assignmentId);
            CourseExam.stopTimer();

            const essayNote = res.essayPending > 0 ? ` ${res.essayPending} essay answer${res.essayPending === 1 ? ' is' : 's are'} waiting for your lecturer to score, so your score can still go up.` : '';
            const resultSpeech = `Exam submitted successfully! Your regular score is ${res.rawScore}, plus ${res.bonusScore} bonus points. Your final recorded score is ${res.finalScore} out of ${res.maxScore}. This score has been automatically recorded in your class assessment.${essayNote}`;

            document.getElementById('accExamLiveFeedback').innerHTML = `
                <div class="text-green-700 font-black text-2xl mb-1">Exam Submitted! Final Score: ${res.finalScore} / ${res.maxScore}</div>
                <div class="text-sm text-gray-700">Regular Score: ${res.rawScore} | Bonus Points: +${res.bonusScore} (Capped at ${res.maxScore})${essayNote ? `<br>${esc(essayNote.trim())}` : ''}</div>
            `;
            CourseExam.speak(resultSpeech);

            await UI.notice({
                title: force ? 'Exam submitted automatically' : 'Exam submitted', tone: 'success',
                message: (reason === 'focus-lost' ? 'You were away from the exam for too long, so your exam was submitted automatically.\n\n' : reason === 'camera-off' ? 'The camera was turned off, so your answers were submitted automatically.\n\n' : force ? 'Time is up. Your answers were submitted automatically.\n\n' : '') + resultSpeech
            });

            document.getElementById('accessibleExamOverlay').classList.add('hidden');
            const callback = CourseExam.accOnComplete;
            CourseExam.accExam = null;
            CourseExam.accSubmitting = false;

            if (typeof callback === 'function') {
                callback();
            }
        } catch (err) {
            CourseExam.accSubmitting = false;
            // Leaving the exam must still reach the server: try again until it does (the student may be offline for a moment).
            if ((reason === 'focus-lost' || reason === 'camera-off') && CourseExam.accExam && (CourseExam.leaveRetries = (CourseExam.leaveRetries || 0) + 1) <= 20) {
                setTimeout(() => CourseExam.submitAccessibleExam(true, reason), 2000);
                return;
            }
            CourseExam.leaveRetries = 0;
            const errMsg = "Failed to submit exam: " + err.message;
            document.getElementById('accExamLiveFeedback').textContent = errMsg;
            CourseExam.speak(errMsg);
            await UI.notice({ title: 'Could not submit', message: errMsg, tone: 'error' });
        } finally {
            if (submitBtn) {
                submitBtn.disabled = false;
                submitBtn.innerHTML = originalHtml;
            }
        }
    }
};
