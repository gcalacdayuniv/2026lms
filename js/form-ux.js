// js/form-ux.js
// Form behaviour shared by every screen (README "Forms"):
//  - Floating labels: a label that sits directly above a text field moves into the field and floats up on focus / when it has a value.
//  - Validate on blur: a field is checked when the person leaves it; the message appears right next to the field (never in a toast).
//  - A keystroke (or a change) in a field with an error clears that error at once.
//  - Error summary on top of the form (or dialog), listing every field with an error; each line jumps to its field.
//  - Number fields get the number keypad that matches them (whole numbers / decimals).
// Screens do not have to opt in: the enhancer watches the page. Opt out with data-no-float / data-no-validate on a field or its form.
// For checks the browser cannot do, call FormUX.fieldError(field, 'message') or FormUX.validate(container).

const FIELD_SEL = 'input:not([type="hidden"]):not([type="button"]):not([type="submit"]):not([type="reset"]):not([type="file"]):not([type="image"]), select, textarea';
const FLOAT_TYPES = new Set(['text', 'email', 'password', 'tel', 'number', 'search', 'url', '']);
const SKIP_BLUR_TARGET = '[data-overlay-close], [data-ux-skip], button[id^="close"], button[id*="cancel" i], button[id*="Cancel"], [aria-label="Close"]';
const supportsHas = () => { try { return !!(window.CSS && CSS.supports && CSS.supports('selector(:has(*))')); } catch (e) { return false; } };

let uid = 0;
const fieldId = (el) => { if (!el.id) el.id = `uxf${++uid}`; return el.id; };

// ---- What the person calls this field -------------------------------------------------------------------------------------
export const fieldName = (el) => {
    let text = '';
    const lab = el.id && document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
    if (lab) text = lab.textContent;
    else if (el.closest('label')) text = el.closest('label').textContent;
    if (!text) text = el.getAttribute('aria-label') || el.getAttribute('data-label') || el.placeholder || el.name || el.id || 'this field';
    text = text.replace(/\(.*?\)/g, ' ').replace(/[*:]/g, ' ').replace(/\s+/g, ' ').trim();
    return text.length > 40 ? text.slice(0, 38) + '…' : text;
};

// ---- Message for the first thing wrong -------------------------------------------------------------------------------------
export const messageFor = (el) => {
    const v = el.validity;
    if (!v || v.valid) return '';
    const name = fieldName(el);
    if (v.customError) return el.validationMessage;
    if (v.valueMissing) {
        if (el.type === 'checkbox') return `Tick “${name}” to continue.`;
        if (el.type === 'radio' || el.tagName === 'SELECT') return `Choose ${name}.`;
        return `Enter ${name}.`;
    }
    if (v.typeMismatch) return el.type === 'email' ? 'Enter a valid email address, like name@example.com.' : el.type === 'url' ? 'Enter a full web address, starting with https://.' : `Check ${name}.`;
    if (v.badInput) return `${name} must be a number.`;
    if (v.tooShort) return `${name} needs at least ${el.minLength} characters (now ${el.value.length}).`;
    if (v.tooLong) return `${name} can have at most ${el.maxLength} characters.`;
    if (v.rangeUnderflow) return `${name} must be at least ${el.min}.`;
    if (v.rangeOverflow) return `${name} must be at most ${el.max}.`;
    if (v.stepMismatch) return /^\d+$/.test(el.step || '1') ? `${name} must be a whole number.` : `Use a valid number for ${name}.`;
    if (v.patternMismatch) return el.title ? el.title : `${name} is not in the right format.`;
    return el.validationMessage || `Check ${name}.`;
};

// ---- Inline error next to the field ----------------------------------------------------------------------------------------
const errHost = (el) => {   // after the field, or after its box when the field shares a row (password + eye button)
    let anchor = el;
    const p = el.parentElement;
    if (p && p !== document.body && (p.classList.contains('relative') || getComputedStyle(p).display.includes('flex')) && p.children.length > 1 && !p.querySelector('label')) anchor = p;
    return anchor;
};

