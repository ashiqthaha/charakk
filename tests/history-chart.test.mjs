import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync,symlinkSync} from 'node:fs';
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
