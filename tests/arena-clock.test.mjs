import {test} from 'node:test';
import assert from 'node:assert/strict';
import {paperFill,publishedThrough} from '../lib/arena-clock.mjs';
import {tenMinuteCandles} from '../vm/intraday-market.mjs';

const utc=Date.parse, minute=60_000;
const session=(day,open,close)=>({openMs:utc(day+'T'+open+'Z'),closeMs:utc(day+'T'+close+'Z')});
const eve=session('2026-12-24','14:30','18:00');
const nearClose={session:eve,nowMs:eve.closeMs-1,venueStatus:'open',openSinceMs:eve.openMs,feedStatus:'healthy-realtime',
  maxAgeMs:minute,order:{symbol:'TEST',submittedMs:eve.closeMs-minute},
  trade:{symbol:'TEST',timeMs:eve.closeMs-1000,priceCents:2499,eligible:true}};

test('early close and an absent holiday session prevent a fill even with a recent trade',()=>{
  assert.deepEqual(paperFill(nearClose),{ok:true,priceCents:2499});
  assert.equal(paperFill({...nearClose,nowMs:eve.closeMs}).reason,'closed');
  assert.equal(paperFill({...nearClose,nowMs:eve.closeMs+1000}).reason,'closed');
  assert.equal(paperFill({...nearClose,session:null,nowMs:utc('2026-12-25T17:00Z')}).reason,'closed');
});
test('DST leaves the local core session unchanged while UTC open shifts',()=>{
  const winter=session('2027-03-12','14:30','21:00');
  const summer=session('2027-03-15','13:30','20:00');
  const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit'});
  for(const s of [winter,summer]){
    assert.deepEqual([fmt.format(s.openMs),fmt.format(s.closeMs)],['09:30','16:00']);
    assert.equal(paperFill({...nearClose,session:s,nowMs:s.openMs-1}).reason,'closed');
    const order={symbol:'TEST',submittedMs:s.openMs};
    assert.equal(paperFill({...nearClose,session:s,nowMs:s.openMs+2,openSinceMs:s.openMs,order,
      trade:{...nearClose.trade,timeMs:s.openMs+1}}).ok,true);
  }
});
test('halts and feed outages, missing status and delayed data do not execute',()=>{
  for(const venueStatus of ['halted',undefined]) assert.equal(paperFill({...nearClose,venueStatus}).ok,false);
  for(const feedStatus of ['delayed','gapped',undefined]) assert.equal(paperFill({...nearClose,feedStatus}).ok,false);
  assert.equal(paperFill({...nearClose,openSinceMs:nearClose.trade.timeMs+1}).ok,false);
  assert.equal(paperFill(nearClose).ok,true);
});
test('requires a matched eligible print strictly later than submission and not in the future',()=>{
  for(const trade of [
    {...nearClose.trade,timeMs:nearClose.order.submittedMs},
    {...nearClose.trade,timeMs:nearClose.nowMs+1},
    {...nearClose.trade,symbol:'OTHER'},{...nearClose.trade,eligible:false}])
    assert.equal(paperFill({...nearClose,trade}).ok,false);
  assert.equal(paperFill({...nearClose,maxAgeMs:1}).ok,false);
  assert.equal(paperFill({...nearClose,order:{...nearClose.order,submittedMs:eve.openMs-1}}).ok,false);
});
test('delayed chart only reveals completed candles; final chart can appear after close',()=>{
  const normal=session('2026-12-23','14:30','21:00');
  const cutoff=publishedThrough({session:normal,nowMs:utc('2026-12-23T14:55Z'),delayMs:15*minute});
  assert.deepEqual(tenMinuteCandles([],normal,cutoff).map(x=>x.endMs),[utc('2026-12-23T14:40Z')]);
  assert.equal(publishedThrough({session:eve,nowMs:eve.closeMs+15*minute,delayMs:15*minute}),eve.closeMs);
  assert.equal(paperFill({...nearClose,nowMs:eve.closeMs+15*minute}).ok,false);
});
