// js/components-dashboard.js
import { getLoadableAvatarSrc } from './components-utils.js';
import { classIdentityBlock } from './class-identity.js';
import { ExamUI } from './components-exam.js';
import { escapeHtml, safeUrl } from './html-utils.js';
import { versionLabel } from './version.js';

const TERM_THEMES = {
    midterm: {
        icon: 'fa-solid fa-star-half-stroke text-blue-500',
        hover: 'hover:border-blue-400',
        text: 'text-blue-700',
        accent: 'bg-blue-50 border-blue-100',
        label: 'text-blue-400'
    },
    finalterm: {
        icon: 'fa-solid fa-star text-yellow-500',
        hover: 'hover:border-yellow-400',
        text: 'text-yellow-600',
        accent: 'bg-yellow-50 border-yellow-100',
        label: 'text-yellow-500'
    }
};

const renderTermBlock = (term, label) => {
    const t = TERM_THEMES[term];
    return `
                    <div class="ss-term bg-white border border-gray-200 rounded-2xl p-4 sm:p-5 shadow-sm" data-term-block="${term}">
                        <h4 class="text-lg font-black text-gray-800 mb-2 flex items-center justify-between"><span><i class="${t.icon} mr-2"></i>${label}</span><span class="ss-pill" id="${term}Pill">&ndash;</span></h4>
                        <div class="ss-bar mb-4" role="img" aria-label="${label} attendance"><span id="${term}BarFill" style="width:0%"></span></div>

                        <div class="space-y-4">
                            <div>
                                <span class="text-xs font-bold text-gray-500 uppercase tracking-wider">Written Output</span>
                                <div class="grid grid-cols-3 gap-3 mt-2">
                                    <div class="bg-gray-50 p-3 border border-gray-100 rounded-lg text-center cursor-pointer view-scores-trigger ${t.hover} transition hover:shadow-md" data-term="${term}" data-category="Written" title="Click to view quizzes and long exam scores">
                                        <div class="text-gray-400 text-[10px] uppercase font-bold mb-1">Quizzes/Long</div>
                                        <span class="font-black ${t.text} text-xl block" id="${term}WrittenScore">...</span>
                                    </div>
                                    <div class="bg-gray-50 p-3 border border-gray-100 rounded-lg text-center cursor-pointer view-scores-trigger ${t.hover} transition hover:shadow-md" data-term="${term}" data-category="Narrative" title="Click to view narrative grades">
                                        <div class="text-gray-400 text-[10px] uppercase font-bold mb-1">Narrative</div>
                                        <span class="font-black ${t.text} text-xl block" id="${term}NarrativeScore">...</span>
                                    </div>
                                    <div class="bg-gray-50 p-3 border border-gray-100 rounded-lg text-center cursor-pointer view-scores-trigger ${t.hover} transition hover:shadow-md" data-term="${term}" data-category="Individual" title="Click to view individual grades">
                                        <div class="text-gray-400 text-[10px] uppercase font-bold mb-1">Individual</div>
                                        <span class="font-black ${t.text} text-xl block" id="${term}IndividualScore">...</span>
                                    </div>
                                </div>
                            </div>

                            <div>
                                <span class="text-xs font-bold text-gray-500 uppercase tracking-wider">Performance Output</span>
                                <div class="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-2">
                                    <div class="bg-gray-50 p-3 border border-gray-100 rounded-lg text-center cursor-pointer view-scores-trigger ${t.hover} transition hover:shadow-md" data-term="${term}" data-category="Report" title="Click to view report grades">
                                        <div class="text-gray-400 text-[10px] uppercase font-bold mb-1">Report</div>
                                        <span class="font-black ${t.text} text-xl block" id="${term}ReportScore">...</span>
                                    </div>
                                    <div class="bg-gray-50 p-3 border border-gray-100 rounded-lg text-center cursor-pointer view-scores-trigger ${t.hover} transition hover:shadow-md" data-term="${term}" data-category="Performance" title="Click to view performance task scores">
                                        <div class="text-gray-400 text-[10px] uppercase font-bold mb-1">Tasks</div>
                                        <span class="font-black ${t.text} text-xl block" id="${term}PerformanceTaskScore">...</span>
                                    </div>
                                    <div class="${t.accent} p-3 border rounded-lg text-center cursor-pointer view-details-trigger ${t.hover} transition hover:shadow-md" data-term="${term}" data-metric="participation" title="Click to view participation details">
                                        <div class="${t.label} text-[10px] uppercase font-bold mb-1">Participation</div>
                                        <span class="font-black ${t.text} text-xl block" id="${term}ParticipationScore">...</span>
                                    </div>
                                    <div class="${t.accent} p-3 border rounded-lg text-center cursor-pointer view-details-trigger ${t.hover} transition hover:shadow-md" data-term="${term}" data-metric="attendance" title="Click to view attendance details">
                                        <div class="${t.label} text-[10px] uppercase font-bold mb-1">Attendance</div>
                                        <span class="font-black ${t.text} text-xl block mb-1"><span id="${term}AttendancePct">...</span>%</span>
                                        <div class="text-[10px] text-gray-600 font-medium"><span id="${term}Present">0</span>P, <span id="${term}Late">0</span>L, <span id="${term}Excused">0</span>E, <span id="${term}Absent">0</span>A</div>
                                        <div class="text-[9px] text-gray-400 mt-1 font-bold uppercase">Class days: <span id="${term}TotalDays">0</span></div>
                                    </div>
                                </div>
                            </div>

                            <div class="bg-gray-50 p-4 border border-gray-100 rounded-lg flex justify-between items-center cursor-pointer view-scores-trigger ${t.hover} transition hover:shadow-md" data-term="${term}" data-category="MajorExam" title="Click to view major exam scores">
                                <span class="text-xs font-bold text-gray-500 uppercase tracking-wider">Major Exam</span>
                                <span class="font-black ${t.text} text-lg" id="${term}MajorExamScore">...</span>
                            </div>
                        </div>
                    </div>
    `;
};

