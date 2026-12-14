import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {existsSync,mkdtempSync,readFileSync,rmSync,unlinkSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomBytes} from 'node:crypto';
import {issue} from '../ops/enroll.mjs';

test('private enrollment stays sealed, consumes one matching code and preserves existing accounts',{timeout:30000},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'charakk-enroll-'));
 const db=join(dir,'test.sqlite'),ticket=db+'.enroll';
 const origin='https://practice.example';
 const password=randomBytes(24).toString('hex');
 let child,base;
 async function stop(){
  if(child&&child.exitCode===null&&child.signalCode===null){
   const exit=once(child,'exit');child.kill();await exit;
  }
 }
 async function start(signups,publicOrigin=origin){
  await stop();
  const env={...process.env,PORT:'0',CHARAKK_DB:db,CHARAKK_MARKET_ENABLED:'false',PUBLIC_ORIGIN:publicOrigin,CHARAKK_SIGNUPS:signups};
  child=spawn(process.execPath,['vm/server.mjs'],{env,stdio:['ignore','pipe','inherit']});
  const [line]=await once(child.stdout,'data');
  base='http://127.0.0.1:'+String(line).match(/port (\d+)/)[1];
 }
 const get=(path,cookie='')=>fetch(base+path,{redirect:'manual',headers:{cookie}});
 const post=(path,username,code='',headers={})=>fetch(base+path,{method:'POST',redirect:'manual',headers:{origin,...headers},body:new URLSearchParams({username,password,code})});
 const cookie=r=>r.headers.get('set-cookie').split(';')[0];
 try{
  await start(undefined);
  assert.equal((await post('/signup','guest')).status,403);
  assert.equal((await get('/enroll')).status,404);
  await start('closed','http://127.0.0.1:0');
  assert.equal((await get('/enroll')).status,404);
  await start('open');
  assert.equal((await get('/enroll')).status,404);
  const existing=cookie(await post('/signup','existing'));
  const funded=await fetch(base+'/api/lab',{method:'POST',headers:{origin,cookie:existing,'Content-Type':'application/json'},body:JSON.stringify({kind:'deposit',id:crypto.randomUUID()})});
  assert.equal((await funded.json()).account.cash,55000);
  await start('closed');
  const form=await (await get('/enroll')).text();
  assert.match(form,/action="\/enroll"/);
  assert.match(form,/name="code" type="password"/);
  assert.equal((await get('/signup')).headers.get('location'),'/login');
  assert.equal((await post('/enroll','owner')).status,403);
  const cli=spawnSync(process.execPath,['ops/enroll.mjs',db,'owner']);
  assert.notEqual(cli.status,0);
  assert.equal(cli.stdout.length,0);
  assert.equal(existsSync(ticket),false);
  assert.throws(()=>issue(db,'bad name'));
  const reserved=issue(db,'existing');
  assert.equal((await post('/enroll','existing',reserved)).status,403);
  unlinkSync(ticket);
  const now=Date.now;
  let expired;
  try{Date.now=()=>now()-601000;expired=issue(db,'owner');}finally{Date.now=now;}
  assert.equal((await post('/enroll','owner',expired)).status,403);
  unlinkSync(ticket);
  writeFileSync(ticket,'invalid');
  assert.equal((await post('/enroll','owner',expired)).status,403);
  unlinkSync(ticket);
  const code=issue(db,' Owner ');
  assert.throws(()=>issue(db,'other'));
  const stored=readFileSync(ticket,'utf8');
  assert.ok(!stored.includes(code)&&!stored.includes('owner'));
  assert.equal((await post('/signup','owner',code)).status,403);
  assert.equal((await post('/enroll','owner',code,{origin:'https://other.example'})).status,403);
  const wrong=await post('/enroll','other',code);
  assert.equal(wrong.status,403);
  const error=await wrong.text();
  assert.ok(!error.includes(code)&&!error.includes(password));
  const bad=await post('/enroll','owner',randomBytes(32).toString('base64url'));
  assert.equal(bad.status,403);
  assert.equal(await bad.text(),error);
  const pair=await Promise.all([post('/enroll','OWNER',code),post('/enroll','owner',code)]);
  assert.deepEqual(pair.map(r=>r.status).sort(),[303,403]);
  assert.equal(existsSync(ticket),false);
  const success=pair.find(r=>r.status===303);
  assert.ok(success.headers.get('set-cookie').includes('Secure'));
  assert.equal((await get('/api/lab',cookie(success))).status,200);
  await start('closed');
  assert.equal((await post('/enroll','owner',code)).status,403);
  assert.equal((await post('/login','owner')).status,303);
  assert.equal((await post('/login','existing')).status,303);
  assert.equal((await (await get('/api/lab',existing)).json()).account.cash,55000);
  for(let i=0;i<12;i++)assert.equal((await post('/enroll','limited')).status,403);
  assert.equal((await post('/enroll','limited')).status,429);
 }finally{await stop();rmSync(dir,{recursive:true,force:true});}
});
