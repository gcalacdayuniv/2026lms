// Worker tests: scores exams (part of tools/tests/worker.test.mjs; run through it, in order).
import { signToken } from '../../../worker/auth.js';
import { buildScanSets, gradingSets } from '../../../js/scan-items.js';
import { onBase, GRADE_BASE } from '../../../js/grade-base.js';

export default async function run(h) {
  const { l2, L1, call, ce, env, ok, sql } = h;
  // ---- Exam results include scanned answer sheets
  {
    const link = async (title, rows, scanBody) => {
      const ex = await call('POST', '/api/exams', { token: L1, body: { lecturerId: 'L1', title, course: '', examData: rows } });
      const c = await call('POST', '/api/class-exams', { token: L1, body: { courseId: 'C1', examId: ex.j.examId, term: 'MidTerm', category: 'Written', isActive: true, assignments: [{ studentId: 'S1', isEnabled: true }] } });
      const a = sql.prepare('select Assessment_ID a from Class_Exams where Class_Exam_ID = ?').get(c.j.classExamId).a;
      const sv = await call('POST', '/api/scan-sheets/save', { token: L1, body: { courseId: 'C1', assessmentId: a, title, term: 'MidTerm', category: 'Written', ...scanBody(ex.j.examId) } });
      const r = await call('GET', '/api/exam-results?classExamId=' + c.j.classExamId, { token: L1 });
      return { sv, r, classExamId: c.j.classExamId, aid: a };
    };
    // all multiple choice (plain sheet): S1 right, S2 wrong on question 1, both right on question 2
    const mc = await link('Scan MC', [[1, 'Capital of France?', ['Paris', 'Rome'], 'Paris', '', false], [1, 'Pick B', ['A', 'B', 'C'], 'B', '', false]], () => ({
      numQuestions: 2, numChoices: 3, answerKey: [0, 1], bonus: [false, false],
      sheets: [{ studentId: 'S1', answers: [0, 1] }, { studentId: 'S2', answers: [1, 1] }]
    }));
    ok('scan session saved (plain)', mc.sv.s === 200 || mc.sv.s === 201, JSON.stringify(mc.sv));
    const m = mc.r.j;
    ok('plain scans: both students counted as submitted', mc.r.s === 200 && m.submitted === 2 && m.scanned === 2 && m.assigned === 2, JSON.stringify(m).slice(0, 300));
    ok('plain scans: average and spread include the scans', m.summary && m.summary.mean === 75 && m.summary.high === 100 && m.summary.low === 50 && m.summary.buckets[9] === 1 && m.summary.buckets[5] === 1, JSON.stringify(m.summary));
    ok('plain scans: student rows say Scanned with their score', m.students.every(x => x.status === 'Scanned') && m.students.find(x => x.studentId === 'S1').score === 2 && m.students.find(x => x.studentId === 'S2').percent === 50);
    ok('plain scans: question analysis counts the scans', m.questions[0].submitted === 2 && m.questions[0].fullPct === 50 && m.questions[0].options[1].count === 1 && m.questions[1].fullPct === 100, JSON.stringify(m.questions[0]).slice(0, 300));

    // mixed sheet: one multiple choice (shaded) and one identification (marked by hand)
    const rows = [[1, 'Capital of France?', ['Paris', 'Rome'], 'Paris', '', false], [1, 'Capital of Spain?', [], 'Madrid', '', false]];
    const mx = await link('Scan Mixed', rows, (examId) => {
      const built = buildScanSets(rows, { seed: examId, count: 1 });
      const g = gradingSets(built);
      return {
        layout: built.cells, setKeys: g, answerKey: g[0].key, bonus: g[0].bonus, numQuestions: built.cells.length, numChoices: 2,
        sheets: [{ studentId: 'S1', answers: [0], marks: { 1: 1 } }, { studentId: 'S2', answers: [1], marks: { 1: 0 } }]
      };
    });
    ok('scan session saved (mixed)', mx.sv.s === 200 || mx.sv.s === 201, JSON.stringify(mx.sv));
    const x = mx.r.j;
    ok('mixed scans: counted with scores 100% and 0%', x.submitted === 2 && x.summary.mean === 50 && x.students.find(t => t.studentId === 'S1').score === 2 && x.students.find(t => t.studentId === 'S2').score === 0, JSON.stringify(x.summary));
    ok('mixed scans: shaded and hand-marked questions are analysed', x.questions[0].fullPct === 50 && x.questions[1].fullPct === 50 && x.scannedNotAnalysed === 0, JSON.stringify(x.questions.map(q => q.fullPct)));

    // Students review their own scanned paper (read only) once the lecturer releases the answers
    sql.exec("update Users set account_status='Active', Password_Changed_At = NULL, Sessions_Valid_From = NULL where User_ID in ('S1','S2')");
    const t1 = await signToken(env, 'S1'), t2 = await signToken(env, 'S2');
    const sheetOf = (aid, sid) => sql.prepare('select h.Sheet_ID i from Scan_Sheets h join Scan_Sessions s on s.Session_ID = h.Session_ID where s.Assessment_ID = ? and h.Student_ID = ?').get(aid, sid).i;
    const rv = (tok, aid, sid) => call('GET', `/api/student-sheet-review?sheetId=${sheetOf(aid, sid)}&studentId=${sid}`, { token: tok });
    ok('review is closed until the answers are released', (await rv(t1, mx.aid, 'S1')).s === 403);
    ok('summary has no review button before release', !(await call('GET', '/api/student-summary?courseId=C1&studentId=S1', { token: t1 })).j.assessments.some(r => r.Review_Sheet_ID));
    await call('POST', '/api/exam-release', { token: L1, body: { classExamId: mx.classExamId, release: true } });
    await call('POST', '/api/exam-release', { token: L1, body: { classExamId: mc.classExamId, release: true } });
    const rm = await rv(t1, mx.aid, 'S1');
    ok('mixed paper review: question, right answer, own answer and points', rm.s === 200 && rm.j.questions.length === 2 && rm.j.questions[0].answer === 'Paris' && rm.j.questions[0].correct === 'Paris' && rm.j.questions[0].earned === 1 && rm.j.finalScore === 2, JSON.stringify(rm.j).slice(0, 400));
    ok('written answer shows the hand-marked points', rm.j.questions[1].answer === 'Written on your paper' && rm.j.questions[1].earned === 1 && rm.j.questions[1].correct === 'Madrid');
    const rw = await rv(t2, mx.aid, 'S2');
    ok('a wrong shaded answer is shown as such', rw.j.questions[0].answer === 'Rome' && rw.j.questions[0].earned === 0 && rw.j.questions[1].earned === 0);
    const rp = await rv(t2, mc.aid, 'S2');
    ok('plain paper review', rp.s === 200 && rp.j.questions[0].answer === 'Rome' && rp.j.questions[0].correct === 'Paris' && rp.j.questions[1].earned === 1, JSON.stringify(rp.j).slice(0, 300));
    // Printed sets B and C of an all-multiple-choice paper: questions and choices were shuffled, the review must still work
    {
      const jsSets = await import('../../../js/exam-sets.js'), wSets = await import('../../../worker/exam-sets.js');
      const rows = [[1, 'Capital of France?', ['Paris', 'Rome', 'Oslo', 'Bern'], 'Paris', '', false], [1, 'Pick B', ['A', 'B', 'C', 'D'], 'B', '', false], [1, 'Largest animal?', ['Ox', 'Whale', 'Cat', 'Dog'], 'Whale', '', false]];
      ok('Worker set builder gives the same sets as the site', JSON.stringify(jsSets.buildSets(jsSets.scannableItems(JSON.stringify(rows), 5), { seed: 'E1', count: 4 })) === JSON.stringify(wSets.buildSets(wSets.scannableItems(rows, 5), { seed: 'E1', count: 4 })));
      let built;
      const ms = await link('Scan Sets', rows, (examId) => {
        built = wSets.buildSets(wSets.scannableItems(rows, 5), { seed: examId, count: 3 });
        const wrong = built[2].key.map((k, i) => (i === 0 ? (k + 1) % 4 : k));
        return { numQuestions: 3, numChoices: 4, answerKey: built[0].key, bonus: built[0].bonus, setKeys: built.map(x => ({ key: x.key, bonus: x.bonus, order: x.order })),
          sheets: [{ studentId: 'S1', answers: built[1].key, set: 1 }, { studentId: 'S2', answers: wrong, set: 2 }] };
      });
      ok('sheets of sets B and C saved', ms.sv.s === 200 || ms.sv.s === 201, JSON.stringify(ms.sv));
      await call('POST', '/api/exam-release', { token: L1, body: { classExamId: ms.classExamId, release: true } });
      const rb = await rv(t1, ms.aid, 'S1');
      ok('set B review: questions in the printed order, all right', rb.s === 200 && rb.j.questions.length === 3 && rb.j.questions.every(q => q.earned > 0 && q.answer === q.correct) && rb.j.questions[0].question === built[1].items[0].text, JSON.stringify(rb.j).slice(0, 400));
      const rc = await rv(t2, ms.aid, 'S2');
      ok('set C review: the wrong answer is shown against the right one', rc.s === 200 && rc.j.questions[0].earned === 0 && rc.j.questions[0].answer !== rc.j.questions[0].correct && rc.j.questions.slice(1).every(q => q.earned > 0), JSON.stringify(rc.j).slice(0, 400));
      ok('exam results analyse the shuffled sets too', (await call('GET', '/api/exam-results?classExamId=' + ms.classExamId, { token: L1 })).j.scannedNotAnalysed === 0);
    }
    ok('a student cannot review another student\'s paper', (await call('GET', `/api/student-sheet-review?sheetId=${sheetOf(mx.aid, 'S1')}&studentId=S1`, { token: t2 })).s === 403);
    ok('summary shows the review button after release', (await call('GET', '/api/student-summary?courseId=C1&studentId=S1', { token: t1 })).j.assessments.some(r => r.Review_Sheet_ID === sheetOf(mx.aid, 'S1')));
    ok('an exam with no scans is unchanged', (await call('GET', '/api/exam-results?classExamId=' + ce.j.classExamId, { token: L1 })).j.scanned === 0);
  }

  // ---- Extra credit: a score above the max is kept in Record Scores and capped at the max in the class grade
  {
    const mkA = await call('POST', '/api/assessments', { token: L1, body: { courseId: 'C1', term: 'MidTerm', category: 'Written', title: 'Extra Quiz', maxScore: 20, date: '2026-04-01' } });
    const aid = mkA.j.assessmentId;
    const put = (scores) => call('POST', '/api/assessment-scores', { token: L1, body: { assessmentId: aid, scores } });
    ok('a score above the max is accepted', (await put([{ studentId: 'S1', score: 23 }, { studentId: 'S2', score: 18 }])).s === 200);
    ok('Record Scores keeps the score as typed', ((await call('GET', `/api/assessment-scores?assessmentId=${aid}`, { token: L1 })).j.scores || []).some(r => r.Student_ID === 'S1' && r.Score === 23));
    const sumS1 = await call('GET', '/api/student-summary?courseId=C1&studentId=S1', { token: L1 });
    ok('student summary counts it as the max', sumS1.j.assessments.find(a => a.Title === 'Extra Quiz').Score === 20, JSON.stringify(sumS1.j.assessments.find(a => a.Title === 'Extra Quiz')));
    const cls = await call('GET', '/api/class-summary?courseId=C1', { token: L1 });
    const row = (id) => cls.j.students[id].assessments.find(a => a.Title === 'Extra Quiz').Score;
    ok('class summary caps the extra credit and keeps normal scores', row('S1') === 20 && row('S2') === 18, JSON.stringify([row('S1'), row('S2')]));
    ok('a negative score is still refused', (await put([{ studentId: 'S1', score: -1 }])).s === 400);
    ok('an absurd score is refused', (await put([{ studentId: 'S1', score: 1e9 }])).s === 400);
    await call('POST', '/api/assessments', { token: L1, body: { assessmentId: aid, courseId: 'C1', term: 'MidTerm', category: 'Written', title: 'Extra Quiz', maxScore: 25, date: '2026-04-01' } });
    ok('raising the max uncaps it', (await call('GET', '/api/student-summary?courseId=C1&studentId=S1', { token: L1 })).j.assessments.find(a => a.Title === 'Extra Quiz').Score === 23);
  }

  // ---- Extra points carry over: the surplus of one assessment is added to a second one the lecturer chooses
  {
    const mk = async (title, max) => (await call('POST', '/api/assessments', { token: L1, body: { courseId: 'C1', term: 'MidTerm', category: 'Written', title, maxScore: max, date: '2026-05-01' } })).j.assessmentId;
    const A = await mk('Carry A', 10), B = await mk('Carry B', 20), C = await mk('Carry C', 20), D = await mk('Carry D', 10), E = await mk('Carry E', 20);
    const put = (id, scores) => call('POST', '/api/assessment-scores', { token: L1, body: { assessmentId: id, scores } });
    await put(A, [{ studentId: 'S1', score: 14 }, { studentId: 'S2', score: 12 }]);
    await put(B, [{ studentId: 'S1', score: 15 }, { studentId: 'S2', score: 19 }]);
    await put(D, [{ studentId: 'S1', score: 13 }, { studentId: 'S2', score: 7 }]);
    const carry = (id, to, token = L1) => call('POST', '/api/assessment-carry', { token, body: { courseId: 'C1', assessmentId: id, carryTo: to } });
    const eff = async (title) => { const j = (await call('GET', '/api/class-summary?courseId=C1', { token: L1 })).j; return Object.fromEntries(['S1', 'S2'].map(id => [id, j.students[id].assessments.find(a => a.Title === title).Score])); };
    const before = await eff('Carry B');
    ok('without a target the extra points count for nothing', before.S1 === 15 && before.S2 === 19, JSON.stringify(before));
    ok('choose where the extra points go', (await carry(A, B)).s === 200 && (await call('GET', '/api/assessments?courseId=C1', { token: L1 })).j.assessments.find(a => a.Assessment_ID === A).Carry_To === B);
    const afterB = await eff('Carry B'), afterA = await eff('Carry A');
    ok('surplus is added 1 to 1 to the second assessment', afterB.S1 === 19, JSON.stringify(afterB));
    ok('the sum never goes above the second assessment max', afterB.S2 === 20, JSON.stringify(afterB));
    ok('the first assessment stays capped at its max', afterA.S1 === 10 && afterA.S2 === 10, JSON.stringify(afterA));
    const j1 = (await call('GET', '/api/student-summary?courseId=C1&studentId=S1', { token: L1 })).j;
    ok('student summary follows the carry', j1.assessments.find(a => a.Title === 'Carry B').Score === 19 && j1.assessments.find(a => a.Title === 'Carry A').Score === 10);
    await carry(D, E);
    const afterE = await eff('Carry E');
    ok('a student with no score on the second assessment still gets the surplus; no surplus, no score', afterE.S1 === 3 && afterE.S2 === null, JSON.stringify(afterE));
    ok('the target is not given a stored score', !((await call('GET', `/api/assessment-scores?assessmentId=${E}`, { token: L1 })).j.scores || []).some(r => r.Student_ID === 'S1'));
    ok('an assessment cannot carry to itself', (await carry(B, B)).s === 400);
    ok('a target cannot send its own extra points on', (await carry(B, C)).s === 400);
    ok('an assessment that receives extra points cannot send them on', (await carry(E, C)).s === 400);
    ok('another lecturer cannot change it', (await carry(A, null, l2.j.token)).s >= 400);
    ok('an unknown target is refused', (await carry(A, 'nope')).s === 400);
    ok('Nowhere switches it off again', (await carry(A, '')).s === 200 && (await eff('Carry B')).S1 === 15);
    await carry(A, B);
    ok('deleting the second assessment clears the setting', (await call('DELETE', '/api/assessments', { token: L1, body: { assessmentId: B } })).s === 200 && (await call('GET', '/api/assessments?courseId=C1', { token: L1 })).j.assessments.find(a => a.Assessment_ID === A).Carry_To === null);
  }

  // ---- Bonus points: two sets per assessment, a chosen list of qualified students, added before the cap and carry-over
  {
    const mk = async (title, max) => (await call('POST', '/api/assessments', { token: L1, body: { courseId: 'C1', term: 'MidTerm', category: 'Written', title, maxScore: max, date: '2026-05-02' } })).j.assessmentId;
    const A = await mk('Bonus A', 20), B = await mk('Bonus B', 20), Z = await mk('Bonus Z', 20);
    const put = (id, scores) => call('POST', '/api/assessment-scores', { token: L1, body: { assessmentId: id, scores } });
    await put(A, [{ studentId: 'S1', score: 10 }]);
    await put(B, [{ studentId: 'S1', score: 18 }, { studentId: 'S2', score: 12 }]);
    const bonus = (id, slot, points, students, label = '', token = L1) => call('POST', '/api/assessment-bonus', { token, body: { assessmentId: id, slot, label, points, students } });
    const eff = async (title) => { const j = (await call('GET', '/api/class-summary?courseId=C1', { token: L1 })).j; return Object.fromEntries(['S1', 'S2'].map(id => [id, j.students[id].assessments.find(a => a.Title === title).Score])); };
    ok('bonus 1 is saved', (await bonus(A, 1, 3, ['S1'], 'Quiz bee')).s === 200);
    ok('bonus 1 adds to the stored score', (await eff('Bonus A')).S1 === 13);
    ok('bonus 2 is saved and both sets add up', (await bonus(A, 2, 5, ['S1', 'S2'])).s === 200 && (await eff('Bonus A')).S1 === 18);
    ok('no stored score, no bonus', (await eff('Bonus A')).S2 === null);
    const g = (await call('GET', `/api/assessment-bonus?assessmentId=${A}`, { token: L1 })).j.bonuses;
    ok('both sets are listed', g.length === 2 && g[0].slot === 1 && g[0].label === 'Quiz bee' && g[0].points === 3 && g[0].students[0] === 'S1');
    ok('student summary shows the bonus', (await call('GET', '/api/student-summary?courseId=C1&studentId=S1', { token: L1 })).j.assessments.find(a => a.Title === 'Bonus A').Bonus === 8);
    await bonus(B, 1, 5, ['S1', 'S2']);
    const b = await eff('Bonus B');
    ok('the total is capped at the assessment max', b.S1 === 20 && b.S2 === 17, JSON.stringify(b));
    await call('POST', '/api/assessment-carry', { token: L1, body: { courseId: 'C1', assessmentId: B, carryTo: Z } });
    await put(Z, [{ studentId: 'S1', score: 5 }]);
    const z = await eff('Bonus Z');
    ok('bonus above the max carries over to the second assessment', z.S1 === 8, JSON.stringify(z));
    const sj = (await call('GET', '/api/student-summary?courseId=C1&studentId=S1', { token: L1 })).j.assessments;
    ok('summary says where the extra points went and where they came from', sj.find(a => a.Title === 'Bonus B').ExtraTo === 'Bonus Z' && sj.find(a => a.Title === 'Bonus B').ExtraOut === 3 && sj.find(a => a.Title === 'Bonus Z').ExtraFrom === 'Bonus B' && sj.find(a => a.Title === 'Bonus Z').ExtraIn === 3, JSON.stringify(sj.map(a => [a.Title, a.ExtraOut, a.ExtraTo, a.ExtraIn, a.ExtraFrom])));
    ok('students outside the class are ignored', (await bonus(A, 1, 3, ['S1', 'NOPE'])).s === 200 && (await call('GET', `/api/assessment-bonus?assessmentId=${A}`, { token: L1 })).j.bonuses[0].students.join() === 'S1');
    ok('slot 3 is refused', (await bonus(A, 3, 2, ['S1'])).s === 400);
    ok('too many points are refused', (await bonus(A, 1, 5000, ['S1'])).s === 400);
    ok('another lecturer cannot set bonus', (await bonus(A, 1, 2, ['S1'], '', l2.j.token)).s >= 400);
    ok('unknown assessment is 404', (await bonus('nope', 1, 2, ['S1'])).s >= 400);
    ok('points 0 removes the set', (await bonus(A, 2, 0, [])).j.removed === true && (await eff('Bonus A')).S1 === 13);
    ok('deleting the assessment clears its bonus', (await call('DELETE', '/api/assessments', { token: L1, body: { assessmentId: A } })).s === 200 && sql.prepare('SELECT COUNT(*) n FROM Assessment_Bonus WHERE Assessment_ID = ?').get(A).n === 0);
  }

  // ---- Class grade: every assessment counts out of 100, so a long quiz does not dilute a perfect exam
  {
    const pct = (list) => { const s = list.reduce((t, [sc, mx]) => t + onBase(sc, mx), 0); return s / (list.length * GRADE_BASE) * 100; };
    ok('base 100 keeps a perfect short exam perfect next to a poor long quiz', Math.round(pct([[20, 20], [50, 100]])) === 75 && Math.round((20 + 50) / (20 + 100) * 100) === 58);
    ok('extra credit stops at 100', onBase(23, 20) === 100 && onBase(150, 100) === 100);
    ok('plain conversion', onBase(15, 20) === 75 && onBase(0, 20) === 0 && onBase(5, 0) === 0 && onBase(-3, 20) === 0);
  }
}
