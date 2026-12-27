// Accomplishment report: Word file (.docx), drawn from the model of accomplishment-model.js with the `docx` library (own copy in vendor/, CDN as a spare).
// Page 1 (portrait) is the form; each online day then gets a landscape page with its screenshot. Layout follows the faculty's revised 2024 form.
import { CERTIFICATION, REMINDERS } from './accomplishment-model.js';

// Own copy first (vendor/docx, works when a CDN is blocked), the CDN only as a spare.
const DOCX_URLS = ['vendor/docx/docx.umd.js', 'https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js'];
let loading = null;
const addScript = (src) => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => (window.docx ? resolve() : reject(new Error('bad file')));
    s.onerror = () => { s.remove(); reject(new Error('not reachable')); };
    document.head.appendChild(s);
});
export const loadDocx = () => {
    if (window.docx) return Promise.resolve(window.docx);
    if (!loading) loading = (async () => {
        for (const u of DOCX_URLS) { try { await addScript(u); return window.docx; } catch (e) { /* try the next one */ } }
        loading = null;
        throw new Error('Could not load the Word library. Check the connection and try again.');
    })();
    return loading;
};

// banner / shots: { bytes: Uint8Array, w, h, type: 'jpg'|'png' } (shots[i] may be null = no screenshot)
export const buildDocx = async (model, banner, shots) => {
    const D = await loadDocx();
    const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ImageRun, AlignmentType, ShadingType, BorderStyle, VerticalAlign, PageOrientation, LineRuleType } = D;
    const FONT = 'Arial';
    const GRAY = 'D9D9D9';
    const line = { style: BorderStyle.SINGLE, size: 6, color: '000000' };
    const borders = { top: line, bottom: line, left: line, right: line };
    const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
    const noBorders = { top: none, bottom: none, left: none, right: none };
    const run = (text, o = {}) => new TextRun({ text: String(text), font: FONT, size: (o.size || 9) * 2, bold: !!o.bold, italics: !!o.italics, color: o.color });
    const para = (children, o = {}) => new Paragraph({ children: Array.isArray(children) ? children : [children], alignment: o.align || AlignmentType.LEFT, spacing: { before: o.before || 0, after: o.after == null ? 40 : o.after }, bullet: o.bullet ? { level: 0 } : undefined });
    // A cell is described first ({ kids, w, o }) and built by gridTable, which gives every row of ONE table the same column grid
    // (cells span the grid columns they cover). One table per page means no gaps between the parts, like the form.
    const cell = (kids, w, o = {}) => ({ kids, w, o });
    const img = (pic, maxW, maxH) => {
        const k = Math.min(maxW / pic.w, maxH / pic.h, 1);
        return new ImageRun({ data: pic.bytes, type: pic.type, transformation: { width: Math.round(pic.w * k), height: Math.round(pic.h * k) } });
    };
    // rows: [{ cells: [cell...], offset?: width skipped on the left (taken by a cell with rowSpan above), cantSplit? }]
    const gridTable = (rows) => {
        const marks = new Set([0]);
        rows.forEach(r => { let x = r.offset || 0; marks.add(x); r.cells.forEach(c => { x += c.w; marks.add(x); }); });
        const xs = [...marks].sort((a, b) => a - b);
        const widths = xs.slice(1).map((x, k) => x - xs[k]);
        const total = xs[xs.length - 1];
        const trs = rows.map(r => {
            let x = r.offset || 0;
            return new TableRow({ cantSplit: !!r.cantSplit, children: r.cells.map(c => {
                const a = xs.indexOf(x), b = xs.indexOf(x + c.w); x += c.w;
                return new TableCell({
                    children: c.kids, width: { size: c.w, type: WidthType.DXA }, borders, verticalAlign: c.o.v || VerticalAlign.CENTER,
                    shading: c.o.gray ? { type: ShadingType.CLEAR, fill: GRAY, color: 'auto' } : undefined, columnSpan: b - a > 1 ? b - a : undefined, rowSpan: c.o.rowSpan,
                    margins: { top: 50, bottom: c.o.mb == null ? 50 : c.o.mb, left: 90, right: 90 }
                });
            }) });
        });
        return new Table({ rows: trs, width: { size: total, type: WidthType.DXA }, columnWidths: widths, layout: 'fixed', indent: { size: 0, type: WidthType.DXA } });
    };
    // the small white gap the form has between its tables (4 pt)
    const gap = () => new Paragraph({ children: [new TextRun({ text: '', size: 4 })], spacing: { before: 0, after: 0, line: 80, lineRule: LineRuleType.EXACT } });
    const C = AlignmentType.CENTER;
    const BANNER = (w) => para(img(banner, 400, 31), { after: 0 });

    // ---------- page 1: the form, ONE table ----------
    const W1 = 11088;
    // column lines of the form (as fractions of the width) line up between the tables: 21.5% | 43% | 64.5% on top, 31% | 61.7% below
    const IW = [2384, 2384, 2384, 3936];
    const TW = [1696, 1741, 3404, 4247];
    const SW = [3437, 3404, 4247];
    const head = (t, w, o = {}) => cell([para(run(t, { bold: true, size: 8 }), { align: C, after: 0 })], w, { gray: true, ...o });
    const label = (t, w) => cell([para(run(t, { bold: true, italics: true, size: 6 }), { after: 0 })], w, { gray: true });
    const taskRows = model.rows.length ? model.rows.map(r => ({ cantSplit: true, cells: [
        cell(r.dateLines.map(t => para(run(t, { bold: true, size: 8 }), { align: C })), TW[0], r.dateLines.length > 3 ? { v: VerticalAlign.TOP } : {}),
        cell([para(run(r.courseCode, { size: 8 }), { align: C })], TW[1]),
        cell(r.tasks.map(t => para(run(t, { size: 8 }), { bullet: true })), TW[2], { v: VerticalAlign.TOP }),
        cell([para(run(r.output, { size: 8 }))], TW[3], { v: VerticalAlign.TOP })
    ] })) : [{ cells: [cell([para(run('No online classes in this period.', { italics: true, size: 8 }), { align: C })], W1)] }];
    const sigCell = (s, w) => cell([para(run(s.name, { bold: true, size: 8 }), { align: C, before: 360, after: 0 }), para(run(s.title, { italics: true, size: 7 }), { align: C, after: 0 })], w, { mb: 0, v: VerticalAlign.TOP });
    const headerRows = (right2, wl, wr) => [{ cells: [cell([BANNER()], wl), cell([para(run('ACCOMPLISHMENT REPORT', { bold: true, size: 10 }), { align: AlignmentType.RIGHT, after: 0 }), para(run(right2, { italics: true, size: 6 }), { align: AlignmentType.RIGHT, after: 0 })], wr)] }];
    // the form is four tables with a small gap between them: header | dates, college, courses | tasks | signatures
    const form = [
        gridTable([
            ...headerRows('For Teaching -Related Functions/ Revised form 2024', 7152, 3936),
            // NSTP has no college: the home department box is as wide as the college and department boxes together
            { cells: (model.nstp ? ['COVERED DATES:', 'HOME DEPT:', 'FACULTY NAME:'] : ['COVERED DATES:', 'COLLEGE:', 'HOME DEPT:', 'FACULTY NAME:']).map((t, k) => label(t, model.nstp ? [IW[0], IW[1] + IW[2], IW[3]][k] : IW[k])) },
            { cells: (model.nstp ? [model.covered, model.department, model.faculty] : [model.covered, model.college, model.department, model.faculty]).map((t, k) => cell([para(run(t, { bold: true, size: 9 }), { align: C, after: 0 })], model.nstp ? [IW[0], IW[1] + IW[2], IW[3]][k] : IW[k])) },
            { cells: [label('COURSE FACILITATED:', W1)] },
            ...model.courses.map(c => ({ cells: [cell([para(run(c.code, { bold: true, italics: true, size: 8 }), { align: C, after: 0 })], IW[0]), cell([para(run(c.title, { bold: true, size: 8 }), { after: 0 })], W1 - IW[0])] }))
        ]), gap(),
        gridTable([
            { cells: [head('DATES', TW[0], { rowSpan: 2 }), head('INSTRUCTIONAL TASKS', TW[1] + TW[2]), head('OUTPUT / DELIVERABLES', TW[3], { rowSpan: 2 })] },
            { offset: TW[0], cells: [head('COURSE CODE', TW[1]), head('SPECIFIC TASK', TW[2])] },
            ...taskRows
        ]), gap(),
        gridTable([
            { cells: ['Prepared by:', 'Checked by:', 'Approved by:'].map((t, k) => cell([para(run(t, { italics: true, size: 6 }), { after: 0 })], SW[k], { gray: true })) },
            { cantSplit: true, cells: [sigCell(model.sign.prepared, SW[0]), sigCell(model.sign.checked, SW[1]), sigCell(model.sign.approved, SW[2])] }
        ])
    ];

    const sections = [{
        properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 576, bottom: 576, left: 576, right: 576 } } },
        children: form
    }];

    // ---------- one landscape page per online day: ONE table (header, reminders, title, screenshot, certification, name) ----------
    const W2 = 14688;
    model.shots.forEach((s, i) => {
        const pic = shots[i];
        // table 1: header + reminders (connected). table 2: title, screenshot, certification and name in ONE cell.
        const top = [
            ...headerRows('Attachment Form/ Revised form 2024', 9600, 5088),
            { cells: [cell([para(run('Reminders: For Teaching-Related Functions.', { bold: true, italics: true, size: 8 }), { after: 0 })], W2, { gray: true })] },
            { cells: [cell(REMINDERS.map(r => para(r.map(x => run(x.t, { italics: true, bold: !!x.b, size: 8 })), { bullet: true, after: 0 })), W2)] }
        ];
        const rows = [
            { cells: [cell([para([run(s.title + ' ', { bold: true, size: 11 }), run(`(${s.time})`, { bold: true, size: 11, color: 'FF0000' })], { align: C, after: 0 })], W2, { gray: true })] },
            { cells: [cell([pic ? para(img(pic, 860, 400), { align: C, after: 0 }) : para(run('No screenshot saved for this day.', { italics: true, size: 10, color: '888888' }), { align: C, before: 600, after: 600 })], W2)] },
            { cells: [cell([para(run(CERTIFICATION, { bold: true, size: 8 }), { after: 0 }), para(run(model.faculty ? toTitle(model.faculty) : '', { bold: true, size: 9 }), { align: AlignmentType.RIGHT, before: 120, after: 0 })], W2)] }
        ];
        sections.push({
            properties: { page: { size: { width: 12240, height: 15840, orientation: PageOrientation.LANDSCAPE }, margin: { top: 576, bottom: 576, left: 576, right: 576 } } },
            children: [gridTable(top), gap(), gridTable(rows)]
        });
    });
    const doc = new Document({ creator: 'Cloudflare LMS', title: 'Accomplishment Report', sections });
    return await Packer.toBlob(doc);
};

// "GENEROSO T. CALACDAY JR., MBA" -> "Generoso T. Calacday Jr., MBA" (letters after a comma stay as typed, like degree titles)
export const toTitle = (name) => String(name || '').split(',').map((part, i) => i === 0
    ? part.toLowerCase().replace(/(^|[\s-])([a-zñ])/g, (m, a, b) => a + b.toUpperCase())
    : part).join(',');
