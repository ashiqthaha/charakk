import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {sessionBars,kalariStore} from '../vm/kalari.mjs';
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
 return {view,act,api,db};
}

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
test('partial quotes block orders and marking, old revisions and previous runs cannot fill',()=>{
 const {act,view,api}=setup();
 const {run,rev,quotes}=view();
 const order={kind:'buy',shares:1,symbol:'LUME',cents:quotes[3].cents};
 assert.equal(api('b',{...order,run,rev})[0],409);
 assert.equal(act('buy',{...order,cents:1})[0],422);
 assert.equal(act('buy',order)[0],200);
 assert.equal(api('a',{...order,run,rev})[0],409);
 act('next');
 assert.equal(view().result,null);
 assert.equal(view().quotes[3].cents,null);
 assert.equal(act('sell',{...order,kind:'sell'})[0],422);
 assert.equal(act('buy',order)[0],422);
 act('restart');
 assert.equal(api('a',{...order,run,rev})[0],409);
 assert.equal(api('b')[1].cash,50000);
});
test('only completed sample prices are exposed and the end cannot be advanced',()=>{
 const {view,act}=setup();
 for(let n=3;n<=39;n++){
  const v=view();
  assert.equal(v.step,n);
  for(const q of v.quotes){
   assert.equal(q.bars.length,n-Number(q.symbol==='LUME'&&n>=4));
   if(q.cents)assert.equal(q.cents,q.bars.at(-1).close);
   for(const b of q.bars){
    const [h,m]=b.date.slice(-5).split(':').map(Number);
    assert.ok(h*60+m<=570+n*10);
   }
  }
  assert.equal(act('next')[0],n===39?422:200);
 }
});
function advance({view,act},end=view().length){
 while(view().step<end)assert.equal(act('next')[0],200);
 return view();
}
test('close and immutable result commit together, no orders or credits after finish',()=>{
 const store=setup(),{api,db,act,view}=store;
 act('buy',{shares:20,symbol:'KITE',cents:view().quotes[0].cents});
 const prior=advance(store,38);
 assert.equal(prior.result.eligible,true);
 const transfer={amount:5000,id:randomUUID()};
 assert.equal(act('transfer',transfer)[0],422);
 db.exec("CREATE TRIGGER fail BEFORE INSERT ON kalari_rounds BEGIN SELECT RAISE(ABORT,'unavailable'); END");
 assert.throws(()=>act('next'),/unavailable/);
 assert.deepEqual(view(),prior);
 assert.deepEqual(api.rounds('a').rounds,[]);
 db.exec('DROP TRIGGER fail');
 const done=advance(store);
 assert.equal(done.final.result.eligible,true);
 assert.equal(done.final.equity,57480);
 assert.equal(done.final.positions.KITE.units,20000);
 assert.equal(done.receipt,null);
 assert.equal(api('a',{kind:'next',run:prior.run,rev:prior.rev})[0],409);
 for(const kind of ['buy','sell','next','transfer'])
  assert.equal(act(kind,{...transfer,shares:1,symbol:'KITE',cents:2496})[0],422);
 assert.throws(()=>db.exec("UPDATE kalari_rounds SET saved='{}'"),/Completed round/);
 assert.throws(()=>db.exec('DELETE FROM kalari_rounds'),/Completed round/);
 assert.deepEqual(view(),done);
 assert.deepEqual(api.rounds('a').rounds,[done.final]);
 assert.deepEqual(api.rounds('b').rounds,[]);
});
test('retry uses identical prices with fresh funds, new uses a different tape and incomplete closes stay unpriced',()=>{
 const store=setup(),{view,act,api}=store;
 const first=view();
 const early=act('new')[1];
 assert.notDeepEqual(early.quotes,first.quotes);
 assert.equal(early.length,21);
 act('buy',{symbol:'LUME',shares:1,cents:early.quotes[3].cents});
 const done=advance(store);
 assert.deepEqual(done.final.missing,['LUME']);
 assert.equal(done.final.equity,null);
 assert.equal(done.final.result,null);
 const retry=act('restart')[1];
 assert.notEqual(retry.run,done.run);
 assert.deepEqual(retry.quotes,early.quotes);
 assert.equal(retry.cash,50000);
 assert.deepEqual(retry.positions,{});
 assert.equal(retry.last,null);
 assert.deepEqual(advance(store).quotes,done.quotes);
 assert.deepEqual(api.rounds('a').rounds[1],done.final);
 assert.deepEqual(act('new')[1].quotes,first.quotes);
});
test('legacy receipt survives upgrade, archive and replays without another credit',()=>{
 const {db,api,act,view}=setup();
 const run=randomUUID(),receipt={amount:5000,request:randomUUID(),run};
 const legacy={run,rev:45,step:39,receipt,cash:2560,positions:{KITE:{units:20000}},last:null};
 db.prepare('INSERT INTO kalari_sample_v1 VALUES(?,?)').run('a',JSON.stringify(legacy));
 const archived=view().final;
 assert.equal(archived.finishedAt,null);
 assert.equal(archived.equity,52480);
 assert.equal(archived.result.netCents,57480);
 assert.equal(archived.result.eligible,true);
 for(const kind of ['restart','new']){
  act(kind);
  assert.equal(act('transfer',{id:receipt.request,amount:5000})[0],422);
  assert.deepEqual(view().receipt,receipt);
  assert.equal(view().result.returnBasisPoints,0);
  assert.deepEqual(api.rounds('a').rounds,[archived]);
 }
 assert.equal(api('b')[1].receipt,null);
});
test('older private results remain reachable after more rounds than a page',()=>{
 const store=setup(),{act,api}=store;
 act('new');
 for(let i=0;i<7;i++){advance(store);act('restart');}
 const page=api.rounds('a');
 assert.deepEqual(page.rounds.map(r=>r.round),[7,6,5,4,3]);
 assert.deepEqual(api.rounds('a',page.before).rounds.map(r=>r.round),[2,1]);
 assert.deepEqual(api.rounds('b',page.before).rounds,[]);
});
