import test from 'node:test';
import assert from 'node:assert/strict';
import {privateIex,regularWindow} from '../lib/market.ts';
import {readFileSync} from 'node:fs';

test('private IEX requires opt-in, owner verification and separate credentials',()=>{
 const env={CHARAKK_IEX_ENABLED:'true',CHARAKK_IEX_KEY:'fixture',CHARAKK_IEX_SECRET:'fixture'};
 assert.equal(privateIex(env,false),null);
 for(const k in env)assert.equal(privateIex({...env,[k]:''},true),null);
 assert.doesNotMatch(readFileSync('vm/dist/client.js','utf8'),/data\.alpaca|APCA-API|CHARAKK_IEX_SECRET/);
 for(const [at,open] of [['2026-01-05T14:30Z',true],['2026-06-01T13:30Z',true],['2026-06-01T20:00Z',false],['2026-06-06T15:00Z',false]])
  assert.equal(regularWindow(Date.parse(at)),open);
});
test('IEX only, read only, no forming candle, coalesced calls, no fallback on failure',async t=>{
 const env={CHARAKK_IEX_ENABLED:'true',CHARAKK_IEX_KEY:'fixture',CHARAKK_IEX_SECRET:'fixture'};
 const read=privateIex(env,true);
 const now=Math.floor(Date.now()/60000)*60000;
 const bar={o:3,h:4,l:1,c:2,v:50,t:new Date(now-60000).toISOString()};
 const calls=t.mock.method(globalThis,'fetch',async(url,options)=>{
  const u=new URL(url),symbol=u.pathname.split('/')[3];
  assert.equal(u.origin,'https://data.alpaca.markets');
  assert.equal(u.searchParams.get('feed'),'iex');
  assert.equal(options.redirect,'error');
  assert.equal(options.method,undefined);
  if(symbol==='MSFT')return new Response(null,{status:429});
  if(u.pathname.endsWith('/snapshot'))return Response.json({symbol,latestTrade:{p:3,x:symbol==='SPY'?'N':'V',t:bar.t}});
  assert.equal(u.pathname,'/v2/stocks/'+symbol+'/bars');
  assert.equal(u.searchParams.get('timeframe'),'1Min');
  return Response.json({symbol,bars:[{...bar,t:new Date(now).toISOString()},{...bar,l:symbol==='NVDA'?5:1}]});
 });
 await assert.rejects(read('../orders'));
 assert.equal(calls.mock.callCount(),0);
 const [a,b]=await Promise.all([read('AAPL'),read('AAPL')]);
 assert.equal(a.source.feed,'IEX');assert.equal(a.source.provider,'Alpaca Basic');
 assert.equal(a.session.zone,'America/New_York');assert.ok(a.freshness.tradeAgeSeconds>=60);
 assert.equal(a.freshness.quoteAgeSeconds,null);
 assert.equal(a.bars.length,1);assert.deepEqual(a.bars,b.bars);
 assert.equal(a.bars[0].close,2);assert.equal(a.quote,null);
 assert.equal(calls.mock.callCount(),2);
 for(const symbol of ['MSFT','SPY','NVDA'])await assert.rejects(read(symbol));
 assert.equal(calls.mock.callCount(),8);
});
