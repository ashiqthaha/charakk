import {test} from 'node:test';
import assert from 'node:assert/strict';
import {historicalAnatomy} from '../lib/history-anatomy.mjs';
const obs=(open,high,low,close,endMs=1)=>({endMs,coverage:'traded',candle:{open,high,low,close}});
test('up/down candle geometry uses exact cent differences, proportions and direction',()=>{
 const up=historicalAnatomy([obs(10,12,9,11)],1);
 assert.deepEqual(up,{step:1,endMs:1,open:1000,high:1200,low:900,close:1100,range:300,body:100,upper:100,lower:100,change:100,direction:'up',bodyShare:1/3,upperShare:1/3,lowerShare:1/3});
 const down=historicalAnatomy([obs(12,12.10,9,10.20)],1);
 assert.equal(down.change,-180);assert.equal(down.upper,10);assert.equal(down.lower,120);assert.equal(down.body+down.upper+down.lower,down.range);assert.equal(down.direction,'down');
});
test('equal displayed cent precision, zero range, no fractional or synthetic movement',()=>{
 const flat=historicalAnatomy([obs(10.001,10.004,10.001,10.003)],1);
 assert.equal(flat.range,0);assert.equal(flat.body,0);assert.equal(flat.direction,'flat');assert.equal(flat.bodyShare,null);
 const wick=historicalAnatomy([obs(10,11,9,10)],1);assert.equal(wick.bodyShare,0);assert.equal(wick.upperShare,.5);assert.equal(wick.lowerShare,.5);
});
test('gaps, unrevealed intervals, invalid/raw malformed candle rejected',()=>{
 const windows=[obs(10,12,9,11),{coverage:'unknown',candle:null},{coverage:'no-trades',candle:null},obs(15,14,9,12)];
 for(const step of [0,2,3,4,5,NaN,1.5])assert.equal(historicalAnatomy(windows,step),null);
 assert.equal(historicalAnatomy([obs(10,12,9,11)],2),null);
 assert.equal(historicalAnatomy([obs('10',12,9,11)],1),null);
 assert.equal(historicalAnatomy([obs(10,Infinity,9,11)],1),null);
});
