// js/empty-state.js
// One look for every empty list: soft icon, a short title, and a hint that says what to do next.
// emptyState({ icon: 'fa-regular fa-file-lines', title: 'No exams yet', hint: 'Tap Create Exam above.', compact: false, action: { id, label } })
// compact: smaller padding for lists inside a card. action: optional button (keep the element id you already use for that action).
import { escapeHtml as esc } from './html-utils.js';

export const emptyState = ({ icon = 'fa-regular fa-folder-open', title = '', hint = '', compact = false, action = null } = {}) => `
    <div class="empty-state text-center ${compact ? 'py-5 px-3' : 'py-10 px-4'}" role="status">
        <div class="mx-auto ${compact ? 'w-10 h-10 text-lg mb-1.5' : 'w-14 h-14 text-2xl mb-2'} rounded-full bg-gray-100 text-gray-400 flex items-center justify-center"><i class="${esc(icon)}" aria-hidden="true"></i></div>
        <p class="text-sm font-bold text-gray-700">${esc(title)}</p>
        ${hint ? `<p class="text-xs text-gray-500 mt-0.5">${esc(hint)}</p>` : ''}
        ${action ? `<button type="button" id="${esc(action.id)}" class="mt-3 min-h-[44px] px-4 rounded-lg bg-indigo-600 text-white text-sm font-bold hover:bg-indigo-700">${esc(action.label)}</button>` : ''}
    </div>`;
