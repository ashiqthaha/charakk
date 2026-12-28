import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {kalariStore} from '../vm/kalari.mjs';
import {qualification} from '../lib/qualification.mjs';
import {syntheticArenaBank} from '../vm/arena-bank.mjs';

function setup(){
  const db=new DatabaseSync(':memory:');
  db.exec("PRAGMA foreign_keys=ON; CREATE TABLE users(id TEXT PRIMARY KEY); INSERT INTO users VALUES('a'),('b');");
  kalariStore(db);
  const save=db.prepare('INSERT INTO kalari_rounds VALUES(?,?,?,?)');
  const add=(run,cash,{owner='a',n=1,result=cash===null?null:
    qualification({cash,deposits:50000,debt:0,positions:{}},[]),missing=[],withdrawn=0}={})=>{
    const v={run,cash,result,missing,withdrawn};
    save.run(owner,n,run,JSON.stringify(v));return v;
  };
  return {db,add,bank:syntheticArenaBank(db)};
}
const ready={arenaReady:true};
test('a finished round at exactly 10% can move chosen paper cash once without altering its score',()=>{
  const {db,add,bank}=setup(); const original=add('edge',55000);
  assert.equal(bank.claim('a','edge',10000).reason,'arena-locked');
  assert.equal(bank.claim('b','edge',10000,ready).reason,'round-unavailable');
  assert.deepEqual(bank.claim('a','edge',10000,ready),{ok:true,run:'edge',amount:10000,repeated:false});
  assert.equal(syntheticArenaBank(db).claim('a','edge',10000,ready).repeated,true);
  assert.equal(bank.claim('a','edge',10001,ready).reason,'already-claimed');
  assert.equal(bank.cash('a'),10000);assert.equal(bank.cash('b'),0);
  assert.deepEqual(JSON.parse(db.prepare('SELECT saved FROM kalari_rounds').get().saved),original);
  db.close();
});
test('below threshold, missing marks, legacy withdrawals and excessive amounts cannot credit cash',()=>{
  const {db,add,bank}=setup();
  add('low',54999);
  add('missing',55000,{n:2,missing:['TEST']});
  add('no-score',55000,{n:3,result:null});
  add('legacy',55000,{n:4,withdrawn:1});
  add('qualified',55000,{n:5});
  for(const run of ['low','missing','no-score','legacy'])
    assert.equal(bank.claim('a',run,10000,ready).reason,'round-not-qualified');
  assert.equal(bank.claim('a','qualified',55001,ready).reason,'insufficient-cash');
  assert.equal(bank.cash('a'),0); db.close();
});
test('a clean day qualifies without a profit, practice never does, and shares need a verified close',()=>{
  const {db}=setup();
  const save=(run,n,extra)=>db.prepare('INSERT INTO kalari_rounds VALUES(?,?,?,?)').run('a',n,run,JSON.stringify({run,cash:20000,equity:49000,
    positions:{KITE:{units:10000}},missing:[],withdrawn:0,practice:false,clean:true,result:{netCents:49000,eligible:false},...extra}));
  save('careless',1,{clean:false,result:{netCents:60000,eligible:true}});
  save('practice',2,{practice:true});
  save('clean',3,{});
  const marks=[{symbol:'KITE',price:2900,shares:10}],settle={...ready,liquidate:true};
  const trusted=syntheticArenaBank(db,()=>marks);
  for(const run of ['careless','practice'])assert.equal(trusted.claim('a',run,49000,settle).reason,'round-not-qualified');
  // Without a server-side price for every share there is nothing to pay out.
  assert.equal(syntheticArenaBank(db).claim('a','clean',49000,settle).reason,'unverified-close');
  assert.equal(trusted.claim('a','clean',50000,settle).reason,'invalid-settlement');
  assert.equal(trusted.claim('a','clean',49000,settle).repeated,false);
  assert.equal(trusted.cash('a'),49000);
  assert.deepEqual(trusted.last('a').settlement,marks);
  db.close();
});
test('a failed credit rolls back the receipt so a retry can complete exactly once',()=>{
  const {db,add,bank}=setup();add('retry',55000);
  db.exec("CREATE TRIGGER fail_credit BEFORE INSERT ON arena_sample_balance BEGIN SELECT RAISE(ABORT,'credit failed'); END;");
  assert.throws(()=>bank.claim('a','retry',4200,ready),/credit failed/);
  assert.equal(db.prepare('SELECT count(*) AS n FROM arena_sample_claim').get().n,0);
  db.exec('DROP TRIGGER fail_credit');
  assert.equal(bank.claim('a','retry',4200,ready).repeated,false);
  assert.equal(bank.cash('a'),4200);db.close();
});
