// Printing one set: sets A-D are the same whether the exam has 4 or 6 sets (each set depends on the exam ID + its letter only).
import { buildScanSets } from '../../js/scan-items.js';
import { buildSets, scannableItems } from '../../js/exam-sets.js';
let bad = 0;
const eq = (n, a, b) => { const ok = JSON.stringify(a) === JSON.stringify(b); console.log(`${ok ? 'PASS' : 'FAIL'} ${n}`); if (!ok) bad++; };
// saved row: [part, question, choices, answer, ...]
const rows = Array.from({ length: 12 }, (_, i) => [i < 6 ? 1 : 2, `Q${i + 1}`, ['one', 'two', 'three', 'four'], ['one', 'two', 'three', 'four'][i % 4]]);
const data = JSON.stringify(rows);
const s4 = buildScanSets(data, { seed: 'EX1', count: 4 }), s6 = buildScanSets(data, { seed: 'EX1', count: 6 });
eq('scan sets: 4 and 6 sets give 4 and 6 sets', [s4.sets.length, s6.sets.length], [4, 6]);
for (let k = 0; k < 4; k++) eq('scan set ' + 'ABCD'[k] + ' same for count 4 and 6', s4.sets[k].items.map(i => [i.no, i.shown, i.key]), s6.sets[k].items.map(i => [i.no, i.shown, i.key]));
const items = scannableItems(data, 5);
const b4 = buildSets(items, { seed: 'EX1', count: 4 }), b6 = buildSets(items, { seed: 'EX1', count: 6 });
for (let k = 0; k < 4; k++) eq('paper set ' + 'ABCD'[k] + ' same for count 4 and 6', b4[k].key, b6[k].key);
if (bad) process.exit(1);
