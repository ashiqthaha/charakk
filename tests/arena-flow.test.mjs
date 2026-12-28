import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paper,setup} from './arena-setup.mjs';

test('three clean days open the arena, and the best of them pays the way in',()=>{
 const {read,book,act,day,send}=setup(),finals=[];
 assert.equal(book().offer,null);assert.equal(book().market,undefined);
 assert.deepEqual(read().path,{days:0,clean:0,entry:3});
 finals.push(day());
 assert.equal(send('a','claim',{run:finals[0].run}),409);
 // Practice and careless days are fine, but neither counts.
 act('a','restart');assert.equal(day().practice,true);
 day('a',{clean:false});
 finals.push(day('a',{symbol:'LUME',shares:1}));
 assert.equal(book().offer,null);assert.equal(read().path.clean,2);
 finals.push(day('a',{symbol:'MOSS'}));
 assert.equal(read().path.clean,3);
 const best=finals.toSorted((a,b)=>b.equity-a.equity)[0],{offer}=book();
 assert.deepEqual([offer.run,offer.total,offer.day],[best.run,best.equity,best.day]);
 // The offer waits. The next day being played does not touch it, and practice can't improve it.
 act('a','new');assert.deepEqual(book().offer,offer);
 act('a','buy',{symbol:'KITE',shares:20,why:'feeling'});assert.deepEqual(book().offer,offer);
 while(!read().final)act('a','next');
 for(let i=0;i<2;i++){act('a','restart');assert.equal(day().practice,true);}
 assert.deepEqual(book().offer,offer);
});
test('entering is one explicit choice, priced by the server',()=>{
 const {db,restart,read,book,act,send,day}=setup();
 const finals=[day(),day('a',{symbol:'LUME',shares:1}),day('a',{symbol:'MOSS'})],{offer}=book();
 const rounds=()=>db.prepare('SELECT saved FROM kalari_rounds ORDER BY round').all(),before=rounds();
 const other=finals.find(f=>f.run!==offer.run).run;
 for(const extra of [{run:other},{run:'made-up'},{},{run:offer.run,total:99900000},{run:offer.run,choice:'cash'}])
  assert.equal(send('a','claim',extra),409);
 assert.equal(book().cash,0);
 // A double click changes nothing the second time.
 for(let i=0;i<2;i++)assert.equal(send('a','claim',{run:offer.run}),200);
 const entered=book();
 assert.equal(entered.cash,offer.total);assert.equal(entered.offer,null);
 assert.deepEqual(entered.positions,{});assert.equal(entered.market.quotes.length,4);
 assert.equal(send('a','claim',{run:other}),409);
 assert.deepEqual(rounds(),before);
 assert.equal(book('b').cash,0);
 // More training never adds money.
 day();day();
 assert.equal(book().cash,offer.total);assert.equal(book().offer,null);
 assert.equal(send('a','claim',{run:read().final.run}),409);
 for(const config of [{},{CHARAKK_SYNTHETIC_ARENA:'on'},{...paper,CHARAKK_IEX_ENABLED:'true'},{...paper,CHARAKK_MARKET_ENABLED:'true'}]){
  restart(config);
  assert.equal(book(),undefined);
  assert.equal(act('a','arena',{action:{kind:'claim',run:offer.run}})[0],409);
 }
 restart();assert.equal(book().cash,offer.total);
});
test('one +10% round from the first rules still opens the arena, and pays for the shares held',()=>{
 const {read,book,act,send,veteran}=setup(),final=veteran('a');
 const offer={run:final.run,round:final.round,day:null,cash:7100,marks:[{symbol:'COVE',shares:12,price:4075}],total:56000};
 assert.deepEqual(book().offer,offer);
 act('a','new');assert.deepEqual(book().offer,offer);
 assert.equal(send('a','claim',{run:final.run}),200);
 assert.equal(book().cash,56000);
 assert.deepEqual(book().receipt.settlement,offer.marks);
 assert.equal(read().path.clean,0);
});
test('a knocked-down player earns a new stake with one new clean day',()=>{
 const {db,read,book,act,send,day,enter}=setup();
 enter();const first=read().final.run;
 const lose=cents=>db.prepare("UPDATE arena_sample_balance SET cash=? WHERE owner='a'").run(cents);
 lose(25000);assert.equal(book().down,false);
 lose(24999);assert.equal(book().down,true);assert.equal(book().offer,null);
 // The old round paid once already, and a careless day earns nothing.
 day('a',{clean:false});
 assert.equal(book().offer,null);assert.equal(send('a','claim',{run:first}),200);assert.equal(book().cash,24999);
 const comeback=day(),{offer}=book();
 assert.equal(offer.run,comeback.run);
 assert.equal(send('a','claim',{run:offer.run}),200);
 const next=book();
 assert.deepEqual([next.cash,next.down,next.falls,next.offer],[offer.total,false,1,null]);
 // The same day never pays twice, even after another fall.
 lose(100);
 assert.equal(book().offer,null);assert.equal(send('a','claim',{run:offer.run}),200);assert.equal(book().cash,100);
 day('a',{symbol:'LUME',shares:1});
 assert.notEqual(book().offer.run,offer.run);
 assert.equal(act('a','new')[0],200);
});
test('clean days from before entering are not a spare life',()=>{
 const {db,read,book,send,day}=setup(),kite=shares=>day('a',{shares});
 // The first day is the best one, so the later two finish after it but before the entry.
 const runs=[day('a',{symbol:'MOSS',shares:12}),kite(1),kite(1)].map(f=>f.run),{offer}=book();
 assert.equal(offer.run,runs[0]);
 assert.equal(send('a','claim',{run:offer.run}),200);
 db.prepare("UPDATE arena_sample_balance SET cash=500 WHERE owner='a'").run();
 assert.equal(book().down,true);assert.equal(book().offer,null);
 for(const run of runs.slice(1))assert.equal(send('a','claim',{run}),409);
 assert.equal(kite(1).clean,true);
 assert.equal(book().offer.run,read().final.run);
});
test('supplied prices, rewards and times are refused everywhere',()=>{
 const {read,act,send,enter}=setup();
 const extras=[{cents:1},{price:1},{eligible:true},{nowMs:0},{submittedMs:0},{clean:true},{step:39}];
 for(const field of extras)
  assert.equal(act('b','buy',{symbol:'KITE',shares:1,why:'trend',...field})[0],422);
 enter();const before=read();
 for(const field of [...extras,{clock:'utc-v1'}])
  assert.equal(send('a','submit',{symbol:'KITE',shares:1,side:'buy',...field}),409);
 for(const kind of ['print','mint','new'])assert.equal(send('a',kind),409);
 assert.deepEqual(read(),before);
});
test('a failed write leaves no half-finished entry',()=>{
 const {db,book,send,veteran}=setup(),{run}=veteran('a');
 db.exec("CREATE TRIGGER fail BEFORE INSERT ON arena_sample_book BEGIN SELECT RAISE(ABORT,'write failed');END");
 assert.throws(()=>send('a','claim',{run}),/write failed/);
 assert.equal(db.prepare('SELECT count(*) AS n FROM arena_sample_claim').get().n,0);
 assert.equal(book().cash,0);
 db.exec('DROP TRIGGER fail');
 assert.equal(send('a','claim',{run}),200);assert.equal(book().cash,56000);
});
