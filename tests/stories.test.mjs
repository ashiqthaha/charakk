import {test} from 'node:test';
import assert from 'node:assert/strict';
import {blankAcademy,guess} from '../lib/academy.ts';
import {dayKinds,stories,storyFor,storyOfDay} from '../lib/stories.ts';

test('every story is a fair question with one answer and a lesson',()=>{
 assert.equal(new Set(stories.map(s=>s.id)).size,stories.length);
 for(const s of stories){
  assert.ok(s.question.endsWith('?'),s.id);
  assert.equal(new Set(s.options).size,3,s.id);
  assert.ok(Number.isInteger(s.answer)&&s.options[s.answer],s.id);
  assert.ok(s.reveal&&s.point,s.id);
  // Short enough to read in one breath each.
  assert.ok(s.question.length<150&&s.reveal.length<190&&s.point.length<90,s.id);
  // The server accepts each one.
  assert.deepEqual(guess(blankAcademy(),s.id,s.answer).stories,{[s.id]:s.answer});
 }
 // The right answer is not always in the same place.
 for(const place of [0,1,2])assert.ok(stories.filter(s=>s.answer===place).length>=3,'place '+place);
});
test('true stories say where they come from; only plain sums need no source',()=>{
 for(const s of stories){
  if(s.source){assert.ok(s.source[0]);assert.equal(new URL(s.source[1]).protocol,'https:',s.id);}
  else assert.ok(['half','tencount'].includes(s.id),s.id);
 }
});
test('every kind of training day has its own true story',()=>{
 assert.equal(new Set(dayKinds).size,dayKinds.length);
 for(const kind of dayKinds)assert.equal(stories.filter(s=>s.kind===kind).length,1,kind);
 assert.ok(stories.every(s=>!s.kind||dayKinds.includes(s.kind)));
 assert.equal(storyFor('gap').id,'franc');
});
test('everyone gets the same story on the same day, and a month without repeats',()=>{
 const noon=Date.UTC(2026,11,28,12),day=86400000;
 assert.equal(storyOfDay(noon),storyOfDay(noon+11*3600000));
 assert.equal(new Set(Array.from({length:stories.length},(_,i)=>storyOfDay(noon+i*day).id)).size,stories.length);
 assert.ok(stories.length>=28);
});
