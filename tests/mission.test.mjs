import test from 'node:test';
import assert from 'node:assert/strict';
import {missionView,todayKey,validateDecision} from '../lib/mission.ts';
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
 for(let date=10;date<16;date++){
  const day=`2026-12-${date}`;
  const prompt=missionView(day);
  scenarios.add(prompt.id);
  for(const option of prompt.choices){
   const reason=`My private plan for ${option.label}`;
   const {reveal}=missionView(day,{choice:option.id,reason});
   assert.equal(reveal.after[0],prompt.before.at(-1));
   assert.ok(reveal.after.length>1 && reveal.after.every(Number.isFinite));
   assert.equal(reveal.choice,option.label);
   assert.equal(reveal.reason,reason);
   for(const field of ['seriesLabel','result','benchmark','lesson'])assert.ok(reveal[field]);
  }
 }
 assert.equal(scenarios.size,6);
});
