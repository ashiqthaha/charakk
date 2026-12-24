// Disposable Linux test only. Pause after an actual read, without changing
// file bytes, hash decisions, login checks, queue results or HTTP handlers.
import fs from 'node:fs';
import {syncBuiltinESMExports} from 'node:module';
import {isMainThread,Worker,workerData} from 'node:worker_threads';
import {join} from 'node:path';
const dir=process.env.CHARAKK_TEST_BARRIER;
const flag=name=>join(dir,name);
if(isMainThread){
 const post=Worker.prototype.postMessage;
 Worker.prototype.postMessage=function(...args){
  const result=post.apply(this,args);
  if(fs.existsSync(flag('hold')))fs.appendFileSync(flag('submitted'),'1');
  return result;
 };
 process.on('SIGTERM',()=>fs.writeFileSync(flag('term'),'1'));
}else if(workerData?.charakkManifest){
 const read=fs.readSync;
 fs.readSync=function(...args){
  const n=read.apply(this,args);
  if(n&&fs.existsSync(flag('hold'))){
   fs.writeFileSync(flag('reading'),'1');
   const cell=new Int32Array(new SharedArrayBuffer(4));
   for(let i=0;i<1500&&fs.existsSync(flag('hold'));i++)Atomics.wait(cell,0,0,10);
   if(fs.existsSync(flag('hold')))throw Error('test barrier expired');
  }
  return n;
 };
 syncBuiltinESMExports();
}
