import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {kalariStore} from '../vm/kalari.mjs';
import {dayKey,dayTape} from '../vm/kalari-days.mjs';
import {sessionBars} from '../vm/kalari-tapes.mjs';
import {qualification} from '../lib/qualification.mjs';

function setup(){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY); INSERT INTO users VALUES('a'),('b')");
 const api=kalariStore(db);
 const view=()=>api('a')[1];
 const act=(kind,extra={})=>{
  const {run,rev}=view();
  return api('a',{run,rev,kind,...extra});
 };
 const ok=(kind,extra)=>{const [status,v]=act(kind,extra);assert.equal(status,200,v.error);return v;};
 const refuse=(kind,extra,reason)=>{
  const before=view(),[status,v]=act(kind,extra);
  assert.equal(status,422);assert.match(v.error,reason);
  assert.deepEqual(view(),before);
 };
 const cents=(symbol='KITE')=>view().quotes.find(q=>q.symbol===symbol).cents;
 const buy=(extra={})=>{
  const symbol=extra.symbol??'KITE';
  return ok('buy',{symbol,shares:1,why:'trend',exit:Math.round(cents(symbol)*.97),...extra});
 };
 // Let time run. At an exit: keep the promise, or break it.
 const run=(until=99,honest=true)=>{
  for(let v=view();v.step<Math.min(until,v.length);v=view()){
   const symbol=v.hit?.[0];
   if(!symbol)ok('next');
   else if(honest)ok('sell',{symbol,shares:v.positions[symbol].units/1000});
   else ok('hold',{symbol});
  }
  return view();
 };
 const resume=(state,owner='a')=>db.prepare('INSERT INTO kalari_sample_v1 VALUES(?,?)').run(owner,JSON.stringify(state));
 return {db,api,view,act,ok,refuse,cents,buy,run,resume};
}
// The favourite of day 2, which fades after the first hours.
const faded=dayTape(dayKey(2)).star;
const older=(tape,extra={})=>({run:randomUUID(),tape,rev:1,step:3,receipt:null,cash:50000,positions:{},last:null,...extra});

test('normal, half and closed sample sessions yield 39, 21 and zero complete intervals',()=>{
 const bars=Array.from({length:390},(_,i)=>({startMs:Date.UTC(2026,11,17,14,30+i),open:1,high:1,low:1,close:1,volume:10}));
 for(const [minutes,count] of [[390,39],[210,21],[0,0]]){
  const result=sessionBars(bars,minutes);
  assert.equal(result.length,count);
  assert.ok(result.every(b=>b.complete&&b.candle.volume===100));
 }
});
test('net return excludes deposits and debt, with exact threshold',()=>{
 const a={cash:5000,deposits:10000,debt:1000,positions:{TEST:{units:1000}}};
 const q=[{symbol:'TEST',cents:7000}];
 assert.equal(qualification(a,q).eligible,true);
 assert.equal(qualification(a,[{symbol:'TEST',cents:6999}]).eligible,false);
 assert.equal(qualification({...a,cash:10000,deposits:15000},q).eligible,false);
 assert.equal(qualification({...a,cash:10000,debt:6000},q).returnBasisPoints,1000);
 assert.throws(()=>qualification(a,[]),/no valid current/);
});

