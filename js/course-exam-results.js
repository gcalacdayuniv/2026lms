// js/course-exam-results.js
// Exam Results, Essay marking and Export.
// A slice of the CourseExam object (js/course-exam.js merges it in); methods call CourseExam.x at run time.
import { apiFetch, AppState, apiPost } from './globals.js';
import { UI } from './ui-feedback.js';
import { escapeHtml as esc } from './html-utils.js';
import { csvCell, downloadCsv } from './download-utils.js';
import { emptyState } from './empty-state.js';

import { CourseExam } from './course-exam.js';

export const ExamResultsMethods = {
    // ---------- Results ----------

    resultsData: null,
    resultsOnlyReview: false,
    resultsSort: 'hardest',

    openResultsView: async (classExamId, title) => {
        ['examManagerMainView', 'examClassAssignView', 'examBonusView', 'examEssayView'].forEach(id => document.getElementById(id)?.classList.add('hidden'));
        document.getElementById('examResultsView').classList.remove('hidden');
        document.getElementById('erTitle').textContent = title;
        const body = document.getElementById('erBody');
        body.innerHTML = '<div class="text-center py-10 text-gray-500"><i class="fa-solid fa-spinner fa-spin text-2xl"></i></div>';
        try {
            const data = await apiFetch(`/api/exam-results?classExamId=${encodeURIComponent(classExamId)}&_t=${Date.now()}`);
            CourseExam.resultsData = { classExamId, title, ...data };
            CourseExam.resultsSort = 'hardest';
            CourseExam.resultsOnlyReview = false;
            CourseExam.renderResults();
        } catch (err) {
            body.innerHTML = `<div class="text-red-500 font-bold text-sm text-center py-4">${esc(err.message)}</div>`;
        }
    },

    adjustQuestion: async (btn) => {
        const d = CourseExam.resultsData;
        if (!d) return;
        const { index, action, no } = btn.dataset;
        if (action !== 'none') {
            const ok = await UI.confirm({
                title: action === 'credit' ? 'Give everyone credit' : 'Drop question',
                message: action === 'credit'
                    ? `Every student gets full points for question ${no}. All submitted scores are recalculated.`
                    : `Question ${no} is removed from scoring and the rest of the exam is scaled to the same maximum. All submitted scores are recalculated.`,
                confirmText: action === 'credit' ? 'Give credit' : 'Drop it',
                danger: action === 'drop'
            });
            if (!ok) return;
        }
        try {
            const res = await apiPost('/api/exam-adjust', { classExamId: d.classExamId, index: Number(index), action });
            if (!res.success) throw new Error(res.error || 'Could not change the question.');
            UI.success(`Scores recalculated (${res.regraded}).`);
            await CourseExam.openResultsView(d.classExamId, d.title);
        } catch (err) {
            UI.error(err.message || 'Could not change the question.');
        }
    },

    renderResults: () => {
        const d = CourseExam.resultsData;
        const body = document.getElementById('erBody');
        if (!d || !body) return;
        const sm = d.summary || {};
        const fmt = (v, suffix = '') => (v === null || v === undefined ? '-' : `${v}${suffix}`);

        if (!d.submitted) {
            body.innerHTML = `<div class="text-center py-12 text-sm text-gray-500"><i class="fa-regular fa-hourglass-half text-3xl text-gray-300"></i><p class="mt-2 font-bold text-gray-600">No results yet</p><p class="text-xs">${d.assigned} student${d.assigned === 1 ? ' is' : 's are'} enabled and none has submitted.</p></div>`;
            return;
        }

        const tile = (label, value, sub = '') => `<div class="bg-white border border-gray-200 rounded-xl p-3 text-center"><div class="text-[10px] font-bold uppercase tracking-wider text-gray-500">${label}</div><div class="text-xl font-black text-gray-900 mt-0.5">${value}</div>${sub ? `<div class="text-[10px] text-gray-500">${sub}</div>` : ''}</div>`;
        const releaseRow = `<label class="flex items-center gap-2 bg-white border border-gray-200 rounded-xl px-3 py-2 text-sm font-bold text-gray-700 cursor-pointer"><input type="checkbox" id="erReleaseToggle" class="w-4 h-4" ${d.release ? 'checked' : ''}> Let students review their answers and the right answers</label>`;
        const tiles = `
            <div class="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                ${tile('Submitted', `${d.submitted}/${d.assigned}`, d.scanned ? `${d.scanned} scanned` : '')}
                ${tile('Average', fmt(sm.mean, '%'))}
                ${tile('Median', fmt(sm.median, '%'))}
                ${tile('Highest / Lowest', `${fmt(sm.high, '%')} / ${fmt(sm.low, '%')}`)}
                ${tile('Passed', fmt(sm.passRate, '%'), `${sm.passPercent}% or more`)}
                ${tile('Average time', d.avgMinutes === null ? '-' : `${d.avgMinutes} min`, d.timeLimit ? `limit ${d.timeLimit} min` : 'no limit')}
            </div>`;

        const top = Math.max(1, ...sm.buckets);
        const bars = sm.buckets.map((n, i) => `
            <div class="flex-1 flex flex-col items-center justify-end min-w-0" title="${i * 10}-${i === 9 ? 100 : i * 10 + 9}%: ${n} student${n === 1 ? '' : 's'}">
                <span class="text-[10px] font-bold text-gray-600">${n || ''}</span>
                <div class="w-full rounded-t ${i < 6 ? 'bg-rose-300' : 'bg-teal-400'}" style="height:${Math.max(n ? 6 : 2, (n / top) * 90)}px"></div>
                <span class="text-[9px] text-gray-500 mt-0.5">${i * 10}</span>
            </div>`).join('');
        const distribution = `
            <div class="bg-white border border-gray-200 rounded-xl p-3">
                <div class="text-xs font-black text-gray-700 uppercase tracking-wider mb-2">Score spread <span class="font-medium normal-case text-gray-500">(students per 10% band)</span></div>
                <div class="flex items-end gap-1 h-28" role="img" aria-label="Score spread. ${sm.buckets.map((n, i) => `${i * 10} to ${i * 10 + 10} percent: ${n}`).join('. ')}">${bars}</div>
            </div>`;

        const labelFor = (q) => {
            if (q.avgPct === null) return '';
            if (q.avgPct < 40) return '<span class="text-[10px] font-black px-1.5 py-0.5 rounded bg-red-100 text-red-800 border border-red-200">Hard</span>';
            if (q.avgPct >= 85) return '<span class="text-[10px] font-black px-1.5 py-0.5 rounded bg-green-100 text-green-800 border border-green-200">Easy</span>';
            return '';
        };
        const barColor = (p) => (p === null ? 'bg-gray-300' : p < 40 ? 'bg-red-400' : p < 70 ? 'bg-amber-400' : 'bg-teal-500');
        const typeName = { mc: 'Multiple choice', multi: 'Multiple answer', tf: 'True/False', id: 'Identification', num: 'Numeric', enum: 'Enumeration', order: 'Ordering', match: 'Matching', essay: 'Essay' };
        const pctBar = (p, color) => `<div class="h-2 bg-gray-100 rounded overflow-hidden"><div class="h-full ${color}" style="width:${p || 0}%"></div></div>`;

        const detail = (q) => {
            if (q.options) {
                return `<div class="mt-2 space-y-1">${q.options.map(o => `
                    <div class="flex items-center gap-2 text-[11px]">
                        <span class="w-40 sm:w-56 shrink-0 truncate ${o.correct ? 'font-black text-green-700' : 'text-gray-700'}" title="${esc(o.text)}">${o.correct ? '<i class="fa-solid fa-check mr-1" aria-hidden="true"></i>' : ''}${esc(o.text)}</span>
                        <div class="flex-1">${pctBar(o.pct, o.correct ? 'bg-green-500' : 'bg-gray-400')}</div>
                        <span class="w-16 text-right text-gray-600">${o.count} (${fmt(o.pct, '%')})</span>
                    </div>`).join('')}</div>`;
            }
            if (q.commonWrong && q.commonWrong.length) {
                return `<div class="mt-2 text-[11px] text-gray-700"><span class="font-bold">Common wrong answers:</span> ${q.commonWrong.map(w => `"${esc(w.text)}" (${w.count})`).join(', ')}</div>`;
            }
            if (q.parts) {
                return `<div class="mt-2 space-y-1">${q.parts.map(p => `
                    <div class="flex items-center gap-2 text-[11px]">
                        <span class="w-40 sm:w-56 shrink-0 truncate text-gray-700" title="${esc(p.label)}">${esc(p.label)}</span>
                        <div class="flex-1">${pctBar(p.pct, barColor(p.pct))}</div>
                        <span class="w-12 text-right text-gray-600">${fmt(p.pct, '%')}</span>
                    </div>`).join('')}</div>`;
            }
            if (q.type === 'essay') {
                return `<div class="mt-2 text-[11px] text-gray-700">${q.marked} of ${q.submitted} essay${q.submitted === 1 ? '' : 's'} marked${q.avgPct === null ? '' : `, average ${q.avgPct}% of ${q.points} points`}.</div>`;
            }
            return '';
        };

        const flagText = { hard: 'Very hard: check the key', easy: 'Very easy', negative: 'Top students did worse than weak ones: check the key', weak: 'Does not separate strong from weak students' };
        const analysisHtml = (q) => {
            if (q.type === 'essay') return '';
            const flags = (q.flags || []).map(f => `<span class="text-[10px] font-bold px-1.5 py-0.5 rounded ${f === 'negative' || f === 'hard' ? 'bg-red-100 text-red-800 border border-red-200' : 'bg-amber-100 text-amber-800 border border-amber-200'}">${flagText[f]}</span>`).join(' ');
            const disc = q.discrimination === null || q.discrimination === undefined ? 'needs 8+ students' : q.discrimination;
            const state = q.adjustment === 'credit' ? '<span class="text-[11px] font-bold text-indigo-700">Everyone gets full credit</span>'
                : q.adjustment === 'drop' ? '<span class="text-[11px] font-bold text-indigo-700">Dropped: not counted</span>' : '';
            const btn = (action, label, cls) => `<button type="button" class="er-adjust-btn px-2 py-1 rounded text-[11px] font-bold border ${cls}" data-index="${q.index}" data-action="${action}" data-no="${q.no}">${label}</button>`;
            const buttons = q.adjustment
                ? btn('none', 'Undo', 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50')
                : btn('credit', 'Give everyone credit', 'bg-white text-indigo-700 border-indigo-300 hover:bg-indigo-50') + btn('drop', 'Drop question', 'bg-white text-red-700 border-red-300 hover:bg-red-50');
            return `<div class="mt-2 flex flex-wrap items-center gap-2">
                <span class="text-[11px] text-gray-600">Discrimination: <b>${disc}</b></span>${flags}${state}
                <span class="ml-auto flex gap-1.5">${buttons}</span></div>`;
        };

        const list = d.questions.map((q, i) => ({ ...q, no: i + 1 }));
        if (CourseExam.resultsSort === 'hardest') list.sort((a, b) => (a.avgPct ?? 101) - (b.avgPct ?? 101));
        const sortBtn = (key, label) => `<button type="button" data-sort="${key}" class="er-sort-btn px-2.5 py-1 text-[11px] font-bold rounded ${CourseExam.resultsSort === key ? 'bg-teal-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}" aria-pressed="${CourseExam.resultsSort === key}">${label}</button>`;
        const questionCards = list.map(q => `
            <div class="bg-white border border-gray-200 rounded-xl p-3">
                <div class="flex flex-wrap items-start justify-between gap-2">
                    <div class="text-sm font-bold text-gray-800 min-w-0 break-words"><span class="text-gray-400">${q.no}.</span> ${esc(q.question)}${q.isBonus ? ' <span class="text-amber-700 text-[11px]">(bonus)</span>' : ''}</div>
                    <div class="flex items-center gap-1.5 shrink-0">${labelFor(q)}<span class="text-[10px] text-gray-500">${typeName[q.type] || q.type} &bull; ${q.points} pt${q.points === 1 ? '' : 's'}</span></div>
                </div>
                <div class="mt-2 flex items-center gap-2">
                    <div class="flex-1">${pctBar(q.avgPct, barColor(q.avgPct))}</div>
                    <span class="text-xs font-black text-gray-800 w-28 text-right">${fmt(q.avgPct, '%')} average</span>
                </div>
                <div class="mt-1 text-[11px] text-gray-500">${q.fullPct === null ? '' : `${q.fullPct}% got it fully right. `}${q.answered} of ${q.submitted} answered.</div>
                ${analysisHtml(q)}
                ${detail(q)}
            </div>`).join('');

        const reviewCell = (s) => s.review && s.review.level !== 'none'
            ? `<span class="inline-block text-[10px] font-black px-1.5 py-0.5 rounded ${s.review.level === 'high' ? 'bg-red-100 text-red-800 border border-red-300' : 'bg-amber-100 text-amber-800 border border-amber-300'}">${s.review.level === 'high' ? 'Review' : 'Check'}</span><ul class="mt-0.5 text-[10px] text-gray-600 list-disc pl-3.5">${s.review.reasons.map(r => `<li>${esc(r)}</li>`).join('')}</ul>`
            : '<span class="text-gray-400">-</span>';
        const shownStudents = CourseExam.resultsOnlyReview ? d.students.filter(s => s.review && s.review.level !== 'none') : d.students;
        const rows = shownStudents.map(s => `
            <tr class="border-t border-gray-100">
                <td class="px-2 py-1.5 font-bold text-gray-800">${esc(s.name)} <span class="font-normal text-gray-500">${esc(s.studentNumber)}</span></td>
                <td class="px-2 py-1.5 ${s.status === 'Completed' || s.status === 'Scanned' ? 'text-green-700' : 'text-gray-500'}">${esc(s.status)}${s.submitReason === 'away' ? '<div class="text-[10px] font-bold text-red-700">Away too long: auto-submitted</div>' : s.submitReason === 'session-takeover' ? '<div class="text-[10px] font-bold text-red-700">Signed in on another device: auto-submitted</div>' : s.submitReason === 'focus-lost' ? '<div class="text-[10px] font-bold text-red-700">Left the exam screen: auto-submitted</div>' : s.submitReason === 'camera-off' ? '<div class="text-[10px] font-bold text-red-700">Camera turned off: auto-submitted</div>' : ''}${s.submitReason && s.submitReason !== 'time' ? `<button type="button" class="er-continue-btn mt-0.5 mr-2 text-[11px] font-bold text-emerald-700 underline" data-student-id="${esc(s.studentId)}" data-name="${esc(s.name)}">Let continue</button>` : ''}${s.photos ? `<button type="button" class="er-photos-btn mt-0.5 text-[11px] font-bold text-blue-700 underline" data-student-id="${esc(s.studentId)}" data-name="${esc(s.name)}"><i class="fa-solid fa-camera mr-1" aria-hidden="true"></i>${AppState.user.isAdmin ? `Photos (${s.photos})` : 'Face photo'}</button>` : ''}</td>
                <td class="px-2 py-1.5 text-right">${s.score === null ? '-' : `${s.score} / ${s.max}`}${s.recorded != null ? `<div class="text-[10px] font-bold text-blue-700" title="Class record score: bonus points and extra points carried in from another assessment are included">Recorded: ${s.recorded}${s.recordedMax != null ? ` / ${s.recordedMax}` : ''}</div>` : ''}</td>
                <td class="px-2 py-1.5 text-right font-bold">${fmt(s.percent, '%')}</td>
                <td class="px-2 py-1.5 text-right">${s.minutes === null ? '-' : s.minutes + ' min'}</td>
                <td class="px-2 py-1.5 min-w-[9rem]">${reviewCell(s)}</td>
            </tr>`).join('') || '<tr><td colspan="6" class="px-2 py-4 text-center text-gray-500">No student needs review.</td></tr>';

        body.innerHTML = `
            ${releaseRow}
            ${tiles}
            ${d.scanned ? `<p class="text-[11px] text-gray-500"><i class="fa-solid fa-camera mr-1" aria-hidden="true"></i>${d.scanned} scanned answer sheet${d.scanned === 1 ? ' is' : 's are'} counted here${d.scannedNotAnalysed ? `; ${d.scannedNotAnalysed} from another printed set ${d.scannedNotAnalysed === 1 ? 'is' : 'are'} in the scores but not in the question analysis` : ''}. Give credit / Drop question changes online scores only.</p>` : ''}
            ${distribution}
            <div>
                <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <h5 class="text-xs font-black text-gray-700 uppercase tracking-wider">Question analysis</h5>
                    <div class="flex gap-1.5" role="group" aria-label="Sort questions">${sortBtn('hardest', 'Hardest first')}${sortBtn('order', 'Exam order')}</div>
                </div>
                <div class="space-y-2">${questionCards}</div>
            </div>
            <div>
                <div class="flex items-center justify-between mb-2">
                    <h5 class="text-xs font-black text-gray-700 uppercase tracking-wider">Students</h5>
                    <span class="flex flex-wrap gap-1.5 justify-end">
                    ${d.reviewCount ? `<button type="button" id="erReviewFilterBtn" aria-pressed="${CourseExam.resultsOnlyReview ? 'true' : 'false'}" class="px-2.5 py-1.5 text-xs font-bold rounded-md border ${CourseExam.resultsOnlyReview ? 'bg-red-600 text-white border-red-600' : 'border-red-300 text-red-700 hover:bg-red-50'} transition"><i class="fa-solid fa-triangle-exclamation mr-1" aria-hidden="true"></i>${d.reviewCount} to review${CourseExam.resultsOnlyReview ? ' (showing)' : ''}</button>` : ''}
                    ${d.continuable ? `<button type="button" id="erContinueAllBtn" class="px-2.5 py-1.5 text-xs font-bold rounded-md border border-emerald-300 text-emerald-700 hover:bg-emerald-50 transition"><i class="fa-solid fa-play mr-1" aria-hidden="true"></i>Let all ${d.continuable} continue</button>` : ''}
                    ${AppState.user.isAdmin && d.students.some(x => x.photos > 0) ? `<button type="button" id="erPhotosBtn" class="px-2.5 py-1.5 text-xs font-bold rounded-md border border-blue-300 text-blue-700 hover:bg-blue-50 transition"><i class="fa-solid fa-camera mr-1" aria-hidden="true"></i>All photos</button>` : ''}
                    <button type="button" id="erExportBtn" class="px-2.5 py-1.5 text-xs font-bold rounded-md border border-gray-300 text-gray-700 hover:bg-gray-50 transition"><i class="fa-solid fa-file-export mr-1" aria-hidden="true"></i>Export CSV</button>
                    </span>
                </div>
                <div class="bg-white border border-gray-200 rounded-xl overflow-x-auto">
                    <table class="w-full text-xs text-left">
                        <thead class="bg-gray-50 text-gray-600"><tr><th class="px-2 py-1.5">Student</th><th class="px-2 py-1.5">Status</th><th class="px-2 py-1.5 text-right">Score</th><th class="px-2 py-1.5 text-right">%</th><th class="px-2 py-1.5 text-right">Time</th><th class="px-2 py-1.5">Review</th></tr></thead>
                        <tbody>${rows}</tbody>
                    </table>
                </div>
            </div>`;
    },

    exportResultsCsv: () => {
        const d = CourseExam.resultsData;
        if (!d) return;
        const cell = csvCell;
        const lines = [['Student', 'Student number', 'Status', 'Score', 'Max', 'Percent', 'Minutes', 'Times away', 'Seconds away', 'Photos', 'Review', 'Review notes', 'Recorded score'].join(',')]
            .concat(d.students.map(s => [s.name, s.studentNumber, s.status, s.score ?? '', s.max ?? '', s.percent ?? '', s.minutes ?? '', s.awayCount ?? '', s.awaySeconds ?? '', s.photos ?? '', (s.review && s.review.level) || '', ((s.review && s.review.reasons) || []).join('; '), s.recorded ?? ''].map(cell).join(',')));
        const name = (d.title || 'exam').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'exam';
        downloadCsv(`${name}_results.csv`, lines.join('\r\n'));
    },

    // ---------- Grade Essays ----------

    essayData: null,

    openEssayView: async (classExamId, title) => {
        document.getElementById('examManagerMainView').classList.add('hidden');
        document.getElementById('examClassAssignView').classList.add('hidden');
        document.getElementById('examBonusView').classList.add('hidden');
        document.getElementById('examResultsView')?.classList.add('hidden');
        document.getElementById('examEssayView').classList.remove('hidden');
        document.getElementById('eevExamTitle').textContent = title;
        document.getElementById('eevAlert').classList.add('hidden');
        const list = document.getElementById('eevList');
        list.innerHTML = '<div class="text-center py-8 text-gray-500"><i class="fa-solid fa-spinner fa-spin text-2xl"></i></div>';
        try {
            const data = await apiFetch(`/api/exam-essays?classExamId=${encodeURIComponent(classExamId)}&_t=${Date.now()}`);
            CourseExam.essayData = { classExamId, ...data };
            CourseExam.renderEssayList();
        } catch (err) {
            list.innerHTML = `<div class="text-red-500 font-bold text-sm text-center py-4">${esc(err.message)}</div>`;
        }
    },

    renderEssayList: () => {
        const d = CourseExam.essayData;
        const list = document.getElementById('eevList');
        if (!d || !list) return;
        const onlyUnmarked = document.getElementById('eevOnlyUnmarked')?.checked;
        const done = (st) => st.marks.every(m => m !== null && m !== undefined);
        const shown = d.students.filter(st => !onlyUnmarked || !done(st));
        const left = d.students.filter(st => !done(st)).length;
        const countEl = document.getElementById('eevCount');
        if (countEl) countEl.textContent = `${d.students.length} submitted, ${left} still to mark`;

        if (!d.students.length) {
            list.innerHTML = emptyState({ icon: 'fa-solid fa-inbox', title: 'No submissions yet', hint: 'Results appear here as students finish the exam.' });
            return;
        }
        if (!shown.length) {
            list.innerHTML = '<div class="text-center py-10 text-sm font-bold text-green-700"><i class="fa-solid fa-circle-check mr-1"></i>Everything is marked.</div>';
            return;
        }
        list.innerHTML = shown.map(st => `
            <div class="bg-white border border-gray-200 rounded-xl p-3 shadow-sm" data-student-id="${esc(st.studentId)}">
                <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <div class="font-black text-sm text-gray-800">${esc(st.name)} <span class="text-[11px] font-medium text-gray-500">${esc(st.studentNumber)}</span></div>
                    <div class="flex items-center gap-2">
                        <span class="eev-status text-[10px] font-black px-2 py-0.5 rounded ${done(st) ? 'bg-green-100 text-green-800 border border-green-300' : 'bg-amber-100 text-amber-900 border border-amber-300'}">${done(st) ? 'Marked' : 'To mark'}</span>
                        <span class="eev-score text-[11px] font-bold text-gray-600">Score ${st.finalScore ?? '-'} / ${st.maxScore ?? '-'}</span>
                    </div>
                </div>
                ${d.essays.map((e, k) => `
                    <div class="border-t border-gray-100 pt-2 mt-2">
                        <div class="text-xs font-bold text-gray-700">${esc(e.question)}${e.isBonus ? ' <span class="text-amber-700">(bonus)</span>' : ''}</div>
                        ${e.rubric ? `<details class="mt-1"><summary class="text-[11px] text-indigo-700 font-bold cursor-pointer">Model answer / rubric</summary><div class="text-[11px] text-gray-600 bg-indigo-50 rounded p-2 mt-1" style="white-space:pre-wrap">${esc(e.rubric)}</div></details>` : ''}
                        <div class="mt-1.5 text-sm text-gray-900 bg-gray-50 border border-gray-200 rounded p-2 min-h-[2.5rem]" style="white-space:pre-wrap">${st.answers[k].trim() ? esc(st.answers[k]) : '<span class="text-gray-400 italic">No answer written.</span>'}</div>
                        <label class="mt-1.5 flex items-center gap-2 text-xs font-bold text-gray-700">Points
                            <input type="number" min="0" max="${e.points}" step="0.5" class="eev-mark w-24 border border-gray-300 rounded px-2 py-1 text-sm bg-white" data-index="${e.index}" value="${st.marks[k] ?? ''}" placeholder="0 - ${e.points}" aria-label="Points for ${esc(st.name)}, out of ${e.points}">
                            <span class="font-medium text-gray-500">out of ${e.points}</span>
                        </label>
                    </div>`).join('')}
                <div class="mt-3 flex justify-end">
                    <button type="button" class="eev-save-btn px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-md text-xs font-bold transition disabled:opacity-50" data-student-id="${esc(st.studentId)}"><i class="fa-solid fa-floppy-disk mr-1" aria-hidden="true"></i>Save marks</button>
                </div>
            </div>`).join('');
    },

    saveEssayMarks: async (btn) => {
        const d = CourseExam.essayData;
        if (!d) return;
        const studentId = btn.dataset.studentId;
        const card = btn.closest('[data-student-id]');
        const marks = {};
        card.querySelectorAll('.eev-mark').forEach(input => {
            const v = input.value.trim();
            if (v === '') return;
            const n = Number(v);
            const max = Number(input.max);
            if (!Number.isFinite(n) || n < 0 || n > max) {
                (marks.__bad = marks.__bad || []).push(input);
            } else {
                marks[input.dataset.index] = n;
            }
        });
        if (marks.__bad) { [...marks.__bad].reverse().forEach(el => UI.fieldError(el, `Points must be a number from 0 up to ${el.max}.`)); return; }   // reversed: the first bad box ends up focused
        const first = card.querySelector('.eev-mark');
        if (!Object.keys(marks).length) { if (first) UI.fieldError(first, 'Type the points first.'); else UI.error('Type the points first.'); return; }

        btn.disabled = true;
        try {
            const res = await apiFetch('/api/grade-essay', {
                method: 'POST',
                body: JSON.stringify({ classExamId: d.classExamId, studentId, marks })
            });
            const st = d.students.find(x => x.studentId === studentId);
            if (st) {
                d.essays.forEach((e, k) => { if (marks[e.index] !== undefined) st.marks[k] = marks[e.index]; });
                st.finalScore = res.finalScore;
                st.maxScore = res.maxScore;
            }
            UI.success(`Saved. Score is now ${res.finalScore} / ${res.maxScore}`);
            const onlyUnmarked = document.getElementById('eevOnlyUnmarked')?.checked;
            if (onlyUnmarked) CourseExam.renderEssayList();
            else {
                const done = st && st.marks.every(m => m !== null && m !== undefined);
                const status = card.querySelector('.eev-status');
                status.textContent = done ? 'Marked' : 'To mark';
                status.className = `eev-status text-[10px] font-black px-2 py-0.5 rounded ${done ? 'bg-green-100 text-green-800 border border-green-300' : 'bg-amber-100 text-amber-900 border border-amber-300'}`;
                card.querySelector('.eev-score').textContent = `Score ${res.finalScore} / ${res.maxScore}`;
                const countEl = document.getElementById('eevCount');
                if (countEl) countEl.textContent = `${d.students.length} submitted, ${d.students.filter(x => !x.marks.every(m => m !== null && m !== undefined)).length} still to mark`;
            }
        } catch (err) {
            UI.error(err.message || 'Could not save the marks.');
        } finally {
            btn.disabled = false;
        }
    }
};