const DashboardUI = {
    renderHeader: (user, headerAvatar) => `
        <header id="dashHeader" class="bg-white shadow-sm fixed top-0 w-full z-40 border-b border-gray-200">
            <div class="w-full mx-auto px-4 sm:px-6 lg:px-8 max-w-7xl">
                <div class="flex justify-between items-center h-16">
                    <div class="flex items-center">
                        <h1 class="text-lg sm:text-xl font-bold text-gray-800 tracking-tight">${user.role.toLowerCase() === 'lecturer' ? '<i class="fa-solid fa-chalkboard-user mr-2 text-blue-600"></i>My Classes' : '<i class="fa-solid fa-house mr-2 text-blue-600"></i>Dashboard'}</h1>
                    </div>
                    <div class="flex items-center">
                    ${user.role.toLowerCase() === 'lecturer' ? `<button type="button" id="adminToolsBtn" data-dash-tab="admin" class="hidden sm:inline-flex relative items-center gap-2 mr-2 px-3 min-h-[40px] rounded-md border border-gray-300 text-sm font-bold text-gray-700 bg-white hover:bg-gray-50"><i class="fa-solid fa-screwdriver-wrench" aria-hidden="true"></i>Admin tools<span id="adminToolsBadge" class="hidden min-w-[20px] h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-bold items-center justify-center" aria-hidden="true">0</span></button>` : ''}
                    <button type="button" id="inboxBtn" aria-haspopup="dialog" aria-label="Messages" class="relative mr-1 w-11 h-11 rounded-full text-gray-600 hover:bg-gray-100 flex items-center justify-center"><i class="fa-regular fa-envelope text-xl" aria-hidden="true"></i><span id="inboxBadge" aria-hidden="true" class="hidden absolute top-0.5 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[11px] font-black leading-[18px] text-center"></span></button>
                    ${`<button type="button" id="todayBellBtn" aria-haspopup="dialog" aria-label="Notifications" class="relative mr-1 w-11 h-11 rounded-full text-gray-600 hover:bg-gray-100 flex items-center justify-center"><i class="fa-regular fa-bell text-xl" aria-hidden="true"></i><span id="todayBellBadge" aria-hidden="true" class="hidden absolute top-0.5 right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[11px] font-black leading-[18px] text-center"></span></button>`}
                    <button type="button" id="profileToggleBtn" aria-haspopup="dialog" aria-label="Open profile menu for ${escapeHtml(user.Name)}" class="flex items-center cursor-pointer hover:bg-gray-50 px-2 sm:px-3 py-1 rounded-full transition-colors duration-200 border border-transparent hover:border-gray-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                        <span class="mr-3 text-sm font-bold text-gray-700 hidden sm:block">${escapeHtml(user.Name)}</span>${headerAvatar}
                    </button>
                    </div>
                </div>
            </div>
        </header>
    `,

    renderTabBar: (isLecturer) => `
        <nav id="dashTabBar" class="class-tabbar dash-tabbar" aria-label="Main" style="--cols:4">
            <button type="button" class="class-tab is-active" data-dash-tab="courses" aria-current="page"><i class="fa-solid fa-house" aria-hidden="true"></i><span>Courses</span></button>
            ${isLecturer ? `
            <button type="button" class="class-tab" data-dash-tab="new"><i class="fa-solid fa-circle-plus" aria-hidden="true"></i><span>New</span></button>
            <button type="button" class="class-tab relative" data-dash-tab="admin"><i class="fa-solid fa-sliders" aria-hidden="true"></i><span>Manage</span><span id="adminTabBadge" class="hidden absolute top-1 right-[22%] min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold items-center justify-center" aria-hidden="true"></span></button>` : `
            <button type="button" class="class-tab" data-dash-tab="exams"><i class="fa-solid fa-file-pen" aria-hidden="true"></i><span>Exams</span></button>
            <button type="button" class="class-tab" data-dash-tab="grades"><i class="fa-solid fa-chart-simple" aria-hidden="true"></i><span>Grades</span></button>`}
            <button type="button" class="class-tab" data-dash-tab="profile"><i class="fa-solid fa-circle-user" aria-hidden="true"></i><span>Profile</span></button>
        </nav>
    `,

    renderAdminPage: (user) => `
        <div id="adminPage" class="hidden fixed inset-0 z-[55] flex items-center justify-center fade-in p-0 sm:p-4" role="dialog" aria-modal="true" aria-label="Manage">
            <div id="closeAdminPageBg" class="absolute inset-0 bg-gray-900 bg-opacity-60 backdrop-blur-sm"></div>
            <div class="bg-white rounded-none sm:rounded-lg shadow-xl w-full sm:max-w-sm h-full sm:h-auto p-4 sm:p-6 relative z-10 sheet-panel app-page max-h-full sm:max-h-[90vh] overflow-y-auto">
                <div class="flex items-center gap-3 mb-5 border-b pb-3 app-page-header">
                    <div class="min-w-0 flex-1"><h3 class="text-lg font-bold text-gray-800 truncate"><i class="fa-solid fa-sliders text-blue-600 mr-2"></i>Manage</h3><p class="keep-sub text-xs text-gray-500 truncate">Classes, plans, reports and people</p></div>
                    <button id="closeAdminPageBtn" type="button" aria-label="Back" class="app-page-close order-first sm:order-last text-gray-500 sm:text-gray-400 hover:text-gray-800 transition-colors focus:outline-none">
                        <i class="fa-solid fa-arrow-left text-xl sm:hidden" aria-hidden="true"></i><i class="fa-solid fa-xmark text-xl hidden sm:inline" aria-hidden="true"></i>
                    </button>
                </div>
                <section aria-label="Classes" class="">
                    <h4 class="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2 px-1">Classes</h4>
                    <div class="grid grid-cols-3 gap-2">
                        <button type="button" id="openCreateCourseModalBtn" class="menu-tile">
                            <span class="menu-tile-icon bg-blue-100 text-blue-700"><i class="fa-solid fa-folder-plus" aria-hidden="true"></i></span>
                            <span class="menu-tile-label">Create Course</span>
                        </button>
                        <button type="button" id="openCtModalBtn" class="menu-tile">
                            <span class="menu-tile-icon bg-blue-100 text-blue-700"><i class="fa-solid fa-calendar-check" aria-hidden="true"></i></span>
                            <span class="menu-tile-label">Academic Term</span>
                        </button>
                        <button type="button" id="openYaModalBtn" class="menu-tile">
                            <span class="menu-tile-icon bg-orange-100 text-orange-700"><i class="fa-solid fa-turn-up" aria-hidden="true"></i></span>
                            <span class="menu-tile-label">Advance Year Level</span>
                        </button>
                    </div>
                </section>
                <section aria-label="Teaching" class="mt-4">
                    <h4 class="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2 px-1">Teaching</h4>
                    <div class="grid grid-cols-3 gap-2">
                        <button type="button" id="openPlanTemplatesBtn" class="menu-tile">
                            <span class="menu-tile-icon bg-emerald-100 text-emerald-700"><i class="fa-solid fa-book-open" aria-hidden="true"></i></span>
                            <span class="menu-tile-label">Course Plans</span>
                        </button>
                        <button type="button" id="openAccReportBtn" class="menu-tile">
                            <span class="menu-tile-icon bg-indigo-100 text-indigo-700"><i class="fa-solid fa-file-signature" aria-hidden="true"></i></span>
                            <span class="menu-tile-label">Accomplishment Report</span>
                        </button>
                    </div>
                </section>
                <section aria-label="People and lists" class="mt-4">
                    <h4 class="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2 px-1">People and lists</h4>
                    <div class="grid grid-cols-3 gap-2">
                        <button type="button" id="openMuModalBtn" class="menu-tile relative">
                            <span id="muReqBadge" class="hidden absolute top-1.5 right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-red-600 text-white text-[11px] font-bold flex items-center justify-center" title="Password reset requests"></span>
                            <span class="menu-tile-icon bg-green-100 text-green-700"><i class="fa-solid fa-users-gear" aria-hidden="true"></i></span>
                            <span class="menu-tile-label">Manage Users</span>
                        </button>
                        <button type="button" id="openApModalBtn" class="menu-tile">
                            <span class="menu-tile-icon bg-purple-100 text-purple-700"><i class="fa-solid fa-graduation-cap" aria-hidden="true"></i></span>
                            <span class="menu-tile-label">Registration List</span>
                        </button>
                        <button type="button" id="openMsgReportsBtn" class="menu-tile">
                            <span class="menu-tile-icon bg-red-100 text-red-700"><i class="fa-regular fa-flag" aria-hidden="true"></i></span>
                            <span class="menu-tile-label">Message reports</span>
                        </button>
                    </div>
                </section>
                <section aria-label="On this device" class="mt-4">
                    <h4 class="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2 px-1">On this device</h4>
                    <div class="grid grid-cols-3 gap-2">
                        <button type="button" class="menu-tile open-unsaved" style="position:relative">
                            <span class="menu-tile-icon bg-amber-100 text-amber-700"><i class="fa-solid fa-cloud-arrow-up" aria-hidden="true"></i></span>
                            <span class="menu-tile-label">Unsaved on Device</span>
                            <span class="unsaved-badge hidden" style="position:absolute;top:.35rem;right:.5rem;min-width:1.2rem;padding:0 .3rem;border-radius:9999px;background:#f59e0b;color:#fff;font-size:.7rem;font-weight:800;text-align:center;line-height:1.2rem">0</span>
                        </button>
                    </div>
                </section>
                ${user && user.isAdmin ? `                <section aria-label="Admin only" class="mt-4">
                    <h4 class="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2 px-1">Admin only</h4>
                    <div class="grid grid-cols-3 gap-2">
                        <button type="button" id="openAdminPhotosBtn" class="menu-tile">
                            <span class="menu-tile-icon bg-rose-100 text-rose-700"><i class="fa-solid fa-camera" aria-hidden="true"></i></span>
                            <span class="menu-tile-label">Exam Photos</span>
                        </button>
                        <button type="button" id="openSiteIconBtn" class="menu-tile">
                            <span class="menu-tile-icon bg-rose-100 text-rose-700"><i class="fa-solid fa-image" aria-hidden="true"></i></span>
                            <span class="menu-tile-label">Site icon</span>
                        </button>
                    </div>
                </section>` : ''}
            </div>
        </div>
    `,

    renderProfilePanel: (user, panelAvatar, displayCourse, lecturerBtns) => `
        <div id="profilePanelOverlay" class="fixed inset-0 bg-gray-900 bg-opacity-40 backdrop-blur-sm z-40 hidden transition-opacity"></div>
        <div id="profilePanel" class="fixed inset-y-0 right-0 w-full sm:w-96 bg-white shadow-2xl z-50 transform translate-x-full transition-transform duration-300 ease-in-out overflow-y-auto flex flex-col">
            <div class="p-6 bg-gradient-to-b from-blue-50 to-white flex-grow relative">
                <button id="closeProfilePanel" class="absolute top-4 right-4 text-gray-400 hover:text-gray-800 focus:outline-none transition-colors">
                    <i class="fa-solid fa-xmark text-2xl"></i>
                </button>

                <div class="flex items-center gap-4 mt-8 pr-8">
                    <div class="relative shrink-0">
                        ${panelAvatar}
                        <button type="button" id="changePhotoBtn" aria-label="Change photo" class="absolute -bottom-1 -right-1 w-11 h-11 rounded-full bg-blue-600 text-white border-2 border-white shadow flex items-center justify-center disabled:cursor-not-allowed"><i class="fa-solid fa-camera" aria-hidden="true"></i><span class="sr-only">Change photo</span></button>
                    </div>
                    <div class="min-w-0">
                        <h2 id="profileNameText" class="text-xl font-bold text-gray-800 break-words">${escapeHtml(user.Name)}</h2>
                        <p class="text-sm font-medium text-gray-500 break-all">@<span id="profileUsernameText">${escapeHtml(user.Username || 'N/A')}</span></p>
                        <p id="profileRoleLine" class="text-xs font-bold text-blue-700 mt-1 break-words">${escapeHtml([user.isAdmin ? 'Admin' : (user.role || ''), user.Student_Number, displayCourse].filter(v => v && String(v).trim()).join(' · '))}</p>
                    </div>
                </div>
                <p id="photoStatus" role="status" class="hidden mt-2 text-sm font-semibold"></p>

                <details id="profileAccount" class="profile-section mt-2 border-b border-gray-200" open>
                    <summary class="flex items-center gap-3 min-h-[56px] cursor-pointer text-lg font-bold text-gray-800"><i class="fa-solid fa-user text-gray-400 w-6 text-center" aria-hidden="true"></i><span class="flex-1">My account</span><i class="fa-solid fa-chevron-down text-gray-400 text-sm profile-chevron" aria-hidden="true"></i></summary>
                    <div class="pb-4">${DashboardUI.renderProfileDetails(user)}</div>
                </details>

                <details id="profileSettings" class="profile-section border-b border-gray-200">
                    <summary class="flex items-center gap-3 min-h-[56px] cursor-pointer text-lg font-bold text-gray-800"><i class="fa-solid fa-gear text-gray-400 w-6 text-center" aria-hidden="true"></i><span class="flex-1">My settings</span><i class="fa-solid fa-chevron-down text-gray-400 text-sm profile-chevron" aria-hidden="true"></i></summary>
                    <div class="pb-4">
                        <button id="openCpModalBtn" class="w-full flex justify-center py-2 px-4 min-h-[44px] items-center border border-gray-300 rounded-md shadow-sm text-sm font-bold text-gray-700 bg-white hover:bg-gray-50 focus:outline-none transition-colors">
                            <i class="fa-solid fa-lock text-gray-400 mr-2"></i> Change Password
                        </button>
                        ${lecturerBtns}
                    </div>
                </details>
            </div>

            <div class="p-4 border-t border-gray-200 bg-white">
                <button type="button" id="appVersionLabel" class="block w-full min-h-[44px] mb-2 text-center text-xs text-gray-600" aria-label="Version ${versionLabel()}. Tap to check for an update.">Version <b>${versionLabel()}</b> <span class="underline">Check for update</span></button>
                <button id="logoutBtn" class="w-full flex justify-center items-center py-3 px-4 border border-transparent rounded-md shadow-sm text-sm font-bold text-white bg-red-600 hover:bg-red-700 focus:outline-none transition-colors">
                    <i class="fa-solid fa-power-off mr-2"></i> Log Out
                </button>
            </div>
        </div>
    `,

    renderManageUsersModal: () => `
        <div id="muModal" class="hidden fixed inset-0 z-[60] flex items-center justify-center fade-in p-0 sm:p-4">
            <div id="muModalOverlay" class="absolute inset-0 bg-gray-900 bg-opacity-60 backdrop-blur-sm"></div>
            <div class="bg-white rounded-none sm:rounded-lg shadow-xl w-full max-w-4xl h-full sm:h-auto p-4 sm:p-6 relative z-10 sheet-panel page-full app-page max-h-full sm:max-h-[90vh] flex flex-col">
                <div class="flex items-center gap-3 mb-4 border-b pb-3 app-page-header">
                    <h3 class="min-w-0 flex-1 truncate text-lg font-bold text-gray-800"><i class="fa-solid fa-users-gear text-green-600 mr-2"></i>Manage Users</h3>
                    <button id="closeMuModalBtn" type="button" aria-label="Back" class="app-page-close order-first sm:order-last text-gray-500 sm:text-gray-400 hover:text-gray-800 transition-colors focus:outline-none">
                        <i class="fa-solid fa-arrow-left text-xl sm:hidden" aria-hidden="true"></i><i class="fa-solid fa-xmark text-xl hidden sm:inline" aria-hidden="true"></i>
                    </button>
                </div>

                <div class="mb-3">
                    <input type="search" id="muSearchInput" autocomplete="off" placeholder="Search by Name or Student No..." class="w-full px-4 py-2.5 border border-gray-300 rounded-full text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500">
                    <div id="muFilters" class="grid grid-cols-2 sm:grid-cols-4 gap-2 mt-3">
                        <select id="muFilterRole" class="ctl w-full px-2 text-xs sm:text-sm font-bold border border-gray-300 rounded-md bg-white" aria-label="Filter by role"></select>
                        <select id="muFilterCourse" class="ctl w-full px-2 text-xs sm:text-sm font-bold border border-gray-300 rounded-md bg-white" aria-label="Filter by program course"></select>
                        <select id="muFilterYear" class="ctl w-full px-2 text-xs sm:text-sm font-bold border border-gray-300 rounded-md bg-white" aria-label="Filter by year"></select>
                        <select id="muFilterSection" class="ctl w-full px-2 text-xs sm:text-sm font-bold border border-gray-300 rounded-md bg-white" aria-label="Filter by section"></select>
                    </div>
                    <div id="muChips" class="flex gap-2 overflow-x-auto mt-3 pb-1 -mx-1 px-1" role="group" aria-label="Filter by status"></div>
                    <select id="muFilterStatus" class="hidden" aria-hidden="true" tabindex="-1">
                        <option value="">All Statuses</option>
                        <option value="Active">Active</option>
                        <option value="Inactive">Inactive</option>
                        <option value="Suspended">Suspended</option>
                        <option value="UD">UD</option>
                        <option value="Dropped">Dropped</option>
                        <option value="Graduated">Graduated</option>
                    </select>
                    <p class="text-[11px] text-gray-400 mt-1 sm:hidden"><i class="fa-solid fa-hand-pointer mr-1" aria-hidden="true"></i>Swipe a card right to activate, left for more statuses.</p>
                </div>

                <div id="muResetPanel" class="hidden mb-2"></div>
                <div id="manageUsersList" class="flex-1 overflow-y-auto space-y-2 min-h-[300px] bg-gray-50 p-2 rounded border border-gray-200">
                </div>
            </div>
        </div>
    `,

    renderChangePasswordModal: () => `
        <div id="cpModal" class="hidden fixed inset-0 z-[60] flex items-center justify-center fade-in p-0 sm:p-4">
            <div id="cpModalOverlay" class="absolute inset-0 bg-gray-900 bg-opacity-60 backdrop-blur-sm"></div>
            <div class="bg-white rounded-none sm:rounded-lg shadow-xl w-full sm:max-w-sm h-full sm:h-auto p-4 sm:p-6 relative z-10 sm:scale-up sheet-panel app-page max-h-full sm:max-h-[90vh] overflow-y-auto">
                <div class="flex items-center gap-3 mb-5 border-b pb-3 app-page-header">
                    <h3 class="min-w-0 flex-1 truncate text-lg font-bold text-gray-800"><i class="fa-solid fa-shield-halved text-blue-600 mr-2"></i>Change Password</h3>
                    <button id="closeCpModalBtn" type="button" aria-label="Back" class="app-page-close order-first sm:order-last text-gray-500 sm:text-gray-400 hover:text-gray-800 transition-colors focus:outline-none">
                        <i class="fa-solid fa-arrow-left text-xl sm:hidden" aria-hidden="true"></i><i class="fa-solid fa-xmark text-xl hidden sm:inline" aria-hidden="true"></i>
                    </button>
                </div>

                <form id="changePasswordForm" class="space-y-4">
                    <div id="cpError" class="hidden bg-red-100 text-red-700 p-3 rounded text-sm font-medium"></div>
                    <div id="cpSuccess" class="hidden bg-green-100 text-green-700 p-3 rounded text-sm font-medium"></div>

                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Current Password</label>
                        <input type="password" id="cpCurrent" required class="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">New Password</label>
                        <input type="password" id="cpNew" required minlength="6" class="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Repeat New Password</label>
                        <input type="password" id="cpRepeat" required minlength="6" class="block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                    </div>

                    <button type="submit" id="cpSubmitBtn" class="form-save w-full flex justify-center py-2.5 px-4 border border-transparent rounded-md shadow-sm text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 focus:outline-none transition-colors mt-2">
                        Update Password
                    </button>
                </form>
            </div>
        </div>
    `,

    // Details shown inside the profile page. Fields are read-only until "Edit" is pressed (js/profile-edit.js);
    // saving asks for the password (see the hidden #udPassword).
    renderProfileDetails: (user) => {
        let lastName = '', givenName = '', suffix = '';
        if (user && user.Name) {
            if (user.Name.includes(',')) {
                const parts = user.Name.split(',');
                lastName = parts[0].trim();
                const rest = parts.slice(1).join(',').trim();
                const words = rest.split(' ').filter(Boolean);
                const knownSuffixes = ['jr.', 'jr', 'sr.', 'sr', 'i', 'ii', 'iii', 'iv', 'v', 'vi', '1st', '2nd', '3rd', 'ph.d.', 'md'];
                if (words.length > 1 && knownSuffixes.includes(words[words.length - 1].toLowerCase())) {
                    suffix = words.pop();
                    givenName = words.join(' ');
                } else {
                    givenName = rest;
                }
            } else {
                lastName = user.Name;
            }
        }

        return `
            <section class="mt-6" aria-label="Details">
                <div class="flex items-center justify-between mb-2">
                    <h3 class="text-[11px] font-bold text-gray-400 uppercase tracking-wider">Details</h3>
                    <button type="button" id="udEditBtn" class="px-3 py-1 rounded-full border border-blue-300 text-blue-700 bg-blue-50 text-xs font-bold hover:bg-blue-100 focus:outline-none"><i class="fa-solid fa-pen mr-1" aria-hidden="true"></i>Edit</button>
                </div>
                <form id="updateDetailsForm" class="space-y-2" autocomplete="off">
                        <div id="udError" class="hidden bg-red-100 text-red-700 p-3 rounded text-sm font-medium"></div>
                        <div id="udSuccess" class="hidden bg-green-100 text-green-700 p-3 rounded text-sm font-medium"></div>

                        <div class="space-y-2">
                            <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">Given Name</label>
                                <input type="text" id="udGivenName" readonly required value="${escapeHtml(givenName)}" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                            </div>
                            <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">Last Name</label>
                                <input type="text" id="udLastName" readonly required value="${escapeHtml(lastName)}" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                            </div>
                        </div>
                        <div class="space-y-2">
                            <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">Suffix <span class="font-normal text-gray-500">(optional)</span></label>
                                <input type="text" id="udSuffix" readonly value="${escapeHtml(suffix)}" placeholder="e.g. Jr. (Optional)" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                            </div>
                            <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">Username</label>
                                <input type="text" id="udUsername" readonly required value="${escapeHtml(user.Username || '')}" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                            </div>
                        </div>
                        ${(user.role || '').toLowerCase() === 'student' ? `
                        <div class="space-y-2">
                            <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">Middle Name</label>
                                <input type="text" id="udMiddleName" readonly ${/^n\/?a$/i.test((user.Middle_Name || '').trim()) ? 'disabled' : 'required'} maxlength="60" value="${/^n\/?a$/i.test((user.Middle_Name || '').trim()) ? '' : escapeHtml(user.Middle_Name || '')}" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                            
                                <label class="flex items-center gap-2 mt-1.5 min-h-[44px] text-sm text-gray-700"><input type="checkbox" id="udNoMiddle" data-no-middle data-for="udMiddleName" disabled ${/^n\/?a$/i.test((user.Middle_Name || '').trim()) ? 'checked' : ''} class="w-5 h-5 rounded border-gray-300"> I have no middle name</label>
                            </div>
                            <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">Barangay of Residence</label>
                                <input type="text" id="udBarangay" readonly required maxlength="80" value="${escapeHtml(user.Barangay || '')}" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                            </div>
                        </div>` : ''}
                        <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">${(user.role || '').toLowerCase() === 'student' ? 'Gmail' : 'Email'}</label>
                                <input type="email" id="udEmail" readonly required value="${escapeHtml(user.Email || '')}" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                        </div>
                        ${(user.role || '').toLowerCase() === 'student' ? `
                        <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">University Email (optional)</label>
                                <input type="email" id="udUniEmail" readonly value="${escapeHtml(user.University_Email || '')}" placeholder="name@university.edu.ph" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                        </div>` : ''}

                        ${(user.role || '').toLowerCase() === 'student' ? `
                        <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">Birth date (optional)</label>
                                <input type="date" id="udBirthDate" readonly value="${escapeHtml(user.Birth_Date || '')}" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                        </div>
                        <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">Sex (optional)</label>
                                <select id="udSex" disabled class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">${[['','Not set'],['Female','Female'],['Male','Male'],['Prefer not to say','Prefer not to say']].map(([v,t]) => `<option value="${v}" ${(user.Sex || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select>
                        </div>
                        <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">Home address (optional)</label>
                                <input type="text" id="udHomeAddress" readonly value="${escapeHtml(user.Home_Address || '')}" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                        </div>
                        <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">Parent / guardian (optional)</label>
                                <input type="text" id="udGuardianName" readonly value="${escapeHtml(user.Guardian_Name || '')}" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                        </div>
                        <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">Guardian contact number (optional)</label>
                                <input type="text" id="udGuardianContact" readonly value="${escapeHtml(user.Guardian_Contact || '')}" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                        </div>
                        ` : ''}
                        <div class="space-y-2">
                            <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">Contact Number <span class="font-normal text-gray-500">(optional)</span></label>
                                <input type="text" id="udContact" readonly value="${escapeHtml(user.Contact_Number || '')}" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                            </div>
                            <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">${(user.role || '').toLowerCase() === 'lecturer' ? 'Faculty Number' : 'Student Number'}</label>
                                <input type="text" id="udStudentNumber" readonly required value="${escapeHtml(user.Student_Number || '')}" maxlength="7" placeholder="00-0000" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50 font-mono">
                            </div>
                        </div>

                        ${(user.role || '').toLowerCase() === 'student' ? `
                        <div>
                            <div class="text-[10px] font-bold text-blue-700 uppercase tracking-wider mb-0.5"><i class="fa-solid fa-graduation-cap mr-1"></i>Program</div>
                            <div class="space-y-2">
                            <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">Course</label>
                                <input type="text" id="udProgramCourse" readonly value="${escapeHtml(user.Program_Course || '')}" placeholder="e.g. BSCS" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                            </div>
                            <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">Year</label>
                                <input type="text" id="udProgramYear" readonly value="${escapeHtml(user.Program_Year || '')}" placeholder="e.g. 2" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                            </div>
                            <div class="ud-card">
                                <label data-no-float class="block text-[10px] font-bold text-gray-500 uppercase tracking-wider mb-0.5">Section</label>
                                <input type="text" id="udProgramSection" readonly value="${escapeHtml(user.Program_Section || '')}" placeholder="e.g. A" class="ud-field ctl block w-full px-2.5 border border-gray-300 rounded-md shadow-sm focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500 text-sm bg-gray-50">
                            </div>
                            </div>
                        </div>
                        ` : ''}

                        <input type="hidden" id="udPassword" value="">

                        <div id="udActions" class="hidden grid grid-cols-2 gap-3 pt-2">
                            <button type="button" id="udCancelBtn" class="py-2.5 px-4 border border-gray-300 rounded-md text-sm font-bold text-gray-700 bg-white hover:bg-gray-50 focus:outline-none">Cancel</button>
                            <button type="submit" id="udSubmitBtn" class="form-save py-2.5 px-4 border border-transparent rounded-md shadow-sm text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 focus:outline-none">Save Details</button>
                        </div>
                    </form>
            </section>
        `;
    },

    renderCreateCourseModal: () => `
        <div id="ccModal" class="hidden fixed inset-0 z-[60] flex items-center justify-center fade-in p-0 sm:p-4">
            <div id="ccModalOverlay" class="absolute inset-0 bg-gray-900 bg-opacity-60 backdrop-blur-sm"></div>
            <div class="bg-white rounded-none sm:rounded-lg shadow-xl w-full sm:max-w-md h-full sm:h-auto p-4 sm:p-6 relative z-10 sm:scale-up sheet-panel app-page max-h-full sm:max-h-[90vh] overflow-y-auto">
                <div class="flex items-center gap-3 mb-5 border-b pb-3 app-page-header">
                    <h3 class="min-w-0 flex-1 truncate text-lg font-bold text-gray-800"><i class="fa-solid fa-folder-plus text-blue-600 mr-2"></i>Create Course</h3>
                    <button id="closeCcModalBtn" type="button" aria-label="Back" class="app-page-close order-first sm:order-last text-gray-500 sm:text-gray-400 hover:text-gray-800 transition-colors focus:outline-none">
                        <i class="fa-solid fa-arrow-left text-xl sm:hidden" aria-hidden="true"></i><i class="fa-solid fa-xmark text-xl hidden sm:inline" aria-hidden="true"></i>
                    </button>
                </div>

                <form id="addCourseForm" class="space-y-4">
                    <div id="courseError" class="hidden bg-red-100 text-red-700 p-3 rounded text-sm font-medium"></div>

                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider">Course Code</label>
                        <input type="text" id="courseCode" required class="w-full border border-gray-300 p-2 rounded-md mt-1 focus:ring-2 focus:ring-blue-500 outline-none bg-gray-50 text-sm" placeholder="e.g. CS101">
                    </div>

                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider">Course Title</label>
                        <input type="text" id="courseTitle" required class="w-full border border-gray-300 p-2 rounded-md mt-1 focus:ring-2 focus:ring-blue-500 outline-none bg-gray-50 text-sm" placeholder="e.g. Introduction to Programming">
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider" for="courseAY">Academic Year</label>
                            <input type="text" id="courseAY" maxlength="9" inputmode="numeric" pattern="\\d{4}-\\d{4}" class="w-full border border-gray-300 p-2 rounded-md mt-1 focus:ring-2 focus:ring-blue-500 outline-none bg-gray-50 text-sm" placeholder="2026-2027">
                        </div>
                        <div>
                            <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider" for="courseSemester">Semester</label>
                            <select id="courseSemester" class="w-full border border-gray-300 p-2 rounded-md mt-1 focus:ring-2 focus:ring-blue-500 outline-none bg-gray-50 text-sm">
                                <option value="">Not set</option><option>1st Semester</option><option>2nd Semester</option><option>Summer</option>
                            </select>
                        </div>
                    </div>

                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider">Schedule Day</label>
                            <select id="scheduleDay" class="w-full border border-gray-300 p-2 rounded-md mt-1 focus:ring-2 focus:ring-blue-500 outline-none bg-gray-50 text-sm">
                                <option>Monday</option><option>Tuesday</option><option>Wednesday</option>
                                <option>Thursday</option><option>Friday</option><option>Saturday</option><option>Sunday</option>
                            </select>
                        </div>
                        <div>
                            <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider">Time Period</label>
                            <input type="text" id="timePeriod" required class="w-full border border-gray-300 p-2 rounded-md mt-1 focus:ring-2 focus:ring-blue-500 outline-none bg-gray-50 text-sm" placeholder="9:00 AM - 12:00 PM">
                        </div>
                    </div>

                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider">Classroom <span class="font-normal normal-case text-gray-400">(optional)</span></label>
                        <input type="text" id="courseRoom" maxlength="60" class="w-full border border-gray-300 p-2 rounded-md mt-1 focus:ring-2 focus:ring-blue-500 outline-none bg-gray-50 text-sm" placeholder="e.g. Room 204, Computer Lab 2">
                    </div>

                    ${classIdentityBlock({ course: 'targetCourse', year: 'targetYear', section: 'targetSection' })}

                    <button type="submit" id="addCourseBtn" class="form-save w-full bg-blue-600 text-white py-2.5 px-4 rounded-md hover:bg-blue-700 shadow-sm font-bold transition-colors mt-4">
                        Create Course
                    </button>
                </form>
            </div>
        </div>
    `,

    renderAddProgramModal: () => `
        <div id="apModal" class="hidden fixed inset-0 z-[60] flex items-center justify-center fade-in p-0 sm:p-4">
            <div id="apModalOverlay" class="absolute inset-0 bg-gray-900 bg-opacity-60 backdrop-blur-sm"></div>
            <div class="bg-white rounded-none sm:rounded-lg shadow-xl w-full sm:max-w-sm h-full sm:h-auto p-4 sm:p-6 relative z-10 sm:scale-up sheet-panel app-page max-h-full sm:max-h-[90vh] overflow-y-auto">
                <div class="flex items-center gap-3 mb-5 border-b pb-3 app-page-header">
                    <h3 class="min-w-0 flex-1 truncate text-lg font-bold text-gray-800"><i class="fa-solid fa-graduation-cap text-purple-600 mr-2"></i>Registration List</h3>
                    <button id="closeApModalBtn" type="button" aria-label="Back" class="app-page-close order-first sm:order-last text-gray-500 sm:text-gray-400 hover:text-gray-800 transition-colors focus:outline-none">
                        <i class="fa-solid fa-arrow-left text-xl sm:hidden" aria-hidden="true"></i><i class="fa-solid fa-xmark text-xl hidden sm:inline" aria-hidden="true"></i>
                    </button>
                </div>

                <form id="addProgramForm" class="space-y-4">
                    <div id="programError" class="hidden bg-red-100 text-red-700 p-3 rounded text-sm font-medium"></div>
                    <div id="programSuccess" class="hidden bg-green-100 text-green-700 p-3 rounded text-sm font-medium"></div>

                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider">Course / Program Code</label>
                        <input type="text" id="programCode" required class="w-full border border-gray-300 p-2 rounded-md mt-1 focus:ring-2 focus:ring-purple-500 outline-none bg-gray-50 text-sm uppercase" placeholder="e.g. BSCS">
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider" for="programName">Full name (optional, shown at registration)</label>
                        <input type="text" id="programName" maxlength="120" class="w-full border border-gray-300 p-2 rounded-md mt-1 focus:ring-2 focus:ring-purple-500 outline-none bg-gray-50 text-sm" style="font-size:16px" placeholder="Bachelor of Science in Accountancy">
                    </div>

                    <button type="submit" id="addProgramBtn" class="form-save w-full bg-purple-600 text-white py-2.5 px-4 rounded-md hover:bg-purple-700 shadow-sm font-bold transition-colors mt-4">
                        Add to Registration List
                    </button>
                </form>
                <section id="apImport" class="mt-6 pt-4 border-t border-gray-200" aria-label="Import a list">
                    <h4 class="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2 px-1">Import a list</h4>
                    <p class="text-xs text-gray-500 mb-2">One per line: CODE, Full name (for example BSA, Bachelor of Science in Accountancy). A code alone is fine. Paste or choose a CSV / text file. Codes already in the list are skipped; a missing full name is filled in.</p>
                    <textarea id="apImportText" rows="4" class="w-full border border-gray-300 p-2 rounded-md bg-gray-50 uppercase" style="font-size:16px" placeholder="BSA, Bachelor of Science in Accountancy&#10;BSIT, Bachelor of Science in Information Technology" aria-label="Codes to import"></textarea>
                    <div class="flex gap-2 mt-2 flex-wrap">
                        <label class="min-h-[44px] px-4 inline-flex items-center rounded-md border border-gray-300 bg-white text-sm font-bold text-gray-700 cursor-pointer"><i class="fa-solid fa-file-arrow-up mr-2" aria-hidden="true"></i>Choose file<input type="file" id="apImportFile" accept=".csv,.txt,text/csv,text/plain" class="sr-only"></label>
                        <button type="button" id="apImportBtn" class="min-h-[44px] px-4 rounded-md bg-purple-600 text-white text-sm font-bold">Import</button>
                    </div>
                    <p id="apImportResult" class="text-sm font-medium mt-2 hidden" role="status"></p>
                </section>
                <div id="apAdminList" class="mt-6"></div>
            </div>
        </div>
    `,

    renderSubmitDocumentModal: () => `
        <div id="submitDocModal" class="hidden fixed inset-0 z-[100] flex items-center justify-center fade-in p-0 sm:p-4">
            <div class="absolute inset-0 bg-gray-900 bg-opacity-60 backdrop-blur-sm" id="closeSubmitDocModalBg"></div>
            <div class="bg-white rounded-none sm:rounded-lg shadow-xl w-full sm:max-w-md h-full sm:h-auto p-4 sm:p-6 relative z-10 sheet-panel app-page max-h-full sm:max-h-[92vh] overflow-y-auto">
                <div class="flex items-center gap-3 mb-4 border-b pb-3 app-page-header">
                    <h3 class="text-lg font-bold text-gray-800 flex-1 min-w-0"><i class="fa-solid fa-cloud-arrow-up text-blue-600 mr-2"></i><span id="submitDocTitle">Submit Document</span></h3>
                    <button id="closeSubmitDocModalBtn" type="button" aria-label="Back" class="app-page-close order-first sm:order-last text-gray-400 hover:text-gray-800 transition-colors focus:outline-none">
                        <i class="fa-solid fa-arrow-left text-xl sm:hidden"></i>
                        <i class="fa-solid fa-xmark text-xl hidden sm:inline"></i>
                    </button>
                </div>
                <form id="submitDocForm" class="space-y-4">
                    <div id="submitDocError" class="hidden bg-red-100 text-red-700 p-3 rounded text-sm font-medium"></div>
                    <div id="submitDocSuccess" class="hidden bg-green-100 text-green-700 p-3 rounded text-sm font-medium"></div>
                    <div id="submitDocForStudent" class="hidden bg-blue-50 border border-blue-200 text-blue-800 p-2 rounded text-xs font-bold"></div>

                    <div id="submitRequirementBox" class="hidden">
                        <label for="submitRequirement" class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">For requirement (optional)</label>
                        <select id="submitRequirement" class="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-blue-500 outline-none bg-gray-50 text-sm"><option value="">Not for a requirement</option></select>
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Term</label>
                        <select id="submitTerm" required class="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-blue-500 outline-none bg-gray-50 text-sm">
                            <option value="" disabled selected>Select Term</option>
                            <option value="MidTerm">Mid Term</option>
                            <option value="FinalTerm">Final Term</option>
                        </select>
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Title</label>
                        <input type="text" id="submitTitle" required class="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-blue-500 outline-none bg-gray-50 text-sm" placeholder="Document Title (No dots or slashes)">
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Description</label>
                        <textarea id="submitDesc" required rows="3" class="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-blue-500 outline-none bg-gray-50 text-sm" placeholder="Brief description"></textarea>
                    </div>
                    <div>
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Submission Type</label>
                        <select id="submissionType" required class="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-blue-500 outline-none bg-gray-50 text-sm">
                            <option value="file">File Upload (PDF, Word, Slides)</option>
                            <option value="url">URL Link</option>
                        </select>
                    </div>
                    <div id="fileInputContainer">
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Upload File</label>
                        <input type="file" id="submitFileInput" required accept=".pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.csv" class="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-blue-500 outline-none bg-gray-50 text-sm">
                    </div>
                    <div id="urlInputContainer" class="hidden">
                        <label class="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-1">Link URL</label>
                        <input type="url" id="submitUrlInput" class="w-full px-3 py-2 border border-gray-300 rounded-md focus:ring-blue-500 outline-none bg-gray-50 text-sm" placeholder="https://...">
                    </div>

                    <div id="groupUploadSection" class="hidden border border-purple-200 bg-purple-50 p-3 rounded-md mt-2">
                        <label for="groupUploadSet" id="groupUploadLabel" class="block text-xs font-bold text-purple-800 mb-1">Upload as</label>
                        <select id="groupUploadSet" class="w-full px-2 py-1.5 border border-purple-200 rounded text-xs bg-white"></select>
                        <div id="groupMembersList" class="hidden space-y-1.5 mt-2 pt-2 border-t border-purple-200 max-h-32 overflow-y-auto">
                        </div>
                    </div>

                    <div id="submitDocProgress" class="hidden text-center text-blue-600 font-bold text-sm py-2">
                        <i class="fa-solid fa-spinner fa-spin mr-2"></i> <span id="submitDocProgressText">Uploading...</span>
                    </div>

                    <button type="submit" id="submitDocBtn" class="form-save w-full flex justify-center py-2.5 px-4 rounded-md shadow-sm text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 focus:outline-none transition-colors mt-4">
                        Submit
                    </button>
                </form>
            </div>
        </div>
    `,

    renderMyGroupsModal: () => `
        <div id="myGroupsModal" class="hidden fixed inset-0 z-[100] flex items-center justify-center fade-in p-0 sm:p-4">
            <div class="absolute inset-0 bg-gray-900 bg-opacity-60 backdrop-blur-sm" id="closeMyGroupsBg"></div>
            <div class="bg-white rounded-none sm:rounded-lg shadow-xl w-full sm:max-w-md h-full sm:h-auto p-4 sm:p-6 relative z-10 sheet-panel app-page max-h-full sm:max-h-[92vh] overflow-y-auto flex flex-col">
                <div class="flex items-center gap-3 mb-4 border-b pb-3 app-page-header">
                    <h3 class="text-lg font-bold text-gray-800 flex-1 min-w-0"><i class="fa-solid fa-people-group text-violet-600 mr-2"></i>My Groups</h3>
                    <button id="closeMyGroupsBtn" type="button" aria-label="Back" class="app-page-close order-first sm:order-last text-gray-400 hover:text-gray-800 transition-colors focus:outline-none">
                        <i class="fa-solid fa-arrow-left text-xl sm:hidden"></i>
                        <i class="fa-solid fa-xmark text-xl hidden sm:inline"></i>
                    </button>
                </div>
                <div id="myGroupsList" class="flex-1 overflow-y-auto space-y-3 p-1"></div>
            </div>
        </div>
    `,

    renderSubmissionHistoryModal: () => `
        <div id="submissionHistoryModal" class="hidden fixed inset-0 z-[100] flex items-center justify-center fade-in p-0 sm:p-4">
            <div class="absolute inset-0 bg-gray-900 bg-opacity-60 backdrop-blur-sm" id="closeSubmissionHistoryModalBg"></div>
            <div class="bg-white rounded-none sm:rounded-lg shadow-xl w-full sm:max-w-md h-full sm:h-auto p-4 sm:p-6 relative z-10 sheet-panel app-page max-h-full sm:max-h-[92vh] overflow-y-auto flex flex-col">
                <div class="flex items-center gap-3 mb-4 border-b pb-3 app-page-header">
                    <h3 class="text-lg font-bold text-gray-800 flex-1 min-w-0"><i class="fa-solid fa-clock-rotate-left text-green-600 mr-2"></i>Submission History</h3>
                    <button id="closeSubmissionHistoryModalBtn" type="button" aria-label="Back" class="app-page-close order-first sm:order-last text-gray-400 hover:text-gray-800 transition-colors focus:outline-none">
                        <i class="fa-solid fa-arrow-left text-xl sm:hidden"></i>
                        <i class="fa-solid fa-xmark text-xl hidden sm:inline"></i>
                    </button>
                </div>
                <div id="historySubmissionsList" class="flex-1 overflow-y-auto space-y-2 p-1">
                </div>
            </div>
        </div>
    `,

    renderGroupMembersModal: () => `
        <div id="groupMembersModal" class="hidden fixed inset-0 z-[110] flex items-end sm:items-center justify-center fade-in p-0 sm:p-4">
            <div class="absolute inset-0 bg-gray-900 bg-opacity-60 backdrop-blur-sm" id="closeGroupMembersModalBg"></div>
            <div class="bg-white rounded-t-2xl sm:rounded-lg shadow-xl w-full p-4 sm:p-6 relative z-10 sheet-panel max-h-[85vh] flex flex-col">
                <div class="sm:hidden mx-auto mb-3 h-1 w-10 rounded-full bg-gray-300" aria-hidden="true"></div>
                <div class="flex justify-between items-center mb-4 border-b pb-3">
                    <h3 class="text-lg font-bold text-gray-800"><i class="fa-solid fa-users text-blue-600 mr-2"></i><span id="gmmTitle">Group Members</span></h3>
                    <button id="closeGroupMembersModalBtn" class="text-gray-400 hover:text-gray-800 transition-colors focus:outline-none">
                        <i class="fa-solid fa-xmark text-xl"></i>
                    </button>
                </div>
                <div id="gmmLoading" class="text-center py-6 text-gray-500"><i class="fa-solid fa-spinner fa-spin text-2xl"></i></div>
                <div id="gmmContent" class="hidden flex-1 overflow-y-auto space-y-2 p-1">
                </div>
            </div>
        </div>
    `,

    renderStudentSummaryModal: () => `
        <div id="studentSummaryModal" class="hidden fixed inset-0 z-[80] bg-gray-50 flex flex-col fade-in overflow-y-auto w-full h-full ss-page">
            <div class="ss-top sticky top-0 z-10 w-full">
                <div class="max-w-4xl mx-auto px-2 sm:px-6 py-2 flex items-center gap-1">
                    <button id="closeStudentSummaryModalBtn" type="button" aria-label="Back" class="app-page-close text-white/90 hover:text-white focus:outline-none">
                        <i class="fa-solid fa-arrow-left text-xl"></i>
                    </button>
                    <div class="min-w-0 flex-1">
                        <div id="ssCourseCode" class="text-[11px] font-bold uppercase tracking-wider text-blue-100 truncate">Course</div>
                        <div id="ssCourseTitle" class="font-black text-white text-lg leading-tight truncate"></div>
                    </div>
                </div>
                <div id="ssEnrollmentInfo" class="hidden ss-info-grid max-w-4xl mx-auto px-4 sm:px-6 pb-3">
                    <button type="button" id="ssSeatBtn" class="seat-map-trigger col-span-full w-full min-h-[48px] flex items-center justify-between gap-3 px-3 rounded-lg text-left text-white disabled:cursor-default enabled:bg-blue-600 enabled:hover:bg-blue-500 enabled:border enabled:border-white/40 enabled:shadow" disabled aria-label="My seat, view the classroom floor plan"><span class="flex items-center gap-2 text-base font-black"><i class="fa-solid fa-chair" aria-hidden="true"></i><span>Seat <span id="ssSeat">-</span></span></span><span class="flex items-center gap-1 text-xs font-bold text-blue-100">View my seat<i id="ssSeatIcon" class="fa-solid fa-chevron-right hidden text-[10px] ml-1" aria-hidden="true"></i></span></button>
                </div>
                <div id="ssTermTabs" class="ss-tabs max-w-4xl mx-auto" role="tablist" aria-label="Term">
                    <button type="button" role="tab" class="ss-term-tab is-active" data-term="midterm" aria-selected="true">Mid Term</button>
                    <button type="button" role="tab" class="ss-term-tab" data-term="finalterm" aria-selected="false">Final Term</button>
                </div>
            </div>

            <div class="max-w-4xl mx-auto w-full p-4 sm:p-6 flex-1 ss-body">
                <div id="summaryLoading" class="space-y-4" aria-busy="true" role="status">
                    <span class="sr-only">Loading summary</span>
                    <div class="ss-skel h-24"></div><div class="ss-skel h-40"></div><div class="ss-skel h-24"></div>
                </div>
                <div id="summaryError" class="hidden text-center py-12 text-red-500 font-bold text-lg"></div>

                <div id="summaryContent" class="hidden space-y-6">
                    ${renderTermBlock('midterm', 'Mid Term')}
                    ${renderTermBlock('finalterm', 'Final Term')}
                </div>
            </div>

        </div>
        <div id="ssActionBar" class="hidden ss-actions">
            <button id="openHistoryModalBtn" type="button" class="ss-act ss-act-secondary">
                <i class="fa-solid fa-clock-rotate-left mr-2" aria-hidden="true"></i> History
            </button>
            <button id="openMyGroupsBtn" type="button" class="ss-act ss-act-secondary">
                <i class="fa-solid fa-people-group mr-2" aria-hidden="true"></i> My Groups
            </button>
            <button id="openSubmitDocModalBtn" type="button" class="ss-act ss-act-primary">
                <i class="fa-solid fa-cloud-arrow-up mr-2" aria-hidden="true"></i> Upload
            </button>
        </div>
    `,

    renderDetailsModal: () => `
        <div id="detailsModal" class="hidden fixed inset-0 flex flex-col bg-gray-50 fade-in details-page" style="z-index:90">
            <div id="closeDetailsModalBg" class="hidden"></div>
            <div class="details-top sticky top-0">
                <div class="max-w-4xl mx-auto px-2 sm:px-6 py-2 flex items-center gap-1">
                    <button type="button" id="closeDetailsModalBtn" aria-label="Back" class="app-page-close text-white/90 hover:text-white focus:outline-none">
                        <i class="fa-solid fa-arrow-left text-xl"></i>
                    </button>
                    <h3 class="text-base sm:text-lg font-black text-white truncate" id="detailsModalTitle">Details</h3>
                </div>
            </div>
            <div class="flex-1 overflow-y-auto" style="padding-bottom:env(safe-area-inset-bottom)">
                <div class="max-w-4xl mx-auto bg-white sm:my-4 sm:rounded-xl sm:border sm:border-gray-200 overflow-hidden">
                    <table class="w-full text-sm text-left details-table">
                        <thead class="bg-gray-100 text-gray-700 sticky top-0 shadow-sm">
                            <tr>
                                <th class="px-4 py-3">Date</th>
                                <th class="px-4 py-3 text-center">Status / Info</th>
                                <th class="px-4 py-3 text-center" id="detailsScoreHeader">Score</th>
                            </tr>
                        </thead>
                        <tbody id="detailsTableBody" class="divide-y divide-gray-200 bg-white">
                        </tbody>
                    </table>
                </div>
            </div>
        </div>
    `
};

