import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,sign} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {mkdtemp,rm,writeFile} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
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