export const showFieldError = (el, message) => {
    const id = fieldId(el);
    let p = document.getElementById(`${id}-err`);
    if (!p) {
        p = document.createElement('p');
        p.id = `${id}-err`;
        p.className = 'ux-field-error';
        p.setAttribute('aria-live', 'polite');
        errHost(el).insertAdjacentElement('afterend', p);
    }
    p.innerHTML = '<i class="fa-solid fa-circle-exclamation" aria-hidden="true"></i> <span></span>';
    p.lastElementChild.textContent = message;
    el.setAttribute('aria-invalid', 'true');
    const ids = new Set((el.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean));
    ids.add(p.id);
    el.setAttribute('aria-describedby', [...ids].join(' '));
    el.classList.add('ux-invalid');
    el.dataset.uxMsg = message;
};

export const clearFieldError = (el) => {
    const id = el.id;
    if (!id && !el.dataset.uxMsg) return;
    const p = id && document.getElementById(`${id}-err`);
    if (p) p.remove();
    el.removeAttribute('aria-invalid');
    el.classList.remove('ux-invalid');
    delete el.dataset.uxMsg;
    const ids = (el.getAttribute('aria-describedby') || '').split(/\s+/).filter(x => x && x !== `${id}-err`);
    if (ids.length) el.setAttribute('aria-describedby', ids.join(' ')); else el.removeAttribute('aria-describedby');
    el.setCustomValidity && el.setCustomValidity('');
    refreshSummary(el.closest('[data-ux-summary-host]') || el.form || el.closest('[role="dialog"]') || document);
};

// ---- Summary on top ---------------------------------------------------------------------------------------------------------
const refreshSummary = (root) => {
    const sum = root && root.querySelector && root.querySelector('.ux-summary');
    if (!sum) return;
    const bad = [...root.querySelectorAll('[aria-invalid="true"]')].filter(el => el.dataset.uxMsg);
    if (!bad.length) { sum.remove(); return; }
    renderSummary(sum, bad);
};

