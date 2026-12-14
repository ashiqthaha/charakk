import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {generateKeyPairSync,randomUUID} from 'node:crypto';
import {SignJWT} from 'jose';
import {ownerAccess} from '../vm/dist/access.mjs';

test('Access owner entry, rotation, denial and logout through the real server',{timeout:30000},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'access-')),file=join(dir,'test.sqlite'),keys=join(dir,'jwks');
 const origin='https://practice.example',issuer='https://fixture.cloudflareaccess.com';
 const pin={issuer,audience:'a'.repeat(64),email:'owner@example.test',subject:'fixture-user',username:'pilot',userId:randomUUID()};
 const config=()=>JSON.stringify(pin);
 for(const bad of ['', '{}',JSON.stringify({...pin,issuer:'https://untrusted.example'})])
  assert.throws(()=>ownerAccess(bad,origin,'closed'));
 assert.throws(()=>ownerAccess(config(),origin,'open'));
 assert.throws(()=>ownerAccess(config(),'http://127.0.0.1','closed'));
 const key=kid=>{
  const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
  return {privateKey,jwk:{...publicKey.export({format:'jwk'}),kid,alg:'RS256'}};
 };
 const a=key('first'),b=key('second');
 const publish=(offset,...list)=>writeFileSync(keys,JSON.stringify({offset,keys:list.length?list.map(x=>x.jwk):null}));
 const now=Math.floor(Date.now()/1000);
 const sign=(overrides={},k=a,kid=k.jwk.kid)=>new SignJWT({iss:issuer,aud:[pin.audience],sub:pin.subject,
  email:pin.email,type:'app',iat:now,exp:now+900,...overrides}).setProtectedHeader({alg:'RS256',kid}).sign(k.privateKey);
 let child,base;
 async function stop(){
  if(child&&child.exitCode===null&&child.signalCode===null){const done=once(child,'exit');child.kill();await done;}
 }
 async function start(access){
  await stop();
  child=spawn(process.execPath,['--import','./tests/fixtures/access-keys.mjs','vm/server.mjs'],{
   env:{...process.env,TEST_KEYS:keys,PORT:'0',PUBLIC_ORIGIN:origin,CHARAKK_DB:file,CHARAKK_SIGNUPS:access?'closed':'open',CHARAKK_ACCESS_OWNER:access?config():undefined},
   stdio:['ignore','pipe','inherit']});
  const [line]=await once(child.stdout,'data');
  base='http://127.0.0.1:'+String(line).match(/port (\d+)/)[1];
 }
 let cookie='';
 const request=(path,token,body,site=origin)=>fetch(base+path,{redirect:'manual',method:body===undefined?'GET':'POST',body,
  headers:{cookie,origin:site,'cf-access-authenticated-user-email':pin.email,...(token?{'cf-access-jwt-assertion':token}:{})}});
 try{
  publish(0);
  await start(false);
  const password=randomUUID();
  for(const username of ['pilot','other']){
   const r=await request('/signup',null,new URLSearchParams({username,password}));
   assert.equal(r.status,303);cookie=r.headers.get('set-cookie').split(';')[0];
  }
  const db=new DatabaseSync(file);
  pin.userId=db.prepare('SELECT id FROM users WHERE username=?').get(pin.username).id;
  const before=db.prepare('SELECT count(*) n FROM sessions').get().n;
  await start(true);
  const token=await sign();
  assert.equal((await request('/health')).status,200);
  assert.equal((await request('/',token)).status,403);
  publish(0,a);
  for(const path of ['/','/api/lab','/leaderboard','/api/leaderboard','/assets/client.js'])
   assert.equal((await request(path)).status,403);
  const home=await request('/',token);
  assert.equal(home.status,200);assert.equal(home.headers.get('set-cookie'),null);
  assert.match(await home.text(),/data-signed="1"/);
  assert.equal((await request('/api/lab',token)).status,200);
  const deposit=await fetch(base+'/api/lab',{method:'POST',headers:{origin,cookie,'cf-access-jwt-assertion':token,
   'Content-Type':'application/json'},body:JSON.stringify({kind:'deposit',id:randomUUID()})});
  assert.equal((await deposit.json()).account.cash,55000);
  assert.deepEqual(db.prepare('SELECT owner FROM practice_account').all().map(r=>r.owner),[pin.userId]);
  for(const claims of [{iss:'https://other.cloudflareaccess.com'},{aud:['wrong']},{email:'other@example.test'},
   {sub:'other'},{type:'org'},{exp:now-1},{exp:undefined},{nbf:now+300},{iat:now+300}]){
   assert.equal((await request('/',await sign(claims))).status,403);
  }
  const wrongAlg=await new SignJWT({}).setProtectedHeader({alg:'HS256',kid:'first'}).sign(new Uint8Array(32));
  for(const bad of ['bad',wrongAlg,await sign({},b,'first')])assert.equal((await request('/',bad)).status,403);
  for(const path of ['/login','/signup','/enroll'])assert.equal((await request(path,token,'')).status,403);
  assert.equal((await request('/logout',token,'','https://other.example')).status,403);
  const out=await request('/logout',token,'');
  assert.equal(out.status,303);assert.equal(out.headers.get('location'),'/cdn-cgi/access/logout');
  assert.match(out.headers.get('set-cookie'),/Max-Age=0/);
  assert.equal((await request('/')).status,403);
  publish(10000,b);
  const next=await sign({},b);
  assert.equal((await request('/',next)).status,200);
  assert.equal((await request('/',token)).status,403);
  publish(90000);
  assert.equal((await request('/',next)).status,403);
  publish(90000,b);
  assert.equal((await request('/',next)).status,200);
  assert.equal(db.prepare('SELECT count(*) n FROM sessions').get().n,before);
  assert.equal(db.prepare('SELECT count(*) n FROM users').get().n,2);
  pin.username='other';
  await start(true);
  assert.equal((await request('/',next)).status,403);
  db.close();
  await start(false);
  const login=await request('/login',null,new URLSearchParams({username:'pilot',password}));
  assert.equal(login.status,303);
  cookie=login.headers.get('set-cookie').split(';')[0];
  assert.equal((await (await request('/api/lab')).json()).account.cash,55000);
 }finally{await stop();rmSync(dir,{recursive:true,force:true});}
});
