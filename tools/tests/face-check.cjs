// Loads the face check in a real Chromium under the site's own Content-Security-Policy (_headers) and runs the detector on a blank
// video: the library and both models must load, a frame must be read without errors, and no CSP violation may show up.
// It cannot prove detection on a real face (no real face here): that needs a person and a phone.   Run: node tools/tests/face-check.cjs
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.resolve(__dirname, '../..');
const csp = fs.readFileSync(path.join(ROOT, '_headers'), 'utf8').split('\n').find(l => /Content-Security-Policy/.test(l)).replace(/^\s*Content-Security-Policy:\s*/, '');
const mime = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json' };
const srv = http.createServer((q, s) => {
    let p = q.url.split('?')[0];
    if (p === '/') { s.writeHead(200, { 'content-type': 'text/html', 'content-security-policy': csp }); return s.end('<!doctype html><title>x</title><body>face</body>'); }
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || !fs.statSync(f).isFile()) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); s.end(fs.readFileSync(f));
}).listen(8797);
(async () => {
    const problems = [];
    const browser = await chromium.launch();
    const page = await browser.newPage();
    page.on('pageerror', e => problems.push('script error: ' + e.message));
    page.on('console', m => { if (/Content Security Policy|violat/i.test(m.text())) problems.push('CSP: ' + m.text().slice(0, 200)); });
    await page.goto('http://localhost:8797/');
    const res = await page.evaluate(async () => {
        const { loadFaceModels, readFaces } = await import('/js/face-liveness.js');
        const t0 = performance.now();
        const fa = await loadFaceModels();
        const loadMs = Math.round(performance.now() - t0);
        const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); g.fillStyle = '#556'; g.fillRect(0, 0, 640, 480);
        const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = c.captureStream(15); document.body.appendChild(v); await v.play();
        await new Promise(r => setTimeout(r, 400));
        const t1 = performance.now(); const faces = await readFaces(fa, v); const frameMs = Math.round(performance.now() - t1);
        const later = []; for (let i = 0; i < 5; i++) { const t = performance.now(); await readFaces(fa, v); later.push(Math.round(performance.now() - t)); }
        const again = await loadFaceModels();
        return { loadMs, frameMs, faces: faces.length, backend: fa.tf.getBackend(), same: again === fa, later, w: v.videoWidth };
    });
    console.log(JSON.stringify(res));
    if (!res.w) problems.push('the fake video has no picture');
    if (res.faces !== 0) problems.push('a blank picture should have no face, got ' + res.faces);
    if (!res.same) problems.push('models are loaded twice');
    await browser.close(); srv.close();
    if (problems.length) { console.log('FACE CHECK PROBLEMS:\n- ' + problems.join('\n- ')); process.exit(1); }
    console.log('face check ok');
})();
