import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {clock,lastPrice,resolve,timeline} from '../vm/arena-timeline.mjs';
import {close,gap,setup,t} from './arena-setup.mjs';

const buy={symbol:'KITE',shares:1,side:'buy'},day=86400000,print=30000;
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,16);
const live=(symbol,time)=>lastPrice(symbol,time,clock);
// The first moment after `from` when a price is at or below a level.
function falls(symbol,level,from){
 for(let time=(Math.floor(from/print)+1)*print;;time+=print)if(live(symbol,time)<=level)return time;
}

test('published tapes never change: accounts settle on them long after the fact',()=>{
 for(const [version,...pins] of [['utc-v1','f294a535ac8ee871','cae7d4a56e27ac07','48eab146124bf4e5'],
  ['utc-v2','e09d3b9a6e6f8e03','63526152e6e26930','05144af3d7e2d95f']])
  assert.deepEqual([t,t+10*3600000,t+40*day].map(time=>
   hash(timeline(time,version).quotes.map(({symbol,bars,cents})=>[symbol,bars,cents]))),pins,version);
});
test('charts hold only finished ten-minute candles, headlines only the last day',()=>{
 const at=time=>timeline(time,clock),prices=Array.from({length:20},(_,i)=>at(t+i*print).quotes[0].cents);
 const chart=at(t+600000).quotes[0].bars;
 assert.equal(at(t+599999).quotes[0].bars.at(-1).endMs,t);
 assert.deepEqual(chart.at(-1),{endMs:t+600000,open:prices[0],close:prices.at(-1),low:Math.min(...prices),high:Math.max(...prices)});
 assert.deepEqual(at(t+600001).quotes[0].bars,chart);
 assert.ok(!at(gap+1200000).quotes[0].bars.some(b=>b.endMs===gap+600000));
 let told=0;
 for(let time=t;time<t+30*day;time+=5*3600000)for(const e of at(time).news){
  assert.ok(e.atMs<=time&&e.atMs>time-day);told++;
 }
 assert.ok(told>20);
});
test('the live price owes nobody anything: a rise is as likely to end as to go on',()=>{
 let same=0,all=0;
 for(let d=0;d<60;d++)for(const symbol of ['KITE','COVE','MOSS','LUME'])for(let hour=1;hour<22;hour++){
  const [a,b,c]=[-1,0,1].map(h=>live(symbol,t+(d-1)*day+(hour+h)*3600000));
  all++;same+=Number((b-a)*(c-b)>0);
 }
 assert.ok(same/all>.44&&same/all<.54,same/all);
});
test('an order fills once, at the first fair print after it, even across stale tabs and outages',()=>{
 const {enter,book,read,send,at,restart,sweep,db}=setup();
 enter('a');enter('b');
 assert.deepEqual(book('a').market,book('b').market);
 const tab=read('a');
 assert.equal(send('a','submit',buy,tab),200);
 // A second click, or another tab, still holds the old revision.
 assert.equal(send('a','submit',buy,tab),409);
 assert.equal(book('a').order.submittedMs,t+1000);
 at(t+10000);sweep();assert.ok(book('a').order);
 at(t+20000);assert.ok(book('a').order);
 const cancel=read('a');
 restart();at(t+95000);
 assert.equal(send('a','cancel',{},cancel),409);
 const paid=book('a');
 assert.equal(paid.last.filledMs,t+30000);
 assert.equal(paid.last.price,live('KITE',t+30000));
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
});
test('cancelling wins before the print, breaks block trades and orders end with their day',()=>{
 const {enter,book,send,at,sweep}=setup();
 enter();
 assert.equal(send('a','submit',buy),200);
 at(t+29999);assert.equal(send('a','cancel'),200);
 at(gap-1);assert.equal(book().last,null);
 assert.equal(send('a','submit',buy),200);
 at(gap+599999);assert.equal(book().market.status,'gap');
 assert.ok(book().order);
 assert.ok(book().market.quotes.every(q=>q.cents===null&&q.lastCents>0));
 assert.equal(send('a','cancel'),200);
 assert.equal(send('a','submit',buy),409);
 assert.equal(resolve({...buy,submittedMs:gap-1},gap+600000,clock).filledMs,gap+600000);
 at(close-1);assert.equal(send('a','submit',buy),200);
 at(close);sweep();
 assert.equal(book().market.status,'closed');
 assert.equal(send('a','submit',buy),409);
 at(t+day);
 assert.equal(book().cash,56000);
 assert.equal(book().order,null);
 assert.match(book().message,/expired/);
});
test('an exit sells by itself at the first print that reaches it, also while nobody is looking',()=>{
 const {enter,book,send,at}=setup();
 enter();
 const now=live('KITE',t);
 for(const exit of [now,now+1,0,-5,1.5,'1900'])assert.equal(send('a','submit',{...buy,shares:10,exit}),409);
 const first=now-20;
 assert.equal(send('a','submit',{...buy,shares:10,exit:first}),200);
 at(t+31000);
 const {cash,last,exits}=book();
 assert.deepEqual(exits,{KITE:{exit:first,from:t+30000}});
 // An exit is a promise: it may be raised, never lowered, and only for shares held.
 assert.equal(send('a','exit',{symbol:'KITE',exit:first-1}),409);
 assert.equal(send('a','exit',{symbol:'COVE',exit:100}),409);
 assert.equal(send('a','exit',{symbol:'KITE',exit:first+1}),200);
 const level=first+1,reached=falls('KITE',level,t+31000);
 at(reached-1);assert.deepEqual(book().positions,{KITE:10});
 at(reached+9*day);
 const sold=book(),price=live('KITE',reached);
 assert.ok(price<=level);
 assert.deepEqual(sold.positions,{});assert.deepEqual(sold.exits,{});
 assert.equal(sold.cash,cash+10*price);
 assert.deepEqual(sold.log[0],{side:'sell',symbol:'KITE',shares:10,price,atMs:reached,auto:true,profit:10*(price-last.price)});
 assert.match(sold.message,/^Your exit sold 10 KITE/);
 at(reached+19*day);assert.equal(book().rev,sold.rev);
});
test('orders and exits missed while away settle in the order they happened',()=>{
 const exit=live('KITE',t)-15,end=falls('KITE',exit,t+print)+day;
 const run=visits=>{
  const {enter,book,send,at}=setup();
  enter();
  assert.equal(send('a','submit',{...buy,shares:5,exit}),200);
  for(let i=1;i<=visits;i++){at(t+1000+Math.floor((end-t)*i/(visits+1)));book();}
  at(end);
  const {positions,cash,log}=book();
  return {positions,cash,log};
 };
 const once=run(0);
 assert.deepEqual(once.log.map(x=>x.side),['sell','buy']);
 // Looking often, or not at all, gives exactly the same result.
 assert.deepEqual(run(300),once);
});
test('accounts from older clocks finish their old business, then join the live market',()=>{
 const old=(id,changes)=>{
  const {db,read}=s,v=read(id).arena;
  db.prepare("UPDATE arena_sample_balance SET cash=? WHERE owner=?").run(50000,id);
  db.prepare('UPDATE arena_sample_book SET saved=? WHERE owner=?').run(JSON.stringify({rev:v.rev,last:null,message:'',...changes}),id);
 },s=setup();
 s.enter('a');s.enter('b');s.enter('c');
 // The hand-cranked clock had no market. Its shares sell at the last price it showed.
 old('a',{tick:8,positions:{KITE:2},order:{...buy,submittedMs:7}});
 const price=1920+Math.round(75*Math.sin(8/4+4)),a=s.book('a');
 assert.equal(a.cash,50000+2*price);
 assert.deepEqual([a.positions,a.order,a.clock,a.tick],[{},null,clock,undefined]);
 assert.match(a.message,/new prices/);
 // The trade itself keeps the reason, because the page lists trades instead of that message.
 assert.deepEqual([a.log.length,a.log[0].side,a.log[0].shares,a.log[0].price,a.log[0].auto],[1,'sell',2,price,'moved']);
 // The first live clock settles a waiting order on its own prices first.
 old('b',{clock:'utc-v1',positions:{},order:{...buy,submittedMs:t+1000}});
 assert.equal(s.book('b').clock,'utc-v1');assert.ok(s.book('b').order);
 s.at(t+45000);
 const b=s.book('b'),bought=lastPrice('KITE',t+30000,'utc-v1'),sold=lastPrice('KITE',t+45000,'utc-v1');
 assert.equal(b.clock,clock);assert.deepEqual(b.positions,{});
 assert.equal(b.cash,50000-bought+sold);
 assert.deepEqual(b.log.map(x=>[x.side,x.price]),[['sell',sold],['buy',bought]]);
 // Nothing disappears without a word, not even an order that never went in.
 old('a',{tick:8,positions:{},order:{...buy,submittedMs:7}});
 assert.equal(s.book('a').message,'The arena has new prices. Your waiting order was cancelled.');
 // Nothing else is worth guessing about.
 old('c',{clock:'utc-v9',positions:{},order:null});
 assert.throws(()=>s.read('c'),/Unsupported simulation clock/);
});
