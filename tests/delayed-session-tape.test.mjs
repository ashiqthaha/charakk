import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {admitHistoricalTape,createHistoricalCatalog} from '../vm/delayed-session-tape.mjs';
import {paperFill} from '../lib/arena-clock.mjs';

const M=60_000,D=86_400_000,start=Date.UTC(2026,11,18,15),close=start+30*M,now=close+D;
const bar=i=>({startMs:start+i*M,open:10+i,high:11+i,low:9+i,close:10.5+i,volume:2});
function fixture(overrides={},trust={}){
  const bytes=Buffer.from(JSON.stringify({version:1,sourceId:'test.synthetic',issuerId:'FICTIONAL.1',
    symbol:'TEST',exchange:'XTEST',currency:'USD',openMs:start,closeMs:close,
    availableMs:now,bars:Array.from({length:10},(_,i)=>bar(i)),
    verifiedEmptyMinutes:Array.from({length:10},(_,i)=>start+(i+10)*M),...overrides}));
  return {bytes,trusted:{publicDisplayApproved:true,sourceId:'test.synthetic',minDelayMs:D,
    sha256:createHash('sha256').update(bytes).digest('hex'),...trust}};
}
function admit(f=fixture(),at=now){return admitHistoricalTape(f.bytes,f.trusted,at);}
test('only independently approved, exact pinned bytes admitted',()=>{
  for(const trust of [{publicDisplayApproved:false},{sha256:'0'.repeat(64)},{sourceId:'other'}])
    assert.throws(()=>admit(fixture({},trust)),/Unapproved|unpublished/);
  assert.throws(()=>admit(fixture(),now-1),/unpublished/);
  assert.throws(()=>admit(fixture({availableMs:now-1})),/unpublished/);
});
test('reveals only completed candles and distinguishes known quiet from unknown',()=>{
  const t=admit();
  assert.equal(t.view(start+10*M-1).length,0);
  assert.deepEqual(t.view(start+10*M)[0].candle,{open:10,high:20,low:9,close:19.5,volume:20});
  assert.deepEqual(t.view(close).map(w=>[w.coverage,w.candle===null]),[['traded',false],['no-trades',true],['unknown',true]]);
  assert.throws(()=>t.view(close+1));assert.throws(()=>t.view(start-1));
});
test('cannot smuggle bad data in future or unknown minutes',()=>{
  for(const o of [{bars:[bar(0),bar(0)]},{bars:[bar(30)]},{bars:[{...bar(29),high:0}]},
    {verifiedEmptyMinutes:[start]},{bars:[null]},{verifiedEmptyMinutes:[start+1]}])
    assert.throws(()=>admit(fixture(o)));
});
test('immutable objects, identity survives input mutation',()=>{
  const f=fixture(),t=admit(f);f.bytes.fill(0);f.trusted.sha256='0'.repeat(64);
  assert.equal(t.identity.sourceId,'test.synthetic');
  assert.throws(()=>{t.view(close)[0].candle.close=999;},TypeError);
  assert.throws(()=>{t.identity.currency='JPY';},TypeError);
});
test('catalog only opens pinned identity, refuses ambiguous replacement',()=>{
  const f=fixture(),g=fixture({symbol:'OTHER',issuerId:'FICTIONAL.2',currency:'JPY'});
  const c=createHistoricalCatalog([f,g],now);
  assert.equal(c.identities.length,2);
  assert.equal(c.open(g.trusted.sha256).identity.currency,'JPY');
  assert.throws(()=>c.open('TEST'),/Unknown/);
  assert.throws(()=>createHistoricalCatalog([f,fixture({bars:[bar(0)]})],now),/conflicting/);
  assert.throws(()=>createHistoricalCatalog([f,f],now),/Duplicate/);
});
test('historical candle is not an executable Arena quote',()=>{
  const t=admit(), w=t.view(close)[0];
  assert.equal(t.identity.mode,'historical-chart-only');
  assert.equal(paperFill({session:{openMs:start,closeMs:close},nowMs:start+5*M,
    venueStatus:'open',openSinceMs:start,feedStatus:'historical-chart-only',
    order:{symbol:'TEST',submittedMs:start},trade:w.candle,maxAgeMs:M}).ok,false);
});