const renderSummary = (sum, bad) => {
    sum.innerHTML = `<p class="ux-summary-title"><i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i> <span></span></p><ul></ul>`;
    sum.querySelector('span').textContent = bad.length === 1 ? 'Fix 1 field to continue:' : `Fix ${bad.length} fields to continue:`;
    const ul = sum.querySelector('ul');
    bad.forEach((el) => {
        const li = document.createElement('li');
        const a = document.createElement('a');
        a.href = `#${fieldId(el)}`;
        a.textContent = el.dataset.uxMsg;
        a.addEventListener('click', (e) => { e.preventDefault(); el.focus({ preventScroll: false }); try { el.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (x) { /* old browser */ } });
        li.appendChild(a);
        ul.appendChild(li);
    });
};

const showSummary = (root, bad) => {
    let sum = root.querySelector('.ux-summary');
    if (!sum) {
        sum = document.createElement('div');
        sum.className = 'ux-summary';
        sum.setAttribute('role', 'alert');
        const isForm = root.matches && root.matches('form');
        const holder = isForm ? root : (root.querySelector('[data-overlay-panel]') || root.querySelector('.sheet-panel') || root);
        const header = holder.querySelector(':scope > .app-page-header');   // a dialog: just under its title bar
        if (header) header.insertAdjacentElement('afterend', sum);
        else if (holder.firstElementChild) holder.insertBefore(sum, holder.firstElementChild);
        else holder.appendChild(sum);
    }
    renderSummary(sum, bad);
    return sum;
};

// ---- Checks ------------------------------------------------------------------------------------------------------------------
const checkable = (el) => !el.disabled && !el.hidden && !el.closest('[hidden], .hidden, [data-no-validate]') && !el.readOnly && el.willValidate !== false;

export const validateField = (el) => {
    if (!checkable(el)) return true;
    const msg = messageFor(el);
    if (msg) { showFieldError(el, msg); return false; }
    clearFieldError(el);
    return true;
};

// Check every field inside root (a form or a dialog). Shows each error next to its field and the summary on top, moves focus to the
// first one. Returns true when all fields are fine. Use it in a Save handler that does not rely on a native submit.
export const validate = (root, { focus = true } = {}) => {
    const box = typeof root === 'string' ? document.getElementById(root) : root;
    if (!box) return true;
    const bad = [];
    box.querySelectorAll(FIELD_SEL).forEach((el) => { if (!validateField(el) && checkable(el)) bad.push(el); });
    if (!bad.length) { box.querySelector('.ux-summary')?.remove(); return true; }
    showSummary(box, bad);
    if (focus) bad[0].focus();
    return false;
};

// An error only the app can know (a duplicate name, a server answer that blocks the form): next to the field + the summary.
export const fieldError = (target, message) => {
    const el = typeof target === 'string' ? document.getElementById(target) : target;
    if (!el) return false;
    showFieldError(el, message);
    if (!el.matches(FIELD_SEL)) el.addEventListener('click', () => clearFieldError(el), { once: true });   // a button: the message goes when it is used again
    const box = el.form || el.closest('[data-overlay-panel]')?.parentElement || el.closest('[role="dialog"]') || el.parentElement;
    const bad = [...box.querySelectorAll('[aria-invalid="true"]')].filter(x => x.dataset.uxMsg);
    showSummary(box, bad);
    el.focus();
    return true;
};

// ---- Number fields -------------------------------------------------------------------------------------------------------------
const NUMERIC_NAME = /(^|[^a-z])(score|points?|pts|marks?|minutes|mins|seconds|secs|limit|count|qty|quantity|weight|percent|units|hours|bonus|duration)([^a-z]|$)/i;
const enhanceNumeric = (root) => {
    root.querySelectorAll('input[type="number"]').forEach((el) => {
        if (el.dataset.uxNum) return;
        el.dataset.uxNum = '1';
        if (!el.hasAttribute('inputmode')) {
            const whole = /^\d+$/.test(el.getAttribute('step') || '1') && !/[.]/.test(el.getAttribute('min') || '') && Number(el.getAttribute('min') || 0) >= 0;
            el.setAttribute('inputmode', whole ? 'numeric' : 'decimal');
        }
        el.setAttribute('enterkeyhint', el.getAttribute('enterkeyhint') || 'next');
        if (!el.hasAttribute('autocomplete')) el.setAttribute('autocomplete', 'off');
    });
    // Text fields that hold a number but forgot the keypad (named score, points, minutes ...).
    root.querySelectorAll('input[type="text"]:not([inputmode]):not([data-no-numeric])').forEach((el) => {
        if (el.dataset.uxNum) return;
        el.dataset.uxNum = '1';
        if (NUMERIC_NAME.test(`${el.id} ${el.name}`.replace(/([a-z])([A-Z])/g, '$1 $2'))) el.setAttribute('inputmode', 'decimal');
    });
};
// The mouse wheel must not change a number while the page scrolls past it.
document.addEventListener('wheel', (e) => { const t = e.target; if (t && t.type === 'number' && document.activeElement === t) t.blur(); }, { passive: true, capture: true });

// ---- Floating labels -------------------------------------------------------------------------------------------------------------
const unfloat = (label, ctl) => {
    delete label.dataset.fl; label.dataset.noFloat = '1'; label.removeAttribute('data-fl');
    ctl.removeAttribute('data-flc'); ctl.classList.remove('ux-flc');
    ctl.setAttribute('placeholder', ctl.dataset.ph || '');
    if (!ctl.dataset.ph) ctl.removeAttribute('placeholder');
};

const measure = (label, ctl) => {
    // read the label's real layout position: its own translate/scale (rest or floated) must not count
    const prevT = label.style.transform, prevTr = label.style.transition;
    label.style.transition = 'none'; label.style.transform = 'none';
    const lr = label.getBoundingClientRect(), cr = ctl.getBoundingClientRect();
    label.style.transform = prevT; label.style.transition = prevTr;
    if (!cr.height) return;
    const range = document.createRange(); range.selectNodeContents(label);
    if (range.getBoundingClientRect().width > (cr.width - 28)) { unfloat(label, ctl); return; }   // a long label would run past the field: keep it above
    const lh = parseFloat(getComputedStyle(label).lineHeight) || 20;
    const gap = cr.top - lr.top;
    label.style.setProperty('--fl-rest', `${(ctl.tagName === 'TEXTAREA' ? gap + 14 : gap + (cr.height - lh) / 2).toFixed(1)}px`);
    label.style.setProperty('--fl-top', `${(gap + 4).toFixed(1)}px`);
};

const floatable = (label) => {
    if (label.dataset.fl || label.classList.contains('sr-only') || label.hasAttribute('data-no-float') || label.dataset.noFloat || label.closest('[data-no-float]')) return null;
    if (label.querySelector('input, select, textarea')) return null;             // a label wrapped around a checkbox or radio
    const nxt = label.nextElementSibling;
    if (!nxt) return null;
    const ctl = nxt.matches('input, textarea') ? nxt : (nxt.matches('div') && nxt.children.length <= 3 ? nxt.querySelector(':scope > input, :scope > textarea') : null);
    if (!ctl || ctl.hasAttribute('data-no-float') || ctl.classList.contains('hidden') || ctl.readOnly) return null;
    if (ctl.tagName === 'INPUT' && !FLOAT_TYPES.has(ctl.type)) return null;
    if (label.getAttribute('for') && label.getAttribute('for') !== ctl.id) return null;
    if (ctl.getAttribute('aria-label') && !label.textContent.trim()) return null;
    const pd = getComputedStyle(label.parentElement);
    if (pd.display.includes('grid') || (pd.display.includes('flex') && !pd.flexDirection.startsWith('column'))) return null;   // label beside the field, not above it
    if (getComputedStyle(label).display !== 'block') return null;
    return ctl;
};

const enhanceLabels = (root) => {
    if (!supportsHas()) return;
    root.querySelectorAll('label:not([data-fl])').forEach((label) => {
        const ctl = floatable(label);
        if (!ctl) return;
        if (!ctl.id) fieldId(ctl);
        if (!label.getAttribute('for')) label.setAttribute('for', ctl.id);
        label.dataset.fl = '1';
        ctl.dataset.flc = '1';
        ctl.classList.add('ux-flc');
        // The real placeholder shows only while the field has focus; an empty single space keeps :placeholder-shown working.
        if (ctl.placeholder && ctl.placeholder.trim()) { ctl.dataset.ph = ctl.placeholder; }
        ctl.setAttribute('placeholder', ' ');
        const swap = (on) => { if (ctl.dataset.ph) ctl.setAttribute('placeholder', on ? ctl.dataset.ph : ' '); };
        ctl.addEventListener('focus', () => { measure(label, ctl); swap(true); });
        ctl.addEventListener('blur', () => swap(false));
        measure(label, ctl);
        if ('ResizeObserver' in window) { const ro = new ResizeObserver(() => measure(label, ctl)); ro.observe(ctl); ro.observe(label); }
    });
};

// ---- Wiring ----------------------------------------------------------------------------------------------------------------------
const inScope = (el) => el && el.matches && el.matches(FIELD_SEL) && !el.closest('[data-no-validate]') && !el.closest('#toastHost');

const onFocusOut = (e) => {
    const el = e.target;
    if (!inScope(el) || !el.isConnected) return;
    if (el.type === 'checkbox' || el.type === 'radio' || el.type === 'range') return;
    const to = e.relatedTarget;
    if (to && to.closest && to.closest(SKIP_BLUR_TARGET)) return;    // heading for Cancel / Close: no scolding
    if (!to && !document.hasFocus()) return;                          // switching tabs or windows is not leaving the field
    if (!el.value && !el.required) return;                            // an optional, empty field has nothing to check
    validateField(el);
};
const onInput = (e) => { const el = e.target; if (inScope(el) && el.dataset.uxMsg) clearFieldError(el); };

// A native submit with a bad field: replace the browser's one-at-a-time bubble with inline errors + the summary.
let invalidTimer = 0;
const onInvalid = (e) => {
    const el = e.target;
    if (!inScope(el)) return;
    e.preventDefault();
    clearTimeout(invalidTimer);
    const form = el.form;
    invalidTimer = setTimeout(() => { if (form && form.isConnected) validate(form); }, 0);
};
// A form marked novalidate (it does its own checking) still gets inline errors for its required / typed fields.
const onSubmit = (e) => {
    const form = e.target;
    if (!form || !form.matches || !form.matches('form[novalidate]') || form.hasAttribute('data-no-validate')) return;
    if (!validate(form)) { e.preventDefault(); e.stopImmediatePropagation(); }
};

let timer = 0;
export const enhance = (root = document) => {
    enhanceNumeric(root);
    enhanceLabels(root);
};

export const FormUX = {
    init: () => {
        if (FormUX.ready) return;
        FormUX.ready = true;
        document.addEventListener('focusout', onFocusOut, true);
        document.addEventListener('input', onInput, true);
        document.addEventListener('change', onInput, true);
        document.addEventListener('invalid', onInvalid, true);
        document.addEventListener('submit', onSubmit, true);
        enhance(document);
        new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(() => enhance(document), 60); }).observe(document.body, { childList: true, subtree: true });
    },
    enhance, validate, validateField, fieldError, clearFieldError, showFieldError, messageFor, fieldName
};
