import test from 'node:test';
import assert from 'node:assert/strict';
import {blankAcademy,academyView,answer,writeJournal} from '../lib/academy.ts';
test('curriculum does not reveal answers and tracks first attempts separately from mastery',()=>{
 const state=blankAcademy();
 const view=academyView(state);
 assert.equal(view.missions.length,6);
 for(const m of view.missions){assert.equal('correct' in m,false);assert.equal('why' in m,false);assert.equal('hints' in m,false);}
 const wrong=answer(state,'position-size',0);
 assert.equal(academyView(wrong).mastered,0);
 assert.match(academyView(wrong).progress['position-size'].why,/\$1/);
 assert.match(academyView(answer(wrong,'position-size',1)).progress['position-size'].why,/\$20/);
 assert.equal(answer(wrong,'position-size',0),wrong);
 const fixed=answer(wrong,'position-size',3);
 assert.equal(academyView(fixed).mastered,1);
 assert.equal(academyView(fixed).firstPass,0);
 assert.equal(answer(fixed,'position-size',2),fixed);
 const first=answer(fixed,'cash-flow',1);
 assert.equal(academyView(first).firstPass,1);
 assert.throws(()=>answer(first,'missing',0),/listed/);
 assert.throws(()=>answer(first,'cash-flow',-1),/listed/);
});
test('journal entries are bounded, tagged to the session and safe to retry',()=>{
 const a=blankAcademy();
 const input={id:crypto.randomUUID(),kind:'review',title:' My review ',note:' I did not take the trade. '};
 const next=writeJournal(a,input,4);
 assert.equal(next.journal[0].day,4);
 assert.equal(next.journal[0].title,'My review');
 assert.equal(writeJournal(next,input,5),next);
 assert.throws(()=>writeJournal(next,{...input,id:crypto.randomUUID(),note:'x'.repeat(601)},5),/600/);
});
