// Accomplishment report: Word file (.docx), drawn from the model of accomplishment-model.js with the `docx` library (loaded from a CDN when needed).
// Page 1 (portrait) is the form; each online day then gets a landscape page with its screenshot. Layout follows the faculty's revised 2024 form.
import { CERTIFICATION, REMINDERS } from './accomplishment-model.js';

const DOCX_URLS = ['https://cdn.jsdelivr.net/npm/docx@8.5.0/build/index.umd.js'];
let loading = null;
export const loadDocx = () => {
    if (window.docx) return Promise.resolve(window.docx);
    if (!loading) loading = new Promise((resolve, reject) => {
        const s = document.createElement('script');
        s.src = DOCX_URLS[0];
        s.onload = () => (window.docx ? resolve(window.docx) : reject(new Error('The Word library did not load.')));
        s.onerror = () => { loading = null; reject(new Error('Could not load the Word library. Check the connection and try again.')); };
        document.head.appendChild(s);
    });
    return loading;
};

// banner / shots: { bytes: Uint8Array, w, h, type: 'jpg'|'png' } (shots[i] may be null = no screenshot)
export const buildDocx = async (model, banner, shots) => {
    const D = await loadDocx();
    const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, ImageRun, AlignmentType, ShadingType, BorderStyle, VerticalAlign, PageOrientation } = D;
    const FONT = 'Arial';
    const GRAY = 'D9D9D9';
    const line = { style: BorderStyle.SINGLE, size: 6, color: '000000' };
    const borders = { top: line, bottom: line, left: line, right: line };
    const none = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
    const noBorders = { top: none, bottom: none, left: none, right: none };
    const run = (text, o = {}) => new TextRun({ text: String(text), font: FONT, size: (o.size || 9) * 2, bold: !!o.bold, italics: !!o.italics, color: o.color });
    const para = (children, o = {}) => new Paragraph({ children: Array.isArray(children) ? children : [children], alignment: o.align || AlignmentType.LEFT, spacing: { before: o.before || 0, after: o.after == null ? 40 : o.after }, bullet: o.bullet ? { level: 0 } : undefined });
    const cell = (kids, width, o = {}) => new TableCell({
        children: kids, width: { size: width, type: WidthType.DXA }, borders: o.noBorder ? noBorders : borders, verticalAlign: o.v || VerticalAlign.CENTER,
        shading: o.gray ? { type: ShadingType.CLEAR, fill: GRAY, color: 'auto' } : undefined, columnSpan: o.span, rowSpan: o.rowSpan,
        margins: { top: 50, bottom: 50, left: 90, right: 90 }
    });
    const spacer = () => new Paragraph({ children: [], spacing: { before: 0, after: 0 }, run: { size: 4 } });
    const img = (pic, maxW, maxH) => {
        const k = Math.min(maxW / pic.w, maxH / pic.h, 1);
        return new ImageRun({ data: pic.bytes, type: pic.type, transformation: { width: Math.round(pic.w * k), height: Math.round(pic.h * k) } });
    };
    const table = (rows, widths) => new Table({ rows, width: { size: widths.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: widths, layout: 'fixed' });
    const C = AlignmentType.CENTER;

    const header = (right1, right2, W) => table([new TableRow({ children: [
        cell([para(img(banner, 400, 31), { after: 0 })], W[0]),
        cell([para(run(right1, { bold: true, size: 10 }), { align: AlignmentType.RIGHT, after: 0 }), para(run(right2, { italics: true, size: 6 }), { align: AlignmentType.RIGHT, after: 0 })], W[1])
    ] })], W);

    // ---------- page 1: the form ----------
    const W1 = 11088;
    const info = table([
        new TableRow({ children: ['COVERED DATES:', 'COLLEGE:', 'HOME DEPT:', 'FACULTY NAME:'].map((t, i) => cell([para(run(t, { bold: true, italics: true, size: 6 }), { after: 0 })], [2400, 2800, 2800, 3088][i], { gray: true })) }),
        new TableRow({ children: [model.covered, model.college, model.department, model.faculty].map((t, i) => cell([para(run(t, { bold: true, size: 9 }), { align: C, after: 0 })], [2400, 2800, 2800, 3088][i])) })
    ], [2400, 2800, 2800, 3088]);

    const courses = table([
        new TableRow({ children: [cell([para(run('COURSE FACILITATED:', { bold: true, italics: true, size: 6 }), { after: 0 })], W1, { gray: true, span: 2 })] }),
        ...model.courses.map(c => new TableRow({ children: [cell([para(run(c.code, { bold: true, italics: true, size: 8 }), { align: C, after: 0 })], 1700), cell([para(run(c.title, { bold: true, size: 8 }), { after: 0 })], W1 - 1700)] }))
    ], [1700, W1 - 1700]);

    const TW = [1750, 1300, 3950, 4088];
    const head = (t, w, o = {}) => cell([para(run(t, { bold: true, size: 8 }), { align: C, after: 0 })], w, { gray: true, ...o });
    const taskRows = model.rows.length ? model.rows.map(r => new TableRow({ cantSplit: true, children: [
        cell([para(run(r.date, { bold: true, size: 8 }), { align: C }), para(run(r.time, { bold: true, size: 8 }), { align: C }), para(run(r.section, { bold: true, size: 8 }), { align: C })], TW[0]),
        cell([para(run(r.courseCode, { size: 8 }), { align: C })], TW[1]),
        cell(r.tasks.map(t => para(run(t, { size: 8 }), { bullet: true })), TW[2], { v: VerticalAlign.TOP }),
        cell([para(run(r.output, { size: 8 }))], TW[3], { v: VerticalAlign.TOP })
    ] })) : [new TableRow({ children: [cell([para(run('No online classes in this period.', { italics: true, size: 8 }), { align: C })], W1, { span: 4 })] })];
    const tasks = table([
        new TableRow({ children: [head('DATES', TW[0], { rowSpan: 2 }), head('INSTRUCTIONAL TASKS', TW[1] + TW[2], { span: 2 }), head('OUTPUT / DELIVERABLES', TW[3], { rowSpan: 2 })] }),
        new TableRow({ children: [head('COURSE CODE', TW[1]), head('SPECIFIC TASK', TW[2])] }),
        ...taskRows
    ], TW);

    const SW = [3696, 3696, 3696];
    const sigCell = (s, w) => cell([para(run(s.name, { bold: true, size: 8 }), { align: C, before: 360, after: 0 }), para(run(s.title, { italics: true, size: 7 }), { align: C, after: 0 })], w);
    const signs = table([
        new TableRow({ children: ['Prepared by:', 'Checked by: (Chairperson)', 'Approved by: (College Dean)'].map((t, i) => cell([para(run(t, { italics: true, size: 6 }), { after: 0 })], SW[i], { gray: true })) }),
        new TableRow({ cantSplit: true, children: [sigCell(model.sign.prepared, SW[0]), sigCell(model.sign.checked, SW[1]), sigCell(model.sign.approved, SW[2])] })
    ], SW);

    const sections = [{
        properties: { page: { size: { width: 12240, height: 15840 }, margin: { top: 576, bottom: 576, left: 576, right: 576 } } },
        children: [header('ACCOMPLISHMENT REPORT', 'For Teaching -Related Functions/ Revised form 2024', [7800, 3288]), info, courses, tasks, spacer(), signs]
    }];

    // ---------- one landscape page per online day: ONE table (header, reminders, title, screenshot, certification, name) like the form ----------
    const W2 = 14688;
    model.shots.forEach((s, i) => {
        const pic = shots[i];
        const rem = (r) => para(r.map(x => run(x.t, { italics: true, bold: !!x.b, size: 8 })), { bullet: true, after: 0 });
        const rows = [
            new TableRow({ children: [
                cell([para(img(banner, 400, 31), { after: 0 })], 9600),
                cell([para(run('ACCOMPLISHMENT REPORT', { bold: true, size: 10 }), { align: AlignmentType.RIGHT, after: 0 }), para(run('Attachment Form/ Revised form 2024', { italics: true, size: 6 }), { align: AlignmentType.RIGHT, after: 0 })], 5088)
            ] }),
            new TableRow({ children: [cell([para(run('Reminders: For Teaching-Related Functions.', { bold: true, italics: true, size: 8 }), { after: 0 })], W2, { gray: true, span: 2 })] }),
            ...REMINDERS.map(r => new TableRow({ children: [cell([rem(r)], W2, { span: 2 })] })),
            new TableRow({ children: [cell([para([run(s.title + ' ', { bold: true, size: 11 }), run(`(${s.time})`, { bold: true, size: 11, color: 'FF0000' })], { align: C, after: 0 })], W2, { gray: true, span: 2 })] }),
            new TableRow({ children: [cell([pic ? para(img(pic, 860, 430), { align: C, after: 0 }) : para(run('No screenshot saved for this day.', { italics: true, size: 10, color: '888888' }), { align: C, before: 600, after: 600 })], W2, { span: 2 })] }),
            new TableRow({ children: [cell([para(run(CERTIFICATION, { bold: true, size: 8 }), { after: 0 })], W2, { span: 2 })] }),
            new TableRow({ children: [cell([para(run(model.faculty ? toTitle(model.faculty) : '', { bold: true, size: 9 }), { align: AlignmentType.RIGHT, before: 160, after: 0 })], W2, { span: 2 })] })
        ];
        sections.push({
            properties: { page: { size: { width: 12240, height: 15840, orientation: PageOrientation.LANDSCAPE }, margin: { top: 576, bottom: 576, left: 576, right: 576 } } },
            children: [table(rows, [9600, 5088])]
        });
    });
    const doc = new Document({ creator: 'Cloudflare LMS', title: 'Accomplishment Report', sections });
    return await Packer.toBlob(doc);
};

// "GENEROSO T. CALACDAY JR., MBA" -> "Generoso T. Calacday Jr., MBA" (letters after a comma stay as typed, like degree titles)
export const toTitle = (name) => String(name || '').split(',').map((part, i) => i === 0
    ? part.toLowerCase().replace(/(^|[\s-])([a-zñ])/g, (m, a, b) => a + b.toUpperCase())
    : part).join(',');
