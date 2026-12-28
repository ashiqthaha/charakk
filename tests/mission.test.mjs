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
test('past decisions show with a streak, but never spoil a repeat of today\'s case',()=>{
 const today='2026-12-14',row=day=>({day,choice:missionView(day).choices[0].id,reason:'My reason at the time.'});
 assert.equal(missionView('2026-12-08').id,missionView(today).id);
 const open=missionRecord(today,[row('2026-12-13'),row('2026-12-12'),row('2026-12-08')]);
 assert.equal(open.streak,2);
 assert.deepEqual(open.history.map(h=>h.day),['2026-12-13','2026-12-12']);
 assert.equal(open.history[0].choice,missionView('2026-12-13').choices[0].label);
 const locked=missionRecord(today,[row(today),row('2026-12-13'),row('2026-12-12'),row('2026-12-08')]);
 assert.equal(locked.streak,3);
 assert.deepEqual(locked.history.map(h=>h.day),['2026-12-13','2026-12-12','2026-12-08']);
 assert.equal(missionRecord(today,[row('2026-12-11')]).streak,0);
 assert.deepEqual(missionRecord(today,[]),{streak:0,history:[]});
});
