import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {kalariStore} from '../vm/kalari.mjs';
import {timeline,resolve} from '../vm/arena-timeline.mjs';

const t=Date.UTC(2026,11,17,10),gap=t+7200000,close=t+49800000;
const flags={CHARAKK_SYNTHETIC_ARENA:'paper',CHARAKK_KALARI_V2:'on'};
const buy={symbol:'KITE',shares:1,side:'buy'};
function setup(){
 const db=new DatabaseSync(':memory:');
 db.exec("CREATE TABLE users(id TEXT PRIMARY KEY); INSERT INTO users VALUES('a'),('b'),('c')");
 let now=t+1000,api;
 const restart=(on=true)=>{api=kalariStore(db,{...flags,CHARAKK_ARENA_CLOCK:on?'utc-v1':'off'},()=>now);};
 restart();
 const read=id=>api(id)[1];
 const book=id=>read(id).arena;
 function act(id,kind,extra={},v=read(id)){
  return api(id,{kind,run:v.run,rev:v.rev,...extra});
 }
 function send(id,kind,extra={},v=read(id)){
  return act(id,'arena',{action:{kind,run:v.run,rev:v.arena.rev,...extra}},v)[0];
 }
 function fund(id){
  assert.equal(send(id,'claim',{choice:'cash'}),409);
  act(id,'buy',{symbol:'COVE',shares:12});
  while(!read(id).final)assert.equal(act(id,'next')[0],200);
  assert.equal(send(id,'claim',{choice:'settle'}),200);
  assert.equal(send(id,'claim',{choice:'settle'}),200);
  assert.equal(book(id).cash,56000);
 }
 return {db,restart,read,book,send,fund,at:time=>{now=time;},sweep:()=>api.sweep()};
}

test('one UTC tape, distinct movement, only completed candles of fresh eligible events',()=>{
 const at=time=>timeline(time).quotes.map(q=>q.cents);
 let opposite=false;
 for(let i=0;i<20;i++){
  const a=at(t+i*30000),b=at(t+(i+1)*30000);
  if((a[0]-b[0])*(a[2]-b[2])<0)opposite=true;
 }
 assert.ok(opposite);
 const chart=timeline(t+600000).quotes[0].bars;
 assert.equal(timeline(t+599999).quotes[0].bars.at(-1).endMs,t);
 const prices=Array.from({length:20},(_,i)=>at(t+i*30000)[0]);
 assert.deepEqual(chart.at(-1),{endMs:t+600000,open:prices[0],close:prices.at(-1),low:Math.min(...prices),high:Math.max(...prices)});
 assert.deepEqual(timeline(t+600001).quotes[0].bars,chart);
 assert.ok(!timeline(gap+1200000).quotes[0].bars.some(b=>b.endMs===gap+600000));
});

test('UTC orders settle once at the original event across stale tabs, outages and allocation rollback',()=>{
 const {fund,book,read,send,at,restart,sweep,db}=setup();
 fund('a');fund('b');
 assert.deepEqual(book('a').market,book('b').market);
 const tab=read('a');
 for(const field of [{submittedMs:t},{price:1},{eligible:true},{clock:'manual'}])
  assert.equal(send('a','submit',{...buy,...field}),409);
 assert.equal(send('a','submit',buy,tab),200);
 assert.equal(send('a','submit',buy,tab),409);
 assert.equal(send('a','print'),409);
 assert.equal(book('a').order.submittedMs,t+1000);
 at(t+10000);sweep();assert.ok(book('a').order);
 at(t+20000);assert.ok(book('a').order);
 const cancel=read('a');
 restart(false);at(t+95000);
 assert.equal(send('a','cancel',{},cancel),409);
 const paid=book('a');
 assert.equal(paid.last.filledMs,t+30000);
 assert.equal(paid.last.price,timeline(t+30000).quotes[0].cents);
 assert.equal(paid.cash,56000-paid.last.price);
 assert.deepEqual(paid.positions,{KITE:1});
 assert.deepEqual(book('b').positions,{});
 assert.equal(send('b','submit',buy),200);
 at(t+150000);
 db.exec("CREATE TRIGGER fail BEFORE UPDATE ON arena_sample_book BEGIN SELECT RAISE(ABORT,'write failed');END");
 assert.throws(sweep,/write failed/);
 assert.equal(db.prepare("SELECT cash FROM arena_sample_balance WHERE owner='b'").get().cash,56000);
 db.exec('DROP TRIGGER fail');
 sweep();sweep();
 assert.equal(book('b').last.filledMs,t+120000);
 assert.equal(book('a').cash,paid.cash);
 assert.deepEqual(book('b').positions,{KITE:1});
 fund('c');assert.equal(book('c').market,undefined);
 restart();assert.equal(book('c').market,undefined);
 assert.equal(send('c','submit',buy),200);
 assert.equal(send('c','print'),200);
 assert.equal(book('c').order.submittedMs,0);
});

test('cancel wins before publication, gaps block trades and day orders expire without crossing sessions',()=>{
 const {fund,book,send,at,sweep}=setup();
 fund('a');
 assert.equal(send('a','submit',buy),200);
 at(t+29999);assert.equal(send('a','cancel'),200);
 at(gap-1);assert.equal(book('a').last,null);
 assert.equal(send('a','submit',buy),200);
 at(gap+599999);assert.equal(book('a').market.status,'gap');
 assert.ok(book('a').order);
 assert.ok(book('a').market.quotes.every(q=>q.cents===null));
 assert.equal(send('a','cancel'),200);
 assert.equal(send('a','submit',buy),409);
 assert.equal(resolve({...buy,submittedMs:gap-1},gap+600000).filledMs,gap+600000);
 at(close-1);assert.equal(send('a','submit',buy),200);
 at(close);sweep();
 assert.equal(book('a').market.status,'closed');
 assert.equal(send('a','submit',buy),409);
 at(t+86400000);
 assert.equal(book('a').cash,56000);
 assert.equal(book('a').order,null);
 assert.match(book('a').message,/expired/);
});
