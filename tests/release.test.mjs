import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {execFileSync,spawn} from 'node:child_process';
import {once} from 'node:events';
import {cp,mkdtemp,readFile,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {basename,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {approved,approvalText,candidate} from '../ops/release-policy.mjs';
const old='a'.repeat(40), sha='b'.repeat(40),tag='charakk-v0.4.1';
const {privateKey,publicKey}=generateKeyPairSync('ed25519');
const valid={tag_name:tag,author:{login:'ashiqthaha'},draft:false,prerelease:false,body:JSON.stringify({version:1,commit:sha,migrations:'none',signature:sign(null,Buffer.from(approvalText(tag,sha)),privateKey).toString('base64')})};
const workflow={id:1,head_branch:'main',head_sha:sha,event:'push',status:'completed',conclusion:'success',created_at:'2026-01-03T00:00:00Z'};
function api({release=valid, runs=[workflow],head=sha,lineage='ahead',main='identical'}={}){
 return async path=>{
  if(path==='/releases/latest')return release;
  if(path==='/commits/'+tag)return {sha:head};
  if(path==='/compare/'+old+'...'+sha)return {status:lineage,merge_base_commit:{sha:old}};
  if(path==='/compare/'+sha+'...main')return {status:main,merge_base_commit:{sha}};
  if(path.startsWith('/actions/workflows/ci.yml/runs?')&&path.includes('head_sha='+sha))return {workflow_runs:runs};
  throw Error('unexpected path');
 };
}
test('release selection requires signed approval, exact tag, main lineage and latest successful CI',async()=>{
 assert.deepEqual(approved(valid,publicKey),{sha,tag});
 assert.equal(approved({...valid,prerelease:true},publicKey),null);
 assert.equal(approved({...valid,author:{login:'other'}},publicKey),null);
 assert.equal(approved({...valid,tag_name:'charakk-v0.4.2'},publicKey),null);
 assert.equal(approved({...valid,body:valid.body.replace(sha,'c'.repeat(40))},publicKey),null);
 assert.deepEqual(await candidate({get:api(),publicKey,current:old}),{sha,tag});
 assert.equal(await candidate({get:api(),publicKey,current:sha}),null);
 assert.equal(await candidate({get:api({release:null}),publicKey,current:old}),null);
 await assert.rejects(candidate({get:api({head:old}),publicKey,current:old}),/tag/);
 await assert.rejects(candidate({get:api({lineage:'diverged'}),publicKey,current:old}),/lineage/);
 await assert.rejects(candidate({get:api({main:'behind'}),publicKey,current:old}),/main/);
 await assert.rejects(candidate({get:api({runs:[{...workflow,head_sha:old}]}),publicKey,current:old}),/workflow/);
 await assert.rejects(candidate({get:api({runs:[workflow,{...workflow,id:2,status:'in_progress',conclusion:null,created_at:'2026-01-04T00:00:00Z'}]}),publicKey,current:old}),/workflow/);
});
test('SQLite preflight verifies a real WAL backup and blocks schema changes, missing data and overwrites',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'charakk-release-test-'));
 const live=join(dir,'live.db'), copy=join(dir,'backup.db'), pending=join(dir,'different.db');
 const db=new DatabaseSync(live);
 try{
  db.exec('PRAGMA journal_mode=WAL; CREATE TABLE acct (id INTEGER); INSERT INTO acct VALUES (7);');
  const invoke=(mode,path)=>execFileSync(process.execPath,['ops/release-db.mjs',mode,live,path],{stdio:'pipe'});
  invoke('backup',copy);
  const b=new DatabaseSync(copy,{readOnly:true});try{assert.equal(b.prepare('SELECT id FROM acct').get().id,7);}finally{b.close();}
  invoke('compare',copy);
  assert.throws(()=>invoke('backup',copy),/replace/);
  assert.throws(()=>invoke('compare',join(dir,'missing.db')),/Missing/);
  const c=new DatabaseSync(pending);c.exec('CREATE TABLE acct (id INTEGER, extra TEXT);');c.close();
  assert.throws(()=>invoke('compare',pending),/Migration required/);
  await writeFile(join(dir,'invalid.db'),'not sqlite');
  assert.throws(()=>invoke('compare',join(dir,'invalid.db')));
 }finally{db.close();await rm(dir,{recursive:true,force:true});}
});
test('a release starts from nothing but the files it keeps',async t=>{
 const root=fileURLToPath(new URL('..',import.meta.url)),folder=await mkdtemp(join(tmpdir(),'charakk-kept-'));
 let server;
 t.after(async()=>{
  if(server?.exitCode===null){server.kill();await once(server,'exit');}
  await rm(folder,{recursive:true,force:true});
 });
 const [,list]=(await readFile(root+'ops/release-runner.sh','utf8')).match(/^keep=\((.+)\)$/m),kept=list.split(' ');
 // A first installation copies the same files.
 const install=await readFile(root+'ops/install-vm.sh','utf8');
 for(const file of kept){
  assert.ok(install.includes(basename(file)),file+' is missing from install-vm.sh');
  await cp(root+file,join(folder,file));
 }
 server=spawn(process.execPath,['vm/server.mjs'],{cwd:folder,stdio:['ignore','pipe','pipe'],
  env:{PATH:process.env.PATH,PORT:'0',CHARAKK_DB:join(folder,'practice.sqlite'),CHARAKK_MARKET_ENABLED:'false',CHARAKK_SYNTHETIC_ARENA:'paper'}});
 let trouble='';server.stderr.on('data',d=>{trouble+=d;});
 const said=await Promise.race([once(server.stdout,'data').then(String),once(server,'exit').then(()=>'')]);
 assert.match(said,/listening on loopback port/,trouble);
 const answer=await fetch('http://127.0.0.1:'+said.trim().split(' ').at(-1)+'/health');
 assert.deepEqual(await answer.json(),{ok:true,paperOnly:true});
});
