// Builds the accomplishment report (Word + PDF) in a real Chromium with fake days and a fake screenshot, and checks the files.
// Run: node tools/tests/report-check.cjs   (OUT=/some/dir keeps the two files so they can be opened and looked at)
// The two libraries (docx, jsPDF) are normally loaded from a CDN by the app; here they come from npm, installed into a temp folder when missing.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { execSync } = require('child_process');
const ROOT = path.resolve(__dirname, '../..');
const OUT = process.env.OUT || fs.mkdtempSync(path.join(os.tmpdir(), 'report-'));
const LIBS = path.join(os.tmpdir(), 'report-libs');
if (!fs.existsSync(path.join(LIBS, 'node_modules/docx/build/index.umd.js')) || !fs.existsSync(path.join(LIBS, 'node_modules/jspdf/dist/jspdf.umd.min.js'))) {
    fs.mkdirSync(LIBS, { recursive: true });
    execSync('npm i --silent docx@8.5.0 jspdf@2.5.1', { cwd: LIBS, stdio: 'ignore' });
}
const mime = { '.js': 'text/javascript', '.html': 'text/html', '.jpg': 'image/jpeg' };
const srv = http.createServer((q, s) => {
    let p = q.url.split('?')[0];
    if (p === '/') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end('<!doctype html><title>x</title><body>report</body>'); }
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); s.end(fs.readFileSync(f));
}).listen(8798);
(async () => {
    const problems = [];
    const browser = await chromium.launch();
    const page = await browser.newPage();
    page.on('pageerror', e => problems.push('script error: ' + e.message));
    await page.goto('http://localhost:8798/');
    await page.addScriptTag({ path: path.join(LIBS, 'node_modules/docx/build/index.umd.js') });
    await page.addScriptTag({ path: path.join(LIBS, 'node_modules/jspdf/dist/jspdf.umd.min.js') });
    const res = await page.evaluate(async () => {
        const { buildReport } = await import('/js/accomplishment-model.js');
        const { buildDocx } = await import('/js/accomplishment-docx.js');
        const { buildPdf } = await import('/js/accomplishment-pdf.js');
        const banner = await (async () => { const b = new Uint8Array(await (await fetch('/img/plv-banner.jpg')).arrayBuffer()); return { bytes: b, type: 'jpg', w: 1176, h: 92 }; })();
        // a fake 16:9 screenshot
        const c = document.createElement('canvas'); c.width = 960; c.height = 540; const g = c.getContext('2d');
        g.fillStyle = '#3b4252'; g.fillRect(0, 0, 960, 540); g.fillStyle = '#88c0d0'; for (let i = 0; i < 12; i++) g.fillRect(20 + (i % 6) * 150, 40 + Math.floor(i / 6) * 220, 140, 200);
        const png = new Uint8Array(await (await new Promise(r => c.toBlob(r, 'image/png'))).arrayBuffer());
        const shot = { bytes: png, type: 'png', w: 960, h: 540 };
        const day = (date, topics, link) => ({ courseId: 'C1', date, time: '7:00 AM - 10:00 AM', courseCode: 'FINMAN 7', courseTitle: 'Capital Market', section: 'FM 3-10', meetId: link, topics: topics.map(t => ({ contents: t, task: '', output: '' })), attendanceTaken: true, hasProof: true });
        const days = [day('2026-10-15', ['The nature of the option market as a hedging tool, how options contracts are used in business transactions, and the similarities and differences between options and forward contracts'], 'vtk-prjc-wgj'), day('2026-10-14', [], '')];
        for (let i = 0; i < 9; i++) days.push(day('2026-10-0' + (i + 1), ['Topic number ' + i + ' with a fairly long description so the row wraps over a few lines in the output column of the table'], 'aaa-bbbb-ccc'));
        const model = buildReport({ from: '2026-10-01', to: '2026-10-15', days, courses: [{ code: 'FINMAN 6', title: 'Credit and Collection' }, { code: 'FINMAN 7', title: 'Capital Market' }],
            profile: { facultyName: 'GENEROSO T. CALACDAY JR., MBA', position: 'Instructor', college: 'ACCOUNTANCY AND BUSINESS ADMINISTRATION', department: 'FINANCIAL MANAGEMENT DEPARTMENT', chairName: 'MARICRIS A. MALTO, MBA, CFMS', chairTitle: 'Chairperson, Financial Mgmt. Dept.', deanName: 'Angeleca SJ Villena, DBA, CLSSYB, CIRHR', deanTitle: 'Dean, CABA' } });
        const shots = days.map((d, i) => (i === 1 ? null : shot));
        const toB64 = async (blob) => { const b = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192)); return btoa(s); };
        const one = await Promise.all([buildDocx(model, banner, shots), buildPdf(model, banner, shots)]);
        // the same topic taught to three sections on different days = one combined row
        const cd = [day('2026-10-12', ['Credit and its role in the economy'], 'aaa-bbbb-ccc'), { ...day('2026-10-05', ['Credit and its role in the economy'], 'ddd-eeee-fff'), section: 'FM 3-11' }, { ...day('2026-10-08', ['Credit and its role in the economy'], 'ggg-hhhh-iii'), section: 'FM 3-12' }];
        cd.forEach(d => { d.topics = [{ contents: 'Credit and its role in the economy', task: 'Discuss the definition of credit', output: 'Explained credit and its role' }]; });
        const combined = buildReport({ from: '2026-10-01', to: '2026-10-15', days: cd, courses: [], combine: true, profile: { facultyName: 'A B', college: 'CABA', department: 'FM', chairName: 'C', deanName: 'D' } });
        const nstp = buildReport({ from: '2026-10-01', to: '2026-10-15', days: cd, courses: [], combine: true, profile: { facultyName: 'A B', college: 'NSTP', department: 'NSTP OFFICE', chairName: 'C', deanName: 'D' } });
        const nOne = await Promise.all([buildDocx(nstp, banner, cd.map(() => shot)), buildPdf(nstp, banner, cd.map(() => shot))]);
        const cOne = await Promise.all([buildDocx(combined, banner, cd.map(() => shot)), buildPdf(combined, banner, cd.map(() => shot))]);
        const small = buildReport({ from: '2026-10-15', to: '2026-10-15', days: [days[0]], courses: [], profile: {} });
        const empty = await buildPdf(buildReport({ from: '2026-10-01', to: '2026-10-15', days: [], courses: [], profile: {} }), banner, []);
        return { docx: await toB64(one[0]), pdf: await toB64(one[1]), emptyPdf: await toB64(empty), cDocx: await toB64(cOne[0]), cPdf: await toB64(cOne[1]), nDocx: await toB64(nOne[0]), nPdf: await toB64(nOne[1]), cRows: combined.rows.length, shots: small.shots.length };
    });
    fs.writeFileSync(path.join(OUT, 'report.docx'), Buffer.from(res.docx, 'base64'));
    fs.writeFileSync(path.join(OUT, 'report.pdf'), Buffer.from(res.pdf, 'base64'));
    fs.writeFileSync(path.join(OUT, 'nstp.docx'), Buffer.from(res.nDocx, 'base64')); fs.writeFileSync(path.join(OUT, 'nstp.pdf'), Buffer.from(res.nPdf, 'base64'));
    fs.writeFileSync(path.join(OUT, 'combined.docx'), Buffer.from(res.cDocx, 'base64'));
    fs.writeFileSync(path.join(OUT, 'combined.pdf'), Buffer.from(res.cPdf, 'base64'));
    if (res.cRows !== 1) problems.push('combined days should make one row, found ' + res.cRows);
    const docx = Buffer.from(res.docx, 'base64'), pdf = Buffer.from(res.pdf, 'base64');
    if (docx.slice(0, 2).toString() !== 'PK') problems.push('the Word file is not a zip');
    if (pdf.slice(0, 5).toString() !== '%PDF-') problems.push('the PDF file is not a PDF');
    const pages = (pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
    if (pages < 12) problems.push('the PDF should have the form page(s) and 11 screenshot pages, found ' + pages + ' pages');
    if (Buffer.from(res.emptyPdf, 'base64').slice(0, 5).toString() !== '%PDF-') problems.push('an empty period does not make a PDF');
    await browser.close(); srv.close();
    console.log('Word + PDF files in ' + OUT);
    if (problems.length) { console.log('PROBLEMS:\n  ' + problems.join('\n  ')); process.exit(1); }
    console.log('report check ok (' + pages + ' PDF pages)');
})().catch(e => { console.log('The check crashed: ' + e.message); process.exit(1); });
