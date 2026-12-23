import {test} from 'node:test';
import assert from 'node:assert/strict';
import {searchHistoricalSymbols,randomHistoricalSession} from '../lib/history-selection.mjs';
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
