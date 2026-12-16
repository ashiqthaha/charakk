import test from 'node:test';
import assert from 'node:assert/strict';
import {replayQuotes,limit} from '../lib/lab.ts';
import {replayCandles} from '../lib/candles.ts';

test('candles join replay closes across every session without changing quotes',()=>{
 let previous=[8875,14245,3840,5200,10100];
 for(let day=1;day<=limit;day++){
  const quotes=replayQuotes(day);
  quotes.forEach((q,i)=>{
   const original=structuredClone(q);
   const bars=replayCandles(q,day);
   assert.equal(bars.length,16);
   assert.equal(bars[0].open,previous[i]);
   bars.forEach(({open,high,low,close},j)=>{
    assert.ok([open,high,low,close].every(v=>Number.isSafeInteger(v)&&v>0));
    assert.ok(low<=Math.min(open,close)&&high>=Math.max(open,close));
    if(j)assert.equal(open,bars[j-1].close);
   });
   assert.equal(bars.at(-1).close,q.cents);
   assert.deepEqual(q,original);
   assert.deepEqual(replayCandles({...q,history:q.history.slice(-2)},day),bars);
  });
  previous=quotes.map(q=>q.cents);
 }
});
