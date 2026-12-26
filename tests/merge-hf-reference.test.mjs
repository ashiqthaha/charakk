import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {mergeBatches} from '../ops/merge-hf-reference.mjs';
import {historyChart} from '../vm/history-chart.mjs';
const sha=b=>createHash('sha256').update(b).digest('hex'), pack=o=>Buffer.from(JSON.stringify(o)+'\n');
const op=Date.parse('2026-11-02T13:30:00Z'), day=86400000, now=()=>op+2*day;
function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'charakk-merge-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const make=(name,symbol,issuer,attribution='reviewed terms',basis='hf-iex-raw/split-only/2026-10-06')=>{
  const dir=join(root,name);mkdirSync(dir,{mode:0o700});
  const meta={symbol,issuerId:issuer,exchange:'IEX',currency:'USD',openMs:op,closeMs:op+600000,availableMs:op+day+600000};
  const tape=pack({version:1,sourceId:'hf-iex-raw',...meta,bars:Array.from({length:10},(_,i)=>({startMs:op+60000*i,open:10,high:11,low:9,close:10,volume:1})),verifiedEmptyMinutes:[]});
  const pin=sha(tape);
  const audit={sourceId:'hf-iex-raw',inputs:[{symbol,issuerId:issuer,rawSha256:'a'.repeat(64),sessions:1,basis,acquiredAt:new Date(op+day+600000).toISOString()}],calendarEvidence:['https://example.test/fixture'],planSha256:'b'.repeat(64)};
  const manifest=pack({version:1,provenanceSha256:sha(pack(audit)),sourceId:'hf-iex-raw',sourceLabel:'IEX fixture',attribution,minDelayMs:day,sessions:[{sha256:pin,...meta}]});
  const hash=sha(manifest);
  writeFileSync(join(dir,pin+'.json'),tape,{mode:0o600});
  writeFileSync(join(dir,'manifest.json'),manifest,{mode:0o600});
  writeFileSync(join(dir,'import-report.json'),pack({...audit,manifestSha256:hash}),{mode:0o600});
  return {dir,sha256:hash,pin};
 };
 return {make,root,out:join(root,'out')};
}
test('combine pinned batches, exact tape bytes, provenance and runtime no lookahead',t=>{
 const f=fixture(t),a=f.make('a','AAA','one'),b=f.make('b','BBB','two');
 const result=mergeBatches([a,b],f.out,now);
 assert.equal(result.symbols,2);assert.equal(result.sessions,2);assert.equal(result.activation,'off');
 for(const input of [a,b])assert.deepEqual(readFileSync(join(f.out,input.pin+'.json')),readFileSync(join(input.dir,input.pin+'.json')));
 const chart=historyChart({CHARAKK_HISTORICAL_CHART:'on',CHARAKK_HISTORICAL_DISPLAY_APPROVED:'yes',CHARAKK_HISTORICAL_SOURCE:'hf-iex-raw',CHARAKK_HISTORICAL_DIR:f.out,CHARAKK_HISTORICAL_MANIFEST_SHA256:result.manifestSha256},now);
 assert.equal(chart.symbols().symbols.length,2);assert.deepEqual(chart.view(a.pin,0).windows,[]);assert.equal(chart.view(b.pin,1).windows[0].candle.close,10);
 assert.equal(JSON.parse(readFileSync(join(f.out,'merge-report.json'))).inputs.length,2);
 assert.throws(()=>mergeBatches([a,b],f.out,now));
});
for(const [name,make] of [
 ['mixed adjustment',f=>f.make('b','BBB','two',undefined,'legacy-dividends')],
 ['edited audit',f=>{const b=f.make('b','BBB','two'),p=join(b.dir,'import-report.json'),a=JSON.parse(readFileSync(p));a.inputs[0].rawSha256='c'.repeat(64);writeFileSync(p,pack(a));return b;}],
 ['duplicate ticker',f=>f.make('b','AAA','two')],
 ['duplicate issuer',f=>f.make('b','BBB','one')],
 ['attribution conflict',f=>f.make('b','BBB','two','changed terms')],
 ['wrong manifest pin',f=>({...f.make('b','BBB','two'),sha256:'0'.repeat(64)})],
 ['modified tape',f=>{const b=f.make('b','BBB','two');writeFileSync(join(b.dir,b.pin+'.json'),'{}');return b;}],
 ['symlink tape',f=>{const b=f.make('b','BBB','two');rmSync(join(b.dir,b.pin+'.json'));symlinkSync(join(b.dir,'manifest.json'),join(b.dir,b.pin+'.json'));return b;}]
])test(name+' refuses to publish',t=>{
 const f=fixture(t),a=f.make('a','AAA','one'),b=make(f);
 assert.throws(()=>mergeBatches([a,b],f.out,now));assert.equal(existsSync(join(f.out,'manifest.json')),false);
});
