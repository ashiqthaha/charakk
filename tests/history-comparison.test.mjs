import test from 'node:test';
import assert from 'node:assert/strict';
import {practiceSnapshot,savePracticeSnapshot,comparisonText,MAX_PRACTICE_RUNS} from '../lib/history-comparison.mjs';
const fields={id:1,symbol:'TEST',date:'2026-12-01',source:'Synthetic source',verifiedStep:3,blind:false,
 scores:[{step:2,guess:'up',actual:'up',confidence:'high',outcome:'correct',priorClose:123.45},
 {step:3,guess:'down',outcome:'unscored'},{step:4,guess:'up',actual:'down',outcome:'incorrect'}],
 note:'Do not retain',account:'Secret',tape:'Private'};
test('snapshots contain only verified aggregate counts; reject invalid or empty runs',()=>{
 const s=practiceSnapshot(fields);
 assert.equal(s.attempts,2);assert.equal(s.scored,1);assert.equal(s.correct,1);
 assert.deepEqual(s.breakdown[0],{guess:'up',correct:1,incorrect:0,unscored:0});
 assert.deepEqual(s.confidence[2],{label:'High',correct:1,incorrect:0,unscored:0});
 assert.doesNotMatch(JSON.stringify(s),/123\.45|step|priorClose|Do not retain|Secret|Private/);
 assert.equal(practiceSnapshot({...fields,scores:[]}),null);
 assert.equal(practiceSnapshot({...fields,symbol:'Private\n'}),null);
 assert.equal(practiceSnapshot({...fields,id:0}),null);
});
test('distinct runs are bounded, update not duplicate, and text includes counts but no raw data',()=>{
 let rows=[];
 for(let id=1;id<=MAX_PRACTICE_RUNS;id++)rows=savePracticeSnapshot(rows,practiceSnapshot({...fields,id}));
 assert.equal(rows.length,12);assert.equal(savePracticeSnapshot(rows,practiceSnapshot({...fields,id:13})),rows);
 rows=savePracticeSnapshot(rows,practiceSnapshot({...fields,blind:true,verifiedStep:2}));
 assert.equal(rows.length,12);assert.equal(rows[0].attempts,1);assert.equal(rows[0].blind,true);
 const text=comparisonText(rows);
 assert.match(text,/Run 1: TEST · 2026-12-01 UTC · Blind/);
 assert.match(text,/1 correct out of 1 scored; 0 unscored/);
 assert.match(text,/Source: Synthetic source/);assert.doesNotMatch(text,/123\.45|Do not retain|Secret|Private/);
 assert.equal(comparisonText([]),null);
});
