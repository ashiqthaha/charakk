// Synthetic fixture using the provider's documented RAW schema. No real prices.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {historyChart} from '../vm/history-chart.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const rootFile=new URL('../ops/import-hf-reference.py',import.meta.url).pathname;
const calendar=JSON.parse(readFileSync(new URL('../ops/calendars/iex-2026.json',import.meta.url)));
const header='datetime,Date,Time,Open,High,Low,Close,Volume,source';
const row=(date,h,m,price=10,volume=100,source='iex')=>{
 const [yy,mo,dd]=date.split('-'),time=String(h).padStart(2,'0')+String(m).padStart(2,'0');
 return `${date} ${time.slice(0,2)}:${time.slice(2)}:00,${mo}/${dd}/${yy},${time},${price},${price+1},${price-1},${price},${volume},${source}`;
};
function fixture(t, rows, adjust=()=>{}, columns=header) {
 const dir=mkdtempSync(join(tmpdir(),'charakk-hf-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const input=join(dir,'input');mkdirSync(input);
 const csv=[columns,...rows].join('\n')+'\n';writeFileSync(join(input,'DEMO_raw.csv'),csv);
 const plan={version:1,acquiredAt:'2026-12-26T20:00:00Z',calendar:structuredClone(calendar),symbols:[{symbol:'DEMO',issuerId:'fixture-issuer',identityEvidence:'https://example.test/fixture-only',file:'DEMO_raw.csv',sha256:hash(csv)}]};
 adjust(plan);
 const pp=join(dir,'plan.json');writeFileSync(pp,JSON.stringify(plan));
 // Use a deterministic trusted clock through the module boundary, not the real current date.
 const script=`import importlib.util,json,pathlib; p=importlib.util.spec_from_file_location("imp",${JSON.stringify(rootFile)}); m=importlib.util.module_from_spec(p);p.loader.exec_module(m);print(json.dumps(m.bundle(json.loads(pathlib.Path(${JSON.stringify(pp)}).read_text()),pathlib.Path(${JSON.stringify(input)}),pathlib.Path(${JSON.stringify(join(dir,'out'))}),1798315500000)))`;
 // 2026-12-26 after fictional acquisition; update clock as ISO instead of hardcoding.
 const py=script.replace('1798315500000',String(Date.parse('2026-12-27T00:00:00Z')));
 const result=spawnSync('python3',['-c',py],{encoding:'utf8'});
 return {dir,out:join(dir,'out'),result,plan};
}
test('official 2026 IEX calendar, DST, half-day cutoff, no holiday/future or unknown fabrication', t=>{
 const rows=[];
 for(let i=0;i<210;i++){
  const h=9+Math.floor((30+i)/60),m=(30+i)%60;
  if(i!==12)rows.push(row('2026-12-24',h,m,10+i));
 }
 rows.push(row('2026-12-24',9,40,999)); // conflicting duplicate minute, becomes unknown
 rows.push(row('2026-12-24',13,0,9999)); // actual short session post-market
 rows.push(row('2026-12-25',9,30,9999)); // holiday
 for(let i=0;i<10;i++)rows.push(row('2026-06-01',9,30+i,20+i));
 for(let i=0;i<10;i++)rows.push(row('2026-12-31',9,30+i,50+i)); // future
 const f=fixture(t,rows);assert.equal(f.result.status,0,f.result.stderr);
 const manifestBytes=readFileSync(join(f.out,'manifest.json'));
 const m=JSON.parse(manifestBytes);assert.deepEqual(m.sessions.map(s=>new Date(s.openMs).toISOString()),['2026-06-01T13:30:00.000Z','2026-12-24T14:30:00.000Z']);
 assert.equal(new Date(m.sessions[1].closeMs).toISOString(),'2026-12-24T18:00:00.000Z');
 assert.equal(m.sourceId,'hf-iex-raw');assert.ok(m.attribution.includes('IEX Historical Data Terms of Use'));
 const config={CHARAKK_HISTORICAL_CHART:'on',CHARAKK_HISTORICAL_DISPLAY_APPROVED:'yes',CHARAKK_HISTORICAL_SOURCE:'hf-iex-raw',CHARAKK_HISTORICAL_DIR:f.out,CHARAKK_HISTORICAL_MANIFEST_SHA256:hash(manifestBytes)};
 const chart=historyChart(config,()=>Date.parse('2026-12-27T00:00:00Z'));
 const half=m.sessions[1],early=chart.view(half.sha256,1);
 assert.equal(early.windows.length,1);assert.equal(early.windows[0].candle.open,10);
 const later=chart.view(half.sha256,21);
 assert.equal(later.windows.length,21);assert.equal(later.windows[1].coverage,'unknown');assert.equal(later.windows[1].candle,null);
 assert.equal(later.windows[20].candle.close,219);
 assert.equal(later.windows[20].endMs,half.closeMs);
 assert.throws(()=>chart.view(half.sha256,22));
 const audit=JSON.parse(readFileSync(join(f.out,'import-report.json')));
 assert.equal(audit.inputs[0].duplicate,1);assert.equal(audit.inputs[0].excludedOutsideSession,2);assert.equal(audit.inputs[0].notPublished,10);
 assert.equal(audit.activation,'NOT APPROVED / NOT ENABLED');
 assert.throws(()=>historyChart({...config,CHARAKK_HISTORICAL_DISPLAY_APPROVED:'no'}));
});
test('bad source, bad pin, missing session day or wrong file identity never create a visible manifest',t=>{
 for(const [rows,change] of [
  [[row('2026-12-24',9,30,10,100,'other')],()=>{}],
  [[row('2026-12-24',9,30)],p=>p.symbols[0].sha256='0'.repeat(64)],
  [[row('2026-12-24',9,30)],p=>delete p.calendar.days['2026-12-25']],
  [[row('2026-12-24',9,30)],p=>p.symbols[0].symbol='WRONG'],
 ]){
  const f=fixture(t,rows,change);assert.notEqual(f.result.status,0);assert.equal(existsSync(join(f.out,'manifest.json')),false);
 }
});

test('actual browser RAW CSV seven-column schema is admitted, redundant Date and Time are optional only as a pair',t=>{
 const rows=Array.from({length:10},(_,i)=>row('2026-06-01',9,30+i,20+i).split(',').filter((_,j)=>j!==1&&j!==2).join(','));
 const f=fixture(t,rows,()=>{},'datetime,Open,High,Low,Close,Volume,source');
 assert.equal(f.result.status,0,f.result.stderr);
 const m=JSON.parse(readFileSync(join(f.out,'manifest.json')));
 assert.equal(m.sessions.length,1);
 assert.equal(new Date(m.sessions[0].openMs).toISOString(),'2026-06-01T13:30:00.000Z');
 const broken=fixture(t,rows.map(x=>x.replace(',',',06/01/2026,')),()=>{},'datetime,Date,Open,High,Low,Close,Volume,source');
 assert.notEqual(broken.result.status,0);assert.equal(existsSync(join(broken.out,'manifest.json')),false);
});

test('reviewed rolling 365-day IEX calendar includes 2025 holiday notice and exact half-day cutoff',t=>{
 const rolling=JSON.parse(readFileSync(new URL('../ops/calendars/iex-rolling-20251212-20261211.json',import.meta.url)));
 assert.equal(Object.keys(rolling.days).length,365);
 assert.equal(rolling.days['2025-12-25'],'closed');
 assert.equal(rolling.days['2025-12-24'].close,'13:00');
 assert.equal(rolling.days['2025-12-26'].close,'16:00');
 assert.ok(rolling.evidence.includes('https://iextrading.com/alerts/#/323'));
 const rows=[row('2025-12-12',9,30),row('2025-12-24',12,59),row('2025-12-24',13,0),row('2025-12-25',9,30),row('2025-12-26',15,59),row('2026-12-11',9,30),row('2026-12-12',9,30)];
 const f=fixture(t,rows,p=>p.calendar=rolling);
 assert.equal(f.result.status,0,f.result.stderr);
 const m=JSON.parse(readFileSync(join(f.out,'manifest.json')));
 assert.deepEqual(m.sessions.map(s=>new Date(s.openMs).toISOString().slice(0,10)),['2025-12-12','2025-12-24','2025-12-26','2026-12-11']);
 assert.equal(new Date(m.sessions[1].closeMs).toISOString(),'2025-12-24T18:00:00.000Z');
 assert.equal(JSON.parse(readFileSync(join(f.out,'import-report.json'))).inputs[0].excludedOutsideSession,2);
});
