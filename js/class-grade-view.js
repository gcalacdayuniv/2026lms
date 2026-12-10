// js/class-grade-view.js
// "Class Grade" screen: the Summary block of the Excel Class Grade file (midterm, final term, final grade) and the PLV 1-5
// conversion, for every student, sortable. Same numbers as the .xlsx (js/class-grade-calc.js).
import { computeClassGrades, sortGrades } from './class-grade-calc.js';
import { escapeHtml } from './html-utils.js';
import { UI } from './ui-feedback.js';

const fmt = (v) => (v === null || v === undefined ? '' : (Math.round(v * 100) / 100).toFixed(2));
const plvText = (v) => (v === null || v === undefined ? '' : String(v));

const SORTS = [
    ['name', 'Name'], ['grade', 'Final grade'], ['plv', 'PLV 1-5'], ['midterm', 'Midterm'], ['final', 'Final term']
];
export function openClassGradeView(course, rows) {
    const list = computeClassGrades(course, rows).map((r, i) => ({ ...r, no: i + 1 }));
    const st = { key: 'name', dir: 'asc' };
    const o = UI.overlay({
        id: 'classGradeView', label: 'Class Grade', z: 330, padClass: 'p-0 sm:p-4', alignClass: 'items-stretch sm:items-center',
        panelClass: 'bg-white rounded-none sm:rounded-lg shadow-xl w-full sm:max-w-2xl h-full sm:h-auto sm:max-h-[90vh] p-4 sm:p-6 sheet-panel app-page flex flex-col',
        html: `<div class="flex items-center gap-3 mb-3 border-b pb-3 app-page-header">
                <h3 class="text-xl font-black text-gray-800 flex-1 truncate"><i class="fa-solid fa-ranking-star text-emerald-700 mr-2" aria-hidden="true"></i>Class Grade</h3>
                <button type="button" data-overlay-close aria-label="Close" class="min-h-[44px] min-w-[44px] text-gray-500 hover:text-gray-800 text-xl"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button>
            </div>
            <p class="text-xs text-gray-500 mb-3">Same as the Summary of the Class Grade Excel file: Midterm, Final term, Final grade and the PLV 1-5 conversion.</p>
            <div class="flex gap-2 mb-3">
                <label for="gvSort" class="sr-only">Sort by</label>
                <select id="gvSort" class="flex-1 min-h-[44px] border border-gray-300 rounded-md px-2 text-base bg-white">${SORTS.map(([k, l]) => `<option value="${k}">Sort: ${l}</option>`).join('')}</select>
                <button type="button" id="gvDir" class="min-h-[44px] px-4 rounded-md border border-gray-300 bg-white text-sm font-bold text-gray-700" aria-label="Sort direction"></button>
            </div>
            <div id="gvBody" class="flex-1 min-h-0 overflow-y-auto overscroll-contain"></div>`
    });
    const body = o.panel.querySelector('#gvBody'), sel = o.panel.querySelector('#gvSort'), dirBtn = o.panel.querySelector('#gvDir');
    const plvTone = (p) => p === null ? 'text-gray-400' : p === 5 ? 'text-red-600' : 'text-emerald-700';
    const paint = () => {
        dirBtn.innerHTML = st.dir === 'asc' ? '<i class="fa-solid fa-arrow-up-wide-short mr-1" aria-hidden="true"></i>Low to high' : '<i class="fa-solid fa-arrow-down-wide-short mr-1" aria-hidden="true"></i>High to low';
        const th = (k, l, cls = '') => `<th scope="col" class="px-2 py-2 ${cls}"><button type="button" data-gv-sort="${k}" class="font-bold uppercase tracking-wider min-h-[44px] w-full ${cls.includes('text-right') ? 'text-right' : 'text-left'}">${l}${st.key === k ? (st.dir === 'asc' ? ' ▲' : ' ▼') : ''}</button></th>`;
        const rowsHtml = sortGrades(list, st.key, st.dir).map(r => `<tr class="border-t border-gray-100">
                <td class="px-2 py-2 text-gray-400 text-xs">${r.no}</td>
                <td class="px-2 py-2 font-bold text-gray-800">${escapeHtml(r.name)}${r.remark ? `<div class="text-[10px] font-bold uppercase text-amber-700">${escapeHtml(r.remark)}</div>` : ''}</td>
                <td class="px-2 py-2 text-right tabular-nums">${fmt(r.midterm)}</td>
                <td class="px-2 py-2 text-right tabular-nums">${fmt(r.finalTerm)}</td>
                <td class="px-2 py-2 text-right tabular-nums font-black text-gray-900">${fmt(r.grade)}</td>
                <td class="px-2 py-2 text-right tabular-nums font-black ${plvTone(r.plv)}">${plvText(r.plv)}</td></tr>`).join('');
        body.innerHTML = list.length ? `<table class="w-full text-sm"><thead class="text-[11px] text-gray-500 sticky top-0 bg-white"><tr>
                ${th('no', 'No.')}${th('name', 'Name')}${th('midterm', 'Mid', 'text-right')}${th('final', 'Final', 'text-right')}${th('grade', 'Grade', 'text-right')}${th('plv', 'PLV', 'text-right')}</tr></thead><tbody>${rowsHtml}</tbody></table>`
            : '<p class="text-sm text-gray-500 py-6 text-center">No students in this class yet.</p>';
        sel.value = st.key;
    };
    const setSort = (k) => { if (st.key === k) st.dir = st.dir === 'asc' ? 'desc' : 'asc'; else { st.key = k; st.dir = (k === 'grade' || k === 'midterm' || k === 'final') ? 'desc' : 'asc'; } paint(); };
    sel.addEventListener('change', () => { st.key = sel.value; st.dir = (st.key === 'grade' || st.key === 'midterm' || st.key === 'final') ? 'desc' : 'asc'; paint(); });
    dirBtn.addEventListener('click', () => { st.dir = st.dir === 'asc' ? 'desc' : 'asc'; paint(); });
    body.addEventListener('click', (e) => { const b = e.target.closest('[data-gv-sort]'); if (b) setSort(b.dataset.gvSort); });
    paint();
}
