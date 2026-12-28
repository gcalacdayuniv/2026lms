// js/dash-nav.js
// Dashboard navigation (markup: components-dashboard.js, cards: course-dashboard.js).
// Phones: bottom tabs (lecturer: Courses / New / Admin / Profile; student: Courses / Exams / Grades / Profile). All sizes: Admin Tools page, course search and day chips.
import { CourseFab } from './course-fab.js';
import { UI } from './ui-feedback.js';
import { escapeHtml } from './html-utils.js';
const $ = (id) => document.getElementById(id);
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// Every full-screen page of the dashboard. On phones each keeps the bottom tab bar visible and usable.
// `tab` is the tab that lights up while the page is open.
const PAGES = [
    { id: 'cpModal', tab: 'profile', close: 'closeCpModalBtn' },
    { id: 'muModal', tab: 'admin', close: 'closeMuModalBtn' },
    { id: 'apModal', tab: 'admin', close: 'closeApModalBtn' },
    { id: 'ccModal', tab: 'new', close: 'closeCcModalBtn' },
    { id: 'adminPage', tab: 'admin', close: 'closeAdminPageBtn' },
    { id: 'profilePanel', tab: 'profile', close: 'closeProfilePanel' }
];

const pageOpen = (p) => {
    const el = $(p.id);
    if (!el) return false;
    return p.id === 'profilePanel' ? el.classList.contains('translate-x-0') : !el.classList.contains('hidden');
};
const openPages = () => PAGES.filter(pageOpen);
const profileOpen = () => pageOpen(PAGES[5]);
const adminOpen = () => pageOpen(PAGES[4]);

let scrollTab = '';   // 'exams' or 'browse' after a student taps those tabs

const closeAllPages = () => openPages().forEach(p => $(p.close)?.click());

const syncTabs = () => {
    const bar = $('dashTabBar');
    if (!bar) return;
    const open = openPages();
    const active = open.length ? open[0].tab : (scrollTab && window.scrollY > 80 ? scrollTab : 'courses');
    bar.querySelectorAll('.class-tab').forEach(tab => {
        const on = tab.dataset.dashTab === active;
        tab.classList.toggle('is-active', on);
        if (on) tab.setAttribute('aria-current', 'page'); else tab.removeAttribute('aria-current');
    });
};

const scrollToId = (id) => {
    const el = $(id);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    return !!el;
};

const openTab = (tab) => {
    const open = openPages();
    if (tab === 'browse') {
        closeAllPages();
        document.dispatchEvent(new CustomEvent('open-join-dialog'));
        return;
    }
    if (tab === 'grades') {
        // Student: one class opens its grade summary at once; several classes show a short list to pick from.
        closeAllPages();
        const cards = [...document.querySelectorAll('.student-active-course')];
        if (!cards.length) { UI.info('Join a class to see your grades.'); return; }
        if (cards.length === 1) { cards[0].click(); return; }
        const rows = cards.map((c) => {
            const t = String(c.dataset.courseTitle || ''), sep = t.indexOf(' | ');
            return `<li><button type="button" data-grades-course="${escapeHtml(c.dataset.courseId)}" class="w-full min-h-[56px] text-left px-3 py-2 rounded-xl hover:bg-gray-50 flex items-center gap-3"><span class="min-w-0 flex-1"><span class="block font-black text-gray-900">${escapeHtml(sep > -1 ? t.slice(0, sep) : 'Class')}</span><span class="block text-sm text-gray-600 truncate">${escapeHtml(sep > -1 ? t.slice(sep + 3) : t)}</span></span><i class="fa-solid fa-chevron-right text-gray-400" aria-hidden="true"></i></button></li>`;
        }).join('');
        UI.overlay({ id: 'gradesPick', label: 'Grades', z: 70, padClass: 'p-0', alignClass: 'items-end sm:items-center', panelClass: 'bg-white sm:max-w-sm rounded-t-2xl sm:rounded-lg shadow-xl p-4 max-h-[85vh] overflow-y-auto',
            html: `<div class="flex items-center gap-3 mb-3"><h3 class="flex-1 text-lg font-bold text-gray-800"><i class="fa-solid fa-chart-simple text-blue-600 mr-2" aria-hidden="true"></i>Grades: pick a class</h3><button type="button" data-overlay-close class="p-2 text-gray-500 hover:text-gray-800" aria-label="Close"><i class="fa-solid fa-xmark text-xl" aria-hidden="true"></i></button></div><ul class="divide-y divide-gray-100">${rows}</ul>` });
        return;
    }
    if (tab === 'exams') {
        closeAllPages();
        const found = scrollToId('studentExamsSection');
        if (!found && tab === 'exams') UI.info('No exams assigned to you right now');
        else scrollTab = tab;
        syncTabs();
        return;
    }
    scrollTab = '';
    if (tab === 'courses') {
        closeAllPages();
        window.scrollTo({ top: 0, behavior: 'smooth' });
    } else if (tab === 'new') {
        if (open.length === 1 && open[0].id === 'ccModal') return;
        closeAllPages();
        $('openCreateCourseModalBtn')?.click();
    } else if (tab === 'admin') {
        if (open.length === 1 && open[0].id === 'adminPage') return;
        closeAllPages();
        $('adminPage')?.classList.remove('hidden');
    } else if (tab === 'profile') {
        if (open.length === 1 && open[0].id === 'profilePanel') return;
        closeAllPages();
        $('profileToggleBtn')?.click();
    }
    syncTabs();
};

