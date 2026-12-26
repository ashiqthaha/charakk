// Join separately reviewed immutable HF/IEX import batches without parsing
// their original multi-year CSV files again. Does not fetch, enable or deploy.
import {createHash} from 'node:crypto';
import {resolve,join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {lstatSync,realpathSync,openSync,closeSync,fstatSync,readFileSync,writeFileSync,
 constants,mkdtempSync,mkdirSync,renameSync,rmSync} from 'node:fs';
import {historyChart} from '../vm/history-chart.mjs';

const PIN=/^[a-f0-9]{64}$/;
const SHA=b=>createHash('sha256').update(b).digest('hex');
const bytes=o=>Buffer.from(JSON.stringify(o)+'\n');
const fail=m=>{throw new Error(m)};
const check=(ok,m)=>{if(!ok)fail(m)};
const source='hf-iex-raw';
function privateDir(p){
 const path=resolve(p),s=lstatSync(path);
 check(s.isDirectory()&&realpathSync(path)===path&&s.uid===process.getuid()&&!(s.mode&0o022),'Expected private operator directory');
 return path;
}
function read(path,max){
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{const s=fstatSync(fd);check(s.isFile()&&s.uid===process.getuid()&&!(s.mode&0o022)&&s.size>0&&s.size<=max,'Untrusted input file');
 const b=readFileSync(fd);check(b.length===s.size,'Input length changed');return b;}finally{closeSync(fd)}
}
export function mergeBatches(inputs,output,clock=Date.now){
 check(Array.isArray(inputs)&&inputs.length>=2&&inputs.length<=150,'Use 2–150 pinned batches');
 const target=resolve(output),parent=privateDir(dirname(target));
 const tmp=mkdtempSync(join(parent,'.charakk-merge-'));
 const entries=[],reports=[],pins=new Set(),symbols=new Set(),issuers=new Set(),tapes=new Set();
 let common=null;
 try{
  for(const item of inputs){
   check(item&&PIN.test(item.sha256)&&!pins.has(item.sha256),'Missing or duplicate batch pin');
   const dir=privateDir(item.dir),manifest=read(join(dir,'manifest.json'),12_000_000);
   check(SHA(manifest)===item.sha256,'Batch manifest mismatch');
   const m=JSON.parse(manifest),chart=historyChart({CHARAKK_HISTORICAL_CHART:'on',CHARAKK_HISTORICAL_DISPLAY_APPROVED:'yes',
    CHARAKK_HISTORICAL_SOURCE:source,CHARAKK_HISTORICAL_DIR:dir,CHARAKK_HISTORICAL_MANIFEST_SHA256:item.sha256},clock);
   const info=chart.symbols(),header=JSON.stringify([m.version,m.sourceId,m.sourceLabel,m.attribution,m.minDelayMs]);
   check(common===null||common===header,'Conflicting source terms or attribution');common=header;
   const audit=JSON.parse(read(join(dir,'import-report.json'),12_000_000));
   const {manifestSha256,...provenance}=audit;
   check(m.provenanceSha256===SHA(bytes(provenance)),'Unpinned or altered batch provenance');
   check(audit.sourceId===source&&manifestSha256===item.sha256&&Array.isArray(audit.inputs)&&PIN.test(audit.planSha256)&&Array.isArray(audit.calendarEvidence)&&audit.calendarEvidence.length>0&&audit.calendarEvidence.every(x=>typeof x==='string'&&x.startsWith('https://')),'Missing reviewed import provenance');
   const acquired=audit.inputs[0]?.acquiredAt;
   check(typeof acquired==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?Z$/.test(acquired)&&
    Date.parse(acquired)>=Date.parse('2026-10-07T04:00:00Z')&&Date.parse(acquired)<=clock()&&
    audit.inputs.every(r=>r.basis==='hf-iex-raw/split-only/2026-10-06'&&r.acquiredAt===acquired),
    'Mixed or unverified RAW price basis or receipt');
   const uniqueReports=new Map(audit.inputs.map(x=>[x.symbol,x]));
   check(uniqueReports.size===audit.inputs.length&&uniqueReports.size===info.symbols.length,'Batch provenance mismatch');
   for(const {symbol,count} of info.symbols){
    const sessions=chart.sessions(symbol).sessions,r=uniqueReports.get(symbol);
    check(!symbols.has(symbol)&&r&&r.sessions===count&&r.issuerId===sessions[0].issuerId&&PIN.test(r.rawSha256)&&!issuers.has(r.issuerId),'Duplicate/conflicting symbol or issuer, or invalid provenance');
    symbols.add(symbol);issuers.add(r.issuerId);
    check(symbols.size<=150,'More than 150 symbols');
    for(const s of sessions){
     check(s.availableMs===Math.max(s.closeMs+86400000,Date.parse(acquired)),'Tape acquisition mismatch');
     check(!tapes.has(s.sha256),'Duplicate tape');tapes.add(s.sha256);
     const n=Math.ceil((s.closeMs-s.openMs)/600000);
     const end=chart.view(s.sha256,n);check(end.windows.length===n&&chart.view(s.sha256,0).windows.length===0,'Invalid tape coverage');
     const b=read(join(dir,s.sha256+'.json'),2_000_000);check(SHA(b)===s.sha256,'Session changed during merge');
     writeFileSync(join(tmp,s.sha256+'.json'),b,{flag:'wx',mode:0o600});entries.push(s);
    }
    reports.push({...r,batchManifestSha256:item.sha256,batchPlanSha256:audit.planSha256});
   }
   pins.add(item.sha256);
  }
  check(entries.length>0&&entries.length<=150*366,'Invalid catalog size');
  const [version,sourceId,sourceLabel,attribution,minDelayMs]=JSON.parse(common);
  entries.sort((a,b)=>a.symbol.localeCompare(b.symbol)||a.openMs-b.openMs);
  const audit={sourceId,batches:[...pins],inputs:reports,activation:'NOT ENABLED'};
  const manifest=bytes({version,provenanceSha256:SHA(bytes(audit)),sourceId,sourceLabel,attribution,minDelayMs,sessions:entries});
  check(manifest.length<=12_000_000,'Manifest too large');
  const pin=SHA(manifest);
  writeFileSync(join(tmp,'manifest.json'),manifest,{flag:'wx',mode:0o600});
  writeFileSync(join(tmp,'merge-report.json'),bytes({...audit,manifestSha256:pin}),{flag:'wx',mode:0o600});
  // Never overwrite target; publish manifest last.
  mkdirSync(target,{mode:0o700});
  for(const s of entries)renameSync(join(tmp,s.sha256+'.json'),join(target,s.sha256+'.json'));
  renameSync(join(tmp,'merge-report.json'),join(target,'merge-report.json'));
  renameSync(join(tmp,'manifest.json'),join(target,'manifest.json'));
  return {symbols:symbols.size,sessions:entries.length,manifestSha256:pin,activation:'off'};
 }finally{rmSync(tmp,{recursive:true,force:true})}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const [output,...args]=process.argv.slice(2);
 check(output&&args.length>=4&&args.length%2===0,'Usage: node ops/merge-hf-reference.mjs OUTPUT INPUT1 PIN1 INPUT2 PIN2 ...');
 const items=[];for(let i=0;i<args.length;i+=2)items.push({dir:args[i],sha256:args[i+1]});
 console.log(JSON.stringify(mergeBatches(items,output)));
}
