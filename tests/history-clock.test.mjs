import test from 'node:test';import assert from 'node:assert/strict';
import {historicalClock,historicalWindow} from '../lib/history-clock.mjs';
test('New York clock respects EST and EDT on the same US session schedule',()=>{
 assert.equal(historicalClock(Date.parse('2025-12-12T14:30:00Z')),'09:30');
 assert.equal(historicalClock(Date.parse('2026-07-10T13:30:00Z')),'09:30');
 assert.equal(historicalClock(Date.parse('2026-07-10T13:30:00Z'),'UTC'),'13:30');
 assert.equal(historicalWindow(Date.parse('2025-12-24T14:30:00Z'),Date.parse('2025-12-24T18:00:00Z')),'09:30–13:00 ET');
});
test('invalid time inputs fail closed',()=>{
 assert.equal(historicalClock(NaN),'—');assert.equal(historicalClock(0,'invalid'),'—');
 assert.equal(historicalWindow(1000,0),null);assert.equal(historicalWindow(0,1,'invalid'),null);
});
