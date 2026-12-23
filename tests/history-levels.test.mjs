import {test} from 'node:test';
import assert from 'node:assert/strict';
import {historicalLevel,visibleHistoricalLevels,addHistoricalLevel} from '../lib/history-levels.mjs';
const observed=(endMs,open,high,low,close)=>({endMs,coverage:'traded',candle:{open,high,low,close}});
const windows=[observed(1,10,12,9,11),{endMs:2,coverage:'unknown',candle:null},observed(3,11,14,10,13),observed(4,13,15,12,14)];
test('only observed and revealed price field may be marked',()=>{
 assert.deepEqual(historicalLevel(windows,1,'close'),{step:1,field:'close',price:11,id:'1:close',endMs:1});
 for(const [step,field] of [[0,'close'],[2,'high'],[5,'low'],[1,'volume'],[1.5,'open']])assert.equal(historicalLevel(windows,step,field),null);
 assert.equal(historicalLevel(windows.slice(0,2),3,'high'),null);
});
test('max three, duplicate displayed price excluded, rewind hides later marks',()=>{
 let levels=addHistoricalLevel([],windows,1,'close');
 assert.equal(addHistoricalLevel(levels,windows,3,'open'),levels);
 levels=addHistoricalLevel(levels,windows,3,'high');
 levels=addHistoricalLevel(levels,windows,4,'high');
 assert.equal(addHistoricalLevel(levels,windows,1,'low'),levels);
 assert.deepEqual(visibleHistoricalLevels(levels,windows.slice(0,2)),[levels[0]]);
 assert.deepEqual(visibleHistoricalLevels(levels,windows),levels);
 assert.deepEqual(visibleHistoricalLevels(levels,[observed(1,10,12,9,10.5)]),[]);
 assert.deepEqual(visibleHistoricalLevels([{...levels[0],price:1000}],windows),[]);
});
