import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildReplayMarket } from '../vm/replay-market.mjs';
const date = '2026-12-17';
const ranked = Array.from({length:150}, (_,i) => ({
  issuerId: String(i), symbol: 'T'+i, marketCap: 1000-i, asOf:'2025-12-17'
}));
const sessions = ['2025-12-17','2025-12-18','2026-12-16',date,'2026-12-18'];
const makeBars = dates => dates.flatMap(d => ranked.map(e =>
  ({symbol:e.symbol,date:d,open:10,close:11,high:12,low:9,volume:100})));
const bars = makeBars(sessions);
const fixture = {endDate:date,ranked,sessions,bars};
test('150 companies, inclusive 365 calendar days and bounded sessions', () => {
  const p=buildReplayMarket(fixture);
  assert.equal(p.startDate,'2025-12-18');
  assert.equal(p.sessionCount,3);
  assert.equal(p.universe.length,150);
  assert.equal(p.view(0).history('T0').length,1);
  assert.equal(p.view(2).history('T0').length,3);
  assert.throws(()=>p.view(3));
});
test('unavailable quotes remain unavailable, never backfilled from future', () => {
  const p=buildReplayMarket({...fixture,bars:bars.filter(b=>b.symbol!=='T0'||b.date!=='2025-12-18')});
  assert.equal(p.view(0).quotes.T0,null);
  assert.deepEqual(p.view(0).history('T0'),[]);
});
test('rejects future ranking, incomplete universe, duplicate and invalid bars', () => {
  assert.throws(()=>buildReplayMarket({...fixture,ranked:ranked.map(e=>({...e,asOf:date}))}),/predate/);
  assert.throws(()=>buildReplayMarket({...fixture,ranked:ranked.slice(1)}),/Incomplete/);
  const duplicate=bars.find(b=>b.date===date);
  assert.throws(()=>buildReplayMarket({...fixture,bars:[...bars,duplicate]}),/duplicate/);
  assert.throws(()=>buildReplayMarket({...fixture,bars:[{...duplicate,high:1},...bars]}),/Invalid/);
});
test('counts multiple share classes once', () => {
  const p=buildReplayMarket({...fixture,ranked:[...ranked,{
    issuerId:'0',symbol:'ALT',marketCap:999,asOf:'2025-12-17'
  }]});
  assert.ok(p.universe.includes('T0'));
  assert.ok(!p.universe.includes('ALT'));
});
