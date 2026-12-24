import {test} from 'node:test';
import assert from 'node:assert/strict';
import {historicalSpan} from '../lib/history-span.mjs';
const w=(step,coverage,candle=null)=>({startMs:(step-1)*600000,endMs:step*600000,coverage,candle});
const c=(open,high,low,close)=>({open,high,low,close});
const rows=[w(1,'traded',c(10,12,9,11)),w(2,'unknown'),w(3,'no-trades'),w(4,'traded',c(12,14,10,13.126)),w(5,'traded',c(14,15,11,12))];
test('compares revealed closes and observed envelope, flags coverage separately',()=>{
 assert.deepEqual(historicalSpan(rows,1,4),{a:1,b:4,aEnd:600000,bEnd:2400000,aClose:1100,bClose:1313,elapsedMinutes:30,change:213,changeShare:213/1100,observed:2,unknown:1,noTrades:1,high:1400,low:900,range:500});
 assert.equal(historicalSpan(rows,4,5).change,-113);
});
test('no measurement from future, reversed, same, or unobserved endpoints',()=>{
 for(const [a,b] of [[1,1],[4,1],[1,2],[2,4],[1,3],[1,6],[0,4],[1,4.5]])assert.equal(historicalSpan(rows,a,b),null);
 assert.equal(historicalSpan(rows.slice(0,3),1,4),null);
});
test('reject invalid intermediary, impossible timing, or fabricated gaps',()=>{
 for(const change of [{...rows[1],candle:c(10,10,10,10)},{...rows[1],coverage:'traded',candle:c(10,9,8,10)},{...rows[1],startMs:1},{...rows[1],endMs:1200001}]){
  assert.equal(historicalSpan([rows[0],change,...rows.slice(2)],1,4),null);
 }
});
test('cent-rounded zero baseline has no percentage; shortened final interval uses real time',()=>{
 const short=[w(1,'traded',c(.001,.004,.001,.003)),{...w(2,'traded',c(.002,.006,.001,.006)),endMs:900000}];
 const r=historicalSpan(short,1,2);assert.equal(r.change,1);assert.equal(r.changeShare,null);assert.equal(r.elapsedMinutes,5);
});
