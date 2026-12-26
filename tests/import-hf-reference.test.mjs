// Synthetic fixture using the provider's documented RAW schema. No real prices.
import {forecastNext,gradeForecast} from '../lib/history-practice.mjs';
import {historicalSpan} from '../lib/history-span.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {blindPractice,historyChart} from '../vm/history-chart.mjs';
const hash=b=>createHash('sha256').update(b).digest('hex');
const rootFile=new URL('../ops/import-hf-reference.py',import.meta.url).pathname;
const calendar=JSON.parse(readFileSync(new URL('../ops/calendars/iex-2026.json',import.meta.url)));
const header='datetime,Date,Time,Open,High,Low,Close,Volume,source';
const row=(date,h,m,price=10,volume=100,source='iex')=>{
 const [yy,mo,dd]=date.split('-'),time=String(h).padStart(2,'0')+String(m).padStart(2,'0');
 return `${date} ${time.slice(0,2)}:${time.slice(2)}:00,${mo}/${dd}/${yy},${time},${price},${price+1},${price-1},${price},${volume},${source}`;
};
function fixture(t, rows, adjust=()=>{}, columns=header, symbol='DEMO') {
 const dir=mkdtempSync(join(tmpdir(),'charakk-hf-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const input=join(dir,'input');mkdirSync(input);
 const csv=[columns,...rows].join('\n')+'\n';writeFileSync(join(input,symbol+'_raw.csv'),csv);
 const plan={version:2,acquiredAt:'2026-12-26T20:00:00Z',calendar:structuredClone(calendar),symbols:[{basis:'hf-iex-raw/split-only/2026-10-06',acquiredAt:'2026-12-26T20:00:00Z',symbol:'DEMO',issuerId:'fixture-issuer',identityEvidence:'https://example.test/fixture-only',file:'DEMO_raw.csv',sha256:hash(csv)}]};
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

test('HF errata: open missing dates stay unavailable, distinct from closures, unknown minutes and later repairs',t=>{
 const missing=['11-25','11-27','11-30','12-10'].map(x=>'2026-'+x);
 const holes={JKHY:'04-14',PBR:'04-16',PCAR:'04-16',BAC:'05-04',CHRW:'05-08',SPAB:'07-07',MDYV:'07-21',EWA:'08-07',PKB:'08-14',CURE:'09-04',ITB:'09-29',LUMN:'09-29',TGT:'10-01'};
 const dates=['2026-05-01','2026-05-05','2026-11-24','2026-12-01','2026-12-09','2026-12-11'];
 const synthetic=day=>Array.from({length:10},(_,i)=>row(day,9,30+i));
 assert.equal(calendar.days['2026-11-27'].close,'13:00');
 for(const [symbol,md] of Object.entries(holes)){
  const all=[...missing,'2026-'+md];
  for(const day of all)assert.equal(calendar.days[day].open,'09:30');
  const f=fixture(t,dates.flatMap(synthetic),p=>{
   const entry=p.symbols[0];entry.symbol=symbol;entry.file=symbol+'_raw.csv';
  },header,symbol);
  assert.equal(f.result.status,0,f.result.stderr);
  const audit=JSON.parse(readFileSync(join(f.out,'import-report.json')));
  assert.ok(audit.closed.includes('2026-11-26'));
  for(const day of all){
   assert.ok(audit.inputs[0].sourceUnavailable.includes(day));
   assert.ok(!audit.closed.includes(day));
  }
  assert.ok(!audit.inputs[0].sourceUnavailable.includes('2026-11-26'));
  const pin=hash(readFileSync(join(f.out,'manifest.json')));
  const clock=()=>Date.parse('2026-12-27T00:00:00Z');
  const chart=historyChart({CHARAKK_HISTORICAL_CHART:'on',CHARAKK_HISTORICAL_DISPLAY_APPROVED:'yes',CHARAKK_HISTORICAL_SOURCE:'hf-iex-raw',CHARAKK_HISTORICAL_DIR:f.out,CHARAKK_HISTORICAL_MANIFEST_SHA256:pin},clock);
  const sessions=[...chart.sessions(symbol).sessions].reverse();
  assert.deepEqual(sessions.map(s=>new Date(s.openMs).toISOString().slice(0,10)),dates);
  const blind=blindPractice(chart,pin,clock);
  const {token}=blind.act('fixture',{action:'draw'});
  assert.deepEqual(blind.act('fixture',{action:'view',token,steps:0}).windows,[]);
  assert.ok(sessions.some(s=>s.sha256===blind.act('fixture',{action:'reveal',token}).identity.sha256));
  if(symbol!=='BAC')continue;
  for(const i of [0,2,4]){
   const before=chart.view(sessions[i].sha256,1),after=chart.view(sessions[i+1].sha256,2);
   const guess=forecastNext(before,'up');
   assert.ok(guess);
   assert.equal(gradeForecast(guess,after),null);
   assert.equal(gradeForecast(guess,chart.view(sessions[i].sha256,2)).outcome,'unscored');
   assert.equal(historicalSpan([before.windows[0],after.windows[0]],1,2),null);
  }
  const verify=()=>spawnSync('python3',['-IB','ops/stage-hf-directory.py','verify',f.out,pin]).status;
  assert.equal(verify(),0);
  audit.inputs[0].sourceUnavailable=[];
  writeFileSync(join(f.out,'import-report.json'),JSON.stringify(audit));
  assert.notEqual(verify(),0);
 }
 const repaired=fixture(t,synthetic('2026-11-27'));
 assert.equal(repaired.result.status,0,repaired.result.stderr);
 const [half]=JSON.parse(readFileSync(join(repaired.out,'manifest.json'))).sessions;
 assert.equal(half.closeMs-half.openMs,21*600000);
 assert.ok(!JSON.parse(readFileSync(join(repaired.out,'import-report.json'))).inputs[0].sourceUnavailable.includes('2026-11-27'));
});

test('legacy, mixed, mismatched receipt and unversioned files are refused',t=>{
 for(const change of [p=>p.version=1,p=>p.symbols[0].basis='mixed',p=>delete p.symbols[0].basis,
  p=>p.symbols[0].acquiredAt='2026-12-25T00:00:00Z',p=>p.acquiredAt=p.symbols[0].acquiredAt='2026-10-05T00:00:00Z',
  p=>p.acquiredAt=p.symbols[0].acquiredAt='2026-10-08T00:00:00Z']){
  const f=fixture(t,[row('2026-12-11',9,30)],change);
  assert.notEqual(f.result.status,0);assert.equal(existsSync(f.out),false);
 }
});
