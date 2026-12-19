import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {sessionBars,kalariStore} from '../vm/kalari.mjs';
import {qualification} from '../lib/qualification.mjs';

function setup(){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY); INSERT INTO users VALUES('a'),('b')");
 const api=kalariStore(db,{CHARAKK_KALARI_V2:'on'});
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
 const order={kind:'buy',shares:1,symbol:'LUME'};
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
 act('buy',{shares:12,symbol:'COVE'});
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
 assert.equal(done.final.equity,56000);
 assert.equal(done.final.positions.COVE.units,12000);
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
 act('buy',{symbol:'LUME',shares:1});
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
 assert.notDeepEqual(act('new')[1].quotes,first.quotes);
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

test('original A and B keep every published quote across upgrade, archive, reopen and retry',()=>{
 // Hash the complete quote arrays captured from fbc0f826 before introducing V2.
 for(const [tape,hash] of [
  ['A','58d122bda3847d1046e0c93223f58bf7edb07890cd9308a580f6912244d94924'],
  ['B','0662bf8a4de89296b009a45f979cd23995f9859e976cc3a763113d8c87a37e85']
 ]){
  const store=setup(),{db,act,api}=store;
  const price=tape==='A'?2122:2050;
  const active={run:randomUUID(),tape,rev:1,step:3,receipt:null,cash:50000-price*20,
   positions:{KITE:{units:20000}},last:{kind:'buy',symbol:'KITE',shares:20,price,step:3}};
  db.prepare('INSERT INTO kalari_sample_v1 VALUES(?,?)').run('a',JSON.stringify(active));
  const done=advance(store);
  assert.equal(createHash('sha256').update(JSON.stringify(done.quotes)).digest('hex'),hash);
  assert.equal(done.final.tape,tape);
  const reopened=kalariStore(db,{CHARAKK_SYNTHETIC_ARENA:'paper'});
  assert.deepEqual(reopened('a')[1].final,done.final);
  if(tape==='A')assert.equal(reopened('a')[1].arena.offer.total,57480);
  act('restart');
  assert.deepEqual(advance(store).quotes,done.quotes);
  act('new');
  assert.equal(advance(store).final.tape,'V2-1');
  assert.deepEqual(api.rounds('a').rounds.at(-1),done.final);
 }
});

test('new mix rotates leaders, hides future bars, pins retries and has no universal buy-and-hold winner',()=>{
 const store=setup(),{act,view}=store;
 const hashes=[
  '0c7108b06e31d1ec1edd905154b79b3e658cdd434f9b8bd5fbdbcbe28b988a79',
  'fb2a644cf3a6ae8d094f6d0d9792ad75e0aae12d484c2a5e2a5f8a5966686196',
  '23cc6e7b37ac95f1bf48d605907d7e186cd0fa08a7b084c4702e9f225d661332'
 ];
 const wins=new Set(),leaders=[];
 const first=view().quotes;
 for(const [index,label] of ['Broad rally','Sideways chop','Reversal'].entries()){
  const start=view();
  assert.equal(act('new',{tape:'V2-3'})[0],422);
  assert.equal(start.length,index===1?21:39);
  while(!view().final){
   const v=view();
   assert.ok(!('tape' in v)&&!('debrief' in v));
   for(const q of v.quotes){
    assert.ok(q.bars.length<=v.step);
    for(const bar of q.bars){
     const [h,m]=bar.date.slice(-5).split(':').map(Number);
     assert.ok(h*60+m<=570+10*v.step);
     assert.ok(bar.low>0&&bar.low<=Math.min(bar.open,bar.close)&&bar.high>=Math.max(bar.open,bar.close)&&bar.volume>0);
    }
   }
   assert.equal(act('next')[0],200);
  }
  const end=view();
  assert.ok(end.final.debrief.startsWith(label));
  assert.equal(createHash('sha256').update(JSON.stringify(end.quotes)).digest('hex'),hashes[index]);
  const returns=end.quotes.map(({cents,symbol},i)=>{
   const entry=start.quotes[i].cents;
   if(cents&&Math.floor(50000/entry)*(cents-entry)>=5000)wins.add(symbol);
   return cents?cents/entry-1:null;
  });
  leaders.push(end.quotes[returns.indexOf(Math.max(...returns))].symbol);
  if(index===0)assert.ok(returns.every(r=>r>0.05));
  if(index===1){
   assert.ok(returns.filter(r=>r!==null).every(r=>Math.abs(r)<0.025));
   for(const q of end.quotes.slice(0,3)){
    const swings=[6,9,12,15,18].map(step=>q.bars[step-1].close-q.bars[2].close);
    assert.ok(swings.slice(1).every((s,i)=>s*swings[i]<0));
   }
  }
  if(index===2){
   assert.ok(end.quotes.every((q,i)=>(q.bars[19].close-q.bars[2].close)*returns[i]<0));
   assert.ok(returns[2]>0.1);
  }
  assert.equal(act('buy',{symbol:'KITE',shares:1})[0],422);
  const retry=act('restart')[1];
  assert.deepEqual(retry.quotes,start.quotes);
  assert.deepEqual(advance(store).quotes,end.quotes);
  act('new');
 }
 assert.deepEqual(leaders,['COVE','KITE','MOSS']);
 assert.deepEqual([...wins],['COVE','MOSS']);
 assert.deepEqual(view().quotes,first);
});

test('sideways session can qualify through ordinary paper trades with no closing exposure',()=>{
 const store=setup();
 store.act('new');
 for(const [step,kind,shares] of [[9,'buy',25],[12,'sell',25],[15,'buy',27],[18,'sell',27]]){
  advance(store,step);
  assert.equal(store.act(kind,{symbol:'KITE',shares})[0],200);
 }
 const {final}=advance(store);
 assert.deepEqual(final.positions,{});
 assert.equal(final.cash,56544);
 assert.equal(final.result.eligible,true);
});

test('allocation switch never changes current prices, retry, archive or valuation for any generation',()=>{
 for(const [index,key] of ['A','B','V2-1','V2-2','V2-3'].entries()){
  const {db}=setup();
  const legacy=kalariStore(db),mix=kalariStore(db,{CHARAKK_KALARI_V2:'on'});
  const original=index<2?legacy:mix,other=index<2?mix:legacy;
  const read=api=>api('a')[1];
  function send(api,kind,fields={}){
   const {run,rev}=read(api);
   const [status,v]=api('a',{run,rev,kind,...fields});
   assert.equal(status,200);
   return v;
  }
  for(let i=0;i<(index<2?index:index-2);i++)send(original,'new');
  const start=read(original);
  send(original,'buy',{symbol:'KITE',shares:1});
  send(original,'next');
  assert.deepEqual(read(other),read(original));
  while(!read(other).final)send(other,'next');
  const done=read(original);
  assert.equal(done.final.tape,key);
  assert.deepEqual(read(other),done);
  for(const api of [other,original]){
   const retry=send(api,'restart');
   assert.deepEqual(retry.quotes,start.quotes);
   assert.equal(retry.cash,50000);
   while(!read(api).final)send(api,'next');
   assert.deepEqual(read(api).quotes,done.quotes);
  }
  assert.deepEqual(other.rounds('a').rounds.at(-1),done.final);
  const next=send(legacy,'new');
  assert.equal(next.tape,key==='A'?'B':'A');
  assert.equal(kalariStore(db,{CHARAKK_KALARI_V2:'true'})('b')[1].tape,'A');
 }
});
