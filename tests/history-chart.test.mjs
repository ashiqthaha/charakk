import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,symlinkSync,renameSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {historyChart,blindPractice} from '../vm/history-chart.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const M=60_000,D=86_400_000,start=Date.UTC(2026,11,17,15),close=start+30*M,now=close+D;
function setup(t,override={}){
 const dir=mkdtempSync(join(tmpdir(),'charakk-chart-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const sessions=[];
 for(const [symbol,n] of [['TEST',10],['DEMO',100]]){
  const row={issuerId:'fictional.'+symbol,symbol,exchange:'XTEST',currency:'USD',openMs:start,closeMs:close,availableMs:now};
  const bytes=Buffer.from(JSON.stringify({version:1,sourceId:'test.synthetic',...row,bars:Array.from({length:10},(_,i)=>({startMs:start+i*M,open:n+i,high:n+i+1,low:n+i-1,close:n+i+.5,volume:2})),verifiedEmptyMinutes:Array.from({length:10},(_,i)=>start+(i+10)*M)}));
  const sha256=hash(bytes);writeFileSync(join(dir,sha256+'.json'),bytes);sessions.push({...row,sha256});
 }
 const manifest={version:1,sourceId:'test.synthetic',sourceLabel:'Synthetic fixture only',attribution:'Fixture only; never a market source',minDelayMs:D,sessions,...override};
 const bytes=Buffer.from(JSON.stringify(manifest));writeFileSync(join(dir,'manifest.json'),bytes);
 const cfg={CHARAKK_HISTORICAL_CHART:'on',CHARAKK_HISTORICAL_DISPLAY_APPROVED:'yes',CHARAKK_HISTORICAL_MANIFEST_SHA256:hash(bytes),CHARAKK_HISTORICAL_SOURCE:'test.synthetic',CHARAKK_HISTORICAL_DIR:dir};
 return {dir,cfg,sessions,manifest};
}
test('off by default; explicitly approved and pinned manifest only',t=>{
 const {cfg}=setup(t);assert.equal(historyChart({}),null);
 for(const change of [{CHARAKK_HISTORICAL_DISPLAY_APPROVED:'no'},{CHARAKK_HISTORICAL_MANIFEST_SHA256:'0'.repeat(64)},{CHARAKK_HISTORICAL_SOURCE:'other'}])
  assert.throws(()=>historyChart({...cfg,...change},()=>now));
});
test('public catalog exposes no future prices; exact read-only replay preserves gaps',t=>{
 const {cfg,sessions}=setup(t);const c=historyChart(cfg,()=>now);
 assert.deepEqual(c.symbols().symbols,[{symbol:'DEMO',count:1},{symbol:'TEST',count:1}]);
 assert.equal(c.symbols().coverageStartMs,Math.min(...sessions.map(s=>s.openMs)));
 assert.equal(c.symbols().coverageEndMs,Math.max(...sessions.map(s=>s.closeMs)));
 assert.equal(JSON.stringify(c.sessions('TEST')).includes('"open":'),false);
 const sha=sessions[0].sha256;
 assert.deepEqual(c.view(sha,0).windows,[]);
 assert.equal(c.view(sha,1).windows[0].candle.close,19.5);
 assert.equal(c.view(sha,1).windows.length,1);
 assert.deepEqual(c.view(sha,3).windows.map(w=>w.coverage),['traded','no-trades','unknown']);
 for(const n of [-1,4,1.5,'1'])assert.throws(()=>c.view(sha,n));
 assert.throws(()=>c.view('../manifest',1));
});
test('tamper, source substitution, symlink, future session, shorter delay fail closed',t=>{
 const {cfg,dir,sessions}=setup(t);const c=historyChart(cfg,()=>now);
 const file=join(dir,sessions[0].sha256+'.json'),other=join(dir,sessions[1].sha256+'.json');
 writeFileSync(file,'{}');assert.throws(()=>c.view(sessions[0].sha256,1));
 rmSync(file);symlinkSync(other,file);assert.throws(()=>c.view(sessions[0].sha256,1));
 assert.throws(()=>historyChart(cfg,()=>now-1));
 const short=setup(t,{minDelayMs:M});assert.throws(()=>historyChart(short.cfg,()=>now));
});
test('refuses duplicate identities and misleading symbol reuse',t=>{
 const {manifest}=setup(t);
 const dup=setup(t,{sessions:[manifest.sessions[0],manifest.sessions[0]]});
 assert.throws(()=>historyChart(dup.cfg,()=>now));
 const conflict=setup(t,{sessions:[manifest.sessions[0],{...manifest.sessions[1],symbol:'TEST'}]});
 assert.throws(()=>historyChart(conflict.cfg,()=>now));
});
test('repeat practice checks the approved manifest even if the original tape still exists',t=>{
 const {cfg,dir,sessions,manifest}=setup(t);
 const chart=historyChart(cfg,()=>now);
 chart.verifyManifest();
 writeFileSync(join(dir,'manifest.json'),JSON.stringify({...manifest,sourceLabel:'Replacement'}));
 assert.throws(()=>chart.verifyManifest());
 assert.deepEqual(chart.view(sessions[0].sha256,0).windows,[]);
});
test('blind replay requires a scoped draw, sequential prefix and explicit reveal before keeping',t=>{
 const {cfg,sessions}=setup(t),pin=cfg.CHARAKK_HISTORICAL_MANIFEST_SHA256;
 let time=now;
 const drills=blindPractice(historyChart(cfg,()=>now),pin,()=>time);
 const {act,canKeep}=drills;
 assert.throws(()=>act(null,{action:'draw'}));
 const {token}=act('first',{action:'draw'});
 const view=steps=>act('first',{action:'view',token,steps});
 assert.throws(()=>act('other',{action:'view',token,steps:0}));
 assert.throws(()=>act('first',{action:'reveal',token}));
 assert.throws(()=>view(1));
 assert.deepEqual(view(0).windows,[]);
 for(const row of sessions)assert.equal(canKeep('first',token,row.sha256,pin),false);
 assert.throws(()=>view(2));
 assert.equal(view(1).windows[0].startMs,0);
 assert.deepEqual(view(0).windows,[]);
 const {identity}=act('first',{action:'reveal',token});
 assert.equal(canKeep('first',token,identity.sha256,pin),true);
 assert.equal(canKeep('first',token,identity.sha256,'other'),false);
 assert.equal(canKeep('first',token,sessions.find(s=>s.sha256!==identity.sha256).sha256,pin),false);
 time+=20*M;
 assert.throws(()=>view(0));
 assert.throws(()=>canKeep('first',token,identity.sha256,pin));
});
test('blind draw capacity refuses overflow without evicting another login and recovers at expiry',t=>{
 const {cfg}=setup(t);
 let time=now;
 const {act}=blindPractice(historyChart(cfg,()=>now),cfg.CHARAKK_HISTORICAL_MANIFEST_SHA256,()=>time);
 const draw=scope=>act(scope,{action:'draw'});
 const {token}=draw('first');
 for(let i=1;i<512;i++)draw(String(i));
 assert.throws(()=>draw('extra'));
 assert.deepEqual(act('first',{action:'view',token,steps:0}).windows,[]);
 time+=20*M;
 assert.ok(draw('extra').token);
});
test('resume restores the last served cursor without extending the deadline or reading on landing',t=>{
 const {cfg}=setup(t);
 let time=now,reads=0;
 const chart=historyChart(cfg,()=>now);
 const {act,offer}=blindPractice({...chart,view(...args){reads++;return chart.view(...args);}},
  cfg.CHARAKK_HISTORICAL_MANIFEST_SHA256,()=>time);
 const {token}=act('login',{action:'draw'});
 const view=steps=>act('login',{action:'view',token,steps});
 assert.equal(offer('login'),null);
 const zero=view(0);
 assert.deepEqual(act('login',{action:'resume',ticket:offer('login')}).prefix,zero);
 view(1);view(2);
 const old=offer('login'),prefix=view(1),ticket=offer('login');
 const count=reads;
 assert.equal(offer('login'),ticket);
 assert.equal(offer('other'),null);
 for(const request of [{ticket:old},{ticket,steps:2},{ticket,token},{}])
  assert.throws(()=>act('login',{action:'resume',...request}));
 assert.throws(()=>act('other',{action:'resume',ticket}));
 assert.equal(reads,count);
 time+=20*M-1;
 const result=act('login',{action:'resume',ticket});
 assert.deepEqual(result.prefix,prefix);
 assert.equal(result.high,2);
 assert.equal(result.token,token);
 assert.equal(reads,count+1);
 time++;
 assert.equal(offer('login'),null);
 assert.throws(()=>act('login',{action:'resume',ticket}));
 assert.equal(reads,count+1);
});
test('reveal, restart of known session, revoked login and changed archive invalidate recovery',t=>{
 const {cfg,dir}=setup(t);
 const {act,offer,revoke}=blindPractice(historyChart(cfg,()=>now),cfg.CHARAKK_HISTORICAL_MANIFEST_SHA256,()=>now);
 function start(action='draw',prior){
  const {token}=act('owner',{action,token:prior});
  act('owner',{action:'view',token,steps:0});
  return token;
 }
 const token=start(),resume={action:'resume',ticket:offer('owner')};
 act('owner',{action:'reveal',token});
 assert.throws(()=>act('owner',resume));
 start('reset',token);
 assert.equal(offer('owner'),null);
 start();
 const stale=offer('owner');
 revoke('owner');
 start();
 assert.throws(()=>act('owner',{action:'resume',ticket:stale}));
 const ticket=offer('owner');
 assert.ok(ticket);
 writeFileSync(join(dir,'manifest.json'),'{}');
 assert.throws(()=>act('owner',{action:'resume',ticket}));
 assert.equal(offer('owner'),null);
});

function queued(t){
 const {cfg,dir}=setup(t);
 let time=now;
 const drills=blindPractice(historyChart(cfg,()=>now),cfg.CHARAKK_HISTORICAL_MANIFEST_SHA256,()=>time);
 t.after(()=>drills.close());
 const send=(scope,input)=>drills.request(scope,input,()=>{});
 return {drills,send,dir,expire:()=>{time+=20*M;}};
}

test('worker orders progress and rechecks resume, owner, expiry and logout at completion',async t=>{
 const {drills,send,expire}=queued(t);
 const draw=()=>send('a',{action:'draw'});
 const {token}=await draw();
 const view=steps=>send('a',{action:'view',steps,token});
 const [zero,first]=await Promise.all([view(0),view(1)]);
 assert.deepEqual(zero.windows,[]);
 assert.equal(first.windows.length,1);
 const ticket=drills.offer('a');
 const back=view(0);
 await assert.rejects(send('a',{action:'resume',ticket}));
 assert.deepEqual(await back,zero);
 const replacement=draw();
 await assert.rejects(view(1));
 const next=await replacement;
 const denied=drills.request('a',{action:'view',steps:0,token:next.token},()=>{throw Error('session ended');});
 await assert.rejects(denied,/session ended/);
 assert.equal(drills.offer('a'),null);
 const pending=send('a',{action:'view',steps:0,token:next.token});
 expire();
 await assert.rejects(pending);
 const logout=draw();
 drills.revoke('a');
 await assert.rejects(logout);
 assert.equal(drills.offer('a'),null);
});

test('bounded verification rejects excess without evicting or mixing valid callers',async t=>{
 const {send}=queued(t);
 const draw=scope=>send(scope,{action:'draw'});
 const pending=Array.from({length:16},(_,i)=>draw(String(Math.floor(i/4))));
 await Promise.all([assert.rejects(draw('extra')),assert.rejects(draw('0'))]);
 const draws=await Promise.all(pending);
 assert.equal(new Set(draws.map(x=>x.token)).size,16);
 const busy=Array.from({length:4},()=>draw('busy'));
 await assert.rejects(draw('busy'));
 await Promise.all(busy);
 assert.deepEqual((await send('0',{action:'view',token:draws[3].token,steps:0})).windows,[]);
});

test('in-flight atomic replacement, later same-length drift and symlinks retire all drills',async t=>{
 const {send,dir,drills}=queued(t);
 const file=join(dir,'manifest.json'),other=join(dir,'other');
 const original=readFileSync(file);
 const {token}=await send('a',{action:'draw'});
 await send('a',{action:'view',token,steps:0});
 const ticket=drills.offer('a');
 // No yield before rename: the worker may finish, but the server cannot
 // consume its result until after the path has changed. Bytes are identical.
 writeFileSync(other,original);
 const pending=[send('a',{action:'resume',ticket}),send('b',{action:'draw'})];
 renameSync(other,file);
 await Promise.all(pending.map(p=>assert.rejects(p)));
 assert.equal(drills.offer('a'),null);
 const next=await send('b',{action:'draw'});
 writeFileSync(file,original.toString().replace('Synthetic','Different'));
 await assert.rejects(send('a',{action:'draw'}));
 writeFileSync(file,original);
 await assert.rejects(send('b',{action:'view',token:next.token,steps:0}));
 const restored=await send('a',{action:'draw'});
 const inflight=send('a',{action:'view',token:restored.token,steps:0});
 renameSync(file,other);symlinkSync(other,file);
 await assert.rejects(inflight);
 await assert.rejects(send('a',{action:'draw'}));
 renameSync(other,file);
 await assert.rejects(send('a',{action:'view',token:restored.token,steps:0}));
});

test('private pause keeps verified references only, rotates handles and never renews a drill',t=>{
 const {cfg}=setup(t);
 let time=now,reads=0;
 const chart=historyChart(cfg,()=>now);
 const {act,offer}=blindPractice({...chart,view(...args){reads++;return chart.view(...args);}},
  cfg.CHARAKK_HISTORICAL_MANIFEST_SHA256,()=>time);
 const {token}=act('a',{action:'draw'});
 for(let steps=0;steps<=2;steps++)act('a',{action:'view',token,steps});
 const draft={objective:'trend',volume:false,levels:[{step:1,field:'close'}],mark:null,reflection:'fixture'};
 const pause={action:'pause',token,steps:2,draft},old=offer('a');
 for(const bad of [{objective:'invalid'},{reflection:'x'.repeat(1001)},{mark:{step:2,index:0}},
   {levels:[{step:2,field:'close'}]},{levels:[{step:3,field:'high'}]}])
  assert.throws(()=>act('a',{...pause,draft:{...draft,...bad}}));
 assert.throws(()=>act('a',{...pause,steps:1}));
 assert.throws(()=>act('b',pause));
 time+=20*M-1;
 assert.deepEqual(act('a',pause),{paused:true});
 const ticket=offer('a');
 assert.notEqual(ticket,old);
 assert.throws(()=>act('a',pause));
 assert.throws(()=>act('a',{action:'resume',ticket:old}));
 assert.throws(()=>act('b',{action:'resume',ticket}));
 assert.equal(reads,3);
 const restored=act('a',{action:'resume',ticket});
 assert.deepEqual(restored.draft,{...draft,steps:2});
 assert.notEqual(restored.token,token);
 act('a',{action:'view',token:restored.token,steps:0});
 const rewind=offer('a');
 assert.deepEqual(act('a',{action:'resume',ticket:rewind}).draft,{objective:'trend'});
 time++;
 assert.equal(offer('a'),null);
 assert.throws(()=>act('a',{action:'resume',ticket:rewind}));
});