// Search text + day chip. Cards carry data-search and data-day.
const applyFilter = () => {
    const box = $('courseSearch');
    if (!box) return;
    const q = box.value.trim().toLowerCase();
    const chip = document.querySelector('.day-chip.is-on');
    let day = chip ? chip.dataset.dayChip : 'All';
    if (day === 'Today') day = DAYS[new Date().getDay()];
    let shown = 0;
    document.querySelectorAll('#courseContainer [data-course-card]').forEach(card => {
        const okText = !q || (card.dataset.search || '').includes(q);
        const okDay = day === 'All' || card.dataset.day === day;
        const show = okText && okDay;
        card.classList.toggle('hidden', !show);
        if (show) shown++;
    });
    // Day groups (student dashboard) disappear when none of their classes match.
    document.querySelectorAll('#courseContainer [data-day-group]').forEach(g => g.classList.toggle('hidden', !g.querySelector('[data-course-card]:not(.hidden)')));
    $('courseNoMatch')?.classList.toggle('hidden', shown > 0);
};

// Phones: the header slides away while scrolling down and returns on scroll up, giving the list more room.
const initHeader = () => {
    let lastY = window.scrollY;
    let queued = false;
    window.addEventListener('scroll', () => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => {
            queued = false;
            const header = $('dashHeader');
            if (!header) { lastY = window.scrollY; return; }
            const y = window.scrollY;
            const typing = document.activeElement && document.activeElement.id === 'courseSearch';
            const phone = window.matchMedia('(max-width: 639px)').matches;
            const pinned = !!document.querySelector('[data-course-filter]');   // search / day filter stay in view with the header
            const hide = phone && !pinned && !typing && y > 80 && y > lastY + 4;
            const show = y < lastY - 4 || y <= 80;
            if (hide) header.classList.add('dash-header-hidden');
            else if (show) header.classList.remove('dash-header-hidden');
            lastY = y;
        });
    }, { passive: true });
};

let observer = null;

export const DashNav = {
    init: () => {
        if (observer) return;
        document.addEventListener('click', (e) => {
            const t = e.target;
            if (!t.closest) return;
            const gc = t.closest('[data-grades-course]');
            if (gc) {
                const card = document.querySelector(`.student-active-course[data-course-id="${CSS.escape(gc.dataset.gradesCourse)}"]`);
                UI.closeOverlay('gradesPick');
                if (card) card.click();
                return;
            }
            const tab = t.closest('[data-dash-tab]');
            if (tab) { openTab(tab.dataset.dashTab); return; }
            if (t.closest('#closeAdminPageBtn') || t.id === 'closeAdminPageBg') {
                $('adminPage')?.classList.add('hidden');
                syncTabs();
                return;
            }
            const shortcut = t.closest('[data-intent]');
            if (shortcut) { CourseFab.goWith(shortcut.dataset.intent); return; }
            const chip = t.closest('.day-chip');
            if (chip) {
                document.querySelectorAll('.day-chip').forEach(c => {
                    const on = c === chip;
                    c.classList.toggle('is-on', on);
                    c.setAttribute('aria-pressed', String(on));
                });
                applyFilter();
            }
        });
        initHeader();
        window.addEventListener('scroll', () => { if (scrollTab) syncTabs(); }, { passive: true });
        document.addEventListener('input', (e) => { if (e.target && e.target.id === 'courseSearch') applyFilter(); });

        // Keep the highlighted tab right when the profile drawer or Admin page opens or closes by other means.
        observer = new MutationObserver(syncTabs);
        observer.observe(document.body, { subtree: true, attributes: true, attributeFilter: ['class'] });
    }
};
