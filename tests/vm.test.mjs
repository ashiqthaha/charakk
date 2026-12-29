import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,rm} from 'node:fs/promises';
import {connect} from 'node:net';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {missionView} from '../lib/mission.ts';
test('VM serves the app and saves isolated trading accounts across restarts',{timeout:30000},async t=>{
 const dir=await mkdtemp(join(tmpdir(),'charakk-test-'));
 const env={...process.env,PORT:'0',CHARAKK_DB:join(dir,'db.sqlite'),CHARAKK_SIGNUPS:'open',CHARAKK_MARKET_ENABLED:'false'};
 let processHandle, origin;
 async function start(){
  processHandle=spawn(process.execPath,['vm/server.mjs'],{env,stdio:['ignore','pipe','pipe']});
  await new Promise((resolve,reject)=>{
   processHandle.once('exit',c=>reject(new Error('Server exited '+c)));
   processHandle.stdout.on('data',b=>{const m=String(b).match(/port (\d+)/);if(m){origin='http://127.0.0.1:'+m[1];resolve();}});
  });
 }
 async function stop(){if(processHandle&&processHandle.exitCode===null){const done=once(processHandle,'exit');processHandle.kill('SIGTERM');await done;}}
 const get=(p,session)=>fetch(origin+p,{redirect:'manual',headers:session?{cookie:session}:{}});
 async function signup(username){
  const r=await fetch(origin+'/signup',{method:'POST',headers:{origin},body:new URLSearchParams({username,password:'a separate practice password!'}),redirect:'manual'});
  assert.equal(r.status,303);
  return r.headers.get('set-cookie').split(';')[0];
 }
 const action=(session,kind,extra={})=>fetch(origin+'/api/lab',{method:'POST',headers:{origin,cookie:session,'Content-Type':'application/json'},body:JSON.stringify({kind,id:crypto.randomUUID(),...extra})});
 try{
  await start();
  await t.test('ordinary routing errors are private and leave the paper service available',async()=>{
   const missing=await get('/missing-page');
   assert.equal(missing.status,404);
   assert.equal(missing.headers.get('cache-control'),'no-store');
   assert.deepEqual(await missing.json(),{error:'Not found.'});
   assert.deepEqual(await (await get('/health')).json(),{ok:true,paperOnly:true});
  });
  assert.deepEqual(await (await get('/health')).json(),{ok:true,paperOnly:true});
  // Browsers send `Origin: null` on form posts from a no-referrer page, which the same-origin check rejects.
  assert.equal((await get('/login')).headers.get('referrer-policy'),'same-origin');
  assert.equal((await fetch(origin+'/login',{method:'POST',headers:{origin:'null'},body:new URLSearchParams({username:'player_a',password:'a separate practice password!'}),redirect:'manual'})).status,403);
  assert.equal((await get('/api/lab')).status,401);
  for(const path of ['/signup','/login']){
   assert.equal((await get(path)).headers.get('referrer-policy'),'same-origin');
  }
  for(const headers of [
   {}, {origin:'null'}, {origin,'sec-fetch-site':'cross-site'},
   {origin:'https://untrusted.example','x-forwarded-host':'untrusted.example','x-forwarded-proto':'https'}
  ]){
   const rejected=await fetch(origin+'/signup',{method:'POST',headers,body:new URLSearchParams()});
   assert.equal(rejected.status,403);
   assert.equal((await rejected.json()).error,'Same-origin requests only.');
  }
  const a=await signup('player_a'),b=await signup('player_b');
  const home=await get('/',a);
  assert.equal(home.headers.get('referrer-policy'),'same-origin');
  assert.match(await home.text(),/data-signed="1"/);
  assert.ok((await get('/assets/client.js')).ok);
  const first=await (await get('/api/lab',a)).json();assert.equal(first.account.cash,50000);assert.equal(first.daily,false);
  const funded=await (await action(a,'deposit')).json();assert.equal(funded.account.cash,55000);
  assert.equal((await action(a,'deposit')).status,422);
  const quote=funded.quotes[0];
  const order=await (await action(a,'buy',{symbol:quote.symbol,quoteCents:quote.cents,quantity:'0.5'})).json();
  assert.equal(order.account.positions[quote.symbol].units,500);
  assert.equal((await (await action(a,'borrow')).json()).account.debt,10000);
  assert.equal((await (await action(a,'next')).json()).account.debt,10020);
  const other=await (await get('/api/lab',b)).json();assert.equal(other.account.cash,50000);assert.deepEqual(other.account.positions,{});
  const daily=await (await get('/api/lab?mode=daily',a)).json();assert.deepEqual(daily.quotes,[]);assert.equal(daily.account.cash,50000);
  const academy=async(session,payload)=>fetch(origin+'/api/academy',{method:'POST',headers:{origin,cookie:session,'Content-Type':'application/json'},body:JSON.stringify(payload)});
  const course=await (await get('/api/academy',a)).json();
  assert.equal(course.missions.length,6);assert.equal('correct' in course.missions[0],false);
  const tried=await (await academy(a,{action:'answer',mission:'cash-flow',choice:0})).json();
  assert.equal(tried.mastered,0);assert.equal(tried.progress['cash-flow'].tries,1);
  const learned=await (await academy(a,{action:'answer',mission:'cash-flow',choice:1})).json();
  assert.equal(learned.mastered,1);assert.equal(learned.firstPass,0);assert.match(learned.progress['cash-flow'].why,/550/);
  const note=await (await academy(a,{action:'journal',id:crypto.randomUUID(),kind:'plan',title:'Wait before buying',note:'Write a risk limit and wait one session.'})).json();
  assert.equal(note.journal[0].day,2);
  for(const choice of [2,0])assert.deepEqual((await (await academy(a,{action:'story',story:'oil',choice})).json()).stories,{oil:2});
  assert.equal((await academy(a,{action:'story',story:'oil!',choice:0})).status,422);
  const otherCourse=await (await get('/api/academy',b)).json();
  assert.equal(otherCourse.mastered,0);assert.deepEqual(otherCourse.journal,[]);assert.deepEqual(otherCourse.stories,{});
  assert.equal((await get('/api/kalari/record')).status,401);
  const diary=await (await get('/api/kalari/record',a)).json();
  assert.deepEqual([diary.days,diary.clean,diary.kinds,diary.recent],[0,0,{},[]]);
  assert.match(await (await get('/leaderboard')).text(),/data-view="leaderboard"/);
  const board=async()=> (await get('/api/leaderboard')).json();
  const profile=async(session,displayName,visible)=>fetch(origin+'/api/profile',{method:'POST',headers:{origin,cookie:session,'Content-Type':'application/json'},body:JSON.stringify({displayName,visible,rank:1,mastered:1000})});
  assert.equal((await get('/api/profile')).status,401);
  assert.equal((await (await get('/api/profile',a)).json()).visible,false);
  assert.equal((await board()).total,0);
  const pa=await (await profile(a,'Night Finch',true)).json();
  assert.deepEqual([pa.mastered,pa.firstPass,pa.rank],[1,0,1]);
  assert.deepEqual((await board()).rows,[{displayName:'Night Finch',mastered:1,firstPass:0,days:0,rank:1}]);
  assert.equal((await profile(b,'night finch',true)).status,409);
  await profile(b,'Market Fern',true);
  assert.equal((await board()).total,1);
  await academy(b,{action:'answer',mission:'cash-flow',choice:1});
  assert.deepEqual((await board()).rows.map(x=>[x.displayName,x.rank]),[['Market Fern',1],['Night Finch',2]]);
  const c=await signup('player_c');
  await profile(c,'Chart Owl',true);
  await academy(c,{action:'answer',mission:'cash-flow',choice:1});
  assert.deepEqual((await board()).rows.map(x=>[x.displayName,x.rank]),[['Chart Owl',1],['Market Fern',1],['Night Finch',3]]);
  await profile(c,'Chart Owl',false);
  assert.deepEqual((await board()).rows.map(x=>x.displayName),['Market Fern','Night Finch']);
  const mission=async(session)=> (await get('/api/mission',session)).json();
  const decide=async(session,body)=> fetch(origin+'/api/mission',{method:'POST',headers:{origin,cookie:session,'Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.equal((await get('/api/mission')).status,401);
  const prompt=await mission(a);assert.equal(prompt.reveal,null);
  const decision={day:prompt.day,choice:prompt.choices[0].id,reason:'I want to stay within my decision rule.'};
  assert.equal((await decide(a,{...decision,day:'1900-01-01'})).status,422);
  const revealed=await (await decide(a,decision)).json();
  assert.equal(revealed.reveal.choice,prompt.choices[0].label);
  const original=await (await decide(a,{...decision,choice:prompt.choices[1].id,reason:'This cannot overwrite the original.'})).json();
  assert.deepEqual(original.reveal,revealed.reveal);
  assert.equal((await mission(b)).reveal,null);
  assert.equal(revealed.reveal.others.length,prompt.choices.length-1);
  assert.deepEqual([revealed.streak,revealed.history],[1,[]]);
  const yesterday=new Date(Date.parse(prompt.day)-864e5).toISOString().slice(0,10),earlier=missionView(yesterday).choices[0];
  const direct=new DatabaseSync(env.CHARAKK_DB);
  direct.prepare('INSERT INTO daily_decision(owner,day,choice,reason) SELECT id,?,?,? FROM users WHERE username=?').run(yesterday,missionView(yesterday).id+':'+earlier.id,'Yesterday I sized it first.','player_a');direct.close();
  const record=await mission(a);
  assert.equal(record.streak,2);assert.deepEqual(record.history.map(h=>[h.day,h.choice,h.reason]),[[yesterday,earlier.label,'Yesterday I sized it first.']]);
  assert.deepEqual((await mission(b)).history,[]);
  assert.equal((await (await get('/api/profile',a)).json()).days,2);
  // Days practiced break a tie in Academy scores, but rank after first-try answers.
  await profile(c,'Chart Owl',true);await decide(c,decision);
  assert.deepEqual((await board()).rows.map(x=>[x.displayName,x.firstPass,x.days,x.rank]),[['Chart Owl',1,1,1],['Market Fern',1,0,2],['Night Finch',0,2,3]]);
  await profile(c,'Chart Owl',false);
  await stop();await start();
  assert.deepEqual((await mission(a)).reveal,revealed.reveal);
  const restoredCourse=await (await get('/api/academy',a)).json();
  assert.equal(restoredCourse.mastered,1);assert.equal(restoredCourse.journal[0].title,'Wait before buying');
  assert.deepEqual((await board()).rows.map(x=>x.displayName),['Market Fern','Night Finch']);

  await t.test('reviewing a locked mission keeps the journal separate and private',async()=>{
   const before=await (await get('/api/lab',a)).json();
   assert.equal(restoredCourse.journal.length,1);
   const review={action:'journal',id:crypto.randomUUID(),kind:'review',title:'  <b>Risk</b> & reward  ',note:decision.reason};
   const written=await academy(a,review);
   assert.equal(written.status,200);
   const journal=(await (await get('/api/academy',a)).json()).journal;
   assert.equal(journal.length,2);
   assert.equal(journal[0].title,review.title.trim());
   assert.equal(journal[0].kind,'review');
   assert.deepEqual((await (await get('/api/academy',b)).json()).journal,[]);
   assert.deepEqual((await mission(a)).reveal,revealed.reveal);
   assert.deepEqual((await (await get('/api/lab',a)).json()).account,before.account);
  });

  const again=await (await action(b,'restart')).json();
  assert.deepEqual([again.account.season,again.account.day,again.account.cash],[2,1,50000]);
  assert.notDeepEqual(again.quotes.map(q=>q.cents),other.quotes.map(q=>q.cents));

  const saved=await (await get('/api/lab',a)).json();assert.equal(saved.account.day,2);assert.equal(saved.account.positions[quote.symbol].units,500);
  const logout=await fetch(origin+'/logout',{method:'POST',headers:{origin,cookie:a},redirect:'manual'});assert.equal(logout.status,303);assert.equal((await get('/api/lab',a)).status,401);
  await t.test('an unfinished request cannot hold up a restart',async()=>{
   const half=connect(Number(new URL(origin).port),'127.0.0.1');half.on('error',()=>{});await once(half,'connect');
   half.write('POST /login HTTP/1.1\r\nHost: charakk\r\nContent-Length: 50\r\n');await get('/health');
   const from=Date.now();await stop();assert.ok(Date.now()-from<8000);
  });
 }finally{await stop();await rm(dir,{recursive:true,force:true});}
});
