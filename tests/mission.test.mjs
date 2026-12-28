import test from 'node:test';
import assert from 'node:assert/strict';
import {missionRecord,missionView,todayKey,validateDecision} from '../lib/mission.ts';
test('the daily case rotates on UTC and withholds results until a decision is locked',()=>{
 const a=todayKey(new Date('2026-12-14T23:59:59Z')),b=todayKey(new Date('2026-12-15T00:00:00Z'));
 const first=missionView(a),next=missionView(b);
 assert.equal(a,'2026-12-14');assert.notEqual(first.id,next.id);assert.equal(first.reveal,null);
 assert.ok(first.before.length>1);assert.deepEqual(Object.keys(first.choices[0]),['id','label']);assert.equal('after' in first,false);
 const d=validateDecision(a,{day:a,choice:first.choices[0].id,reason:'   I can explain the trade-off.   '});
 const revealed=missionView(a,d);
 assert.equal(revealed.reveal.reason,'I can explain the trade-off.');
 assert.ok(revealed.reveal.benchmark);assert.ok(revealed.reveal.after.length>1);
 assert.throws(()=>validateDecision(b,{day:a,choice:first.choices[0].id,reason:'I can explain the trade-off.'}),/Refresh/);
 assert.throws(()=>validateDecision(a,{day:a,choice:'fake',reason:'A real explanation.'}),/listed/);
});
test('each replay starts at the decision point and reviews the original choice against the scenario',()=>{
 const scenarios=new Set();
 for(let date=10;date<24;date++){
  const day=`2026-12-${date}`;
  const prompt=missionView(day);
  scenarios.add(prompt.id);
  for(const option of prompt.choices){
   const reason=`My private plan for ${option.label}`;
   const {reveal}=missionView(day,validateDecision(day,{day,choice:option.id,reason}));
   assert.equal(reveal.after[0],prompt.before.at(-1));
   assert.ok(reveal.after.length>1 && reveal.after.every(Number.isFinite));
   assert.equal(reveal.choice,option.label);
   assert.equal(reveal.reason,reason);
   for(const field of ['seriesLabel','result','benchmark','lesson'])assert.ok(reveal[field]);
  }
 }
 assert.equal(scenarios.size,14);
});
test('past decisions show with a streak, but never spoil a repeat of today\'s case',()=>{
 const today='2026-12-14',back=n=>new Date(Date.parse(today)-n*864e5).toISOString().slice(0,10);
 const row=day=>({day,...validateDecision(day,{day,choice:missionView(day).choices[0].id,reason:'My reason at the time.'})});
 const repeat=back(14);assert.equal(missionView(repeat).id,missionView(today).id);
 const open=missionRecord(today,[row(back(1)),row(back(2)),row(repeat)]);
 assert.equal(open.streak,2);
 assert.deepEqual(open.history.map(h=>h.day),[back(1),back(2)]);
 assert.equal(open.history[0].choice,missionView(back(1)).choices[0].label);
 const locked=missionRecord(today,[row(today),row(back(1)),row(back(2)),row(repeat)]);
 assert.equal(locked.streak,3);
 assert.deepEqual(locked.history.map(h=>h.day),[back(1),back(2),repeat]);
 assert.equal(missionRecord(today,[row(back(3))]).streak,0);
 assert.deepEqual(missionRecord(today,[]),{streak:0,history:[]});
});
test('fourteen cases rotate, choices are stored with their case, and older rows keep their meaning',()=>{
 const ids=new Set(Array.from({length:14},(_,i)=>missionView(new Date(Date.parse('2027-01-01')+i*864e5).toISOString().slice(0,10)).id));
 assert.equal(ids.size,14);
 const day='2027-01-05',view=missionView(day),d=validateDecision(day,{day,choice:view.choices[1].id,reason:'Stored with its case.'});
 assert.equal(d.choice,view.id+':'+view.choices[1].id);
 const reveal=missionView(day,d).reveal;
 assert.equal(reveal.choice,view.choices[1].label);
 assert.deepEqual(reveal.others.map(o=>o.label),[view.choices[0].label,view.choices[2].label]);
 assert.ok(reveal.others.every(o=>o.result));
 // Saved before cases were named in the row: 2026-12-27 showed the $50 contribution case.
 const legacy=missionRecord('2027-01-05',[{day:'2026-12-27',choice:'adjust',reason:'Older row.'}]).history[0];
 assert.deepEqual([legacy.title,legacy.choice],['Up $40. Did you actually make money?','Subtract contributions first']);
 assert.equal(missionView('2026-12-27',{choice:'adjust',reason:'Older row.'}).reveal.choice,'Subtract contributions first');
});
