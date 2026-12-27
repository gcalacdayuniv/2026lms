// Accomplishment report: PDF, drawn with jsPDF (own copy in vendor/, CDN as a spare) from the same model as the Word file.
// Page 1 (portrait letter) is the form and continues on more portrait pages when there are many online days; each day then gets a
// landscape page with its screenshot.
import { CERTIFICATION, REMINDERS } from './accomplishment-model.js';
import { toTitle } from './accomplishment-docx.js';

// Own copy first (vendor/jspdf, works when a CDN is blocked), the CDN only as a spare.
const URLS_JSPDF = ['vendor/jspdf/jspdf.umd.min.js', 'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js'];
let loading = null;
const addScript = (src) => new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.onload = () => (window.jspdf ? resolve() : reject(new Error('bad file')));
    s.onerror = () => { s.remove(); reject(new Error('not reachable')); };
    document.head.appendChild(s);
});
export const loadJsPdf = () => {
    if (window.jspdf) return Promise.resolve(window.jspdf.jsPDF);
    if (!loading) loading = (async () => {
        for (const u of URLS_JSPDF) { try { await addScript(u); return window.jspdf.jsPDF; } catch (e) { /* try the next one */ } }
        loading = null;
        throw new Error('Could not load the PDF library. Check the connection and try again.');
    })();
    return loading;
};

const fmt = (t) => (t === 'png' ? 'PNG' : 'JPEG');

