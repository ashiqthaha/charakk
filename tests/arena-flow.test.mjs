import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {kalariStore} from '../vm/kalari.mjs';
const enabled={CHARAKK_SYNTHETIC_ARENA:'on'};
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
 function finish(symbol='KITE'){
  const cents=view().quotes.find(q=>q.symbol===symbol).cents;
  act('buy',{symbol,shares:symbol==='KITE'?20:1,cents});
  while(!view().final)assert.equal(act('next')[0],200);
  return view();
 }
 return {db,api,view,act,arena,finish};
}
test('settlement is explicit, server priced, immutable and limited to one credit per owner across rounds',()=>{
 const {db,api,view,act,arena,finish}=setup();
 assert.equal(arena('claim',{choice:'cash'})[0],409);
 const v=finish();
 assert.deepEqual(v.arena.offer,{cash:7560,total:57480,marks:[{symbol:'KITE',shares:20,price:2496}]});
 assert.equal(arena('claim',{choice:'settle',price:999})[0],409);
 assert.equal(arena('claim',{choice:'settle'})[0],200);
 assert.equal(arena('claim',{choice:'settle'})[0],200);
 assert.equal(arena('claim',{choice:'cash'})[0],409);
 assert.equal(view().arena.cash,57480);
 assert.deepEqual(view().final,v.final);
 assert.equal(api('b')[1].arena.cash,0);
 act('restart');finish();
 assert.equal(arena('claim',{choice:'cash'})[0],409);
 assert.equal(kalariStore(db,enabled)('a')[1].arena.cash,57480);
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
 assert.equal(view().arena.cash,7560);
 assert.equal(view().arena.receipt.settlement,null);
 const buy={symbol:'KITE',shares:1,side:'buy'};
 assert.equal(arena('submit',{...buy,cents:1})[0],409);
 assert.equal(arena('submit',buy)[0],200);
 assert.equal(arena('submit',buy)[0],409);
 for(let tick=1;tick<3;tick++){
  const b=arena('print')[1].arena;
  assert.equal(b.tick,tick);
  assert.equal(b.cash,7560);
  assert.equal(b.last,null);
 }
 db.exec("CREATE TRIGGER fail BEFORE UPDATE ON arena_sample_book BEGIN SELECT RAISE(ABORT,'write failed');END");
 assert.throws(()=>arena('print'),/write failed/);
 assert.equal(view().arena.cash,7560);
 db.exec('DROP TRIGGER fail');
 const book=arena('print')[1].arena;
 assert.ok(book.last.filledMs>book.last.submittedMs);
 assert.notEqual(book.last.price,v.quotes[0].cents);
 assert.equal(book.cash,7560-book.last.price);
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
