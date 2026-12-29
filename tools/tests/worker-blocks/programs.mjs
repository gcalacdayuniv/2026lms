// Worker tests: registration list admin (part of tools/tests/worker.test.mjs; run through it, in order).
import { signToken } from '../../../worker/auth.js';

export default async function run(h) {
  const { L1, s1, call, env, ok, sql } = h;
  {
    // ---- Registration list: Admin renames, hides and deletes codes
    const AD = await signToken(env, 'AD1');
    const imp = await call('POST', '/api/programs-import', { token: L1, body: { codes: ['bsimp1', ' BSIMP2 ', 'bsimp1', '', 'x'.repeat(41), 'BSIMP2'] } });
    ok('import adds new codes (uppercased, repeats and blanks dropped, too long counted)', imp.s === 201 && imp.j.added === 2 && imp.j.existing === 0 && imp.j.invalid === 1, JSON.stringify(imp.j));
    const imp2 = await call('POST', '/api/programs-import', { token: L1, body: { codes: ['BSIMP1', 'BSIMP3'] } });
    ok('import skips codes already there and tells how many', imp2.s === 201 && imp2.j.added === 1 && imp2.j.existing === 1);
    ok('import refuses an empty list, too many codes and students', (await call('POST', '/api/programs-import', { token: L1, body: { codes: [' ', ''] } })).s === 400
      && (await call('POST', '/api/programs-import', { token: L1, body: { codes: Array.from({ length: 301 }, (_, i) => 'C' + i) } })).s === 400
      && (await call('POST', '/api/programs-import', { token: s1.j.token, body: { codes: ['ZZ'] } })).s === 403);
    // the long name: stored with the code, shown by the public list, filled in later by an import, edited by the admin
    ok('a code can carry a full name', (await call('POST', '/api/programs', { token: L1, body: { programCode: 'bsnm', programName: ' Bachelor of Science in Nursing ' } })).s === 201
      && (await call('GET', '/api/programs')).j.programs.find(p => p.ProgramCode === 'BSNM').ProgramName === 'Bachelor of Science in Nursing');
    const imp3 = await call('POST', '/api/programs-import', { token: L1, body: { codes: [{ code: 'BSIMP1', name: 'Imp One' }, { code: 'bsnm', name: 'Other name' }, { code: 'BSIMP4', name: 'Imp Four' }] } });
    const pubs = (await call('GET', '/api/programs')).j.programs;
    ok('import fills a missing full name, never replaces one, and adds new coded names', imp3.s === 201 && imp3.j.added === 1 && imp3.j.namesFilled === 1
      && pubs.find(p => p.ProgramCode === 'BSIMP1').ProgramName === 'Imp One' && pubs.find(p => p.ProgramCode === 'BSNM').ProgramName === 'Bachelor of Science in Nursing' && pubs.find(p => p.ProgramCode === 'BSIMP4').ProgramName === 'Imp Four');
    const nm = (await call('GET', '/api/programs-admin', { token: AD })).j.programs.find(p => p.code === 'BSNM');
    ok('the admin edits the full name alone and the code stays', nm.name === 'Bachelor of Science in Nursing'
      && (await call('POST', '/api/program-update', { token: AD, body: { programId: nm.programId, programName: 'BS Nursing' } })).j.code === 'BSNM'
      && (await call('GET', '/api/programs')).j.programs.find(p => p.ProgramCode === 'BSNM').ProgramName === 'BS Nursing');
    for (const p of (await call('GET', '/api/programs-admin', { token: AD })).j.programs.filter(p => (p.code.startsWith('BSIMP') || p.code === 'BSNM'))) await call('POST', '/api/program-delete', { token: AD, body: { programId: p.programId } });
    ok('a lecturer can add a code', (await call('POST', '/api/programs', { token: L1, body: { programCode: 'bsxa' } })).s === 201
      && (await call('POST', '/api/programs', { token: L1, body: { programCode: 'BSXB' } })).s === 201);
    ok('only an Admin can open the admin list or change a code', (await call('GET', '/api/programs-admin', { token: L1 })).s === 403
      && (await call('GET', '/api/programs-admin', { token: s1.j.token })).s === 403
      && (await call('POST', '/api/program-delete', { token: L1, body: { programId: 'x' } })).s === 403);
    const all = (await call('GET', '/api/programs-admin', { token: AD })).j.programs;
    const a = all.find(p => p.code === 'BSXA'), b = all.find(p => p.code === 'BSXB');
    ok('the admin list shows every code with usage counts', a && b && a.students === 0 && a.hidden === false);
    sql.exec("update Users set course='BSXA', Program_Course='BSXA' where User_ID='S2'; update Courses set Target_Course='BSXA' where Course_ID='C1'");
    ok('usage is counted', (await call('GET', '/api/programs-admin', { token: AD })).j.programs.find(p => p.code === 'BSXA').students === 1
      && (await call('GET', '/api/programs-admin', { token: AD })).j.programs.find(p => p.code === 'BSXA').classes === 1);
    ok('hiding leaves the code out of the public list, showing brings it back', (await call('POST', '/api/program-update', { token: AD, body: { programId: a.programId, hidden: true } })).s === 200
      && (await call('GET', '/api/programs')).j.programs.every(p => p.ProgramCode !== 'BSXA')
      && (await call('GET', '/api/programs-admin', { token: AD })).j.programs.find(p => p.code === 'BSXA').hidden === true
      && (await call('POST', '/api/program-update', { token: AD, body: { programId: a.programId, hidden: false } })).s === 200
      && (await call('GET', '/api/programs')).j.programs.some(p => p.ProgramCode === 'BSXA'));
    ok('a duplicate or empty code is refused', (await call('POST', '/api/program-update', { token: AD, body: { programId: a.programId, programCode: 'bsxb' } })).s === 400
      && (await call('POST', '/api/program-update', { token: AD, body: { programId: a.programId, programCode: '  ' } })).s === 400);
    const ren = await call('POST', '/api/program-update', { token: AD, body: { programId: a.programId, programCode: 'bsxc' } });
    ok('renaming follows into students and classes', ren.s === 200 && ren.j.code === 'BSXC'
      && sql.prepare("select course c, Program_Course p from Users where User_ID='S2'").get().p === 'BSXC'
      && sql.prepare("select course c from Users where User_ID='S2'").get().c === 'BSXC'
      && sql.prepare("select Target_Course t from Courses where Course_ID='C1'").get().t === 'BSXC');
    ok('deleting removes the code from the list but not from people', (await call('POST', '/api/program-delete', { token: AD, body: { programId: b.programId } })).s === 200
      && (await call('GET', '/api/programs')).j.programs.every(p => p.ProgramCode !== 'BSXB')
      && (await call('POST', '/api/program-delete', { token: AD, body: { programId: b.programId } })).s === 404);
    sql.exec("update Courses set Target_Course='' where Course_ID='C1'; update Users set course=NULL, Program_Course=NULL where User_ID='S2'");
  }
}
