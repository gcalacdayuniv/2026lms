// Fails when js/version.js and the cache name in sw.js differ (the app would reload forever or never update).
import { readFileSync } from 'node:fs';
const sw = /const\s+CACHE\s*=\s*'([^']+)'/.exec(readFileSync('sw.js', 'utf8'));
const js = /APP_VERSION\s*=\s*'([^']+)'/.exec(readFileSync('js/version.js', 'utf8'));
if (!sw || !js || sw[1] !== js[1]) { console.error(`version mismatch: sw.js ${sw && sw[1]} vs js/version.js ${js && js[1]}. Bump both.`); process.exit(1); }
console.log(`PASS version ${js[1]} matches sw.js`);
