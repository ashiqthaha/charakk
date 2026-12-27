// Read-only replay of operator-pinned, licensed historical reference data.
// No market orders, browser-supplied prices, remote calls, or database writes.
import {Worker,parentPort,workerData} from 'node:worker_threads';
import {readSync,openSync,readFileSync,fstatSync,closeSync,constants,lstatSync,realpathSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash,randomBytes,randomInt} from 'node:crypto';
import {admitHistoricalTape} from './delayed-session-tape.mjs';

const MIN=60_000, DAY=86_400_000, STEP=10*MIN;
const hash=b=>createHash('sha256').update(b).digest('hex');
const pin=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const id=(s,max=64)=>typeof s==='string'&&s.length>=1&&s.length<=max&&/^[A-Za-z0-9._:/-]+$/.test(s);
const aligned=t=>Number.isSafeInteger(t)&&t>=0&&t%MIN===0;
const fail=()=>{throw new Error('Historical reference unavailable');};
function regular(path,max) {
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try {const stat=fstatSync(fd);if(!stat.isFile()||stat.size<=0||stat.size>max)fail();
  const b=readFileSync(fd);if(b.length!==stat.size||b.length>max)fail();return b;
 }finally{closeSync(fd);}
}
// One worker per active archive. The request thread compares the path and
// descriptor identity before dispatch and after hashing, never a cached digest.
function stamp(stat){
 if(!stat.isFile()||stat.size<=0n||stat.size>12000000n)fail();
 return [stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':');
}
function fingerprint(dir){
 if(realpathSync(dir)!==dir)fail();
 return stamp(lstatSync(join(dir,'manifest.json'),{bigint:true}));
}
if(workerData?.charakkManifest===true){
 const {dir,pin}=workerData;
 const buffer=Buffer.alloc(256*1024);
 parentPort.on('message',expected=>{
  let ok=false;
  try{
   if(fingerprint(dir)!==expected)fail();
   const fd=openSync(join(dir,'manifest.json'),constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
   try{
    const before=fstatSync(fd,{bigint:true});
    if(stamp(before)!==expected)fail();
    const digest=createHash('sha256');
    let left=Number(before.size);
    while(left){
     const n=readSync(fd,buffer,0,Math.min(buffer.length,left),null);
     if(!n)fail();
     digest.update(buffer.subarray(0,n));left-=n;
    }
    ok=digest.digest('hex')===pin&&stamp(fstatSync(fd,{bigint:true}))===expected;
   }finally{closeSync(fd);}
  }catch{ok=false;}
  parentPort.postMessage(ok);
 });
}

function verifier(dir,pin,invalidate){
 const worker=new Worker(new URL(import.meta.url),{workerData:{charakkManifest:true,dir,pin}});
 const queue=[];
 let stopped=false;
 function invalidateAll(){
  invalidate();
  for(const job of queue)job.cancelled=true;
 }
 function stop(){
  stopped=true;
  invalidateAll();
  for(const job of queue.splice(0))job.reject(Error('Verifier stopped'));
 }
 worker.on('error',stop).on('exit',stop);
 worker.on('message',ok=>{
  const job=queue.shift();
  if(!job)return;
  if(!queue.length)worker.unref();
  try{
   if(!ok||fingerprint(dir)!==job.expected)fail();
  }catch{
   invalidateAll();job.reject(Error('Archive changed'));return;
  }
  if(job.cancelled)job.reject(Error('Request retired'));
  else job.resolve();
 });
 worker.unref();
 return {
  check(scope){
   if(stopped||queue.length>=16||queue.filter(j=>j.scope===scope).length>=4)fail();
   let expected;
   try{expected=fingerprint(dir);}catch{invalidateAll();fail();}
   return new Promise((resolve,reject)=>{
    queue.push({scope,expected,resolve,reject});
    worker.ref();
    try{worker.postMessage(expected);}catch{stop();}
   });
  },
  cancel(scope){for(const job of queue)if(job.scope===scope)job.cancelled=true;},
  close(){stop();return worker.terminate();}
 };
}

export function historyChart(config,clock=Date.now) {
 if(config.CHARAKK_HISTORICAL_CHART!=='on')return null;
 if(config.CHARAKK_HISTORICAL_DISPLAY_APPROVED!=='yes'||!pin(config.CHARAKK_HISTORICAL_MANIFEST_SHA256)||
    !id(config.CHARAKK_HISTORICAL_SOURCE)||!config.CHARAKK_HISTORICAL_DIR)fail();
 const dir=resolve(config.CHARAKK_HISTORICAL_DIR);
 if(!lstatSync(dir).isDirectory()||realpathSync(dir)!==dir)fail();
 const manifestPin=config.CHARAKK_HISTORICAL_MANIFEST_SHA256;
 function checkedManifest(){
  if(realpathSync(dir)!==dir)fail();
  const data=regular(join(dir,'manifest.json'),12_000_000);
  if(hash(data)!==manifestPin)fail();
  return data;
 }
 const bytes=checkedManifest();
 const m=JSON.parse(bytes.toString('utf8'));
 if(m.version!==1||m.sourceId!==config.CHARAKK_HISTORICAL_SOURCE||
    typeof m.sourceLabel!=='string'||m.sourceLabel.length<1||m.sourceLabel.length>100||
    typeof m.attribution!=='string'||m.attribution.length<1||m.attribution.length>500||
    !Array.isArray(m.sessions)||!m.sessions.length||m.sessions.length>150*366||
    !Number.isSafeInteger(m.minDelayMs)||m.minDelayMs<DAY)fail();
 const byHash=new Map(),bySymbol=new Map(),unique=new Set(),now=clock();
 let coverageStartMs=Infinity,coverageEndMs=0;
 for(const s of m.sessions){
  if(!pin(s.sha256)||!id(s.issuerId)||!id(s.symbol,32)||!id(s.exchange,16)||s.currency!=='USD'||
     !aligned(s.openMs)||!aligned(s.closeMs)||s.closeMs<=s.openMs||s.closeMs-s.openMs>DAY||
     !Number.isSafeInteger(s.availableMs)||s.availableMs<s.closeMs+m.minDelayMs||s.availableMs>now)fail();
  const key=JSON.stringify([s.issuerId,s.exchange,s.openMs]);
  if(byHash.has(s.sha256)||unique.has(key))fail();
  unique.add(key);
  const entry=Object.freeze({sha256:s.sha256,issuerId:s.issuerId,symbol:s.symbol,exchange:s.exchange,currency:s.currency,
     openMs:s.openMs,closeMs:s.closeMs,availableMs:s.availableMs});
  byHash.set(s.sha256,entry);
  coverageStartMs=Math.min(coverageStartMs,s.openMs);coverageEndMs=Math.max(coverageEndMs,s.closeMs);
  const group=bySymbol.get(s.symbol)||[];
  // Do not allow reused tickers or conflicting exchange identities in this catalog.
  if(group.length&&(group[0].issuerId!==s.issuerId||group[0].exchange!==s.exchange))fail();
  group.push(entry);bySymbol.set(s.symbol,group);
 }
 if(bySymbol.size>150)fail();
 for(const group of bySymbol.values())group.sort((a,b)=>b.openMs-a.openMs);
 const attribution=Object.freeze({sourceId:m.sourceId,sourceLabel:m.sourceLabel,attribution:m.attribution,
  kind:'historical-chart-only',minDelayMs:m.minDelayMs});
 return Object.freeze({
  // The admitted catalog remains immutable. Check bytes without rebuilding its indexes.
  verifyManifest(){checkedManifest();},
  verifier:invalidate=>verifier(dir,manifestPin,invalidate),
  symbols(){return {...attribution,coverageStartMs,coverageEndMs,symbols:[...bySymbol.keys()].sort().map(symbol=>({symbol,count:bySymbol.get(symbol).length}))};},
  sessions(symbol){if(!bySymbol.has(symbol))fail();return {...attribution,sessions:bySymbol.get(symbol)};},
  view(sha,steps){
   const expected=byHash.get(sha);if(!expected||!Number.isSafeInteger(steps)||steps<0||steps>Math.ceil((expected.closeMs-expected.openMs)/STEP))fail();
   const b=regular(join(dir,sha+'.json'),2_000_000);
   const tape=admitHistoricalTape(b,{sourceId:m.sourceId,sha256:sha,minDelayMs:m.minDelayMs,publicDisplayApproved:true},clock());
   for(const key of ['sha256','issuerId','symbol','exchange','currency','openMs','closeMs','availableMs'])if(tape.identity[key]!==expected[key])fail();
   const cursor=Math.min(expected.closeMs,expected.openMs+steps*STEP);
   return {...attribution,identity:expected,steps,maxSteps:Math.ceil((expected.closeMs-expected.openMs)/STEP),windows:tape.view(cursor)};
  }
 });
}

// One opaque draw per authenticated session. The chart instance is bound to
// one approved source and manifest. Temporary drafts retain interval references, never candle values.
export function blindPractice(chart,manifest,clock=Date.now){
 const active=new Map(),ttl=20*60_000,limit=512;
 function sweep(){
  const now=clock();
  for(const [key,row] of active)if(row.until<=now)active.delete(key);
 }
 function current(scope,token){
  const row=active.get(scope);
  if(!row||row.token!==token||row.until<=clock())fail();
  return row;
 }
 let gate;
 function checkArchive(){
  try{chart.verifyManifest();}catch{active.clear();fail();}
 }
 // Landing-page hint only. Never read the catalog or tape during page load.
 function offer(scope){
  const row=active.get(scope);
  if(!row||row.revealed||row.known||row.high<0||row.until<=clock())return null;
  return row.offer;
 }
 function apply(scope,{action,token,steps,ticket,draft}){
  if(!scope)fail();
  if(action==='draw'||action==='reset'){
   sweep();
   const prior=action==='reset'?current(scope,token):active.get(scope);
   if(!prior&&active.size>=limit)fail();
   const {symbols,sourceId,kind}=chart.symbols();
   const choices=symbols.filter(s=>symbols.length===1||s.symbol!==prior?.session.symbol);
   const group=chart.sessions(choices[randomInt(choices.length)].symbol).sessions;
   const pool=action==='reset'?[prior.session]:group.filter(s=>group.length===1||s.sha256!==prior?.session.sha256);
   const session=pool[randomInt(pool.length)];
   const next=randomBytes(32).toString('base64url');
   const known=action==='reset'&&(prior.revealed||prior.known);
   active.set(scope,{token:next,session,until:clock()+ttl,high:-1,revealed:false,known,
    sourceId:sourceId==='hf-iex-raw'?sourceId:'fixture'});
   return {kind,token:next,...(known?{resumable:false}:{}),durationMs:session.closeMs-session.openMs,
    sourceId:sourceId==='hf-iex-raw'?sourceId:'fixture'};
  }
  if(action==='resume'){
   if(!ticket||ticket!==offer(scope)||steps!==undefined||token!==undefined)fail();
   const row=active.get(scope);
   // Recheck the exact manifest and tape via the normal prefix reader.
   const prefix=apply(scope,{action:'view',token:row.token,steps:row.cursor});
   if(row.until<=clock())fail();
   return {kind:prefix.kind,sourceId:row.sourceId,token:row.token,
    durationMs:row.session.closeMs-row.session.openMs,prefix,high:row.high,
    ...(row.draft?{draft:row.cursor>=row.draft.steps?row.draft:{objective:row.draft.objective}}:{})};
  }
  const row=current(scope,token),s=row.session;
  if(action==='pause'){
   // Only checkpoint the current frontier. Never advance or fetch a tape here.
   if(row.known||row.revealed||steps!==row.cursor||steps!==row.high||!draft)fail();
   const {objective,mark,levels,reflection,volume}=draft;
   const choiceCounts=new Map([['trend',3],['volume',4],['volatility',4]]);
   const observed=n=>Number.isInteger(n)&&n>0&&n<=steps&&row.observed?.includes(n);
   if(!choiceCounts.has(objective)||typeof volume!=='boolean'||typeof reflection!=='string'||
      reflection.length>1000||!Array.isArray(levels)||levels.length>3)fail();
   if(mark!==null&&(!observed(mark.step)||row.observed[0]===mark.step||
      !Number.isInteger(mark.index)||mark.index<0||mark.index>=choiceCounts.get(objective)))fail();
   const refs=levels.map(({step,field})=>{
    if(!observed(step)||!['open','high','low','close'].includes(field))fail();
    return {step,field};
   });
   // Rotate both handles so a stale tab cannot overwrite a paused draft.
   row.draft={objective,steps,volume,reflection,levels:refs,mark:mark&&{step:mark.step,index:mark.index}};
   row.token=randomBytes(32).toString('base64url');
   row.offer=randomBytes(32).toString('base64url');
   return {paused:true};
  }
  if(action==='reveal'&&row.high>=0){
   const {kind,identity}=chart.view(s.sha256,0);
   delete row.draft;
   row.revealed=true;
   return {kind,identity,manifest};
  }
  if(action!=='view'||!Number.isSafeInteger(steps)||steps<0||steps>row.high+1)fail();
  const view=chart.view(s.sha256,steps);
  if(row.cursor!==steps)row.offer=randomBytes(32).toString('base64url');
  row.observed=view.windows.flatMap((w,i)=>w.coverage==='traded'?[i+1]:[]);
  row.cursor=steps;
  row.high=Math.max(row.high,steps);
  return {kind:view.kind,steps,maxSteps:view.maxSteps,windows:view.windows.map(w=>({
   startMs:w.startMs-s.openMs,endMs:w.endMs-s.openMs,coverage:w.coverage,candle:w.candle
  }))};
 }
 function verify(scope){
  if(!scope)fail();
  gate??=chart.verifier(()=>active.clear());
  return gate.check(scope);
 }
 return {
  // Synchronous reader for isolated, offline callers only.
  act(scope,input){checkArchive();return apply(scope,input);},
  async request(scope,input,validate){
   await verify(scope);
   validate();
   return apply(scope,input);
  },
  verify,offer,sweep,close:()=>gate?.close(),
  revoke(scope){gate?.cancel(scope);active.delete(scope);},
  canKeep(scope,token,sha,pin){
  const row=current(scope,token);
  return row.revealed&&row.session.sha256===sha&&pin===manifest;
 }};
}
