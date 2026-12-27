import { parsePlanFile } from '../../js/plan-file.js';
let bad = 0;
const ok = (n, c, d) => { if (!c) { bad++; console.log('FAIL ' + n, d || ''); } };
const a = parsePlanFile('Time,Contents,Questions\nWeek 1,"Syllabus, policies",Why?\n"Weeks 2-3","Line one\nLine two",\n');
ok('header skipped, quoted comma and newline kept', a.length === 2 && a[0].contents === 'Syllabus, policies' && a[0].questions === 'Why?' && a[1].time === 'Weeks 2-3' && a[1].contents === 'Line one\nLine two', JSON.stringify(a));
const b = parsePlanFile('Week 1 | Intro\r\nWeek 2 | Markets\r\n');
ok('pipe text', b.length === 2 && b[1].time === 'Week 2' && b[1].contents === 'Markets', JSON.stringify(b));
const c = parsePlanFile('\uFEFFWeek 1\tIntro\tQ\tILO\tAct\tAss\tRef');
ok('tab file, all seven columns', c.length === 1 && c[0].refs === 'Ref' && c[0].outcomes === 'ILO', JSON.stringify(c));
ok('empty file gives nothing', parsePlanFile('').length === 0 && parsePlanFile(',,\n').length === 0);
ok('a topic named Week-something is not mistaken for a header', parsePlanFile('Week 1,Topic A').length === 1);
{
    // the layout the AI instruction asks for (js/plan-ai-prompt.js)
    const { AI_PLAN_PROMPT } = await import('../../js/plan-ai-prompt.js');
    const header = 'time,contents,questions,outcomes,activities,assessments,references,report_task,report_output';
    const csv = `${header}\n"Week 8 / 3 hours","The Derivatives Market\n- Financial Futures Market","How are futures used as a hedging tool?","- Explain the nature of futures","Interactive Discussion\nOral Recitation","Video presentation analysis","Lopez-Mariano, N. (2017). The Financial System.","Discuss the nature of futures contracts\nFacilitate an interactive discussion","Explained how futures are used to hedge price risk."\n"Week 9 / 3 hours","MIDTERM EXAMINATION",,,,,,,\n`;
    const r = parsePlanFile(csv);
    ok('the AI instruction asks for the same 9 columns the parser reads', AI_PLAN_PROMPT.includes(header) && AI_PLAN_PROMPT.includes('must NOT mention Google Meet') && !AI_PLAN_PROMPT.includes('{link}'));
    ok('the layout of the AI instruction is read: 2 rows, header skipped', r.length === 2 && r[0].time === 'Week 8 / 3 hours');
    ok('multi-line cells and the report columns are kept', r[0].contents.split('\n').length === 2 && r[0].arTask.split('\n').length === 2 && r[0].arOutput.startsWith('Explained') && r[0].refs.includes('Lopez-Mariano, N.'));
    ok('an exam week has only time and contents', r[1].contents === 'MIDTERM EXAMINATION' && !r[1].questions && !r[1].arTask);
}
if (bad) process.exit(1);
console.log('plan file ok');
