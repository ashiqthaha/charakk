import test from 'node:test';
import assert from 'node:assert/strict';
import {notebookAction,blankAcademy,answer,writeJournal,academyView,changeKeptSession} from '../lib/academy.ts';
import {objectives} from '../lib/history-objectives.mjs';
const item={action:'notebook-save',id:crypto.randomUUID(),date:'2025-02-28',objective:'trend',impression:'Ranging',reflection:'I saw overlapping candles.'};
test('notebook entries are private, bounded and independent of journal and scoring',()=>{
 const other=blankAcademy(),base=blankAcademy();
 const saved=notebookAction(base,{...item,symbol:'PRIVATE',price:55,owner:'other'});
 assert.deepEqual(academyView(saved),academyView(base));
 assert.equal(saved.observations.length,1);
 assert.deepEqual(Object.keys(saved.observations[0]).sort(),['date','id','impression','objective','reflection']);
 assert.equal(notebookAction(saved,item),saved);
 assert.throws(()=>notebookAction(saved,{...item,reflection:'different'}));
 const progress=answer(saved,'position-size',3);
 const updated=writeJournal(progress,{id:crypto.randomUUID(),kind:'review',note:'A separate journal note',title:'Review'},1);
 assert.deepEqual(updated.observations,saved.observations);
 const remove={action:'notebook-remove',id:item.id};
 assert.equal(notebookAction(other,remove),other);
 const cleared=notebookAction(updated,remove);
 assert.equal(notebookAction(cleared,remove),cleared);
 assert.deepEqual(cleared.observations,[]);
 assert.deepEqual(academyView(cleared),academyView(updated));
 assert.throws(()=>notebookAction({...base,observations:Array(100).fill(saved.observations[0])},{...item,id:crypto.randomUUID()}));
});
test('valid objective choices only and no blank or oversized notes',()=>{
 for(const [objective,{choices}] of Object.entries(objectives))
  for(const impression of choices)assert.ok(notebookAction(blankAcademy(),{...item,objective,impression}).observations.length);
 for(const change of [{id:''},{date:'2025-02-29'},{objective:'other'},{impression:'Wider'},{reflection:' '},{reflection:'x'.repeat(1001)}])
  assert.throws(()=>notebookAction(blankAcademy(),{...item,...change}));
});
test('repeat references are private, bounded and independent of old observations and lessons',()=>{
 const prior=notebookAction(answer(blankAcademy(),'position-size',3),item);
 const ref={sourceId:'test.synthetic',sha256:'a'.repeat(64),manifest:'b'.repeat(64),
  symbol:'DEMO',exchange:'XTEST',openMs:0,closeMs:600000};
 const keep=state=>changeKeptSession(state,ref.sha256,ref.manifest,ref);
 const kept=keep(prior);
 assert.equal(kept.notebookRevision,prior.notebookRevision+1);
 assert.equal(keep(kept),kept);
 assert.deepEqual(academyView(kept),academyView(prior));
 const updated=answer(writeJournal(kept,{id:crypto.randomUUID(),kind:'review',note:'A journal reflection',title:'Lesson'}),'cash-flow',1);
 assert.deepEqual(updated.keptSessions,[ref]);
 assert.equal(changeKeptSession(updated,ref.sha256,'c'.repeat(64)),updated);
 const removed=changeKeptSession(updated,ref.sha256,ref.manifest);
 assert.equal(removed.notebookRevision,kept.notebookRevision+1);
 assert.deepEqual(removed.keptSessions,[]);
 assert.deepEqual(removed.observations,prior.observations);
 assert.deepEqual(academyView(removed),academyView(updated));
 assert.throws(()=>keep({...prior,keptSessions:Array(50).fill({...ref,sha256:'d'.repeat(64)})}));
});
