import test from 'node:test';
import assert from 'node:assert/strict';
import {privateHistory} from '../lib/market.ts';

const day={symbol:'AAPL',open:1,high:3,low:1,close:2,volume:100,is_gap:false,timestamp:'2026-03-06T05:00:00Z'};
const next={...day,timestamp:'2026-03-09T04:00:00Z'};
test('private daily chart uses past New York dates, one symbol, no credentials and bounded requests',async t=>{
 t.mock.method(Date,'now',()=>Date.parse('2026-03-10T12:00:00Z'));
 const fetches=t.mock.method(globalThis,'fetch',async(url,opts)=>{
  assert.equal(url,'https://getmarkethistory.com/api/v1/bars/stocks/us/AAPL/1d?start=2026-01-19&end=2026-03-09&format=json');
  assert.equal(opts.redirect,'error');
  assert.equal(opts.headers,undefined);
  return Response.json({bars:[day,next]});
 });
 const read=privateHistory();
 await assert.rejects(read('../AAPL'));
 const data=await read('AAPL');
 assert.equal(data.source,'Market History');
 assert.equal(data.kind,'historical');
 assert.deepEqual(data.bars.map(b=>b.date),['2026-03-06','2026-03-09']);
 assert.equal(data.through,'2026-03-09');
 assert.deepEqual(await read('AAPL'),data);
 await assert.rejects(read('MSFT'),/Cooldown/);
 assert.equal(fetches.mock.callCount(),1);
});
test('unavailable or malformed daily bars never produce fallback values',async t=>{
 t.mock.method(Date,'now',()=>Date.parse('2026-03-10T12:00:00Z'));
 let bars;
 t.mock.method(globalThis,'fetch',async()=>bars?Response.json({bars}):new Response(null,{status:403}));
 await assert.rejects(privateHistory()('AAPL'));
 for(bars of [[],[day,day],[next,day],...[{is_gap:true},{symbol:'MSFT'},{volume:-1},{low:2},{open:null},
  {timestamp:'2026-03-09T00:00:00Z'},{timestamp:'2026-03-10T04:00:00Z'}].map(change=>[{...day,...change}])])
  await assert.rejects(privateHistory()('AAPL'));
});
