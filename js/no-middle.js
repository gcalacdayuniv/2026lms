// js/no-middle.js
// "I have no middle name" check box next to a Middle name field (registration, profile, lecturer's Edit student).
// Checked = the field is disabled and not required, and "N/A" is what is saved (the server and every report keep using that value).
// Unchecked = the field is required. Markup: <input id="X" ...> and <input type="checkbox" data-no-middle data-for="X">.
const $ = (id) => document.getElementById(id);

export const NoMiddle = {
    isNone: (v) => /^n\/?a$/i.test(String(v || '').trim()),

    // make the field match its check box
    sync: (cb) => {
        const input = cb && $(cb.dataset.for);
        if (!input) return;
        if (cb.checked) { input.value = ''; input.disabled = true; input.required = false; }
        else { input.disabled = false; input.required = true; }
    },

    // what to send: "N/A" when the box is ticked, else the typed name
    value: (inputId, cbId) => { const cb = $(cbId); return cb && cb.checked ? 'N/A' : $(inputId).value.trim(); },

    init: () => {
        document.addEventListener('change', (e) => { if (e.target && e.target.matches && e.target.matches('[data-no-middle]')) NoMiddle.sync(e.target); });
    }
};