test('a day shows only what has already happened, and tells its story at the close',()=>{
 const {view,ok}=setup();
 for(let day=1;day<=3;day++){
  const {events,title,takeaway,kind,length}=dayTape(dayKey(day));
  for(let step=3;step<=length;step++){
   const v=view(),seen=JSON.stringify(v);
   assert.deepEqual([v.day,v.step,v.length],[day,step,length]);
   for(const q of v.quotes){
    assert.equal(q.bars.length,step);
    assert.equal(q.cents,q.bars.at(-1).close);
   }
   assert.deepEqual(v.news.map(e=>e.step),events.map(e=>e.step).filter(s=>s<=step));
   if(step===length)break;
   for(const later of events.filter(e=>e.step>step))assert.ok(!seen.includes(later.text));
   for(const secret of [title,takeaway,'"tape"','"kind"','"verdict"','"star"','"why"'])assert.ok(!seen.includes(secret),secret);
   ok('next');
  }
  const {final,tomorrow}=view();
  assert.deepEqual([final.kind,final.title,final.takeaway],[kind,title,takeaway]);
  assert.ok(final.news.every(e=>e.why&&['moved','known','noise'].includes(e.verdict)));
  assert.equal(tomorrow.day,day+1);
  assert.equal(ok('new').brief,tomorrow.brief);
 }
});
test('a clean day is four habits, and losing money does not spoil it',()=>{
 const perfect=setup();
 perfect.run(11);perfect.buy({shares:5});
 assert.deepEqual(perfect.view().habits,{exit:true,size:true,word:true,why:true});
 assert.equal(perfect.run().final.clean,true);
 assert.deepEqual(perfect.view().path,{days:1,clean:1});
 for(const [habit,spoil] of [
  ['exit',s=>s.buy({exit:undefined})],['size',s=>s.buy({shares:20,exit:s.cents()-60})],['why',s=>s.buy({why:'feeling'})]
 ]){
  const store=setup();spoil(store);
  const {final}=store.run();
  // Without an exit, the whole price is at risk.
  const kept=habit==='exit'?{exit:false,size:false}:{[habit]:false};
  assert.deepEqual(final.habits,{exit:true,size:true,word:true,why:true,...kept});
  assert.equal(final.clean,false);
  assert.deepEqual(store.view().path,{days:1,clean:0});
 }
 // A losing day that kept every promise.
 const unlucky=setup();
 unlucky.run();unlucky.ok('new');unlucky.run(11);unlucky.buy({symbol:faded,shares:10,exit:Math.round(unlucky.cents(faded)*.98)});
 const {final}=unlucky.run();
 assert.ok(final.result.profitCents<0);
 assert.equal(final.clean,true);
 // Doing nothing is allowed. It just isn't practice in keeping promises.
 const idle=setup().run().final;
 assert.equal(idle.habits,null);assert.equal(idle.clean,false);
});
test('a reached exit stops the clock until the player sells or openly breaks the promise',()=>{
 for(const honest of [true,false]){
  const store=setup(),{view,ok,refuse,buy,run,cents}=store;
  run();ok('new');run(11);
  const symbol=faded,exit=Math.round(cents(symbol)*.98);
  buy({symbol,shares:4,exit});
  while(!view().hit.length)ok('next');
  assert.deepEqual(view().hit,[symbol]);
  assert.ok(cents(symbol)<=exit);
  refuse('next',{},new RegExp('exit in '+symbol+' was reached'));
  refuse('buy',{symbol,shares:1,why:'dip'},/was reached/);
  if(honest)ok('sell',{symbol,shares:4});else ok('hold',{symbol});
  assert.deepEqual(view().hit,[]);
  const {final}=run();
  assert.equal(final.habits.word,honest);
  assert.equal(final.clean,honest);
  assert.equal(final.trades.some(t=>t.kept),honest);
 }
 const store=setup();
 store.buy();
 store.refuse('hold',{symbol:'KITE'},/has not been reached/);
 store.refuse('hold',{symbol:'COVE'},/do not own/);
});
test('an exit sits below the price and only ever moves up',()=>{
 const {view,ok,refuse,buy,cents}=setup(),price=cents();
 for(const exit of [price,price+1,0,-1,1.5,'19'])refuse('buy',{symbol:'KITE',shares:1,why:'trend',exit},/below the current price/);
 buy({shares:3,exit:price-50});
 refuse('exit',{symbol:'KITE',exit:price-50},/never down/);
 refuse('exit',{symbol:'KITE',exit:price-60},/never down/);
 refuse('exit',{symbol:'KITE',exit:price},/below the current price/);
 refuse('exit',{symbol:'LUME',exit:10},/do not own/);
 ok('exit',{symbol:'KITE',exit:price-40});
 // Adding keeps the promise already made, and the risk counts the whole position.
 buy({shares:2,exit:price-90});
 assert.equal(view().positions.KITE.exit,price-40);
 assert.equal(view().trades.at(-1).risk,5*40);
 ok('sell',{symbol:'KITE',shares:2});
 assert.deepEqual([view().positions.KITE.units,view().positions.KITE.cost],[3000,3*price]);
});
test('orders need a reason, whole shares, enough cash and enough shares',()=>{
 const {refuse,buy,view,cents}=setup(),order={symbol:'KITE',shares:1,why:'news'};
 for(const why of [undefined,'','luck'])refuse('buy',{...order,why},/reason/);
 for(const shares of [0,-1,.5,'2',10001,null])refuse('buy',{...order,shares},/whole shares/);
 refuse('buy',{...order,shares:Math.floor(50000/cents())+1},/Insufficient cash/);
 refuse('buy',{...order,symbol:'NOPE'},/Price unavailable/);
 refuse('sell',{symbol:'KITE',shares:1},/Insufficient shares/);
 refuse('buy',{...order,cents:1},/Unexpected/);
 refuse('dance',{},/Unknown action/);
 buy({shares:2});
 refuse('sell',{symbol:'KITE',shares:3},/Insufficient shares/);
 assert.equal(view().cash,50000-2*cents());
});
test('stale prices and other people’s days are never traded',()=>{
 const {api,view,ok}=setup(),{run,rev}=view(),order={kind:'buy',symbol:'KITE',shares:1,why:'trend'};
 assert.equal(api('b',{...order,run,rev})[0],409);
 ok('next');
 assert.equal(api('a',{...order,run,rev})[0],409);
 assert.deepEqual(view().positions,{});
 assert.equal(api('b')[1].step,3);
});
test('a headline is judged once, when it breaks, and only the next hour decides',()=>{
 const {view,ok,refuse,run}=setup(),[first]=dayTape(dayKey(1)).events;
 refuse('call',{call:'up'},/no new headline/);
 run(first.step);
 refuse('call',{call:'moon'},/up, flat or down/);
 ok('call',{call:'up'});
 refuse('call',{call:'down'},/no new headline/);
 for(let step=first.step;step<first.step+6;step++){
  assert.equal(view().calls[0].result,undefined);
  ok('next');
 }
 const [call]=view().calls,bars=dayTape(dayKey(1)).quotes.find(q=>q.symbol===first.symbol).bars;
 const move=Math.round((bars[first.step+5].candle.close/bars[first.step-1].candle.close-1)*10000);
 assert.equal(call.move,move);
 assert.equal(call.result,move>100?'up':move<-100?'down':'flat');
 ok('next');
 refuse('call',{call:'up'},/no new headline/);
});
test('replaying a day is practice: same prices, new money, and it never counts',()=>{
 const {api,view,ok,act,refuse,buy,run}=setup();
 // Nothing has happened yet, so starting over is still the first attempt.
 const {practice,quotes:opening}=ok('restart');
 assert.equal(practice,false);
 buy();
 refuse('new',{},/Finish this day first/);
 const {quotes:close}=run();
 const again=ok('restart');
 assert.equal(again.practice,true);
 assert.deepEqual([again.day,again.cash,again.positions],[1,50000,{}]);
 assert.deepEqual(again.quotes,opening);
 buy();const replay=run();
 assert.deepEqual(replay.quotes,close);
 assert.equal(replay.final.practice,true);assert.equal(replay.final.clean,false);
 assert.deepEqual(replay.path,{days:1,clean:1});
 assert.equal(api.record('a').days,1);
 // Restarting an unfinished practice day stays practice. Leaving it is always possible.
 ok('restart');buy();assert.equal(ok('restart').practice,true);
 buy();assert.equal(act('new')[1].day,2);
 assert.deepEqual([view().day,view().practice],[2,false]);
 // Peeking ahead and starting over is practice too.
 ok('next');assert.equal(ok('restart').practice,true);
});
test('close and immutable result commit together, no orders after finish',()=>{
 const store=setup(),{api,db,act,view,buy,run}=store;
 buy({shares:2});
 const prior=run(38);
 db.exec("CREATE TRIGGER fail BEFORE INSERT ON kalari_rounds BEGIN SELECT RAISE(ABORT,'unavailable'); END");
 assert.throws(()=>act('next'),/unavailable/);
 assert.deepEqual(view(),prior);
 assert.deepEqual(api.rounds('a').rounds,[]);
 db.exec('DROP TRIGGER fail');
 const done=run();
 assert.equal(done.final.step,39);
 assert.equal(done.final.equity,done.final.result.netCents);
 assert.equal(api('a',{kind:'next',run:prior.run,rev:prior.rev})[0],409);
 for(const kind of ['buy','sell','next','exit','hold','call','transfer'])assert.equal(act(kind,{})[0],422);
 assert.throws(()=>db.exec("UPDATE kalari_rounds SET saved='{}'"),/Completed round/);
 assert.throws(()=>db.exec('DELETE FROM kalari_rounds'),/Completed round/);
 assert.deepEqual(view(),done);
 assert.deepEqual(api.rounds('a').rounds,[done.final]);
 assert.deepEqual(api.rounds('b').rounds,[]);
});
test('older results remain reachable after more days than a page',()=>{
 const {api,ok,run}=setup();
 for(let i=0;i<7;i++){run();ok('new');}
 const page=api.rounds('a');
 assert.deepEqual(page.rounds.map(r=>r.day),[7,6,5,4,3]);
 assert.deepEqual(api.rounds('a',page.before).rounds.map(r=>r.day),[2,1]);
 assert.deepEqual(api.rounds('b',page.before).rounds,[]);
});
test('the record adds up to exactly what each day says',()=>{
 const {api,ok,buy,run,view}=setup();
 for(let day=1;day<=8;day++){
  if(day>1)ok('new');
  run(view().length>21?14:9);
  if(day%4)buy({shares:day,why:['trend','news','dip','feeling'][day%4]});
  run(99,day!==2);
 }
 const record=api.record('a'),rounds=[...api.rounds('a').rounds,...api.rounds('a',4).rounds];
 assert.equal(rounds.length,8);
 assert.equal(record.days,8);
 assert.equal(record.traded,6);
 assert.equal(record.clean,rounds.filter(r=>r.clean).length);
 assert.equal(record.ahead,rounds.filter(r=>r.habits&&r.result.returnBasisPoints>r.hold).length);
 const total=Object.values(record.why).reduce((sum,w)=>sum+w.profit,0);
 assert.equal(total,rounds.reduce((sum,r)=>sum+r.result.profitCents,0));
 assert.equal(record.wins[1]+record.losses[1],total);
 assert.equal(Object.values(record.kinds).reduce((sum,k)=>sum+k.times,0),8);
 assert.deepEqual(record.recent.map(r=>r.day),[1,2,3,4,5,6,7,8]);
 assert.deepEqual(api.record('b').recent,[]);
});

