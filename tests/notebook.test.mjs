import test from 'node:test';
import assert from 'node:assert/strict';
import {notebookAction,blankAcademy,answer,writeJournal,academyView} from '../lib/academy.ts';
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
