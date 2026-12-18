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
 return {view,act,api};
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
test('voluntary one-time settled transfer is atomic, preserves shares and cannot be farmed by restarting',()=>{
 const {act,view,api}=setup();
 const id=randomUUID();
 assert.equal(act('transfer',{amount:1,id})[0],422);
 act('buy',{shares:20,symbol:'KITE',cents:view().quotes[0].cents});
 for(let i=3;i<30;i++)act('next');
 const prior=view();
 assert.equal(prior.result.eligible,true);
 assert.equal(prior.receipt,null);
 assert.equal(act('transfer',{amount:prior.cash+1,id})[0],422);
 const request={run:prior.run,rev:prior.rev,kind:'transfer',amount:5000,id};
 const [code,after]=api('a',request);
 assert.equal(code,200);
 assert.equal(after.cash,prior.cash-5000);
 assert.equal(after.receipt.amount,5000);
 assert.deepEqual(after.positions,prior.positions);
 assert.deepEqual(after.result,prior.result);
 assert.deepEqual(api('a',request),[200,after]);
 assert.equal(api('a',{...request,amount:100})[0],409);
 assert.equal(act('transfer',{amount:1,id:randomUUID()})[0],422);
 act('restart');
 assert.equal(view().receipt.amount,5000);
 assert.equal(view().result.returnBasisPoints,0);
 assert.equal(api('b')[1].receipt,null);
});
