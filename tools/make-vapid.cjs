// Makes a VAPID key pair for push notifications. Run once: node tools/make-vapid.cjs
// Put the PUBLIC key in the Worker as a variable VAPID_PUBLIC_KEY and the PRIVATE key as a secret VAPID_PRIVATE_KEY
// (Cloudflare dashboard > Worker > Settings > Variables and Secrets). Optional variable VAPID_SUBJECT = mailto:you@school.edu
const { generateKeyPairSync } = require('crypto');
const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
const j = privateKey.export({ format: 'jwk' });
const b = (s) => Buffer.from(s, 'base64url');
const pub = Buffer.concat([Buffer.from([4]), b(j.x), b(j.y)]).toString('base64url');
console.log('VAPID_PUBLIC_KEY  (variable) =', pub);
console.log('VAPID_PRIVATE_KEY (secret)   =', j.d);