// The Submit Document form is also opened by lecturers (Manage Student > Upload document for student).
export const renderSubmitDocumentModal = () => DashboardUI.renderSubmitDocumentModal();

export const DashboardComponents = {
    renderDashboard: (user) => {
        const avatarSrc = getLoadableAvatarSrc(user.Avatar);
        const headerAvatar = avatarSrc ? `<img src="${safeUrl(avatarSrc)}" class="w-10 h-10 rounded-full object-cover aspect-square border-2 border-gray-200 shadow-sm" alt="Profile Picture" />` : '<i class="fa-solid fa-circle-user text-3xl text-gray-400"></i>';

        let displayCourse = 'N/A';
        if (user.Program_Course) {
            displayCourse = `${user.Program_Course} ${user.Program_Year || ''} ${user.Program_Section ? '- ' + user.Program_Section : ''}`.trim().replace(/\s+/g, ' ');
        }

        const panelAvatar = avatarSrc ? `<img src="${safeUrl(avatarSrc)}" class="w-28 h-28 rounded-full object-cover aspect-square border-4 border-white shadow-lg mx-auto cursor-pointer view-avatar-btn hover:opacity-80 transition" data-src="${safeUrl(avatarSrc)}" data-name="${escapeHtml(user.Name)}" data-info="${displayCourse}" role="button" tabindex="0" alt="Profile Picture" />` : '<i class="fa-solid fa-circle-user text-7xl text-gray-400 mx-auto block text-center"></i>';

        let lecturerBtns = '';
        const appearanceHtml = `
            <div class="mt-6">
                <div class="text-[11px] font-bold text-gray-400 uppercase tracking-wider mb-2">Appearance</div>
                <div class="grid grid-cols-3 gap-2" role="group" aria-label="Appearance">
                    <button type="button" class="theme-choice" data-theme-choice="auto" aria-pressed="false"><i class="fa-solid fa-circle-half-stroke mr-1" aria-hidden="true"></i>Auto</button>
                    <button type="button" class="theme-choice" data-theme-choice="light" aria-pressed="false"><i class="fa-solid fa-sun mr-1" aria-hidden="true"></i>Light</button>
                    <button type="button" class="theme-choice" data-theme-choice="dark" aria-pressed="false"><i class="fa-solid fa-moon mr-1" aria-hidden="true"></i>Dark</button>
                </div>
                <label class="flex items-center gap-3 min-h-[44px] mt-3 text-sm font-bold text-gray-700 cursor-pointer"><input type="checkbox" id="toastFeedbackToggle" class="w-5 h-5 shrink-0"><span>Sound and vibration for notifications</span></label>
                <button type="button" id="installAppBtn" class="w-full mt-3 flex justify-center items-center py-2 px-4 border border-gray-300 rounded-md text-sm font-bold text-gray-700 bg-white hover:bg-gray-50 focus:outline-none transition-colors">
                    <i class="fa-solid fa-mobile-screen-button mr-2" aria-hidden="true"></i> Install app
                </button>
            </div>
        `;

        lecturerBtns += appearanceHtml;

        return `
            ${DashboardUI.renderHeader(user, headerAvatar)}

            <main class="pt-24 pb-28 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full fade-in">
                <div id="courseContainer" class="w-full"></div>
            </main>

            ${user.role.toLowerCase() === 'lecturer' ? `<button type="button" data-toast-avoid class="open-create-course-btn dash-fab fixed bottom-6 right-6 z-30 h-14 pl-4 pr-5 bg-blue-600 hover:bg-blue-700 text-white rounded-full shadow-lg flex items-center gap-2 text-sm font-bold focus:outline-none focus-visible:ring-4 ring-blue-300 transition-colors" aria-label="Create new course"><i class="fa-solid fa-plus text-lg" aria-hidden="true"></i><span class="hidden sm:inline">New Course</span></button>` : ''}

            ${DashboardUI.renderTabBar(user.role.toLowerCase() === 'lecturer')}
            ${DashboardUI.renderProfilePanel(user, panelAvatar, displayCourse, lecturerBtns)}
            ${user.role.toLowerCase() === 'lecturer' ? DashboardUI.renderAdminPage(user) : ''}
            ${user.role.toLowerCase() === 'lecturer' ? DashboardUI.renderManageUsersModal() : ''}
            ${DashboardUI.renderChangePasswordModal()}
            ${user.role.toLowerCase() === 'lecturer' ? DashboardUI.renderCreateCourseModal() : ''}
            ${user.role.toLowerCase() === 'lecturer' ? DashboardUI.renderAddProgramModal() : ''}
            ${user.role.toLowerCase() === 'student' ? DashboardUI.renderStudentSummaryModal() : ''}
            ${user.role.toLowerCase() === 'student' ? DashboardUI.renderSubmitDocumentModal() : ''}
            ${user.role.toLowerCase() === 'student' ? DashboardUI.renderSubmissionHistoryModal() : ''}
            ${user.role.toLowerCase() === 'student' ? DashboardUI.renderMyGroupsModal() : ''}
            ${user.role.toLowerCase() === 'student' ? DashboardUI.renderDetailsModal() : ''}
            ${user.role.toLowerCase() === 'student' && ExamUI.renderAccessibleExamOverlay ? ExamUI.renderAccessibleExamOverlay() : ''}
            ${DashboardUI.renderGroupMembersModal()}
        `;
    }
};
