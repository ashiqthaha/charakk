import {test} from 'node:test';
import assert from 'node:assert/strict';
import {tenMinuteCandles} from '../vm/intraday-market.mjs';
const min=60_000, openMs=Date.UTC(2026,11,17,14,30);
const closeMs=openMs+390*min;
const session={openMs,closeMs};
const series=Array.from({length:21},(_,i)=>({
  startMs:openMs+i*min,open:20+i,high:22+i,low:19+i,close:21+i,volume:i+1
}));
test('10 minutes of open-high-low-close-volume, independent of input order',()=>{
  const [x]=tenMinuteCandles([...series].reverse(),session,openMs+10*min);
  assert.equal(x.startMs,openMs);
  assert.equal(x.endMs,openMs+10*min);
  assert.deepEqual(x.candle,{open:20,high:31,low:19,close:30,volume:55});
  assert.equal(x.complete,true);
});
test('unclosed future candles never appear',()=>{
  assert.equal(tenMinuteCandles(series,session,openMs+9*min+59_999).length,0);
  assert.equal(tenMinuteCandles(series,session,openMs+19*min).length,1);
  assert.equal(tenMinuteCandles(series,session,openMs+20*min).length,2);
});
test('empty and incomplete buckets stay explicit, not interpolated',()=>{
  const [first,second]=tenMinuteCandles(series.slice(12),session,openMs+20*min);
  assert.equal(first.candle,null);
  assert.equal(second.complete,false);
  assert.equal(second.candle.open,32);
});
test('conforms to shortened sessions and never includes postmarket',()=>{
  const early={openMs,closeMs:openMs+15*min};
  const bars=tenMinuteCandles(series,early,closeMs);
  assert.equal(bars.length,2);
  assert.equal(bars[1].candle.close,35);
  assert.equal(bars[1].endMs,early.closeMs);
  assert.equal(bars[1].complete,true);
});
test('invalid OHLC and duplicate timestamps fail closed',()=>{
  assert.throws(()=>tenMinuteCandles([...series,series[0]],session,closeMs),/Duplicate/);
  assert.throws(()=>tenMinuteCandles([{...series[0],high:0}],session,closeMs),/invalid/);
});
