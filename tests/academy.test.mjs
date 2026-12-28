import test from 'node:test';
import assert from 'node:assert/strict';
import {blankAcademy,academyView,answer,guess,writeJournal} from '../lib/academy.ts';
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
test('the first guess about a true story stands',()=>{
 const state=blankAcademy();
 assert.deepEqual(academyView(state).stories,{});
 const once=guess(state,'oil',1);
 assert.deepEqual(academyView(once).stories,{oil:1});
 assert.equal(guess(once,'oil',2),once);
 assert.deepEqual(guess(once,'cat',0).stories,{oil:1,cat:0});
 // Guessing is for fun. It never counts as a mastered skill.
 assert.equal(academyView(once).mastered,0);
 for(const [id,choice] of [['oil',-1],['oil',4],['oil',1.5],['oil','1'],['Oil',1],['__proto__',1],['x'.repeat(30),1],[7,1],['',1]])
  assert.throws(()=>guess(state,id,choice),/listed/);
 let full=state;
 for(let i=0;i<100;i++)full=guess(full,'s'+[...String(i)].map(c=>'abcdefghij'[c]).join(''),0);
 assert.throws(()=>guess(full,'one-more',0),/No room/);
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
