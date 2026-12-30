// js/auth.js
import './terms-consent.js';
import { clearClassCache } from './course-class.js';
import { RegisterSteps } from './register-steps.js';
import { NoMiddle } from './no-middle.js';
import { apiFetch, AppState, getDeviceId, apiPost, fileToBase64 } from './globals.js';
import { getLoadableAvatarSrc } from './components-utils.js';
import { UI } from './ui-feedback.js';
import { escapeHtml, safeUrl } from './html-utils.js';
import { getTerm } from './current-term.js';
import { fillClassCourseOptions } from './class-identity.js';

export const AuthModule = {
    // Shrinks a profile photo to at most 1024 px on the long side (JPEG) so a phone photo of several MB becomes about 150 KB.
    // If the browser cannot decode or draw it, the original file is sent.
    photoToBase64: async (file) => {
        try {
            const bitmap = await createImageBitmap(file);
            const scale = Math.min(1, 1024 / Math.max(bitmap.width, bitmap.height));
            const canvas = document.createElement('canvas');
            canvas.width = Math.max(1, Math.round(bitmap.width * scale));
            canvas.height = Math.max(1, Math.round(bitmap.height * scale));
            canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
            if (bitmap.close) bitmap.close();
            const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.85));
            if (blob && blob.size > 0 && blob.size < file.size) return await fileToBase64(blob);
        } catch (err) { /* fall back to the original file */ }
        return fileToBase64(file);
    },

    usersList: [],
    currentImageGallery: [],
    currentImageIndex: 0,

    init: () => {
        // Another device signed in (or the session ended): tell the student why they were sent to the sign-in screen.
        window.addEventListener('app:session-ended', (ev) => { const m = ev.detail && ev.detail.message; if (m) UI.error(m); });
        document.addEventListener('submit', AuthModule.handleForms);
        document.addEventListener('click', AuthModule.handleClicks);
        document.addEventListener('input', AuthModule.handleInputs);
        document.addEventListener('change', AuthModule.handleChanges);
    },

    handleForms: async (e) => {
        if (e.target.id === 'loginForm') {
            e.preventDefault();
            const btn = document.getElementById('loginBtn') || e.target.querySelector('button[type="submit"]');
            const errorDiv = document.getElementById('loginError');
            errorDiv.classList.add('hidden');
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Loading...';

            try {
                const loginBody = {
                    identifier: document.getElementById('loginId')?.value.trim() || document.getElementById('loginIdentifier')?.value.trim(),
                    password: document.getElementById('loginPassword').value,
                    requestReactivation: e.submitter && e.submitter.id === 'requestReactivationBtn' ? true : undefined,
                    inviteCode: (document.getElementById('loginInviteCode') || {}).value || undefined,
                    deviceId: getDeviceId()
                };
                let data;
                try {
                    data = await apiPost('/api/login', loginBody);
                } catch (first) {
                    // Signed in on another device: ask before signing that one out.
                    if (!(first.data && first.data.code === 'already-logged-in')) throw first;
                    const examNote = first.data.examInProgress ? ' An exam in progress there will be submitted with the answers saved so far.' : '';
                    const go = await UI.confirm({
                        title: 'Already signed in',
                        message: `This account is currently signed in on another device. If you continue, that device will be signed out.${examNote}`,
                        confirmText: 'Sign out the other device and continue',
                        cancelText: 'Cancel',
                        danger: true
                    });
                    if (!go) { btn.disabled = false; btn.innerHTML = 'Sign In'; return; }
                    data = await apiPost('/api/login', { ...loginBody, takeover: true });
                }
                
                AppState.setUser(data.user);
                AppState.setToken(data.token);
                if (data.joined) UI.success(`Account activated. You joined ${data.joined.CourseCode}.`);
                window.location.hash = 'dashboard';
            } catch (err) {
                errorDiv.textContent = err.message;
                // A not-yet-active or deactivated account can be activated with a class code.
                if (err.data && err.data.codeActivation) { const box = document.getElementById('loginCodeBox'); if (box) { box.classList.remove('hidden'); } }
                // Moved up a year level: offer to ask for reactivation (the password was already checked).
                if (err.data && err.data.reactivation && err.data.reactivation.allowed) {
                    const ask = document.createElement('button');
                    ask.type = 'submit';
                    ask.id = 'requestReactivationBtn';
                    ask.className = 'mt-2 block w-full bg-white text-blue-700 border border-blue-300 hover:bg-blue-50 py-2 rounded-md text-sm font-bold';
                    ask.textContent = 'Request reactivation';
                    errorDiv.appendChild(ask);
                }
                errorDiv.classList.remove('hidden');
            } finally {
                btn.disabled = false;
                btn.innerHTML = 'Sign In';
            }
        }

        if (e.target.id === 'registerForm') {
            e.preventDefault();
            const btn = document.getElementById('regSubmitBtn');
            const errorDiv = document.getElementById('registerError');
            const successDiv = document.getElementById('registerSuccess');
            const originalBtnText = btn.innerHTML;
            
            errorDiv.classList.add('hidden');
            successDiv.classList.add('hidden');
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Creating Account...';

            const pw = document.getElementById('regPassword').value;

            try {
                const payload = {
                    username: document.getElementById('regUsername').value.trim(),
                    password: pw,
                    name: `${document.getElementById('regLastName').value.trim()}, ${document.getElementById('regGivenName').value.trim()} ${document.getElementById('regSuffix').value.trim()}`.trim(),
                    middle_name: NoMiddle.value('regMiddleName', 'regNoMiddle'),
                    barangay: document.getElementById('regBarangay').value.trim(),
                    email: document.getElementById('regEmail').value.trim(),
                    university_email: document.getElementById('regUniEmail').value.trim() || undefined,
                    contact_number: document.getElementById('regContact').value.trim(),
                    birth_date: document.getElementById('regBirthDate').value || undefined,
                    sex: document.getElementById('regSex').value || undefined,
                    home_address: document.getElementById('regHomeAddress').value.trim() || undefined,
                    guardian_name: document.getElementById('regGuardianName').value.trim() || undefined,
                    guardian_contact: document.getElementById('regGuardianContact').value.trim() || undefined,
                    student_number: document.getElementById('regStudentNo').value.trim(),
                    program_course: document.getElementById('regPCourse').value,
                    program_year: document.getElementById('regPYear').value,
                    program_section: document.getElementById('regPSection').value.trim().toUpperCase(),
                    eye_condition: document.getElementById('regEyeCondition').value,
                    invite_code: document.getElementById('regInviteCode').value.trim() || undefined,
                    avatarBase64: null
                };

                const fileInput = document.getElementById('regFileInput');
                const cameraInput = document.getElementById('regCameraInput');
                let activeFile = null;
                
                if (fileInput && fileInput.files.length > 0) activeFile = fileInput.files[0];
                if (cameraInput && cameraInput.files.length > 0) activeFile = cameraInput.files[0];

                if (activeFile) {
                    payload.avatarBase64 = await AuthModule.photoToBase64(activeFile);
                } else {
                     throw new Error("Profile photo is required.");
                }

                const reg = await apiFetch('/api/register', {
                    method: 'POST',
                    body: JSON.stringify(payload)
                });

                successDiv.textContent = reg.activated
                    ? `Registration successful! Your account is active and you joined ${reg.course.CourseCode}. You can log in now.`
                    : "Registration successful! You can now log in once approved, or log in with a class code from your lecturer to activate it.";
                successDiv.classList.remove('hidden');
                e.target.reset();
                document.getElementById('avatarPreview').classList.add('hidden');
                setTimeout(() => window.location.hash = 'login', 3000);
            } catch (err) {
                errorDiv.textContent = err.message;
                errorDiv.classList.remove('hidden');
                RegisterSteps.showFor(err.message);
            } finally {
                window.scrollTo({ top: 0, behavior: 'smooth' });
                (errorDiv.classList.contains('hidden') ? successDiv : errorDiv).scrollIntoView({ block: 'center', behavior: 'smooth' });
                btn.disabled = false;
                btn.innerHTML = originalBtnText;
            }
        }

        if (e.target.id === 'updateDetailsForm') {
            e.preventDefault();
            const btn = document.getElementById('udSubmitBtn');
            const errorDiv = document.getElementById('udError');
            const successDiv = document.getElementById('udSuccess');
            
            errorDiv.classList.add('hidden');
            successDiv.classList.add('hidden');
            
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
            
            const givenName = document.getElementById('udGivenName').value.trim();
            const lastName = document.getElementById('udLastName').value.trim();
            const suffix = document.getElementById('udSuffix').value.trim();
            const formattedName = `${lastName}, ${givenName} ${suffix}`.trim();

            const payload = {
                userId: AppState.user.User_ID,
                password: document.getElementById('udPassword').value,
                name: formattedName,
                username: document.getElementById('udUsername').value.trim(),
                email: document.getElementById('udEmail').value.trim(),
                contact: document.getElementById('udContact').value.trim(),
                studentNumber: document.getElementById('udStudentNumber').value.trim()
            };
            if (document.getElementById('udBirthDate')) {
                payload.birthDate = document.getElementById('udBirthDate').value;
                payload.sex = document.getElementById('udSex').value;
                payload.homeAddress = document.getElementById('udHomeAddress').value.trim();
                payload.guardianName = document.getElementById('udGuardianName').value.trim();
                payload.guardianContact = document.getElementById('udGuardianContact').value.trim();
            }
            if (document.getElementById('udUniEmail')) payload.universityEmail = document.getElementById('udUniEmail').value.trim();
            if (document.getElementById('udMiddleName')) {
                payload.middleName = NoMiddle.value('udMiddleName', 'udNoMiddle');
                payload.barangay = document.getElementById('udBarangay').value.trim();
            }

            if (document.getElementById('udProgramCourse')) {
                payload.programCourse = document.getElementById('udProgramCourse').value.trim();
                payload.programYear = document.getElementById('udProgramYear').value.trim();
                payload.programSection = document.getElementById('udProgramSection').value.trim();
            }

            try {
                await apiFetch('/api/update-details', {
                    method: 'POST',
                    body: JSON.stringify(payload)
                });
                
                AppState.user.Name = payload.name;
                AppState.user.Username = payload.username;
                AppState.user.Email = payload.email;
                if (payload.universityEmail !== undefined) AppState.user.University_Email = payload.universityEmail || null;
                if (payload.birthDate !== undefined) Object.assign(AppState.user, { Birth_Date: payload.birthDate || null, Sex: payload.sex || null, Home_Address: payload.homeAddress || null, Guardian_Name: payload.guardianName || null, Guardian_Contact: payload.guardianContact || null });
                AppState.user.Contact_Number = payload.contact;
                AppState.user.Student_Number = payload.studentNumber;
                if (payload.middleName !== undefined) { AppState.user.Middle_Name = payload.middleName; AppState.user.Barangay = payload.barangay; }
                if (payload.programCourse !== undefined) {
                    AppState.user.Program_Course = payload.programCourse || null;
                    AppState.user.Program_Year = payload.programYear || null;
                    AppState.user.Program_Section = payload.programSection || null;
                    const progEl = document.getElementById('profileProgramText');
                    if (progEl) progEl.textContent = [payload.programCourse, payload.programYear, payload.programSection].filter(Boolean).join(' ') || 'Not assigned';
                }
                
                localStorage.setItem('portal_user', JSON.stringify(AppState.user));
                
                UI.success('Details updated');
                successDiv.textContent = "Details updated successfully.";
                successDiv.classList.remove('hidden');
                document.getElementById('udPassword').value = '';
                // js/profile-edit.js leaves edit mode and refreshes the name shown on the profile page.
                document.dispatchEvent(new CustomEvent('profile-saved'));
                setTimeout(() => successDiv.classList.add('hidden'), 2500);
            } catch (err) {
                document.getElementById('udPassword').value = '';   // the next Save asks for the password again
                errorDiv.textContent = err.message;
                errorDiv.classList.remove('hidden');
            } finally {
                btn.disabled = false;
                btn.innerHTML = 'Save Details';
            }
        }

        if (e.target.id === 'changePasswordForm') {
            e.preventDefault();
            const btn = document.getElementById('cpSubmitBtn');
            const errorDiv = document.getElementById('cpError');
            const successDiv = document.getElementById('cpSuccess');
            
            errorDiv.classList.add('hidden');
            successDiv.classList.add('hidden');
            
            const current = document.getElementById('cpCurrent').value;
            const newPw = document.getElementById('cpNew').value;
            const repeatPw = document.getElementById('cpRepeat').value;
            
            if (newPw !== repeatPw) {
                errorDiv.textContent = "New passwords do not match.";
                errorDiv.classList.remove('hidden');
                return;
            }
            
            btn.disabled = true;
            btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Saving...';
            
            try {
                const changed = await apiFetch('/api/change-password', {
                    method: 'POST',
                    body: JSON.stringify({ userId: AppState.user.User_ID, currentPassword: current, newPassword: newPw })
                });
                if (changed && changed.token) AppState.setToken(changed.token);   // other devices are signed out; this one stays in
                UI.success('Password updated');
                successDiv.textContent = "Password updated securely.";
                successDiv.classList.remove('hidden');
                e.target.reset();
                setTimeout(() => {
                    successDiv.classList.add('hidden');
                    document.getElementById('cpModal').classList.add('hidden');
                }, 2000);
            } catch (err) {
                errorDiv.textContent = err.message;
                errorDiv.classList.remove('hidden');
            } finally {
                btn.disabled = false;
                btn.innerHTML = 'Update Password';
            }
        }
    },

    handleInputs: (e) => {
        if (e.target.id === 'regStudentNo' || e.target.id === 'udStudentNumber') {
            let val = e.target.value.replace(/\D/g, '');
            if (val.length > 2) {
                val = val.substring(0, 2) + '-' + val.substring(2, 6);
            }
            e.target.value = val.substring(0, 7);
        }
        
        if (e.target.id === 'muSearchInput') {
            AuthModule.muLimit = AuthModule.MU_PAGE;
            AuthModule.renderManageUsers();
        }
    },

    handleChanges: async (e) => {
        if (['muFilterRole', 'muFilterCourse', 'muFilterYear', 'muFilterSection'].includes(e.target.id)) {
            AuthModule.muLimit = AuthModule.MU_PAGE;
            AuthModule.renderManageUsers();
        }
        if (e.target.id === 'muFilterStatus') {
            AuthModule.muLimit = AuthModule.MU_PAGE;
            AuthModule.renderManageUsers();
        }

        if (e.target.id === 'regFileInput' || e.target.id === 'regCameraInput') {
             const file = e.target.files[0];
             if (file) {
                 const reader = new FileReader();
                 reader.onload = (e) => {
                     const preview = document.getElementById('avatarPreview');
                     preview.src = e.target.result;
                     preview.classList.remove('hidden');
                 };
                 reader.readAsDataURL(file);
             }
        }
        
        if (e.target.classList.contains('mu-role-select')) {
            await AuthModule.setUserRole(e.target.dataset.userId, e.target.value, e.target);
            return;
        }

        if (e.target.classList.contains('mu-status-select')) {
            await AuthModule.setUserStatus(e.target.dataset.userId, e.target.value);
        }
    },

    // Admins only: change a user's role (student / lecturer / Admin).
    setUserRole: async (userId, role, select) => {
        const user = AuthModule.usersList.find(u => u.User_ID === userId);
        if (!user) return;
        const before = String(user.role || '').toLowerCase();
        const label = { student: 'Student', lecturer: 'Lecturer', admin: 'Admin' }[role];
        const ok = await UI.confirm({
            title: 'Change role?',
            message: `${user.Name} will become ${label === 'Admin' ? 'an Admin (a lecturer who can also see exam photos and change roles)' : 'a ' + label.toLowerCase()}. They see the change after they sign in again.`,
            confirmText: 'Change role', danger: role === 'student'
        });
        if (!ok) { if (select) select.value = before; return; }
        try {
            await apiPost('/api/update-user-role', { userId, role });
            user.role = role === 'admin' ? 'Admin' : role;
            AuthModule.renderManageUsers();
            UI.success(`${user.Name.split(',')[0]}: ${label}`);
        } catch (err) {
            if (select) select.value = before;
            UI.error('Failed to change role: ' + err.message);
        }
    },

    // Saves a status, then redraws the list. Used by the dropdown, the swipe-right shortcut and the action sheet.
    setUserStatus: async (studentId, status) => {
        const user = AuthModule.usersList.find(u => u.User_ID === studentId);
        const previous = user ? user.account_status : null;
        if (user) user.account_status = status;
        AuthModule.renderManageUsers();
        try {
            await apiFetch('/api/update-user-status', {
                method: 'POST',
                body: JSON.stringify({ studentId, status })
            });
            if (user) UI.success(`${user.Name.split(',')[0]}: ${status}`);
        } catch (err) {
            if (user) user.account_status = previous;
            AuthModule.renderManageUsers();
            UI.error('Failed to update status: ' + err.message);
        }
    },

    // Bottom sheet with every status, opened by swiping a card left.
    openStatusSheet: (studentId) => {
        const user = AuthModule.usersList.find(u => u.User_ID === studentId);
        if (!user) return;
        const overlay = document.createElement('div');
        overlay.className = 'fixed inset-0 flex items-end justify-center fade-in';
        overlay.style.zIndex = '320';   // inline: see UI.confirm
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.setAttribute('aria-label', 'Change status');
        const options = ['Active', 'Inactive', 'Suspended', 'UD', 'Dropped', 'Graduated'];
        overlay.innerHTML = `
            <div class="absolute inset-0 bg-gray-900 bg-opacity-50" data-sheet-close></div>
            <div class="relative bg-white w-full max-w-md rounded-t-2xl p-4 sheet-panel" style="padding-bottom: calc(1rem + env(safe-area-inset-bottom, 0px))">
                <div class="text-center text-sm font-bold text-gray-800 mb-3 truncate">${escapeHtml(user.Name)}</div>
                <div class="grid gap-2">
                    ${options.map(o => `<button type="button" data-status="${o}" class="w-full py-3 rounded-xl border text-sm font-bold ${o === user.account_status ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-800 border-gray-300'}">${o}${o === user.account_status ? ' (current)' : ''}</button>`).join('')}
                    <button type="button" data-sheet-close class="w-full py-3 rounded-xl text-sm font-bold text-gray-500">Cancel</button>
                </div>
            </div>`;
        overlay.addEventListener('click', (ev) => {
            const status = ev.target.closest('[data-status]');
            if (status) {
                if (status.dataset.status !== user.account_status) AuthModule.setUserStatus(studentId, status.dataset.status);
                overlay.remove();
            } else if (ev.target.closest('[data-sheet-close]')) {
                overlay.remove();
            }
        });
        document.body.appendChild(overlay);
    },

    updateGlobalImageUI: () => {
        const item = AuthModule.currentImageGallery[AuthModule.currentImageIndex];
        if (!item) return;

        document.getElementById('globalImageSrc').src = item.src;
        document.getElementById('giName').textContent = item.name;
        document.getElementById('giInfo').textContent = item.info;
        
        document.getElementById('globalImageDetails').classList.remove('hidden');
        
        const prevBtn = document.getElementById('prevGlobalImageBtn');
        const nextBtn = document.getElementById('nextGlobalImageBtn');
        
        if (AuthModule.currentImageGallery.length > 1) {
            if (AuthModule.currentImageIndex > 0) prevBtn.classList.remove('hidden');
            else prevBtn.classList.add('hidden');
            
            if (AuthModule.currentImageIndex < AuthModule.currentImageGallery.length - 1) nextBtn.classList.remove('hidden');
            else nextBtn.classList.add('hidden');
        } else {
            prevBtn.classList.add('hidden');
            nextBtn.classList.add('hidden');
        }
    },

    handleClicks: (e) => {
        if (e.target.closest('#toggleLoginPassword')) {
            const input = document.getElementById('loginPassword');
            const icon = e.target.closest('#toggleLoginPassword').querySelector('i');
            if (input.type === 'password') {
                input.type = 'text';
                icon.classList.replace('fa-eye', 'fa-eye-slash');
            } else {
                input.type = 'password';
                icon.classList.replace('fa-eye-slash', 'fa-eye');
            }
            const shown = input.type === 'text';
            const tbtn = e.target.closest('#toggleLoginPassword');
            tbtn.setAttribute('aria-pressed', String(shown));
            tbtn.setAttribute('aria-label', shown ? 'Hide password' : 'Show password');
        }
        
        if (e.target.closest('#btnCamera')) {
             document.getElementById('regCameraInput').click();
        }
        
        if (e.target.closest('#btnFile')) {
             document.getElementById('regFileInput').click();
        }

        if (e.target.closest('#profileToggleBtn')) {
            document.getElementById('profilePanelOverlay').classList.remove('hidden');
            const panel = document.getElementById('profilePanel');
            panel.classList.remove('translate-x-full');
            panel.classList.add('translate-x-0');
        }

        if (e.target.closest('#closeProfilePanel') || e.target.id === 'profilePanelOverlay') {
            document.getElementById('profilePanelOverlay').classList.add('hidden');
            const panel = document.getElementById('profilePanel');
            panel.classList.add('translate-x-full');
            panel.classList.remove('translate-x-0');
        }

        const muChip = e.target.closest('.mu-chip');
        if (muChip) {
            const sel = document.getElementById('muFilterStatus');
            if (sel) { sel.value = muChip.dataset.status; AuthModule.muLimit = AuthModule.MU_PAGE; AuthModule.renderManageUsers(); }
            return;
        }

        if (e.target.closest('#muShowMore')) {
            AuthModule.muLimit = (AuthModule.muLimit || AuthModule.MU_PAGE) + AuthModule.MU_PAGE;
            AuthModule.renderManageUsers();
            return;
        }

        if (e.target.closest('#logoutBtn')) {
            // Tell the server so the account can be used on another device without a warning.
            if (AppState.user && AppState.token) apiFetch('/api/logout', { method: 'POST', body: JSON.stringify({ userId: AppState.user.User_ID }), timeoutMs: 5000 }).catch(() => {});
            AppState.setUser(null);
            localStorage.removeItem('user');
            clearClassCache();   // saved class rosters and dashboards must not outlive the sign-in
            window.location.hash = 'login';
        }


        if (e.target.closest('#openCpModalBtn')) {
            document.getElementById('profilePanelOverlay').classList.add('hidden');
            document.getElementById('profilePanel').classList.add('translate-x-full');
            document.getElementById('profilePanel').classList.remove('translate-x-0');
            document.getElementById('cpModal').classList.remove('hidden');
        }

        if (e.target.closest('#closeCpModalBtn') || e.target.id === 'cpModalOverlay') {
            document.getElementById('cpModal').classList.add('hidden');
            document.getElementById('changePasswordForm').reset();
            document.getElementById('cpError').classList.add('hidden');
            document.getElementById('cpSuccess').classList.add('hidden');
        }
        
        if (e.target.closest('#openCreateCourseModalBtn, .open-create-course-btn')) {
            document.getElementById('profilePanelOverlay').classList.add('hidden');
            document.getElementById('profilePanel').classList.add('translate-x-full');
            document.getElementById('profilePanel').classList.remove('translate-x-0');
            document.getElementById('ccModal').classList.remove('hidden');
            // Prefill the current term (set by an admin in Admin tools) unless already filled in.
            const ay = document.getElementById('courseAY'), sem = document.getElementById('courseSemester');
            const term = getTerm();
            if (ay && !ay.value) ay.value = term.ay;
            if (sem && !sem.value) sem.value = term.sem;
            fillClassCourseOptions('targetCourse', document.getElementById('targetCourse').value);
        }

        if (e.target.closest('#closeCcModalBtn') || e.target.id === 'ccModalOverlay') {
            document.getElementById('ccModal').classList.add('hidden');
        }
        
        if (e.target.closest('#openApModalBtn')) {
            document.getElementById('profilePanelOverlay').classList.add('hidden');
            document.getElementById('profilePanel').classList.add('translate-x-full');
            document.getElementById('profilePanel').classList.remove('translate-x-0');
            document.getElementById('apModal').classList.remove('hidden');
        }

        if (e.target.closest('#closeApModalBtn') || e.target.id === 'apModalOverlay') {
            document.getElementById('apModal').classList.add('hidden');
        }

        if (e.target.closest('#openMuModalBtn')) {
            document.getElementById('profilePanelOverlay').classList.add('hidden');
            document.getElementById('profilePanel').classList.add('translate-x-full');
            document.getElementById('profilePanel').classList.remove('translate-x-0');
            document.getElementById('muModal').classList.remove('hidden');
            AuthModule.loadManageUsers();
        }

        if (e.target.closest('#closeMuModalBtn') || e.target.id === 'muModalOverlay') {
            document.getElementById('muModal').classList.add('hidden');
            document.getElementById('muSearchInput').value = '';
            document.getElementById('muFilterStatus').value = '';
            ['muFilterRole', 'muFilterCourse', 'muFilterYear', 'muFilterSection'].forEach(id => { const s = document.getElementById(id); if (s) s.value = ''; });
        }
        
        if (e.target.closest('.view-avatar-btn')) {
            const clickedBtn = e.target.closest('.view-avatar-btn');
            
            const allAvatars = Array.from(document.querySelectorAll('.view-avatar-btn'));
            AuthModule.currentImageGallery = allAvatars.map(a => ({
                src: a.dataset.src,
                name: a.dataset.name || '',
                info: a.dataset.info || ''
            }));
            
            AuthModule.currentImageIndex = AuthModule.currentImageGallery.findIndex(item => item.src === clickedBtn.dataset.src);
            
            if (AuthModule.currentImageIndex === -1) {
                AuthModule.currentImageIndex = 0;
            }

            AuthModule.updateGlobalImageUI();
            document.getElementById('globalImageModal').classList.remove('hidden');
        }

        if (e.target.closest('#nextGlobalImageBtn')) {
            if (AuthModule.currentImageIndex < AuthModule.currentImageGallery.length - 1) {
                AuthModule.currentImageIndex++;
                AuthModule.updateGlobalImageUI();
            }
        }

        if (e.target.closest('#prevGlobalImageBtn')) {
            if (AuthModule.currentImageIndex > 0) {
                AuthModule.currentImageIndex--;
                AuthModule.updateGlobalImageUI();
            }
        }

        if (e.target.closest('#closeGlobalImageBtn') || e.target.id === 'closeGlobalImageBg') {
            const modal = document.getElementById('globalImageModal');
            if (modal) {
                modal.classList.add('hidden');
                document.getElementById('globalImageSrc').src = '';
                AuthModule.currentImageGallery = [];
                AuthModule.currentImageIndex = 0;
            }
        }
    },

    loadPrograms: async () => {
        const selects = ['regPCourse'].map(id => document.getElementById(id)).filter(Boolean);
        if (!selects.length) return;
        const fill = (html) => selects.forEach(s => { s.innerHTML = html; });

        try {
            const ts = new Date().getTime();
            const data = await apiFetch(`/api/programs?_t=${ts}`);

            if (data.programs && data.programs.length > 0) {
                fill('<option value="" disabled selected>Select Course</option>' +
                    data.programs.map(p => `<option value="${escapeHtml(p.ProgramCode)}">${escapeHtml(p.ProgramName || p.ProgramCode)}</option>`).join(''));
            } else {
                fill('<option value="" disabled selected>No courses available</option>');
            }
        } catch (err) {
            fill('<option value="" disabled selected>Error loading courses</option>');
            console.error('Failed to load programs:', err);
        }
    },

    // Manage Users draws 40 cards at a time ("Show more" adds 40), so a long list does not make a phone draw hundreds of cards and avatars at once.
    MU_PAGE: 40,
    muLimit: 40,

    loadManageUsers: async () => {
        const list = document.getElementById('manageUsersList');
        if (!list) return;
        list.innerHTML = '<div class="text-center py-10"><i class="fa-solid fa-spinner fa-spin text-blue-600 text-3xl"></i></div>';
        try {
            const ts = new Date().getTime();
            const data = await apiFetch(`/api/users?_t=${ts}`);
            AuthModule.usersList = data.users;
            AuthModule.muLimit = AuthModule.MU_PAGE;
            AuthModule.renderManageUsers();
        } catch(err) {
            list.innerHTML = `<div class="text-red-500 p-4 text-center font-bold bg-red-50 border border-red-200 rounded">${escapeHtml(err.message)}</div>`;
        }
    },

    // Fills the four filter dropdowns (keeping what is chosen) and returns the chosen values.
    fillUserFilters: () => {
        const val = (id) => document.getElementById(id)?.value || '';
        const keep = { role: val('muFilterRole'), course: val('muFilterCourse'), year: val('muFilterYear'), section: val('muFilterSection') };
        const uniq = (key) => [...new Set(AuthModule.usersList.map(u => String(u[key] || '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
        const roles = [['', 'All roles'], ['student', 'Students'], ['lecturer', 'Lecturers']];
        if (AppState.user && AppState.user.isAdmin) roles.push(['admin', 'Admins']);
        const fill = (id, rows, chosen) => {
            const el = document.getElementById(id);
            if (!el) return '';
            const html = rows.map(([v, t]) => `<option value="${escapeHtml(v)}">${escapeHtml(t)}</option>`).join('');
            if (el.dataset.sig !== html) { el.innerHTML = html; el.dataset.sig = html; }
            el.value = rows.some(([v]) => v === chosen) ? chosen : '';
            return el.value;
        };
        return {
            role: fill('muFilterRole', roles, keep.role),
            course: fill('muFilterCourse', [['', 'All courses'], ...uniq('Program_Course').map(v => [v, v])], keep.course),
            year: fill('muFilterYear', [['', 'All years'], ...uniq('Program_Year').map(v => [v, /^\d+$/.test(v) ? 'Year ' + v : v])], keep.year),
            section: fill('muFilterSection', [['', 'All sections'], ...uniq('Program_Section').map(v => [v, v.length <= 3 ? 'Section ' + v : v])], keep.section)
        };
    },

    renderManageUsers: () => {
        const list = document.getElementById('manageUsersList');
        const keepScroll = list ? list.scrollTop : 0;
        const search = document.getElementById('muSearchInput')?.value.toLowerCase() || '';
        const filter = document.getElementById('muFilterStatus')?.value || '';
        
        // Status chips with counts (the counts follow the search box).
        const chipsEl = document.getElementById('muChips');
        if (chipsEl) {
            const searched = AuthModule.usersList.filter(u => u.Name.toLowerCase().includes(search) || (u.Student_Number && u.Student_Number.toLowerCase().includes(search)));
            const chips = [['', 'All', searched.length], ...['Active', 'Inactive', 'Suspended', 'UD', 'Dropped', 'Graduated'].map(st => [st, st, searched.filter(u => u.account_status === st).length])];
            chipsEl.innerHTML = chips.map(([val, label, n]) =>
                `<button type="button" class="mu-chip flex-shrink-0${val === filter ? ' is-on' : ''}" data-status="${val}" aria-pressed="${val === filter}">${label} ${n}</button>`).join('');
        }

        // Role / program course / year / section filters. Their choices come from the users on the list; Admin is offered to Admins only.
        const fv = AuthModule.fillUserFilters();
        const roleOf = (u) => String(u.role || '').toLowerCase();
        const filtered = AuthModule.usersList.filter(u => {
            const matchSearch = u.Name.toLowerCase().includes(search) || (u.Student_Number && u.Student_Number.toLowerCase().includes(search));
            const matchFilter = filter === '' || u.account_status === filter;
            const matchRole = !fv.role || roleOf(u) === fv.role;
            const matchCourse = !fv.course || (u.Program_Course || '') === fv.course;
            const matchYear = !fv.year || String(u.Program_Year || '') === fv.year;
            const matchSection = !fv.section || (u.Program_Section || '') === fv.section;
            return matchSearch && matchFilter && matchRole && matchCourse && matchYear && matchSection;
        });
        
        if(filtered.length === 0) {
            list.innerHTML = '<div class="text-gray-500 p-8 text-center text-sm font-medium">No users found.</div>';
            return;
        }
        
        const limit = AuthModule.muLimit || AuthModule.MU_PAGE;
        const more = filtered.length - limit;
        list.innerHTML = filtered.slice(0, limit).map(u => {
            const avatarSrc = u.Avatar ? getLoadableAvatarSrc(u.Avatar) : null;
            const avatarImg = avatarSrc 
                ? `<img src="${safeUrl(avatarSrc)}" class="w-12 h-12 sm:w-14 sm:h-14 rounded-full object-cover border border-gray-200 cursor-pointer view-avatar-btn hover:opacity-80 transition shadow-sm" data-src="${safeUrl(avatarSrc)}" data-name="${escapeHtml(u.Name)}" data-info="${escapeHtml(u.course || '')} ${escapeHtml(u.year || '')} ${escapeHtml(u.section || '')}">` 
                : `<i class="fa-solid fa-circle-user text-[48px] sm:text-[56px] text-gray-300"></i>`;
                
            const regDate = u.registration_timestamp ? new Date(u.registration_timestamp + 'Z').toLocaleString() : 'N/A';
            const disabilityBadge = u.eye_condition === 'Legally Blind'
                ? `<span class="ml-1 text-[9px] bg-amber-100 text-amber-900 px-2 py-0.5 rounded border border-amber-300 font-black uppercase"><i class="fa-solid fa-universal-access mr-1"></i>Legally Blind</span>`
                : '';
            
            return `
            <div class="mu-card flex flex-col sm:flex-row justify-between items-start sm:items-center p-3 sm:p-4 bg-white border border-gray-200 rounded-lg shadow-sm hover:border-blue-300 transition gap-4" data-user-id="${u.User_ID}">
                <div class="flex items-center gap-4 w-full sm:w-auto overflow-hidden">
                    <div class="flex-shrink-0">
                        ${avatarImg}
                    </div>
                    <div class="overflow-hidden min-w-0">
                        <div class="font-black text-gray-800 text-sm sm:text-base truncate">${escapeHtml(u.Name)}${u.Reactivation_Requested ? '<span class="ml-1 text-[9px] bg-blue-600 text-white px-1.5 py-0.5 rounded font-black uppercase" title="Asked to be reactivated at the login screen">Reactivation requested</span>' : ''} <span class="ml-2 text-[9px] bg-blue-50 text-blue-700 px-2 py-0.5 rounded border border-blue-200 uppercase tracking-widest align-middle">${escapeHtml(u.role)}</span>${disabilityBadge}</div>
                        
                        <div class="text-[11px] sm:text-xs text-gray-600 mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                            <span class="font-bold text-gray-800 bg-gray-100 px-1.5 py-0.5 rounded border border-gray-200">${escapeHtml(u.Student_Number || 'N/A')}</span>
                            <a href="mailto:${escapeHtml(u.Email || '')}" class="text-blue-600 hover:underline truncate bg-blue-50 px-1.5 py-0.5 rounded border border-blue-100 transition inline-flex items-center" title="Send Email"><i class="fa-regular fa-envelope mr-1.5"></i>${escapeHtml(u.Email || 'No Email Provided')}</a>
                        </div>
                        ${(u.Program_Course || u.Program_Year || u.Program_Section) ? `<div class="text-[10px] sm:text-[11px] text-blue-700 mt-1 truncate"><i class="fa-solid fa-book-open mr-1.5"></i>Program: ${escapeHtml(u.Program_Course || '')} ${escapeHtml(u.Program_Year || '')} ${escapeHtml(u.Program_Section || '')}</div>` : ''}
                        <div class="text-[9px] sm:text-[10px] text-gray-400 font-mono mt-1 uppercase tracking-wider"><i class="fa-regular fa-clock mr-1"></i>Reg: ${regDate}</div>
                    </div>
                </div>
                <div class="w-full sm:w-auto flex-shrink-0 mt-2 sm:mt-0 pt-3 sm:pt-0 border-t sm:border-t-0 border-gray-100">
                    ${String(u.role).toLowerCase() === 'student' ? `<button type="button" class="mu-edit-btn w-full sm:w-36 mb-2 px-3 min-h-[44px] text-xs sm:text-sm font-bold border border-blue-300 text-blue-700 bg-blue-50 hover:bg-blue-100 rounded-md" data-user-id="${escapeHtml(u.User_ID)}"><i class="fa-solid fa-pen mr-1.5" aria-hidden="true"></i>Edit details</button>` : ''}
                    ${AppState.user && AppState.user.isAdmin && u.User_ID !== AppState.user.User_ID ? `<label class="block text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Role</label>
                    <select class="mu-role-select ctl w-full sm:w-36 px-3 mb-2 text-xs sm:text-sm font-bold border border-gray-300 rounded-md bg-gray-50 cursor-pointer" data-user-id="${u.User_ID}" aria-label="Role of ${escapeHtml(u.Name)}">
                        ${[['student', 'Student'], ['lecturer', 'Lecturer'], ['admin', 'Admin']].map(([v, t]) => `<option value="${v}" ${String(u.role || '').toLowerCase() === v ? 'selected' : ''}>${t}</option>`).join('')}
                    </select>` : ''}
                    <label class="block sm:hidden text-[10px] font-bold text-gray-400 uppercase tracking-wider mb-1">Account Status</label>
                    <select class="mu-status-select w-full sm:w-36 px-3 py-2 text-xs sm:text-sm font-bold border rounded-md outline-none cursor-pointer transition shadow-sm ${
                        u.account_status === 'Active' ? 'text-green-700 border-green-300 bg-green-50 focus:ring-green-500' : 
                        u.account_status === 'Inactive' ? 'text-gray-600 border-gray-300 bg-gray-50 focus:ring-gray-500' :
                        u.account_status === 'Suspended' ? 'text-orange-700 border-orange-300 bg-orange-50 focus:ring-orange-500' :
                        u.account_status === 'UD' ? 'text-red-600 border-red-300 bg-red-50 focus:ring-red-500' :
                        u.account_status === 'Dropped' ? 'text-red-800 border-red-400 bg-red-100 focus:ring-red-500' : 'text-gray-600 border-gray-300 bg-gray-50'
                    }" data-user-id="${u.User_ID}">
                        <option value="Active" ${u.account_status === 'Active' ? 'selected' : ''}>Active</option>
                        <option value="Inactive" ${u.account_status === 'Inactive' ? 'selected' : ''}>Inactive</option>
                        <option value="Suspended" ${u.account_status === 'Suspended' ? 'selected' : ''}>Suspended</option>
                        <option value="UD" ${u.account_status === 'UD' ? 'selected' : ''}>UD</option>
                        <option value="Dropped" ${u.account_status === 'Dropped' ? 'selected' : ''}>Dropped</option>
                        <option value="Graduated" ${u.account_status === 'Graduated' ? 'selected' : ''}>Graduated</option>
                    </select>
                </div>
            </div>
            `;
        }).join('') + (more > 0 ? `<div class="text-center py-3"><button type="button" id="muShowMore" class="px-5 min-h-[44px] rounded-lg border border-blue-200 bg-blue-50 text-blue-700 font-bold text-sm">Show more (${more} left)</button></div>` : '');
        list.scrollTop = keepScroll;
    }
};
