// Offline only. Supply two trusted, extracted chart-only runtime directories.
// A temporary synthetic archive and two disposable SQLite files are removed on exit.
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
const sha=b=>createHash('sha256').update(b).digest('hex');
if(process.argv.length!==4)throw Error('Expected baseline and candidate runtime directories');
const root=mkdtempSync(join(tmpdir(),'synthetic-bench-')),dir=join(root,'history'),probe=join(root,'probe.mjs');
try{
 mkdirSync(dir);
 const sessions=[];
 for(let i=0;i<37049;i++){
  const symbol='F'+String(i%150).padStart(3,'0'),openMs=Date.UTC(2023,0,1+Math.floor(i/150),15);
  const row={symbol,issuerId:'sim.'+symbol,exchange:'TEST',currency:'USD',openMs,closeMs:openMs+600000,availableMs:openMs+87000000};
  const tape=JSON.stringify({version:1,sourceId:'synthetic',...row,verifiedEmptyMinutes:[],
   bars:Array.from({length:10},(_,j)=>({startMs:openMs+j*60000,open:5,high:6,low:4,close:5,volume:1}))});
  const sha256=sha(tape);
  writeFileSync(join(dir,sha256+'.json'),tape);
  sessions.push({...row,sha256});
 }
 const manifest=JSON.stringify({version:1,sourceId:'synthetic',sourceLabel:'Synthetic benchmark',attribution:'Synthetic only',minDelayMs:86400000,sessions}).padEnd(8679575);
 assert.equal(manifest.length,8679575);
 writeFileSync(join(dir,'manifest.json'),manifest);
 writeFileSync(probe,`
 import {monitorEventLoopDelay} from 'node:perf_hooks';
 import {isMainThread} from 'node:worker_threads';
 if(isMainThread){
  const monitor=monitorEventLoopDelay({resolution:1});
  process.on('message',action=>{
   if(action==='start'){monitor.reset();monitor.enable();process.send('ready');}
   else {monitor.disable();process.send({loopP95:monitor.percentile(95)/1e6,loopMax:monitor.max/1e6});}
  });
 }`);
 console.log(process.version, sessions.length,'synthetic sessions',manifest.length,'bytes. All timings in ms.');
 for(const [i,path] of process.argv.slice(2).entries()){
  const child=fork('vm/server.mjs',[],{cwd:resolve(path),silent:true,execArgv:['--import',probe],
   env:{PATH:process.env.PATH,PORT:'0',CHARAKK_DB:join(root,i+'.sqlite'),CHARAKK_SIGNUPS:'open',
    CHARAKK_MARKET_ENABLED:'false',CHARAKK_HISTORICAL_CHART:'on',CHARAKK_HISTORICAL_DISPLAY_APPROVED:'yes',
    CHARAKK_HISTORICAL_SOURCE:'synthetic',CHARAKK_HISTORICAL_DIR:dir,CHARAKK_HISTORICAL_MANIFEST_SHA256:sha(manifest)}});
  try{
   const port=await new Promise((ok,no)=>{
    child.on('exit',()=>no(Error('Child exited')));
    child.stdout.on('data',b=>{const m=String(b).match(/port (\d+)/);if(m)ok(m[1]);});
   });
   const origin='http://127.0.0.1:'+port,clients=[];
   for(let n=0;n<4;n++){
    const res=await fetch(origin+'/signup',{method:'POST',headers:{origin},redirect:'manual',
     body:new URLSearchParams({username:'trial'+n,password:randomUUID()})});
    assert.equal(res.status,303);
    const cookie=res.headers.get('set-cookie').split(';')[0];
    const page=await (await fetch(origin+'/',{headers:{cookie}})).text();
    const scope=page.match(/data-notebook="([^"]+)"/)[1];
    clients.push({headers:{origin,cookie,'X-Practice-Notebook':scope,'Content-Type':'application/json'}});
   }
   const timings=[];
   async function batch(step){
    await Promise.all(clients.map(async c=>{
     const body=step===0?{action:'draw'}:{action:'view',token:c.token,steps:step-1};
     const start=performance.now();
     const r=await fetch(origin+'/api/history-blind',{method:'POST',headers:c.headers,body:JSON.stringify(body)});
     assert.equal(r.status,200);
     const v=await r.json();
     if(!step){assert.ok(v.token);c.token=v.token;}
     else assert.equal(v.windows.length,step-1);
     timings.push(performance.now()-start);
    }));
   }
   async function signal(action){const result=once(child,'message');child.send(action);return (await result)[0];}
   for(let step=0;step<3;step++)await batch(step);
   for(let run=1;run<=3;run++){
    timings.length=0;
    await signal('start');
    const start=performance.now();
    for(let j=0;j<20;j++)await batch(j%3);
    const wall=performance.now()-start;
    const loop=await signal('stop');
    timings.sort((a,b)=>a-b);
    console.log(i?'candidate':'baseline',run,JSON.stringify({requests:timings.length,wall,httpMedian:timings[39],httpP95:timings[75],...loop},
      (_,v)=>typeof v==='number'?Number(v.toFixed(2)):v));
   }
  }finally{if(child.exitCode===null){const done=once(child,'exit');child.kill();await done;}}
 }
}finally{rmSync(root,{recursive:true,force:true});}
