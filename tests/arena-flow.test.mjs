import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {kalariStore} from '../vm/kalari.mjs';
const enabled={CHARAKK_KALARI_V2:'on',CHARAKK_SYNTHETIC_ARENA:'paper'};
function setup(){
 const db=new DatabaseSync(':memory:');
 db.exec("PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY); INSERT INTO users VALUES('a'),('b')");
 const api=kalariStore(db,enabled);
 const view=()=>api('a')[1];
 function act(kind,extra={}){
  const {run,rev}=view();
  return api('a',{run,rev,kind,...extra});
 }
 function arena(kind,extra={}){
  const {run,arena:{rev}}=view();
  return act('arena',{action:{kind,run,rev,...extra}});
 }
 function finish(symbol='COVE'){
  act('buy',{symbol,shares:symbol==='COVE'?12:1});
  while(!view().final)assert.equal(act('next')[0],200);
  return view();
 }
 return {db,api,view,act,arena,finish};
}
test('settlement is explicit, server priced, immutable and limited to one credit per owner across rounds',()=>{
 const {db,api,view,act,arena,finish}=setup();
 assert.equal(arena('claim',{choice:'cash'})[0],409);
 const v=finish();
 assert.deepEqual(v.arena.offer,{cash:7100,total:56000,marks:[{symbol:'COVE',shares:12,price:4075}]});
 assert.equal(arena('claim',{choice:'settle',price:999})[0],409);
 assert.equal(arena('claim',{choice:'settle'})[0],200);
 assert.equal(arena('claim',{choice:'settle'})[0],200);
 assert.equal(arena('claim',{choice:'cash'})[0],409);
 assert.equal(view().arena.cash,56000);
 assert.deepEqual(view().final,v.final);
 assert.equal(api('b')[1].arena.cash,0);
 act('restart');finish();
 assert.equal(arena('claim',{choice:'cash'})[0],409);
 assert.equal(kalariStore(db,enabled)('a')[1].arena.cash,56000);
 for(const config of [{},{...enabled,CHARAKK_IEX_ENABLED:'true'},{...enabled,CHARAKK_MARKET_ENABLED:'true'}]){
  const disabled=kalariStore(db,config);
  assert.equal(disabled('a')[1].arena,undefined);
  assert.equal(disabled('a',{kind:'arena',action:{kind:'print'}})[0],409);
 }
});
test('cash only leaves holdings alone, stale and ineligible ticks cannot execute an order',()=>{
 const {db,view,arena,finish}=setup();
 const v=finish();
 arena('claim',{choice:'cash'});
 assert.equal(view().arena.cash,7100);
 assert.equal(view().arena.receipt.settlement,null);
 const buy={symbol:'KITE',shares:1,side:'buy'};
 assert.equal(arena('submit',{...buy,cents:1})[0],409);
 assert.equal(arena('submit',buy)[0],200);
 assert.equal(arena('submit',buy)[0],409);
 for(let tick=1;tick<3;tick++){
  const b=arena('print')[1].arena;
  assert.equal(b.tick,tick);
  assert.equal(b.cash,7100);
  assert.equal(b.last,null);
 }
 db.exec("CREATE TRIGGER fail BEFORE UPDATE ON arena_sample_book BEGIN SELECT RAISE(ABORT,'write failed');END");
 assert.throws(()=>arena('print'),/write failed/);
 assert.equal(view().arena.cash,7100);
 db.exec('DROP TRIGGER fail');
 const book=arena('print')[1].arena;
 assert.ok(book.last.filledMs>book.last.submittedMs);
 assert.notEqual(book.last.price,v.quotes[0].cents);
 assert.equal(book.cash,7100-book.last.price);
 assert.equal(book.positions.KITE,1);
 assert.equal(arena('print')[0],409);
 assert.equal(arena('submit',{...buy,side:'sell'})[0],200);
 assert.equal(arena('cancel')[0],200);
 assert.deepEqual(view().final,v.final);
});
test('incomplete prices cannot credit either path',()=>{
 const {act,arena,finish,view}=setup();
 act('new');assert.equal(finish('LUME').final.equity,null);
 for(const choice of ['cash','settle'])assert.equal(arena('claim',{choice})[0],409);
 assert.equal(view().arena.cash,0);
});
test('only the paper switch enables Arena and both ledgers reject supplied marks, rewards and times',()=>{
 const {view,db,arena,act}=setup();
 assert.equal(kalariStore(db,{CHARAKK_SYNTHETIC_ARENA:'on'})('a')[1].arena,undefined);
 const before=view();
 for(const field of [{cents:before.quotes[0].cents},{price:1},{eligible:true},{nowMs:0},{submittedMs:0},{tick:2},{step:39}]){
  assert.equal(act('buy',{symbol:'KITE',shares:1,...field})[0],422);
  assert.equal(act('arena',{action:{kind:'claim'},...field})[0],422);
  assert.equal(arena('claim',{choice:'cash',...field})[0],409);
 }
 assert.deepEqual(view(),before);
});

test('rollback writer carries existing cent basis through repeat fills and partial sales',()=>{
 const {db,act,arena,finish,view}=setup();
 finish();
 assert.equal(arena('claim',{choice:'settle'})[0],200);
 act('restart');
 const fill=(side,shares)=>{
  assert.equal(arena('submit',{symbol:'COVE',side,shares})[0],200);
  const prior=view().arena.last;
  for(let i=0;i<2;i++){
   arena('print');
   assert.deepEqual(view().arena.last,prior);
  }
  arena('print');
  return view().arena.last;
 };
 act('buy',{symbol:'COVE',shares:2});
 const first=fill('buy',2);
 act('next');
 act('buy',{symbol:'COVE',shares:1});
 const second=fill('buy',1);
 act('sell',{symbol:'COVE',shares:1});
 const sale=fill('sell',1);
 const total=first.price*2+second.price,cost=Math.round(total/3);
 assert.deepEqual(view().last.review,{costs:{COVE:7158},exit:{cost:3579,proceeds:3587,realized:8}});
 assert.deepEqual(sale.review,{costs:{COVE:total-cost},exit:{cost,proceeds:sale.price,realized:sale.price-cost}});
 db.close();
});
