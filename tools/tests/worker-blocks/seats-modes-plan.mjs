// Worker tests: seats modes plan (part of tools/tests/worker.test.mjs; run through it, in order).
import { signToken } from '../../../worker/auth.js';

export default async function run(h) {
  const { l2, s1, L1, call, env, ok, sql } = h;
  // ---- Seat Plan: no duplicate seats, auto-assign by eye group then last name, locked seats stay
  {
    sql.exec("delete from Enrollments where Course_ID='SP'");
    sql.exec("insert into Courses(Course_ID,CourseCode,CourseTitle,Lecturer_ID) values('SP','SP','Seats','L1')");
    const stu = (id, name, eye, status = 'Active') => {
      sql.prepare("insert or replace into Users(User_ID,Username,Name,role,account_status,eye_condition) values(?,?,?,?,?,?)").run(id, id, name, 'student', status, eye);
      sql.prepare("insert into Enrollments(Course_ID,Student_ID) values('SP',?)").run(id);
    };
    stu('P1', 'Zamora, Zed', 'No Eye Condition'); stu('P2', 'Abad, Amy', 'Far Sighted'); stu('P3', 'Cruz, Cy', 'Near Sighted');
    stu('P4', 'Dela, Dan', 'Legally Blind'); stu('P5', 'Bato, Bea', 'Near Sighted'); stu('P6', 'Off, Ina', 'No Eye Condition', 'Dropped');
    const seatOf = (id) => sql.prepare("select Seat_Number s from Enrollments where Course_ID='SP' and Student_ID=?").get(id).s;
    const set = (studentId, seat, locked) => call('POST', '/api/set-seat', { token: L1, body: { courseId: 'SP', studentId, seat, locked } });
    ok('set a seat', (await set('P1', '2', true)).s === 200 && seatOf('P1') === '2');
    const dup = await set('P2', ' 2 ', false);
    ok('a duplicate seat is refused with the owner named', dup.s === 409 && /Zamora/.test(dup.j.error) && seatOf('P2') == null, JSON.stringify(dup.j));
    ok('the roster edit refuses a duplicate too', (await call('POST', '/api/update-student-info', { token: L1, body: { courseId: 'SP', studentId: 'P2', seatNumber: '2', groupName: '', assignedTopic: '' } })).s === 409);
    ok('another lecturer cannot seat my class', (await call('POST', '/api/set-seat', { token: l2.j.token, body: { courseId: 'SP', studentId: 'P2', seat: '9' } })).s === 403);
    const all = await call('POST', '/api/auto-seat', { token: L1, body: { courseId: 'SP', mode: 'all' } });
    // locked P1 keeps 2; order: Legally Blind (Dela) 1, Near Sighted (Bato) 3, (Cruz) 4, Far Sighted (Abad) 5; inactive untouched
    ok('auto-assign by eye group then last name, skipping the locked seat', all.s === 200 && seatOf('P4') === '1' && seatOf('P1') === '2' && seatOf('P5') === '3' && seatOf('P3') === '4' && seatOf('P2') === '5', JSON.stringify(all.j.seats));
    ok('Dropped students are not seated', seatOf('P6') == null);
    const seats = sql.prepare("select Seat_Number s from Enrollments where Course_ID='SP' and Seat_Number is not null").all().map(r => r.s);
    ok('no duplicate seat numbers', new Set(seats).size === seats.length);
    stu('P7', 'Alba, Al', 'No Eye Condition'); stu('P8', 'Zapata, Zoe', 'Legally Blind');
    const un = await call('POST', '/api/auto-seat', { token: L1, body: { courseId: 'SP', mode: 'unseated' } });
    ok('unseated mode seats only new students, eye group first, lowest free number', un.s === 200 && un.j.assigned === 2 && seatOf('P8') === '6' && seatOf('P7') === '7' && seatOf('P4') === '1', JSON.stringify(un.j));
    ok('unlock lets auto-assign move the seat', (await set('P1', '2', false)).s === 200 && (await call('POST', '/api/auto-seat', { token: L1, body: { courseId: 'SP', mode: 'all' } })).s === 200 && seatOf('P4') === '1' && seatOf('P8') === '2');
    // drag / up-down: reorder, locked seats stay, numbers follow the new order
    const order = () => sql.prepare("select Student_ID id from Enrollments where Course_ID='SP' and Seat_Number is not null order by cast(Seat_Number as integer)").all().map(r => r.id);
    await set('P1', '', false);
    await call('POST', '/api/auto-seat', { token: L1, body: { courseId: 'SP', mode: 'all' } });
    const before = order();
    const moved = [before[3], ...before.filter((_, i) => i !== 3)];
    ok('seat-order renumbers by the dropped position', (await call('POST', '/api/seat-order', { token: L1, body: { courseId: 'SP', order: moved } })).s === 200 && JSON.stringify(order()) === JSON.stringify(moved), order().join());
    await set(moved[2], seatOf(moved[2]), true);
    const lockedSeat = seatOf(moved[2]);
    await call('POST', '/api/seat-order', { token: L1, body: { courseId: 'SP', order: [...moved].reverse() } });
    ok('a locked student keeps the seat in a reorder', seatOf(moved[2]) === lockedSeat);
    const seats2 = sql.prepare("select Seat_Number s from Enrollments where Course_ID='SP' and Seat_Number is not null").all().map(r => r.s);
    ok('still no duplicates after reorder', new Set(seats2).size === seats2.length);
    // insert: P9 (Near Sighted, Aaron) joins the near-sighted group; P10 goes after the last seat
    await set(moved[2], seatOf(moved[2]), false);
    await call('POST', '/api/auto-seat', { token: L1, body: { courseId: 'SP', mode: 'all' } });
    stu('P9', 'Aaron, Al', 'Near Sighted'); stu('P10', 'Yu, Yan', 'No Eye Condition');
    const top = Math.max(...sql.prepare("select Seat_Number s from Enrollments where Course_ID='SP' and Seat_Number is not null").all().map(r => Number(r.s)));
    ok('insert at the end takes the next number after the last seat', (await call('POST', '/api/seat-insert', { token: L1, body: { courseId: 'SP', studentId: 'P10', where: 'end' } })).s === 200 && Number(seatOf('P10')) === top + 1);
    const dela = Number(seatOf('P8'));   // last of the Legally Blind group (Dela, Zapata)
    ok('insert into the eye group shifts the seats behind', (await call('POST', '/api/seat-insert', { token: L1, body: { courseId: 'SP', studentId: 'P9', where: 'group' } })).s === 200 && Number(seatOf('P9')) === dela + 1 && Number(seatOf('P5')) === dela + 2);
    ok('inactive and suspended students are seated', (sql.prepare("update Users set account_status='Suspended' where User_ID='P7'").run(), (await call('POST', '/api/auto-seat', { token: L1, body: { courseId: 'SP', mode: 'all' } })).s === 200 && seatOf('P7') != null));
    // floor plan data for a student: seat numbers and own seat only, no names
    sql.exec("insert or ignore into Enrollments(Course_ID,Student_ID) values('SP','S1')");
    sql.exec("update Enrollments set Seat_Number='4' where Course_ID='SP' and Student_ID='S1'");
    const sm = await call('GET', '/api/seat-map?courseId=SP&studentId=S1', { token: s1.j.token });
    ok('student gets only their own seat and the highest seat number', sm.s === 200 && sm.j.mine === '4' && sm.j.maxSeat >= 4 && !sm.j.seats && !JSON.stringify(sm.j).includes('Dela'), JSON.stringify(sm.j).slice(0, 200));
    ok('student cannot read another student\'s plan', (await call('GET', '/api/seat-map?courseId=SP&studentId=P4', { token: s1.j.token })).s === 403);
    ok('a student not in the class is refused', (await call('GET', '/api/seat-map?courseId=C-NONE&studentId=S1', { token: s1.j.token })).s === 403);
    ok('clearing a seat also clears the lock', (await set('P1', '', true)).s === 200 && sql.prepare("select Seat_Locked l from Enrollments where Student_ID='P1' and Course_ID='SP'").get().l === 0);
  }

  // ---- Class mode: onsite (default) or online with a proof picture only the lecturer can open
  {
    const realFetch = globalThis.fetch;
    env.GAS_WEBHOOK_URL = 'https://gas.test/exec';
    let gasBodies = [];
    globalThis.fetch = async (u, init) => { gasBodies.push(JSON.parse(init.body)); return new Response(JSON.stringify({ success: true, fileId: 'PF1', base64: 'QUJD', mimeType: 'image/jpeg' }), { status: 200 }); };
    const modes = (token) => call('GET', '/api/class-modes?courseId=SP', { token });
    const stuTok = await signToken(env, 'P1');
    ok('a day is onsite by default', (await modes(L1)).j.modes.length === 0);
    ok('lecturer marks a day online', (await call('POST', '/api/class-mode', { token: L1, body: { courseId: 'SP', date: '2026-03-02', mode: 'online' } })).s === 200);
    ok('a bad mode is refused', (await call('POST', '/api/class-mode', { token: L1, body: { courseId: 'SP', date: '2026-03-02', mode: 'cloud' } })).s === 400);
    const up = await call('POST', '/api/class-mode-proof', { token: L1, body: { courseId: 'SP', date: '2026-03-02', base64: 'A'.repeat(400), mimeType: 'image/jpeg' } });
    ok('proof picture is stored in Drive and linked', up.s === 201 && gasBodies[0].pathParts.join('/') === 'Online Class Proof/SP' && sql.prepare("select Proof_File_ID f from Class_Modes where Course_ID='SP' and Date='2026-03-02'").get().f === 'PF1', JSON.stringify(up.j));
    const sm = await modes(stuTok);
    ok('an enrolled student sees online + hasProof but never the file', sm.s === 200 && sm.j.modes.length === 1 && sm.j.modes[0].hasProof === true && !JSON.stringify(sm.j).includes('PF1'));
    ok('a student cannot open the proof', (await call('GET', '/api/class-mode-proof?courseId=SP&date=2026-03-02', { token: stuTok })).s === 403);
    ok('a student cannot change the mode', (await call('POST', '/api/class-mode', { token: stuTok, body: { courseId: 'SP', date: '2026-03-03', mode: 'online' } })).s === 403);
    ok('another lecturer cannot touch my class', (await call('POST', '/api/class-mode', { token: l2.j.token, body: { courseId: 'SP', date: '2026-03-03', mode: 'online' } })).s === 403 && (await call('GET', '/api/class-mode-proof?courseId=SP&date=2026-03-02', { token: l2.j.token })).s === 403);
    const view = await call('GET', '/api/class-mode-proof?courseId=SP&date=2026-03-02', { token: L1 });
    ok('lecturer opens the proof', view.s === 200 && view.j.base64 === 'QUJD');
    ok('marking onsite removes the online row', (await call('POST', '/api/class-mode', { token: L1, body: { courseId: 'SP', date: '2026-03-02', mode: 'onsite' } })).s === 200 && (await modes(L1)).j.modes.length === 0);
    ok('too small or missing picture is refused', (await call('POST', '/api/class-mode-proof', { token: L1, body: { courseId: 'SP', date: '2026-03-02', base64: 'x' } })).s === 400);
    globalThis.fetch = realFetch;
    delete env.GAS_WEBHOOK_URL;
  }

  // ---- Course plan: syllabus file, learning plan topics, links to days (0, 1 or many; a topic on many days)
  {
    const realFetch = globalThis.fetch;
    env.GAS_WEBHOOK_URL = 'https://gas.test/exec';
    const gasBodies = [];
    globalThis.fetch = async (u, init) => { gasBodies.push(JSON.parse(init.body)); return new Response(JSON.stringify({ success: true, fileId: 'SYL1', base64: 'QUJD' }), { status: 200 }); };
    const stuTok = await signToken(env, 'P1');
    const plan = (token, c = 'SP') => call('GET', `/api/course-plan?courseId=${c}`, { token });
    ok('empty plan at first', (await plan(L1)).j.topics.length === 0 && (await plan(L1)).j.syllabus === null);
    const t1 = await call('POST', '/api/plan-topic', { token: L1, body: { courseId: 'SP', time: 'Week 2 / 3 hours', contents: 'Introduction to Capital Markets', questions: 'What is a financial system?', refs: 'Lopez-Mariano (2017)' } });
    ok('add a topic', t1.s === 201 && !!t1.j.topicId, JSON.stringify(t1.j));
    const qa = await call('POST', '/api/plan-quick-add', { token: L1, body: { courseId: 'SP', lines: [{ time: 'Week 3 & 4', contents: 'Financial Intermediaries' }, { time: 'Week 7', contents: 'Time Value of Money' }, { time: '', contents: '' }] } });
    ok('quick add keeps order and skips empty lines', qa.s === 201 && qa.j.added === 2 && (await plan(L1)).j.topics.map(t => t.time).join('|') === 'Week 2 / 3 hours|Week 3 & 4|Week 7');
    const qf = await call('POST', '/api/plan-quick-add', { token: L1, body: { courseId: 'SP', lines: [{ time: 'Week 9', contents: 'Bonds', questions: 'Why bonds?', outcomes: 'Price a bond', activities: 'Drill', assessments: 'Quiz', refs: 'Text 1' }] } });
    const qft = (await plan(L1)).j.topics.find(t => t.time === 'Week 9');
    ok('quick add from a file keeps every column', qf.s === 201 && qft && qft.questions === 'Why bonds?' && qft.outcomes === 'Price a bond' && qft.activities === 'Drill' && qft.assessments === 'Quiz' && qft.refs === 'Text 1', JSON.stringify(qft));
    await call('POST', '/api/plan-topic-delete', { token: L1, body: { courseId: 'SP', topicId: qft && qft.topicId } });
    const ids = (await plan(L1)).j.topics.map(t => t.topicId);
    ok('a topic needs a time or contents', (await call('POST', '/api/plan-topic', { token: L1, body: { courseId: 'SP', questions: 'x' } })).s === 400);
    ok('edit a topic', (await call('POST', '/api/plan-topic', { token: L1, body: { courseId: 'SP', topicId: ids[0], time: 'Week 2', contents: 'Intro' } })).s === 200 && (await plan(L1)).j.topics[0].time === 'Week 2');
    await call('POST', '/api/plan-topic-move', { token: L1, body: { courseId: 'SP', topicId: ids[2], dir: -1 } });
    ok('move a topic up', (await plan(L1)).j.topics.map(t => t.topicId).join() === [ids[0], ids[2], ids[1]].join());
    // days: one day with two topics, one day with one, the same topic on two days, a quiz day with none
    ok('link two topics to a day', (await call('POST', '/api/plan-day', { token: L1, body: { courseId: 'SP', date: '2026-03-02', topicIds: [ids[0], ids[1]] } })).j.linked === 2);
    ok('the same topic on another day', (await call('POST', '/api/plan-day', { token: L1, body: { courseId: 'SP', date: '2026-03-09', topicIds: [ids[1]] } })).s === 200);
    const linked = (await plan(L1)).j.topics.find(t => t.topicId === ids[1]);
    ok('a topic lists every day it is taught', linked.dates.join() === '2026-03-02,2026-03-09');
    ok('an empty list clears a day', (await call('POST', '/api/plan-day', { token: L1, body: { courseId: 'SP', date: '2026-03-09', topicIds: [] } })).s === 200 && (await plan(L1)).j.topics.find(t => t.topicId === ids[1]).dates.join() === '2026-03-02');
    ok('a topic from another class is refused', (await call('POST', '/api/plan-day', { token: L1, body: { courseId: 'C1', date: '2026-03-02', topicIds: [ids[0]] } })).s === 404);
    ok('a student cannot read or change the plan', (await plan(stuTok)).s === 403 && (await call('POST', '/api/plan-topic', { token: stuTok, body: { courseId: 'SP', contents: 'x' } })).s === 403);
    ok('another lecturer cannot touch my plan', (await plan(l2.j.token)).s === 403 && (await call('POST', '/api/plan-topic-delete', { token: l2.j.token, body: { courseId: 'SP', topicId: ids[0] } })).s === 403);
    // syllabus
    const syl = await call('POST', '/api/course-syllabus', { token: L1, body: { courseId: 'SP', base64: 'A'.repeat(300), fileName: 'FINMAN 7.pdf', mimeType: 'application/pdf' } });
    ok('syllabus goes to Drive under the class', syl.s === 201 && gasBodies[0].pathParts.join('/') === 'Syllabus/SP', JSON.stringify(syl.j));
    ok('the plan shows the syllabus name', (await plan(L1)).j.syllabus.name === 'FINMAN 7.pdf');
    ok('a wrong file type is refused', (await call('POST', '/api/course-syllabus', { token: L1, body: { courseId: 'SP', base64: 'A'.repeat(300), fileName: 'x.exe', mimeType: 'application/x-msdownload' } })).s === 400);
    ok('another lecturer cannot read the syllabus', (await call('GET', '/api/course-syllabus?courseId=SP', { token: l2.j.token })).s === 403);
    const got = await call('GET', '/api/course-syllabus?courseId=SP', { token: L1 });
    ok('lecturer reads the syllabus back', got.s === 200 && got.j.base64 === 'QUJD' && got.j.mimeType === 'application/pdf');
    ok('remove the syllabus', (await call('POST', '/api/course-syllabus-delete', { token: L1, body: { courseId: 'SP' } })).s === 200 && (await plan(L1)).j.syllabus === null);
    ok('deleting a topic removes its day links', (await call('POST', '/api/plan-topic-delete', { token: L1, body: { courseId: 'SP', topicId: ids[1] } })).s === 200 && sql.prepare("select count(*) n from Plan_Day_Links where Topic_ID=?").get(ids[1]).n === 0);
    // same course code: share the syllabus and plan between a lecturer's classes
    sql.exec(`insert into Courses(Course_ID,CourseCode,CourseTitle,Lecturer_ID) values('PX1','PXC','Plan A','L1'),('PX2','PXC','Plan B','L1'),('PX3','PXC','Plan C','L2'),('PX4','PXD','Other code','L1')`);
    await call('POST', '/api/course-syllabus', { token: L1, body: { courseId: 'PX1', base64: 'A'.repeat(300), fileName: 'finman.pdf', mimeType: 'application/pdf' } });
    await call('POST', '/api/plan-quick-add', { token: L1, body: { courseId: 'PX1', lines: [{ time: 'Week 1', contents: 'Syllabus' }, { time: 'Week 2', contents: 'Intro' }] } });
    const same = (await plan(L1, 'PX2')).j.sameCode;
    ok('same course code lists only my classes with that code', same.length === 1 && same[0].courseId === 'PX1' && same[0].hasSyllabus && same[0].topics === 2, JSON.stringify(same));
    const cp = await call('POST', '/api/plan-copy', { token: L1, body: { courseId: 'PX1', toCourseIds: ['PX2'] } });
    ok('copy syllabus and plan to the other class', cp.s === 200 && cp.j.syllabusCopied === 1 && cp.j.planCopied === 1 && (await plan(L1, 'PX2')).j.topics.length === 2 && (await plan(L1, 'PX2')).j.syllabus.name === 'finman.pdf', JSON.stringify(cp.j));
    const cp2 = await call('POST', '/api/plan-copy', { token: L1, body: { courseId: 'PX1', toCourseIds: ['PX2'] } });
    ok('a class that already has topics keeps its plan', cp2.j.planSkipped === 1 && (await plan(L1, 'PX2')).j.topics.length === 2);
    ok('cannot copy to another lecturer or another course code', (await call('POST', '/api/plan-copy', { token: L1, body: { courseId: 'PX1', toCourseIds: ['PX3'] } })).s === 403 && (await call('POST', '/api/plan-copy', { token: L1, body: { courseId: 'PX1', toCourseIds: ['PX4'] } })).s === 403);
    ok('cannot copy from another lecturer\'s class', (await call('POST', '/api/plan-copy', { token: l2.j.token, body: { courseId: 'PX1', toCourseIds: ['PX3'] } })).s === 403);
    await call('GET', '/api/course-syllabus?courseId=PX2', { token: L1 });
    ok('the syllabus is read from Drive as any file type', JSON.parse(JSON.stringify(gasBodies[gasBodies.length - 1])).anyType === true);
    globalThis.fetch = realFetch;
    delete env.GAS_WEBHOOK_URL;
  }

  // ---- UD and Dropped students are always absent and are never called
  {
    sql.exec(`insert into Courses(Course_ID,CourseCode,CourseTitle,Lecturer_ID) values('UA1','UAC','Auto absent','L1')`);
    for (const id of ['UAact', 'UAud', 'UAdrop']) sql.prepare("insert into Users(User_ID,Username,Name,role,account_status) values(?,?,?,?,?)").run(id, id, id, 'student', id === 'UAud' ? 'UD' : id === 'UAdrop' ? 'Dropped' : 'Active');
    for (const id of ['UAact', 'UAud', 'UAdrop']) sql.prepare("insert into Enrollments(Course_ID,Student_ID) values('UA1',?)").run(id);
    const save = await call('POST', '/api/attendance', { token: L1, body: { courseId: 'UA1', date: '2026-04-01', records: [{ studentId: 'UAact', status: 'Present', points: 2 }, { studentId: 'UAud', status: 'Present', points: 3 }, { studentId: 'UAdrop', status: 'Late', points: 1 }] } });
    const day = (await call('GET', '/api/attendance?courseId=UA1&date=2026-04-01', { token: L1 })).j.records;
    const get = (id) => day.find(r => r.Student_ID === id);
    ok('saving a day forces UD and Dropped students to Absent with 0 points', save.s === 201 && get('UAud').Status === 'Absent' && get('UAud').Performance_Points === 0 && get('UAdrop').Status === 'Absent' && get('UAdrop').Performance_Points === 0, JSON.stringify(day));
    ok('an Active student is saved as given', get('UAact').Status === 'Present' && get('UAact').Performance_Points === 2);
    await call('POST', '/api/attendance/single', { token: L1, body: { courseId: 'UA1', studentId: 'UAud', date: '2026-04-02', status: 'Present', points: 5 } });
    const one = sql.prepare("select Status s, Performance_Points p from Attendance where Student_ID='UAud' and Date='2026-04-02'").get();
    ok('the single save also forces Absent', one.s === 'Absent' && one.p === 0);
    ok('participation points are refused for a Dropped student', (await call('POST', '/api/add-participation-points', { token: L1, body: { courseId: 'UA1', studentId: 'UAdrop', date: '2026-04-03', points: 1 } })).s === 400);
    const pool = (await call('GET', '/api/recitation-pool?courseId=UA1', { token: L1 })).j.students.map(x => x.User_ID);
    ok('the student caller pool leaves out UD and Dropped students', pool.length === 1 && pool[0] === 'UAact', JSON.stringify(pool));
  }

}
