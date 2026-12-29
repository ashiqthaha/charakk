import test from 'node:test';
import assert from 'node:assert/strict';
import {apply,companies,initial,jumpOn,limit,reached,replayQuotes,sleeper} from '../lib/lab.ts';
import {yearNews} from '../vm/kalari-days.mjs';
import {easternDay,market} from '../lib/market.ts';
const day='2026-12-14';
function run(a,kind,extra={},id=crypto.randomUUID(),mode='replay',quotes=replayQuotes(a.day)) {return apply(a,mode,{kind,id,...extra},quotes,day);}
test('virtual contribution is separate from returns and can only be made once a session',()=>{
 const a=run(initial(),'deposit',{},'one');
 assert.equal(a.cash,55000);assert.equal(a.deposits,55000);
 assert.equal(run(a,'deposit',{},'one'),a);
 assert.throws(()=>run(a,'deposit'),/already/);
 const b=run(run(a,'next'),'deposit');assert.equal(b.cash,60000);
});
test('replay opens with a full chart without moving any session price',()=>{
 for(const [day,cents] of [[1,[9170,14046,3846,5200,9994]],[2,[9134,13979,3874,5144,10098]],[40,[9412,14031,3706,5029,10382]],[252,[13497,18059,4299,5566,12824]]]){
  const quotes=replayQuotes(day);
  assert.deepEqual(quotes.map(q=>q.cents),cents);
  for(const q of quotes){assert.equal(q.history.length,32);assert.equal(q.history.at(-1),q.cents);assert.ok(q.history.every(p=>p>=400));}
 }
});
test('each new year draws its own prices, and starting over is one clean step',()=>{
 // Accounts from before years existed stay on the first published prices.
 assert.deepEqual(replayQuotes(40),replayQuotes(40,0));
 for(const [season,day,cents] of [[1,1,[1974,3511,1267,2682,9959]],[1,252,[2740,2933,1706,5099,13645]],[2,60,[1912,3871,1365,2753,10395]],[3,252,[1367,3496,709,2999,8369]]])
  assert.deepEqual(replayQuotes(day,season).map(q=>q.cents),cents);
 const a=initial(),quotes=replayQuotes(1,a.season);
 assert.equal(a.season,1);
 const played=run(run(run(a,'buy',{symbol:'KITE',quantity:'2',quoteCents:quotes[0].cents},'one','replay',quotes),'borrow'),'next');
 const fresh=run(played,'restart',{},'again');
 assert.deepEqual({...fresh,log:[]},{...initial(2),ids:['again']});
 // A double click, or a retry, does not skip a year.
 assert.equal(run(fresh,'restart',{},'again'),fresh);
 const {season,...old}=initial();
 assert.equal(run(old,'restart').season,1);
 assert.throws(()=>run(a,'restart',{},'abc','daily',[]),/simulator/);
});
test('a drawn year hides no pattern: yesterday says nothing about tomorrow',()=>{
 let same=0,all=0;
 for(let season=1;season<=12;season++)for(let day=30;day<=250;day+=30){
  for(const {history} of replayQuotes(day,season))for(let i=2;i<history.length;i++){
   const before=history[i-1]-history[i-2],after=history[i]-history[i-1];
   all++;same+=Number(before*after>0);
  }
 }
 // Prices drift up a little, so slightly more than half is honest.
 assert.ok(same/all>.45&&same/all<.57,same/all);
});
test('fractional trades and basis, plus cash and short limits',()=>{
 const a=initial(), q=replayQuotes(1)[0], order={symbol:q.symbol,quantity:'0.5',quoteCents:q.cents};
 const b=run(a,'buy',order);assert.equal(b.positions[q.symbol].units,500);assert.equal(b.cash,50000-Math.ceil(q.cents/2));
 const c=run(b,'sell',order);assert.equal(c.cash,50000-Math.ceil(q.cents/2)+Math.floor(q.cents/2));assert.equal(Object.keys(c.positions).length,0);
 assert.throws(()=>run(a,'sell',order),/own/);
 assert.throws(()=>run(a,'buy',{...order,quantity:'10000'}),/enough/);
 assert.throws(()=>run(a,'buy',{...order,quoteCents:1}),/changed/);
 assert.throws(()=>run(a,'buy',{...order,quantity:'0.0001'}),/decimals/);
});
test('loan principal is not profit; interest accrues only in replay and repayment is recorded',()=>{
 const b=run(initial(),'borrow');
 assert.equal(b.cash-b.debt-b.deposits,0);
 assert.throws(()=>run(b,'borrow'),/Repay/);
 const c=run(b,'next');
 assert.equal(c.debt,10020);assert.equal(c.cash-c.debt-c.deposits,-20);
 const d=run(c,'repay');assert.equal(d.debt,0);assert.equal(d.cash,49980);
 assert.throws(()=>run(d,'borrow',{},'abc','daily',[]),/replay only/);
});
test('daily mode does not trade a missing quote or advance a fictional clock',async()=>{
 assert.throws(()=>run(initial(),'buy',{symbol:'AAPL',quantity:'1',quoteCents:1},'abc','daily',[]),/available/);
 assert.throws(()=>run(initial(),'next',{},'abc','daily',[]),/final/);
 assert.equal(easternDay(new Date('2026-12-14T03:00:00Z')),'2026-12-13');
 assert.deepEqual((await market({})).quotes,[]);
});
test('licensed feed integration consumes completed and not stale quote bars',async()=>{
 const f=globalThis.fetch;
 let fetched=false;
 globalThis.fetch=async url=>{
  assert.match(String(url),/data.alpaca.markets\/v2\/stocks\/bars/);fetched=true;
  return new Response(JSON.stringify({bars:{SPY:[{t:new Date(Date.now()-2*864e5).toISOString(),c:500},{t:new Date(Date.now()+2*864e5).toISOString(),c:999}],QQQ:[{t:new Date(Date.now()-9*864e5).toISOString(),c:450}]}}));
 };
 try {const m=await market({CHARAKK_MARKET_ENABLED:'true',ALPACA_DATA_KEY:'test',ALPACA_DATA_SECRET:'test'});assert.ok(fetched);assert.deepEqual(m.quotes.map(x=>[x.symbol,x.cents]),[['SPY',50000]]);}finally{globalThis.fetch=f;}
});
test('account key isolates users and modes and version check rejects stale writes',async()=>{
 const {DatabaseSync}=await import('node:sqlite');
 const {readFileSync}=await import('node:fs');
 const db=new DatabaseSync(':memory:');
 db.exec(readFileSync(new URL('../drizzle/0000_charakk.sql',import.meta.url),'utf8'));
 const create=db.prepare('INSERT OR IGNORE INTO practice_account(owner,mode,saved) VALUES(?,?,?)');
 create.run('person-a','replay','original');create.run('person-b','replay','other');create.run('person-a','daily','daily');
 const save=db.prepare('UPDATE practice_account SET saved=?,rev=rev+1 WHERE owner=? AND mode=? AND rev=?');
 assert.equal(save.run('updated','person-a','replay',0).changes,1);
 assert.equal(save.run('stale','person-a','replay',0).changes,0);
 assert.deepEqual(db.prepare('SELECT saved FROM practice_account ORDER BY owner,mode').all().map(x=>x.saved),['daily','updated','other']);
 db.close();
});
test('position fills use execution prices, preserve plans on partial sales and clear on exit',()=>{
 const buy=(a,quantity)=>run(a,'buy',{symbol:'JOLT',quantity,quoteCents:replayQuotes(a.day)[0].cents});
 const first=buy(initial(),'0.333'), price=replayQuotes(1)[0].cents;
 const plan={symbol:'JOLT',stop:price-1,target:price+500};
 const saved=run(first,'plan',plan);
 assert.equal(saved.cash,first.cash);
 assert.throws(()=>run(saved,'plan',{...plan,stop:plan.target}),/below/);
 assert.throws(()=>run(saved,'plan',{...plan,target:1.2}),/level/);
 assert.throws(()=>run(initial(),'plan',plan),/position/);
 const second=buy(run(saved,'next'),'1.25'), mark=replayQuotes(2)[0].cents;
 const basis=Math.ceil(price*333/1000)+Math.ceil(mark*1250/1000);
 assert.equal(second.positions.JOLT.cost,basis);
 assert.deepEqual(second.positions.JOLT.buys.map(f=>[f.units,f.price]),[[1250,mark],[333,price]]);
 const sell=(a,quantity)=>run(a,'sell',{symbol:'JOLT',quantity,quoteCents:mark});
 const partial=sell(second,'0.5');
 assert.equal(partial.positions.JOLT.cost,basis-Math.round(basis*500/1583));
 assert.equal(partial.positions.JOLT.plan.stop,price-1);
 assert.equal(run(partial,'plan',{symbol:'JOLT'}).positions.JOLT.plan,undefined);
 assert.equal(buy(sell(partial,'1.083'),'1').positions.JOLT.plan,undefined);
 delete first.positions.JOLT.buys;
 const legacy=buy(first,'1').positions.JOLT;
 assert.equal(legacy.buys.length,1);assert.equal(legacy.incomplete,true);
});
// A year on its own prices, the way the server plays it.
const year=(a,kind,extra={})=>run(a,kind,extra,crypto.randomUUID(),'replay',replayQuotes(a.day,a.season));
const price=(a,symbol)=>replayQuotes(a.day,a.season).find(q=>q.symbol===symbol).cents;
test('a drawn year trades the companies of the training days, and a basket of all four',()=>{
 assert.deepEqual(replayQuotes(1).map(q=>q.symbol),['JOLT','LUMA','ROOT','BOND','WIDE']);
 for(const day of [1,90,limit]){
  const quotes=replayQuotes(day,1);
  assert.deepEqual(quotes.map(q=>q.symbol),[...companies.map(c=>c[0]),'WIDE']);
  assert.ok(quotes.every(q=>q.history.length===32&&q.history.at(-1)===q.cents));
  // The same money in each company at its first price.
  assert.equal(quotes[4].cents,Math.round(companies.reduce((sum,[,,start],i)=>sum+2500*quotes[i].cents/start,0)));
  // The Sleeper bought all four on day 1.
  const first=replayQuotes(1,1);
  assert.equal(sleeper(day,1),Math.round(companies.reduce((sum,_,i)=>sum+(quotes[i].cents/first[i].cents-1)*2500,0)));
 }
 assert.equal(sleeper(1,1),0);
});
test('a buy can bring its exit, and money and promise are saved together',()=>{
 const a=initial(),cents=price(a,'KITE'),order={symbol:'KITE',quantity:'2.5',quoteCents:cents};
 const b=year(a,'buy',{...order,stop:cents-60});
 assert.deepEqual(b.positions.KITE.plan,{stop:cents-60});
 assert.equal(b.cash,50000-Math.ceil(cents*2.5));
 for(const stop of [cents,cents+1,0,-5,12.5,'100'])assert.throws(()=>year(a,'buy',{...order,stop}),/exit must be below/);
 // Buying more keeps the promise. A goal stays above the exit.
 assert.deepEqual(year(b,'buy',order).positions.KITE.plan,{stop:cents-60});
 const c=year(b,'plan',{symbol:'KITE',stop:cents-60,target:cents-10});
 assert.throws(()=>year(c,'buy',{...order,stop:cents-10}),/exit must be below/);
 assert.deepEqual(year(c,'buy',{...order,stop:cents-30}).positions.KITE.plan,{stop:cents-30,target:cents-10});
});
test('at an exit or a goal you sell or decide to hold, and holding spends only that level',()=>{
 let a=year(initial(),'buy',{symbol:'KITE',quantity:'4',quoteCents:price(initial(),'KITE')});
 assert.throws(()=>year(a,'hold',{symbol:'KITE'}),/nothing to decide/);
 assert.throws(()=>year(a,'hold',{symbol:'COVE'}),/nothing to decide/);
 const now=price(a,'KITE');
 a=year(a,'plan',{symbol:'KITE',stop:now,target:now+900});
 assert.equal(reached(a.positions.KITE,now),'stop');
 a=year(a,'hold',{symbol:'KITE'});
 assert.deepEqual(a.positions.KITE.plan,{target:now+900});
 assert.match(a.log[0].label,/^Broke your word and held KITE past \$/);
 assert.equal(reached(a.positions.KITE,now),undefined);
 a=year(a,'plan',{symbol:'KITE',target:now});
 assert.equal(reached(a.positions.KITE,now),'target');
 a=year(a,'hold',{symbol:'KITE'});
 assert.equal(a.positions.KITE.plan,undefined);assert.match(a.log[0].label,/^Let KITE run past your goal of \$/);
 assert.equal(a.cash+Math.ceil(now*4),50000);
});
test('the trade list keeps trades: quiet days leave no line, and a sale says what it made',()=>{
 let a=year(initial(),'buy',{symbol:'LUME',quantity:'3',quoteCents:price(initial(),'LUME')});
 for(let i=0;i<200;i++)a=year(a,'next');
 assert.equal(a.day,201);assert.equal(a.log.length,1);assert.match(a.log[0].label,/^Bought 3 LUME at \$/);
 const cost=a.positions.LUME.cost,cents=price(a,'LUME');
 a=year(a,'sell',{symbol:'LUME',quantity:'3',quoteCents:cents});
 assert.equal(a.log[0].profit,cents*3-cost);assert.equal(a.realized,cents*3-cost);
 // Interest costs money, so it is worth a line.
 a=year(year(a,'borrow'),'next');
 assert.match(a.log[0].label,/^Loan interest of \$0\.20/);
});
test('every shock in a year has a headline, and no headline comes early',()=>{
 let shocks=0,quiet=0;
 for(let season=1;season<=4;season++){
  for(let day=1;day<=limit;day++)for(const [i,[symbol]] of companies.entries())if(jumpOn(season,i,day)){
   shocks++;
   assert.ok(yearNews(season,day).some(e=>e.day===day&&e.symbol===symbol),season+' '+day+' '+symbol);
   assert.ok(!yearNews(season,day-1).some(e=>e.day>=day));
  }
  for(let day=1;day<=limit;day+=7){
   const news=yearNews(season,day);
   quiet+=Number(!news.length);
   assert.ok(news.every(e=>e.day<=day&&e.day>day-31&&typeof e.text==='string'&&e.text));
   assert.equal(new Set(news.map(e=>e.text)).size,news.length,'the same headline twice in a month');
  }
 }
 assert.ok(shocks>10);
 // The first published year had no headlines.
 assert.deepEqual(yearNews(0,100),[]);
});
