import {test} from 'node:test';
import assert from 'node:assert/strict';
import {filterSessionDates,searchHistoricalSymbols,randomHistoricalSession,randomHistoricalInstrument,validBlindSessionList} from '../lib/history-selection.mjs';
test('case-insensitive instrument search keeps selection without silent replay reset',()=>{
 const rows=[{symbol:'AAPL'},{symbol:'AMD'},{symbol:'MSFT'}];
 assert.deepEqual(searchHistoricalSymbols(rows,' ms ','AAPL'),{count:1,options:[rows[0],rows[2]]});
 assert.deepEqual(searchHistoricalSymbols(rows,'not found','AAPL'),{count:0,options:[rows[0]]});
 assert.deepEqual(searchHistoricalSymbols(rows,'a','AAPL'),{count:2,options:rows.slice(0,2)});
 assert.deepEqual(searchHistoricalSymbols(rows,'','AAPL'),{count:3,options:rows});
});
test('random session chooses a different exact ID; no price content or implicit data changes',()=>{
 const a=[{sha256:'a'},{sha256:'b'},{sha256:'c'}];assert.equal(randomHistoricalSession(a,'b',()=>0),'a');
 assert.equal(randomHistoricalSession(a,'b',()=>.999),'c');
 assert.equal(randomHistoricalSession([a[0]],'a'),null);
 assert.throws(()=>randomHistoricalSession(a,'b',()=>1));
});

test('blind drill chooses only instruments with available sessions and avoids the current instrument',()=>{
 const rows=[{symbol:'AAPL',count:1},{symbol:'MSFT',count:4},{symbol:'AMD',count:8},{symbol:'EMPTY',count:0}];
 assert.equal(randomHistoricalInstrument(rows,'AAPL',()=>0),'MSFT');
 assert.equal(randomHistoricalInstrument(rows,'AAPL',()=>.999),'AMD');
 assert.equal(randomHistoricalInstrument([rows[0]],'AAPL',()=>0),'AAPL');
 assert.equal(randomHistoricalInstrument([rows[3]],null,()=>0),null);
 assert.throws(()=>randomHistoricalInstrument(rows,'AAPL',()=>1));
});

test('blind metadata fails closed on a wrong instrument, invalid time, or duplicate session',()=>{
 const row={symbol:'AAPL',sha256:'a'.repeat(64),exchange:'IEX',openMs:1000000,closeMs:2000000};
 assert.equal(validBlindSessionList([row],'AAPL'),true);
 assert.equal(validBlindSessionList([],'AAPL'),true);
 for(const rows of [null,[{...row,symbol:'MSFT'}],[{...row,sha256:'bad'}],[{...row,closeMs:1}],[row,row]])assert.equal(validBlindSessionList(rows,'AAPL'),false);
});

test('UTC dates match metadata only, keeping order, gaps and exact tape identities',()=>{
 const rows=['2024-03-01','2024-02-29','2024-02-29','2023-12-31'].map((d,i)=>Object.freeze({
  openMs:Date.parse(d+'T00:01:00Z'),sha256:String(i),get bars(){throw Error('No tape reads');}
 }));
 const filter=options=>filterSessionDates(rows,options).matches;
 assert.deepEqual(filter({query:' 2024 '}),rows.slice(0,3));
 assert.deepEqual(filter({query:'2024-02'}),rows.slice(1,3));
 assert.deepEqual(filter({query:'2024-02-29'}),rows.slice(1,3));
 assert.deepEqual(filter({query:'2024-02-28'}),[]);
 assert.deepEqual(filter({from:'2024-02-29',through:'2024-03-01'}),rows.slice(0,3));
 assert.deepEqual(filter({from:'2024-02-29',through:'2024-02-29'}),rows.slice(1,3));
 assert.deepEqual(filter({through:'2023-12-31'}),rows.slice(3));
 assert.deepEqual(filter({from:'2024-03-01'}),rows.slice(0,1));
 assert.deepEqual(filter({}),rows);
 for(const options of [{query:'2023-02-29'},{query:'2024-13'},{query:'2024-02-30'},
  {through:'2024-02'},{from:'2024-03-01',through:'2024-02-29'}]){
  assert.ok(filterSessionDates(rows,options).error);
  assert.deepEqual(filter(options),[]);
 }
});