export const buildPdf = async (model, banner, shots) => {
    const JsPDF = await loadJsPdf();
    const doc = new JsPDF({ unit: 'pt', format: 'letter', orientation: 'portrait' });
    const M = 29;
    const GRAY = [217, 217, 217];
    const box = (x, y, w, h, gray) => { if (gray) { doc.setFillColor(...GRAY); doc.rect(x, y, w, h, 'FD'); } else doc.rect(x, y, w, h, 'S'); };
    const txt = (t, x, y, o = {}) => { doc.setFont('helvetica', o.bold && o.italic ? 'bolditalic' : o.bold ? 'bold' : o.italic ? 'italic' : 'normal'); doc.setFontSize(o.size || 8); doc.setTextColor(...(o.color || [0, 0, 0])); doc.text(String(t), x, y, { align: o.align || 'left', baseline: 'top', maxWidth: o.maxWidth }); };
    const lines = (t, w, size, style) => { doc.setFont('helvetica', style || 'normal'); doc.setFontSize(size); return doc.splitTextToSize(String(t || ''), w); };
    const bannerImg = (x, y, w) => doc.addImage(banner.bytes, fmt(banner.type), x, y, w, w * banner.h / banner.w);

    // ---- header strip (banner left, title right) ----
    const GAP = 4;   // the small white gap the form has between its tables
    const header = (W, right1, right2, connected) => {
        const cx = M + W * 0.645;
        const tl = lines(right1, M + W - cx - 12, 10, 'bold');
        const h = Math.max(34, 4 + tl.length * 12 + 12);
        box(M, M, W, h); doc.line(cx, M, cx, M + h);
        bannerImg(M + 6, M + (h - 16) / 2, 200);
        tl.forEach((ln, k) => txt(ln, M + W - 6, M + 4 + k * 12, { bold: true, size: 10, align: 'right' }));
        txt(right2, M + W - 6, M + 4 + tl.length * 12 + 1, { italic: true, size: 5.5, align: 'right' });
        return M + h + (connected ? 0 : GAP);
    };

    // ---------- page 1: the form ----------
    const W = 612 - 2 * M, BOTTOM = 792 - M;
    let y = header(W, 'ACCOMPLISHMENT REPORT', 'For Teaching -Related Functions/ Revised form 2024', true);
    const cols = model.nstp ? [W * 0.215, W * 0.43, W * 0.355] : [W * 0.215, W * 0.215, W * 0.215, W * 0.355];   // lines line up with the header split and the course code column
    let x = M;
    (model.nstp ? ['COVERED DATES:', 'HOME DEPT:', 'FACULTY NAME:'] : ['COVERED DATES:', 'COLLEGE:', 'HOME DEPT:', 'FACULTY NAME:']).forEach((t, i) => { box(x, y, cols[i], 10, true); txt(t, x + 4, y + 2.5, { bold: true, italic: true, size: 5.5 }); x += cols[i]; });
    y += 10;
    const vals = model.nstp ? [model.covered, model.department, model.faculty] : [model.covered, model.college, model.department, model.faculty];
    const vl = vals.map((v, i) => lines(v, cols[i] - 10, 9, 'bold'));
    const vh = Math.max(...vl.map(l => l.length)) * 11 + 10;
    x = M; vl.forEach((l, i) => { box(x, y, cols[i], vh); l.forEach((ln, k) => txt(ln, x + cols[i] / 2, y + 5 + k * 11, { bold: true, size: 9, align: 'center' })); x += cols[i]; });
    y += vh;
    box(M, y, W, 10, true); txt('COURSE FACILITATED:', M + 4, y + 2.5, { bold: true, italic: true, size: 5.5 }); y += 10;
    model.courses.forEach(c => { const cw = W * 0.215; box(M, y, cw, 12); box(M + cw, y, W - cw, 12); txt(c.code, M + cw / 2, y + 2.5, { bold: true, italic: true, size: 7.5, align: 'center' }); txt(c.title, M + cw + 4, y + 2.5, { bold: true, size: 7.5 }); y += 12; });

    y += GAP;
    const TW = [W * 0.153, W * 0.157, W * 0.307, W * 0.383];
    const tableHead = () => {
        let hx = M;
        box(hx, y, TW[0], 24, true); txt('DATES', hx + TW[0] / 2, y + 9, { bold: true, size: 7.5, align: 'center' });
        hx += TW[0]; box(hx, y, TW[1] + TW[2], 12, true); txt('INSTRUCTIONAL TASKS', hx + (TW[1] + TW[2]) / 2, y + 3, { bold: true, size: 7.5, align: 'center' });
        box(hx, y + 12, TW[1], 12, true); txt('COURSE CODE', hx + TW[1] / 2, y + 15, { bold: true, size: 7.5, align: 'center' });
        box(hx + TW[1], y + 12, TW[2], 12, true); txt('SPECIFIC TASK', hx + TW[1] + TW[2] / 2, y + 15, { bold: true, size: 7.5, align: 'center' });
        hx += TW[1] + TW[2]; box(hx, y, TW[3], 24, true); txt('OUTPUT / DELIVERABLES', hx + TW[3] / 2, y + 9, { bold: true, size: 7.5, align: 'center' });
        y += 24;
    };
    tableHead();
    const SIGN_H = 74;
    const sign = () => {
        const sws = [W * 0.31, W * 0.307, W * 0.383], labels = ['Prepared by:', 'Checked by:', 'Approved by:'], who = [model.sign.prepared, model.sign.checked, model.sign.approved];
        const nls = who.map((p, i) => lines(p.name, sws[i] - 12, 8, 'bold'));
        // the box ends right under the position (no empty space below it)
        const signH = 34 + Math.max(...nls.map(n => n.length)) * 9.5 + 1 + 7 + 2;
        labels.forEach((l, i) => {
            const sw = sws[i], sx = M + sws.slice(0, i).reduce((a, b) => a + b, 0);
            box(sx, y, sw, 10, true); txt(l, sx + 4, y + 2.5, { italic: true, size: 5.5 });
            box(sx, y + 10, sw, signH - 10);
            nls[i].forEach((ln, k) => txt(ln, sx + sw / 2, y + 34 + k * 9.5, { bold: true, size: 8, align: 'center' }));
            txt(who[i].title, sx + sw / 2, y + 34 + nls[i].length * 9.5 + 1, { italic: true, size: 7, align: 'center', maxWidth: sw - 12 });
        });
        y += signH;
    };
    if (!model.rows.length) { box(M, y, W, 22); txt('No online classes in this period.', M + W / 2, y + 7, { italic: true, size: 8, align: 'center' }); y += 22; }
    model.rows.forEach(r => {
        const tl = r.tasks.map(t => lines(t, TW[2] - 22, 8));
        const ol = lines(r.output, TW[3] - 16, 8);
        const left = r.dateLines.length * 10 + 8;
        const h = Math.max(left, tl.reduce((a, l) => a + l.length * 10 + 3, 0) + 8, ol.length * 10 + 8);
        if (y + h > BOTTOM - 4) { doc.addPage('letter', 'portrait'); y = header(W, 'ACCOMPLISHMENT REPORT', 'For Teaching -Related Functions/ Revised form 2024'); tableHead(); }
        let rx = M;
        TW.forEach(w => { box(rx, y, w, h); rx += w; });
        r.dateLines.forEach((t, k) => txt(t, M + TW[0] / 2, y + 5 + k * 10, { bold: true, size: 8, align: 'center', maxWidth: TW[0] - 6 }));
        txt(r.courseCode, M + TW[0] + TW[1] / 2, y + 5, { size: 8, align: 'center', maxWidth: TW[1] - 6 });
        let ty = y + 5;
        tl.forEach(l => { doc.setFillColor(0, 0, 0); doc.circle(M + TW[0] + TW[1] + 8, ty + 4, 1.6, 'F'); l.forEach((ln, k) => txt(ln, M + TW[0] + TW[1] + 16, ty + k * 10, { size: 8 })); ty += l.length * 10 + 3; });
        ol.forEach((ln, k) => txt(ln, M + TW[0] + TW[1] + TW[2] + 8, y + 5 + k * 10, { size: 8 }));
        y += h;
    });
    y += GAP;
    if (y + SIGN_H > BOTTOM) { doc.addPage('letter', 'portrait'); y = header(W, 'ACCOMPLISHMENT REPORT', 'For Teaching -Related Functions/ Revised form 2024'); }
    sign();

    // ---------- one landscape page per online day: ONE table like the form ----------
    model.shots.forEach((s, i) => {
        doc.addPage('letter', 'landscape');
        const W2 = 792 - 2 * M;
        let yy = M;
        const h = 36, cx = M + W2 * 0.65;
        box(M, yy, W2, h); doc.line(cx, yy, cx, yy + h);
        bannerImg(M + 6, yy + 6, 200);
        txt('ACCOMPLISHMENT REPORT', M + W2 - 6, yy + 7, { bold: true, size: 10, align: 'right' });
        txt('Attachment Form/ Revised form 2024', M + W2 - 6, yy + 21, { italic: true, size: 6, align: 'right' });
        yy += h;   // connected to the reminders
        box(M, yy, W2, 12, true); txt('Reminders: For Teaching-Related Functions.', M + 4, yy + 3, { bold: true, italic: true, size: 7 }); yy += 12;
        box(M, yy, W2, 12 * REMINDERS.length);
        REMINDERS.forEach((r) => {
            doc.setFillColor(0, 0, 0); doc.circle(M + 8, yy + 6, 1.5, 'F');
            let rx = M + 16;
            r.forEach(p => { doc.setFont('helvetica', p.b ? 'bolditalic' : 'italic'); doc.setFontSize(7); doc.setTextColor(0, 0, 0); doc.text(p.t, rx, yy + 3, { baseline: 'top' }); rx += doc.getTextWidth(p.t); });
            yy += 12;
        });
        yy += GAP;
        // second table, three rows: grey title row | screenshot | certification + name
        const pic = shots[i];
        const t1 = s.title + ' ', t2 = `(${s.time})`;
        box(M, yy, W2, 18, true);
        doc.setFont('helvetica', 'bold'); doc.setFontSize(11);
        const w1 = doc.getTextWidth(t1), w2 = doc.getTextWidth(t2), sx = M + (W2 - w1 - w2) / 2;
        txt(t1, sx, yy + 4, { bold: true, size: 11 }); txt(t2, sx + w1, yy + 4, { bold: true, size: 11, color: [255, 0, 0] });
        yy += 18;
        const below = 36;
        const maxW = W2 - 12, maxH = 612 - M - below - yy - 8;
        if (pic) {
            const k = Math.min(maxW / pic.w, maxH / pic.h);
            const w = pic.w * k, ih = pic.h * k + 8;
            box(M, yy, W2, ih);
            doc.addImage(pic.bytes, fmt(pic.type), M + (W2 - w) / 2, yy + 4, w, pic.h * k); yy += ih;
        } else { box(M, yy, W2, 120); txt('No screenshot saved for this day.', M + W2 / 2, yy + 55, { italic: true, size: 10, color: [136, 136, 136], align: 'center' }); yy += 120; }
        box(M, yy, W2, below);
        txt(CERTIFICATION, M + 6, yy + 5, { bold: true, size: 7.5 });
        txt(model.faculty ? toTitle(model.faculty) : '', M + W2 - 40, yy + 21, { bold: true, size: 8.5, align: 'right' });
    });
    return doc.output('blob');
};