test('sessions from before the training days finish on their published prices, then make way',()=>{
 // Hashes of the complete quotes, captured before each tape was first replaced.
 for(const [tape,hash] of [
  ['A','58d122bda3847d1046e0c93223f58bf7edb07890cd9308a580f6912244d94924'],
  ['B','0662bf8a4de89296b009a45f979cd23995f9859e976cc3a763113d8c87a37e85'],
  ['V2-1','0c7108b06e31d1ec1edd905154b79b3e658cdd434f9b8bd5fbdbcbe28b988a79'],
  ['V2-2','fb2a644cf3a6ae8d094f6d0d9792ad75e0aae12d484c2a5e2a5f8a5966686196'],
  ['V2-3','23cc6e7b37ac95f1bf48d605907d7e186cd0fa08a7b084c4702e9f225d661332']
 ]){
  for(const leave of ['new','restart']){
   const {db,api,view,ok,run,resume}=setup();
   resume(older(tape,{cash:7560,positions:{KITE:{units:20000}}}));
   assert.equal(view().day,undefined);
   const done=run();
   const quotes=done.quotes.map(({about,...q})=>q);
   assert.equal(createHash('sha256').update(JSON.stringify(quotes)).digest('hex'),hash);
   assert.equal(done.final.tape,tape);
   assert.deepEqual(kalariStore(db)('a')[1].final,done.final);
   assert.equal(ok(leave).day,1);
   assert.deepEqual(api.rounds('a').rounds,[done.final]);
   // They are kept, but they don't count as training days.
   assert.deepEqual(view().path,{days:0,clean:0});
   assert.equal(api.record('a').days,0);
  }
 }
});
test('an old session can be left midway, and an untouched one is replaced without asking',()=>{
 const {db,api,view,ok,resume}=setup();
 resume(older('V2-3',{step:12}));
 assert.equal(view().step,12);
 assert.ok(!('tape' in view())&&!('debrief' in view()));
 assert.equal(ok('new').day,1);
 resume(older('A',{rev:0}),'b');
 assert.equal(api('b')[1].day,1);
 assert.equal(JSON.parse(db.prepare("SELECT saved FROM kalari_sample_v1 WHERE owner='b'").get().saved).tape,dayKey(1));
});
test('a missing price blocks orders and an incomplete close stays unpriced',()=>{
 const {view,refuse,run,resume}=setup();
 resume(older('B',{cash:47310,positions:{LUME:{units:1000}},step:20}));
 run();
 assert.equal(view().quotes[3].cents,null);
 assert.deepEqual(view().final.missing,['LUME']);
 assert.equal(view().final.equity,null);
 assert.equal(view().final.result,null);
 const early=setup();
 early.resume(older('A',{step:4,cash:47310,positions:{LUME:{units:1000}}}));
 assert.equal(early.view().result,null);
 for(const kind of ['buy','sell'])early.refuse(kind,{symbol:'LUME',shares:1},/Price unavailable/);
});
test('a first-generation receipt survives upgrade, archive and new days without another credit',()=>{
 const {api,ok,view,act,resume}=setup();
 const run=randomUUID(),receipt={amount:5000,request:randomUUID(),run};
 const {tape,...before}=older('A',{run,rev:45,step:39,receipt,cash:2560,positions:{KITE:{units:20000}}});
 resume(before);
 const archived=view().final;
 assert.equal(archived.finishedAt,null);
 assert.equal(archived.equity,52480);
 assert.equal(archived.result.netCents,57480);
 assert.equal(archived.result.eligible,true);
 ok('new');
 assert.equal(act('transfer',{id:receipt.request,amount:5000})[0],422);
 assert.deepEqual(view().receipt,receipt);
 assert.equal(view().result.returnBasisPoints,0);
 assert.deepEqual(api.rounds('a').rounds,[archived]);
 assert.equal(api('b')[1].receipt,null);
});
