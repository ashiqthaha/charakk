import {test} from 'node:test';
import assert from 'node:assert/strict';
import {revealedVolume,displayHistoricalVolume} from '../lib/history-volume.mjs';
test('observed volume uses only the supplied revealed intervals and no fabricated gaps',()=>{
 const rows=[
  {endMs:1,coverage:'traded',candle:{volume:50}},
  {endMs:2,coverage:'unknown',candle:null},
  {endMs:3,coverage:'no-trades',candle:null},
  {endMs:4,coverage:'traded',candle:{volume:0}},
  {endMs:5,coverage:'traded',candle:{volume:75.5}},
 ];
 assert.deepEqual(revealedVolume(rows.slice(0,3)),{rows:[{endMs:1,coverage:'traded',volume:50},{endMs:2,coverage:'unknown',volume:null},{endMs:3,coverage:'no-trades',volume:null}],max:50,observed:1});
 assert.equal(revealedVolume(rows).max,75.5);
 assert.equal(revealedVolume(rows).observed,3);
 assert.equal(revealedVolume(rows).rows[3].volume,0);
 assert.equal(displayHistoricalVolume(2000.5),'2,000.5');
 assert.equal(displayHistoricalVolume(null),'—');
});
test('invalid volume cannot masquerade as an observed zero or a volume bar',()=>{
 const rows=[NaN,Infinity,-1,'99',null].map((v,i)=>({endMs:i,coverage:'traded',candle:{volume:v}}));
 const got=revealedVolume(rows);assert.equal(got.observed,0);assert.equal(got.max,0);
 assert(got.rows.every(r=>r.coverage==='unknown'&&r.volume===null));
 assert.equal(revealedVolume(new Array(145)),null);
 assert.equal(displayHistoricalVolume('100'),'—');
});
