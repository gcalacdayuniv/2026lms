// Course Plan: reads the topics from an uploaded CSV / TSV / text file (pure function, tested in tools/tests/plan-file.test.mjs).
// Reads a CSV / TSV / text file (columns in the order of the plan form: time, contents, questions, ILOs, activities, assessments, references, report task, report output).
// Handles quoted cells with commas and line breaks. A first row that looks like column titles is skipped.
export const parsePlanFile = (text) => {
    text = String(text || '').replace(/^\uFEFF/, '');
    const first = text.split('\n', 1)[0];
    const sep = first.includes('\t') ? '\t' : (first.includes(',') ? ',' : (first.includes('|') ? '|' : ','));
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
        const ch = text[i];
        if (q) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch; }
        else if (ch === '"' && !cell) q = true;
        else if (ch === sep) { row.push(cell); cell = ''; }
        else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); cell = ''; rows.push(row); row = []; }
        else cell += ch;
    }
    row.push(cell); rows.push(row);
    let out = rows.map(r => r.map(c => c.trim())).filter(r => r.some(Boolean));
    if (out.length && /^(time|week|weeks|schedule|period)( allot\w*)?$/i.test(out[0][0] || '') && /^(course )?(contents?|topics?|lessons?)$/i.test(out[0][1] || '')) out = out.slice(1);
    return out.map(r => ({ time: r[0] || '', contents: r[1] || '', questions: r[2] || '', outcomes: r[3] || '', activities: r[4] || '', assessments: r[5] || '', refs: r[6] || '', arTask: r[7] || '', arOutput: r[8] || '' }))
        .filter(l => l.time || l.contents);
};
