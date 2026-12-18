import test from 'node:test';
import assert from 'node:assert/strict';
import {replayFrame,qualification,promote,clockQuotes} from '../lib/two-mode.mjs';

const account = {cash:5000, deposits:10000, debt:1000, positions:{TEST:{units:1000}}};
const quotes = [{symbol:'TEST',cents:7000}];
const state = {kalari:{id:'run-1',account},ankathattu:null};
const time = '2026-12-18T05:00:00.000Z';

test('replay reveals only priced stocks through the current historical session',()=>{
  const first='2026-10-09', second='2026-10-12';
  const dataset={sessions:[first,second],assets:[
    {symbol:'TEST',name:'Test Fixture',bars:{[first]:100,[second]:105}},
    {symbol:'LATER',name:'Later Fixture',bars:{[second]:110}}]};
  assert.deepEqual(replayFrame(dataset,0),[{symbol:'TEST',name:'Test Fixture',cents:100,history:[100],date:first}]);
  assert.deepEqual(replayFrame(dataset,1)[0].history,[100,105]);
  assert.throws(()=>replayFrame(dataset,2),/Unknown replay/);
});
test('loans and contributions cannot count as profit; exact boundary qualifies',()=>{
  assert.deepEqual(qualification(account,quotes),{netCents:11000,profitCents:1000,returnBasisPoints:1000,eligible:true});
  assert.equal(qualification(account,[{symbol:'TEST',cents:6999}]).eligible,false);
  assert.equal(qualification({...account,cash:10000,deposits:15000},quotes).eligible,false);
  assert.equal(qualification({...account,cash:10000,debt:6000},quotes).returnBasisPoints,1000);
  assert.throws(()=>qualification(account,[]),/no valid current quote/);
});
test('promotion liquidates at quoted prices, settles debt, retains read-only history and cannot credit twice',()=>{
  const next=promote(state,quotes,time);
  assert.equal(next.kalari.closed,true);
  assert.equal(next.kalari.account.cash,0);
  assert.deepEqual(next.kalari.account.positions,{});
  assert.equal(next.kalari.finalAccount.cash,5000);
  assert.equal(next.ankathattu.cash,11000);
  assert.equal(next.ankathattu.qualifyingRunId,'run-1');
  assert.equal(promote(next,quotes,time),next);
  assert.equal(state.kalari.account.cash,5000);
  assert.throws(()=>promote(state,[{symbol:'TEST',cents:6999}],time),/Reach 10%/);
});
test('wall-clock accepts only timestamps at or before now, within a bounded age',()=>{
  assert.deepEqual(clockQuotes([
    {symbol:'OLD',cents:100,asOfMs:899},
    {symbol:'FUTURE',cents:100,asOfMs:1001},
    {symbol:'CURRENT',cents:100,asOfMs:900}],1000,100).map(q=>q.symbol),['CURRENT']);
});
