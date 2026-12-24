import test from 'node:test';
import assert from 'node:assert/strict';
import {observationPhase as phase} from '../lib/history-objectives.mjs';
const bar={coverage:'traded',candle:{volume:0}}, gap={coverage:'unknown'}, empty={coverage:'no-trades'};
test('a blind impression needs two observations and a later observation for review',()=>{
 for(const key of ['trend','volume','volatility']){
  const mark={step:3};
  assert.equal(phase([bar,empty],key),'waiting');
  assert.equal(phase([bar,gap,bar],key),'observe');
  assert.equal(phase([bar,gap,bar,gap,empty],key,mark),'later');
  assert.equal(phase([bar,gap,bar,empty],key,mark,true),'insufficient');
  assert.equal(phase([bar,gap,bar,empty,bar],key,mark),'review');
  assert.equal(phase([bar],key,mark),'waiting');
  assert.equal(phase([bar,bar],key,null,true),'review');
  assert.equal(phase([gap,empty],key,null,true),'insufficient');
 }
});
test('missing volume never counts as quiet activity',()=>{
 const bars=[bar,{coverage:'traded',candle:{volume:null}}];
 assert.equal(phase(bars,'volume'),'waiting');
 assert.equal(phase(bars,'trend'),'observe');
});
