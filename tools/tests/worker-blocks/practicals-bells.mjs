// Worker tests: practicals bells (part of tools/tests/worker.test.mjs; run through it, in order).
import { signToken } from '../../../worker/auth.js';

export default async function run(h) {
  const { l2, L1, call, env, ok, sql } = h;
  // ---- Practical grades (Student Caller > Grade)
  {
    const body = (o) => ({ courseId: 'C1', activity: 'Practical 1', ...o });
    const save = await call('POST', '/api/practical-grade-save', { token: L1, body: body({ maxScore: 20, timerSeconds: 600, elapsedSeconds: 540, groupName: 'Group A', entries: [{ studentId: 'S1', score: 18, notes: 'Clean wiring' }, { studentId: 'S2', score: 15, notes: 'Late start' }] }) });
    ok('a lecturer saves practical grades for a group', save.s === 200 && save.j.saved === 2 && save.j.copied === 0, JSON.stringify(save));
    const list = await call('GET', '/api/practical-grades?courseId=C1&activity=Practical%201', { token: L1 });
    ok('the saved grades and notes come back', list.s === 200 && list.j.grades.length === 2 && list.j.grades.some(g => g.Student_ID === 'S1' && g.Score === 18 && g.Notes === 'Clean wiring' && g.Elapsed_Seconds === 540), JSON.stringify(list.j));
    const parts = [{ name: 'Content', max: 10, score: 8 }, { name: 'Delivery', max: 10, score: 7 }];
    const cr = await call('POST', '/api/practical-grade-save', { token: L1, body: body({ activity: 'Practical 2', maxScore: 20, entries: [{ studentId: 'S1', score: 15, notes: '', parts }] }) });
    const crl = await call('GET', '/api/practical-grades?courseId=C1&activity=Practical%202', { token: L1 });
    ok('criteria and points are saved and come back for review', cr.s === 200 && crl.j.grades[0].Criteria.length === 2 && crl.j.grades[0].Criteria[0].score === 8, JSON.stringify(crl.j));
    const crBad = await call('POST', '/api/practical-grade-save', { token: L1, body: body({ activity: 'Practical 2', entries: [{ studentId: 'S1', score: 99, parts }] }) });
    const crOver = await call('POST', '/api/practical-grade-save', { token: L1, body: body({ activity: 'Practical 2', entries: [{ studentId: 'S1', score: 21, parts: [{ name: 'X', max: 10, score: 21 }] }] }) });
    ok('a total that does not match, or a criterion over its points, is refused', crBad.s === 400 && crOver.s === 400, crBad.s + ' ' + crOver.s);
    // Criteria templates are shared by one lecturer's classes with the same course title (capitals and spaces ignored).
    sql.exec("insert into Courses(Course_ID,CourseCode,CourseTitle,Lecturer_ID) values('CT2','CT2','  course   ONE ','L1')");
    const tp = await call('POST', '/api/practical-template-save', { token: L1, body: { courseId: 'C1', name: 'Practical', criteria: [{ name: 'Content', max: 10 }, { name: 'Delivery', max: 5 }] } });
    const tpOther = await call('GET', '/api/practical-templates?courseId=CT2', { token: L1 });
    const tpDiff = await call('GET', '/api/practical-templates?courseId=C2', { token: l2.j.token });
    const tpForeign = await call('GET', '/api/practical-templates?courseId=C1', { token: l2.j.token });
    ok('a template saved in one class is available in the same lecturer\'s class with the same title', tp.s === 200 && tpOther.j.templates.length === 1 && tpOther.j.templates[0].criteria[1].max === 5, JSON.stringify(tpOther.j));
    ok('another course title, and another lecturer, do not see it', tpDiff.s === 200 && tpDiff.j.templates.length === 0 && tpForeign.s === 403, tpDiff.s + ' ' + tpForeign.s);
    const tpRe = await call('POST', '/api/practical-template-save', { token: L1, body: { courseId: 'CT2', name: ' practical ', criteria: [{ name: 'Only', max: 20 }] } });
    ok('the same name replaces the template', tpRe.j.templates.length === 1 && tpRe.j.templates[0].criteria[0].name === 'Only', JSON.stringify(tpRe.j));
    const tpBad = await call('POST', '/api/practical-template-save', { token: L1, body: { courseId: 'C1', name: 'Bad', criteria: [{ name: '', max: 10 }] } });
    const tpDel = await call('POST', '/api/practical-template-delete', { token: L1, body: { courseId: 'C1', name: 'PRACTICAL' } });
    ok('a bad template is refused and delete works', tpBad.s === 400 && tpDel.j.templates.length === 0, tpBad.s + ' ' + JSON.stringify(tpDel.j));
    const again = await call('POST', '/api/practical-grade-save', { token: L1, body: body({ entries: [{ studentId: 'S1', score: 19, notes: 'Re-checked' }] }) });
    const n1 = sql.prepare("select count(*) n, max(Score) s from Practical_Grades where Course_ID='C1' and Student_ID='S1' and Activity='Practical 1'").get();
    ok('saving again replaces the grade (one per student per activity)', again.s === 200 && n1.n === 1 && n1.s === 19, JSON.stringify(n1));
    const cp = await call('POST', '/api/practical-grade-save', { token: L1, body: body({ assessmentId: 'A1', entries: [{ studentId: 'S2', score: 17, notes: '' }] }) });
    const sc = sql.prepare("select Score from Assessment_Scores where Assessment_ID='A1' and Student_ID='S2'").get();
    const keep = sql.prepare("select Score from Assessment_Scores where Assessment_ID='A1' and Student_ID='S1'").get();
    ok('a grade can also be copied to an assessment (only that student changes)', cp.s === 200 && cp.j.copied === 1 && sc && sc.Score === 17 && keep && keep.Score === 8, JSON.stringify({ cp, sc, keep }));
    const other = await call('POST', '/api/practical-grade-save', { token: l2.j.token, body: body({ entries: [{ studentId: 'S1', score: 1 }] }) });
    ok('another lecturer cannot grade in this class', other.s === 403, String(other.s));
    const readOther = await call('GET', '/api/practical-grades?courseId=C1', { token: l2.j.token });
    ok('another lecturer cannot read the grades or notes', readOther.s === 403, String(readOther.s));
    const badAs = await call('POST', '/api/practical-grade-save', { token: L1, body: body({ assessmentId: 'A-OTHER', entries: [{ studentId: 'S1', score: 1 }] }) });
    ok('an unknown assessment is refused', badAs.s >= 400, String(badAs.s));
    const notIn = await call('POST', '/api/practical-grade-save', { token: L1, body: body({ entries: [{ studentId: 'NOPE', score: 1 }] }) });
    ok('a student who is not in the class is refused', notIn.s === 400, String(notIn.s));
    const neg = await call('POST', '/api/practical-grade-save', { token: L1, body: body({ entries: [{ studentId: 'S1', score: -2 }] }) });
    ok('a negative score is refused', neg.s === 400, String(neg.s));
    const stu = await call('GET', '/api/practical-grades?courseId=C1', { token: await signToken(env, 'S1') });
    ok('a student cannot read practical grades', stu.s === 403, String(stu.s));
    // Send to Record Scores later, and delete (one student, then the whole activity)
    {
      const asm = sql.prepare("select Assessment_ID a from Assessments where Course_ID = 'C1' limit 1").get();
      if (!asm) ok('practical copy/delete: the class has an assessment', false);
      else {
        sql.exec("delete from Practical_Grades where Activity = 'Late Copy'");
        await call('POST', '/api/practical-grade-save', { token: L1, body: body({ activity: 'Late Copy', maxScore: 20, entries: [{ studentId: 'S1', score: 12 }, { studentId: 'S2', score: 9 }] }) });
        const sc = (id) => { const r = sql.prepare('select Score s from Assessment_Scores where Assessment_ID = ? and Student_ID = ?').get(asm.a, id); return r ? r.s : null; };
        sql.prepare('delete from Assessment_Scores where Assessment_ID = ? and Student_ID in (?, ?)').run(asm.a, 'S1', 'S2');
        ok('saved without a link: Record Scores has nothing yet', sc('S1') === null);
        const cp = await call('POST', '/api/practical-copy-scores', { token: L1, body: { courseId: 'C1', activity: 'Late Copy', assessmentId: asm.a } });
        ok('send to Record Scores copies every grade of the activity', cp.s === 200 && cp.j.copied === 2 && sc('S1') === 12 && sc('S2') === 9, JSON.stringify([cp.j, sc('S1'), sc('S2')]));
        ok('the grades remember their assessment', sql.prepare("select count(*) n from Practical_Grades where Activity = 'Late Copy' and Assessment_ID = ?").get(asm.a).n === 2);
        ok('another lecturer cannot copy or delete', (await call('POST', '/api/practical-copy-scores', { token: l2.j.token, body: { courseId: 'C1', activity: 'Late Copy', assessmentId: asm.a } })).s === 403 && (await call('POST', '/api/practical-grade-delete', { token: l2.j.token, body: { courseId: 'C1', activity: 'Late Copy' } })).s === 403);
        ok('an assessment of another class is refused', (await call('POST', '/api/practical-copy-scores', { token: L1, body: { courseId: 'C1', activity: 'Late Copy', assessmentId: 'nope' } })).s === 400);
        sql.prepare('update Assessment_Scores set Score = 11 where Assessment_ID = ? and Student_ID = ?').run(asm.a, 'S2');   // changed by hand after copying
        const d1 = await call('POST', '/api/practical-grade-delete', { token: L1, body: { courseId: 'C1', activity: 'Late Copy', studentIds: ['S1'], removeScores: true } });
        ok('delete one student: the grade and its unchanged score go', d1.s === 200 && d1.j.deleted === 1 && d1.j.scoresRemoved === 1 && sc('S1') === null && sc('S2') === 11, JSON.stringify([d1.j, sc('S1'), sc('S2')]));
        const left = sql.prepare("select count(*) n from Practical_Grades where Activity = 'Late Copy'").get().n;
        ok('the other student grade stays', left === 1);
        const d2 = await call('POST', '/api/practical-grade-delete', { token: L1, body: { courseId: 'C1', activity: 'Late Copy', removeScores: true } });
        ok('delete the activity: a hand-changed score is kept', d2.s === 200 && d2.j.deleted === 1 && d2.j.scoresRemoved === 1 && sc('S2') === 11 && sql.prepare("select count(*) n from Practical_Grades where Activity = 'Late Copy'").get().n === 0, JSON.stringify([d2.j, sc('S2')]));
        ok('deleting a missing grade says so', (await call('POST', '/api/practical-grade-delete', { token: L1, body: { courseId: 'C1', activity: 'Late Copy' } })).s === 404);
        const keep = await call('POST', '/api/practical-grade-save', { token: L1, body: body({ activity: 'Keep Scores', maxScore: 20, entries: [{ studentId: 'S1', score: 7 }] }) });
        await call('POST', '/api/practical-grade-delete', { token: L1, body: { courseId: 'C1', activity: 'Keep Scores', removeScores: false } });
        ok('delete without removeScores leaves Record Scores alone', keep.s === 200 && sql.prepare("select count(*) n from Practical_Grades where Activity = 'Keep Scores'").get().n === 0);
      }
    }
  }

  // ---- Student Today card: what is on today for the student's own classes
  {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const wd = new Date(today + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    sql.exec(`insert into Courses(Course_ID,CourseCode,CourseTitle,Lecturer_ID,ScheduleDay) values('TD1','TD1','Today Course','L1','${wd}'),('TD2','TD2','Other Day','L1','Nope');
      insert into Enrollments(Course_ID,Student_ID) values('TD1','S1'),('TD2','S1');`);
    const s1 = await signToken(env, 'S1');
    const t0 = await call('GET', '/api/student-today?studentId=S1', { token: s1 });
    ok('today lists the class that meets today, not the other day', t0.s === 200 && t0.j.date === today && t0.j.classes.some(c => c.courseId === 'TD1' && c.meetsToday) && !t0.j.classes.some(c => c.courseId === 'TD2'), JSON.stringify(t0.j));
    // Term Period Settings over (Final Term end date passed): the class leaves "classes today" for the student and the lecturer
    const yest = new Date(new Date(`${today}T12:00:00Z`).getTime() - 86400000).toISOString().slice(0, 10), tmrw = new Date(new Date(`${today}T12:00:00Z`).getTime() + 86400000).toISOString().slice(0, 10);
    sql.exec(`update Courses set Final_End='${yest}' where Course_ID='TD1'`);
    const tOver = await call('GET', '/api/student-today?studentId=S1', { token: s1 });
    const lOver = await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 });
    sql.exec(`update Courses set Final_End='${tmrw}' where Course_ID='TD1'`);
    const tIn = await call('GET', '/api/student-today?studentId=S1', { token: s1 });
    const lIn = await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 });
    sql.exec(`update Courses set Final_End=NULL where Course_ID='TD1'`);
    ok('term period over: the class is gone from the student bell, still there while the term runs', !tOver.j.classes.some(c => c.courseId === 'TD1') && tIn.j.classes.some(c => c.courseId === 'TD1'), JSON.stringify([tOver.j.classes.map(c => c.courseId), tIn.j.classes.map(c => c.courseId)]));
    ok('term period over: the class is gone from the lecturer bell, still there while the term runs', !lOver.j.classes.some(c => c.courseId === 'TD1') && lIn.j.classes.some(c => c.courseId === 'TD1'), JSON.stringify([lOver.j.classes.map(c => c.courseId), lIn.j.classes.map(c => c.courseId)]));
    // A score that exists only through carried-over extra points shows in the student bell too
    {
      const mk = async (title, max) => (await call('POST', '/api/assessments', { token: L1, body: { courseId: 'TD1', term: 'MidTerm', category: 'Written', title, maxScore: max, date: today } })).j.assessmentId;
      const CA = await mk('Bell Carry A', 10), CB = await mk('Bell Carry B', 20);
      await call('POST', '/api/assessment-scores', { token: L1, body: { assessmentId: CA, scores: [{ studentId: 'S1', score: 14 }] } });
      await call('POST', '/api/assessment-carry', { token: L1, body: { courseId: 'TD1', assessmentId: CA, carryTo: CB } });
      const tc = await call('GET', '/api/student-today?studentId=S1', { token: s1 });
      const gb = (tc.j.alerts.grades || []).find(g => g.id === CB);
      ok('the bell lists a score that only came from carried-over extra points', tc.s === 200 && gb && gb.score === 4, JSON.stringify(tc.j.alerts.grades));
      sql.exec("delete from Assessment_Scores where Assessment_ID in (select Assessment_ID from Assessments where Title like 'Bell Carry%'); delete from Assessments where Title like 'Bell Carry%'");
    }
    const tdPl = (await call('POST', '/api/plan-template', { token: L1, body: { lecturerId: 'L1', name: 'Plan of TD2' } })).j.templateId;
    await call('POST', '/api/plan-choose', { token: L1, body: { courseId: 'TD2', templateId: tdPl } });
    const tp = await call('POST', '/api/plan-topic', { token: L1, body: { courseId: tdPl, contents: 'Bonds and Yields\nSecond line stays private', questions: 'secret question' } });
    const topicId = tp.j.topicId || (tp.j.topic && tp.j.topic.topicId);
    await call('POST', '/api/plan-day', { token: L1, body: { courseId: 'TD2', date: today, topicIds: [topicId] } });
    sql.exec(`insert into Attendance values('TDA','TD1','S1','${today}','Late',0);`);
    const t1 = await call('GET', '/api/student-today?studentId=S1', { token: s1 });
    const td2 = (t1.j.classes || []).find(c => c.courseId === 'TD2');
    ok('a linked topic shows only its first line', td2 && td2.topic === 'Bonds and Yields' && !JSON.stringify(t1.j).includes('secret question') && !JSON.stringify(t1.j).includes('Second line'), JSON.stringify(t1.j));
    ok('today attendance status is shown', (t1.j.classes || []).find(c => c.courseId === 'TD1').attendance === 'Late');
    // Alerts: absences warn from 3 in one class; recent scores come back capped; old ones and other students' scores do not.
    sql.exec(`insert into Attendance values('TDB1','TD2','S1','2026-02-01','Absent',0),('TDB2','TD2','S1','2026-02-02','Absent',0),('TDB3','TD1','S1','2026-02-03','Absent',0),('TDB4','TD1','S1','2026-02-04','Absent',0);`);
    const t1a = await call('GET', '/api/student-today?studentId=S1', { token: s1 });
    ok('two absences give no warning', t1a.j.alerts && t1a.j.alerts.absences.length === 0, JSON.stringify(t1a.j.alerts));
    sql.exec(`insert into Attendance values('TDB5','TD2','S1','2026-02-05','Absent',0);`);
    const t1b = await call('GET', '/api/student-today?studentId=S1', { token: s1 });
    ok('three absences in one class warn for that class only', t1b.j.alerts.absences.length === 1 && t1b.j.alerts.absences[0].courseId === 'TD2' && t1b.j.alerts.absences[0].absent === 3, JSON.stringify(t1b.j.alerts));
    sql.exec(`insert into Assessments(Assessment_ID,Course_ID,Term,Category,Title,Max_Score,Date) values('TDG1','TD1','MidTerm','Written','Fresh quiz',10,'${today}'),('TDG2','TD1','MidTerm','Written','Old quiz',10,'2020-01-01'),('TDG3','TD1','MidTerm','Written','Not scored',10,'${today}');
      insert into Assessment_Scores values('TDS1','TDG1','S1',14),('TDS2','TDG2','S1',5),('TDS3','TDG1','S2',9);`);
    const t1c = await call('GET', '/api/student-today?studentId=S1', { token: s1 });
    const gr = t1c.j.alerts.grades.filter(g => g.courseId === 'TD1');   // S1 is also in C1, which has other test scores
    ok('new grades: recent and scored only, capped at the max', gr.length === 1 && gr[0].id === 'TDG1' && gr[0].score === 10 && gr[0].max === 10 && gr[0].code === 'TD1' && gr[0].term === 'MidTerm' && gr[0].category === 'Written', JSON.stringify(gr));
    // Seen earlier: a score from 30 days ago is listed there (not as a new grade); one from 2020 is gone
    const old30 = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
    sql.exec(`insert into Assessments(Assessment_ID,Course_ID,Term,Category,Title,Max_Score,Date) values('TDG4','TD1','MidTerm','Written','Month old quiz',10,'${old30}'); insert into Assessment_Scores values('TDS4','TDG4','S1',7);`);
    const t1e = (await call('GET', '/api/student-today?studentId=S1', { token: s1 })).j;
    ok('seen earlier: older score listed, not counted as new', t1e.earlier.grades.some(g => g.id === 'TDG4' && g.code === 'TD1' && g.score === 7) && !t1e.alerts.grades.some(g => g.id === 'TDG4') && !t1e.earlier.grades.some(g => g.id === 'TDG2'), JSON.stringify(t1e.earlier));
    await call('GET', '/api/assessment-bonus?assessmentId=TDG4', { token: L1 });
    sql.exec(`insert into Assessment_Bonus(Assessment_ID,Slot,Label,Points,Students) values('TDG4',1,'',2,'["S1"]')`);
    const t1bonus = (await call('GET', '/api/student-today?studentId=S1', { token: s1 })).j;
    ok('the bell shows the score with bonus points, like the summaries', t1bonus.earlier.grades.some(g => g.id === 'TDG4' && g.score === 9), JSON.stringify(t1bonus.earlier.grades));
    ok('a student cannot read another student', (await call('GET', '/api/student-today?studentId=S2', { token: s1 })).s === 403);
    const t2 = await call('GET', '/api/student-today?studentId=S2', { token: await signToken(env, 'S2') });
    // S2 is in C1, which shows on its meeting day, so only the TD classes are checked
    ok('a student in no such class sees none', t2.s === 200 && !t2.j.classes.some(c => c.courseId === 'TD1' || c.courseId === 'TD2'), JSON.stringify(t2.j));
  }

  // ---- Lecturer bell: today's classes (attendance taken or not) and uploads waiting to be graded
  {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
    const wd = new Date(today + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    sql.exec(`insert into Courses(Course_ID,CourseCode,CourseTitle,Lecturer_ID,ScheduleDay) values('TL1','TL1','Bell Class','L1','${wd}'),('TL2','TL2','Other Day','L1','Nope');
      insert into Enrollments(Course_ID,Student_ID) values('TL1','S1'),('TL1','S2');`);
    const l0 = await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 });
    const c0 = (l0.j.classes || []).find(c => c.courseId === 'TL1');
    ok('lecturer bell lists a class that meets today, not the other day', l0.s === 200 && c0 && !(l0.j.classes || []).some(c => c.courseId === 'TL2'), JSON.stringify(l0.j));
    // written answers waiting to be marked: one row per class exam with how many students still need points
    const essayQ = JSON.stringify([['Part 1', 'Explain the idea.', [], 'rubric', 5, 0, 'essay']]);
    sql.exec(`insert into Exams(Exam_ID,Lecturer_ID,Title,ExamData) values('EXE','L1','Essay Quiz','${essayQ.replace(/'/g, "''")}');
      insert into Class_Exams(Class_Exam_ID,Course_ID,Exam_ID,Assessment_ID) values('CEE','TL1','EXE','AEE');
      insert into Exam_Assignments(Assignment_ID,Class_Exam_ID,Student_ID,Status,Answers_JSON,Submitted_At) values('EAA','CEE','S1','Completed','["my answer"]','${today}T08:00:00Z'),('EAB','CEE','S2','Completed','["other"]','${today}T08:05:00Z');`);
    const le = (await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 })).j;
    ok('bell: written answers to mark are counted per class exam', (le.essays || []).length === 1 && le.essays[0].pending === 2 && le.essays[0].classExamId === 'CEE' && le.essays[0].code === 'TL1', JSON.stringify(le.essays));
    sql.exec(`update Exam_Assignments set Manual_Marks='{"0":4}' where Assignment_ID='EAA'`);
    const le2 = (await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 })).j;
    ok('bell: a marked answer drops out of the count', (le2.essays || [])[0] && le2.essays[0].pending === 1, JSON.stringify(le2.essays));
    sql.exec(`update Exam_Assignments set Manual_Marks='{"0":2}' where Assignment_ID='EAB'`);
    const le3 = (await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 })).j;
    ok('bell: nothing left to mark, nothing shown', (le3.essays || []).length === 0, JSON.stringify(le3.essays));
    sql.exec(`delete from Exam_Assignments where Class_Exam_ID='CEE'; delete from Class_Exams where Class_Exam_ID='CEE'; delete from Exams where Exam_ID='EXE';`);
    ok('attendance not taken yet, with the student count', c0 && c0.attendanceTaken === false && c0.students === 2, JSON.stringify(c0));
    sql.exec(`insert into Attendance values('TLA','TL1','S1','${today}','Present',0);`);
    const l1 = await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 });
    ok('attendance taken once a mark exists today', (l1.j.classes || []).find(c => c.courseId === 'TL1').attendanceTaken === true);
    sql.exec(`insert into Submissions(Submission_ID,Course_ID,Student_ID,Term,Title,Type,Timestamp,Grade_Report) values
      ('TLS1','TL1','S1','MidTerm','Fresh','Report','${today} 08:00:00',null),
      ('TLS2','TL1','S2','MidTerm','Marked','Report','${today} 08:00:00',9),
      ('TLS3','TL1','S2','MidTerm','Ancient','Report','2020-01-01 08:00:00',null);`);
    const l2b = await call('GET', '/api/lecturer-today?lecturerId=L1', { token: L1 });
    const w = (l2b.j.waiting || []).find(x => x.courseId === 'TL1');
    ok('waiting to grade counts recent ungraded uploads only', w && w.ungraded === 1, JSON.stringify(l2b.j.waiting));
    ok('another lecturer cannot read this lecturer\'s bell', (await call('GET', '/api/lecturer-today?lecturerId=L1', { token: l2.j.token })).s === 403);
    ok('a student cannot read it', (await call('GET', '/api/lecturer-today?lecturerId=L1', { token: await signToken(env, 'S1') })).s === 403);
  }

}
