// js/course-exam-present.js
// Lecturer presentation mode (one question at a time).
// A slice of the CourseExam object (js/course-exam.js merges it in); methods call CourseExam.x at run time.
import { apiFetch } from './globals.js';
import { UI } from './ui-feedback.js';
import { fromExamData, typeKey, pointsOf } from './exam-builder-model.js';
import { escapeHtml as esc } from './html-utils.js';

import { CourseExam } from './course-exam.js';

export const ExamPresentMethods = {
    // ---------- Lecturer Presentation Mode ----------

    // A saved row as a builder question (to reuse its type and points rules).
    builderRow: (row) => fromExamData([row])[0],
    pointsOfRow: (row) => pointsOf(fromExamData([row])[0]),

    // Shows the items of an ordering or matching question out of order. Fixed per question so it does not change on redraw.
    scramble: (items, seed) => {
        const a = items.map(String);
        if (a.length < 2) return a;
        const out = a.slice();
        for (let i = out.length - 1; i > 0; i--) {
            const j = (seed * 7 + i * 5 + 3) % (i + 1);
            [out[i], out[j]] = [out[j], out[i]];
        }
        return out.every((v, i) => v === a[i]) ? out.slice(1).concat(out[0]) : out;
    },


    // The "..." menu of an exam card: a bottom sheet on phones, a small panel on larger screens. The rows are copies of the
    // buttons kept (hidden) in the card, so the existing click handlers do the work and no behaviour is duplicated.
    openActionSheet: (btn) => {
        const panel = btn.parentElement.querySelector('.exam-more-panel');
        if (!panel) return;
        const rows = [...panel.querySelectorAll('button')].map(b => {
            const row = b.cloneNode(true);
            const danger = b.classList.contains('delete-exam-btn');
            row.className = `${b.className.split(' ').filter(c => /-btn$/.test(c)).join(' ')} w-full min-h-[48px] flex items-center gap-3 px-3 rounded-lg text-left text-sm font-bold ${danger ? 'text-red-700 hover:bg-red-50' : 'text-gray-800 hover:bg-gray-100'}`;
            row.querySelectorAll('i').forEach(i => { i.classList.remove('mr-1'); i.classList.add('w-5', 'text-center'); });
            return { row, danger };
        });
        const title = btn.closest('[data-exam-card]')?.dataset.examTitle || 'Exam actions';
        const o = UI.overlay({
            id: 'examActionSheet', label: `Actions for ${title}`, z: 160, padClass: 'p-0 sm:p-4', alignClass: 'items-end sm:items-center',
            panelClass: 'bg-white sm:max-w-sm rounded-t-2xl sm:rounded-xl shadow-xl p-2 pb-4',
            html: `<div class="flex items-center justify-between px-3 py-2"><h3 class="font-black text-gray-900 text-sm truncate"></h3>
                <button type="button" data-overlay-close class="min-w-[44px] min-h-[44px] rounded-lg text-gray-500 hover:bg-gray-100" aria-label="Close"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div><div data-sheet-rows class="flex flex-col"></div>`
        });
        o.panel.querySelector('h3').textContent = title;
        const host = o.panel.querySelector('[data-sheet-rows]');
        rows.forEach(({ row, danger }) => {
            if (danger) { const hr = document.createElement('div'); hr.className = 'my-1 border-t border-gray-100'; host.appendChild(hr); }
            host.appendChild(row);
        });
        // Any row closes the sheet; the card handler (document level) still receives the same click.
        host.addEventListener('click', (ev) => { if (ev.target.closest('button')) setTimeout(o.close, 0); });
    },

    // Leaving the presentation goes back to the exam menu it was started from.
    closePresentation: () => {
        document.getElementById('examPresentationOverlay')?.classList.add('hidden');
        document.getElementById('examManagerModal')?.classList.remove('hidden');
        CourseExam.showMainManagerView();
    },

    startPresentation: async (examId, title) => {
        document.getElementById('examManagerModal').classList.add('hidden');
        const overlay = document.getElementById('examPresentationOverlay');
        document.getElementById('examPresentationTitle').textContent = title;
        overlay.classList.remove('hidden');

        try {
            const data = await apiFetch(`/api/exam-data?examId=${examId}`);
            CourseExam.quizData = JSON.parse(data.exam.ExamData);
            CourseExam.current = 0;
            CourseExam.revealed = false;
            CourseExam.buildTabs();
            CourseExam.render();
        } catch (err) {
            UI.error("Failed to load exam data: " + err.message);
            CourseExam.closePresentation();
        }
    },

    buildTabs: () => {
        const tabsEl = document.getElementById('examTabs');
        tabsEl.innerHTML = '';

        const uniqueParts = [...new Set(CourseExam.quizData.map(d => d[0]))].sort((a, b) => a - b);

        uniqueParts.forEach((p) => {
            const b = document.createElement("button");
            b.className = "exam-tab";
            b.textContent = `Part ${p + 1}`;
            b.onclick = () => {
                const idx = CourseExam.quizData.findIndex(d => d[0] === p);
                if (idx !== -1) {
                    CourseExam.current = idx;
                    CourseExam.revealed = false;
                    CourseExam.render();
                }
            };
            tabsEl.appendChild(b);
        });
    },

    setAnswer: (show) => {
        CourseExam.revealed = show;
        if (!CourseExam.quizData[CourseExam.current]) return;
        const [, , choices, ans] = CourseExam.quizData[CourseExam.current];

        const answerEl = document.getElementById('examAnswer');
        const revealBtn = document.getElementById('examRevealBtn');
        const choicesEl = document.getElementById('examChoices');

        answerEl.classList.toggle("open", show);
        revealBtn.textContent = show ? "Hide answer" : "Show answer";

        if (choices && choices.length > 0) {
            const right = (c) => (Array.isArray(ans) ? ans.includes(c) : c === ans);
            [...choicesEl.children].forEach((el, i) => {
                el.classList.toggle("correct", show && right(choices[i]));
                el.classList.toggle("dim", show && !right(choices[i]));
            });
        }

        if (show) answerEl.scrollIntoView({ block: "nearest", behavior: "smooth" });
    },

    toggleAnswer: () => {
        CourseExam.setAnswer(!CourseExam.revealed);
    },

    navigate: (dir) => {
        const total = CourseExam.quizData.length;
        CourseExam.current = Math.min(total - 1, Math.max(0, CourseExam.current + dir));
        CourseExam.render();
    },

    restart: () => {
        CourseExam.current = 0;
        CourseExam.render();
    },

    render: () => {
        if (!CourseExam.quizData || CourseExam.quizData.length === 0) return;

        const dataRow = CourseExam.quizData[CourseExam.current];
        const part = dataRow[0];
        const q = dataRow[1];
        const choices = dataRow[2] || [];
        const ans = dataRow[3];
        const expl = dataRow[4];
        const isBonus = Boolean(dataRow[5]);

        const total = CourseExam.quizData.length;
        const inPart = CourseExam.quizData.filter(d => d[0] === part);
        const posInPart = CourseExam.quizData.slice(0, CourseExam.current + 1).filter(d => d[0] === part).length;

        const tabsEl = document.getElementById('examTabs');
        [...tabsEl.children].forEach((t) => {
            const targetPart = parseInt(t.textContent.replace('Part ', ''), 10) - 1;
            t.classList.toggle("active", targetPart === part);
        });

        const counterEl = document.getElementById('examCounter');
        const bonusTag = isBonus ? ` &nbsp;<span style="background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:6px;font-weight:800;font-size:0.9rem;">BONUS</span>` : '';
        const kind = typeKey(CourseExam.builderRow(dataRow));
        const tagStyle = 'background:#e0e7ff;color:#3730a3;padding:2px 8px;border-radius:6px;font-weight:800;font-size:0.9rem;';
        const tagText = {
            multi: 'SELECT ALL THAT APPLY', multia: 'SELECT ALL (ALL OR NOTHING)', match: 'MATCHING', order: 'ORDERING', ordera: 'ORDERING (ALL OR NOTHING)',
            num: 'NUMERIC', essay: 'ESSAY'
        }[kind] || ((kind === 'enum' || kind === 'enumo') ? `LIST ${(Array.isArray(dataRow[3]) ? dataRow[3] : []).length} ITEMS${dataRow[7] ? ' IN ORDER' : ''}` : '');
        const pts = CourseExam.pointsOfRow(dataRow);
        const enumTag = (tagText ? ` &nbsp;<span style="${tagStyle}">${tagText}</span>` : '')
            + (pts !== 1 ? ` &nbsp;<span style="${tagStyle}">${pts} PTS</span>` : '');
        counterEl.innerHTML = `<span class="num">${CourseExam.current + 1}</span><span class="of">of ${total} &nbsp;|&nbsp; ${posInPart} of ${inPart.length} in this part${enumTag}${bonusTag}</span>`;

        document.getElementById('examQuestion').textContent = q;

        const choicesEl = document.getElementById('examChoices');
        choicesEl.innerHTML = "";

        let choicesClass = "exam-choices";
        const shownCount = (kind === 'match' || kind === 'order' || kind === 'ordera') ? (Array.isArray(ans) ? ans.length : 0) : choices.length;
        if (shownCount === 2) choicesClass += " two";
        else if (shownCount >= 6) choicesClass += " many";
        choicesEl.className = choicesClass;

        const shown = kind === 'match'
            ? (Array.isArray(ans) ? ans : []).map((p, i) => `${i + 1}. ${p[0]}`)
            : (kind === 'order' || kind === 'ordera')
                ? CourseExam.scramble(Array.isArray(ans) ? ans : [], CourseExam.current)
                : choices;
        shown.forEach(c => {
            const div = document.createElement("div");
            div.className = "exam-choice";
            div.textContent = c;
            choicesEl.appendChild(div);
        });
        if (kind === 'match') {
            const pool = (Array.isArray(ans) ? ans.map(p => p[1]) : []).concat((dataRow[8] && dataRow[8].extra) || []);
            const note = document.createElement("div");
            note.className = "exam-expl";
            note.style.gridColumn = "1 / -1";
            note.textContent = 'Partners: ' + CourseExam.scramble(pool, CourseExam.current).join('  |  ');
            choicesEl.appendChild(note);
        }

        const answerEl = document.getElementById('examAnswer');
        const explanationHTML = expl ? `<div class="exam-expl">${esc(expl)}</div>` : "";
        const list = (items, ordered) => `<ol style="margin:0.25rem 0 0 1.4rem;padding:0;list-style:${ordered ? 'decimal' : 'disc'};">${items.map(i => `<li>${i}</li>`).join('')}</ol>`;
        let label = 'Answer';
        let answerHtml;
        if (kind === 'enum' || kind === 'enumo') {
            const items = Array.isArray(ans) ? ans : String(ans ?? '').split('|');
            answerHtml = list(items.map(i => esc(String(i).trim())), dataRow[7]) + (dataRow[7] ? '' : '<div class="exam-expl" style="margin-top:0.4rem;">Any order</div>');
            if (dataRow[7]) label = 'Answer (in order)';
        } else if (kind === 'order' || kind === 'ordera') {
            answerHtml = list((Array.isArray(ans) ? ans : []).map(i => esc(String(i))), true);
            label = 'Correct order';
        } else if (kind === 'match') {
            answerHtml = list((Array.isArray(ans) ? ans : []).map(p => `${esc(p[0])} &rarr; <b>${esc(p[1])}</b>`), false);
            label = 'Pairs';
        } else if (kind === 'multi' || kind === 'multia') {
            answerHtml = list((Array.isArray(ans) ? ans : []).map(i => esc(String(i))), false);
            label = 'Correct answers';
        } else if (kind === 'num') {
            const tol = Number(dataRow[8] && dataRow[8].tol) || 0;
            answerHtml = esc(ans) + (tol > 0 ? ` <span style="font-weight:600;">&plusmn; ${esc(tol)}</span>` : '');
        } else if (kind === 'essay') {
            answerHtml = ans ? esc(ans) : 'Scored by the lecturer.';
            label = 'Model answer';
        } else {
            answerHtml = esc(ans);
        }
        answerEl.innerHTML = `<span class="label">${label}</span>${answerHtml}${explanationHTML}`;

        document.getElementById('examBar').style.width = ((CourseExam.current + 1) / total * 100) + "%";
        document.getElementById('examPrevBtn').disabled = CourseExam.current === 0;
        document.getElementById('examNextBtn').disabled = CourseExam.current === total - 1;

        CourseExam.setAnswer(false);
        document.getElementById('examBodyEl').scrollTop = 0;
    }
};
