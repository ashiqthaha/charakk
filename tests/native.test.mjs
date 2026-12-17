import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {nativeAuth} from '../vm/dist/native.mjs';

test('native sign-in requires a pinned existing owner and a single fresh proof per link',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE)');
 const id=randomUUID();
 const settings={CHARAKK_ACCESS_OWNER:JSON.stringify({userId:id,username:"pilot"}),CHARAKK_SIGNUPS:'closed',CHARAKK_NATIVE_AUTH:'setup',CHARAKK_OWNER_ID:id,
  CHARAKK_OIDC_ISSUER:'https://id.example',CHARAKK_OIDC_CLIENT_ID:'fixture',CHARAKK_OIDC_CLIENT_SECRET:randomUUID()};
 const create=(extra={})=>nativeAuth({db,config:{...settings,...extra},origin:'https://practice.example',
  move:(r,path,cookie)=>r.cookie=cookie,okAttempt:()=>true,sameSite:()=>true,
  response:(_,status,options)=>options});
 assert.throws(()=>create());
 db.prepare('INSERT INTO users VALUES (?,?)').run(id,'pilot');
 for(const extra of [{CHARAKK_SIGNUPS:'open'},{CHARAKK_ACCESS_OWNER:'{}'},{CHARAKK_ACCESS_OWNER:undefined},{CHARAKK_ACCESS_OWNER:JSON.stringify({userId:id,username:'other'})},{CHARAKK_NATIVE_AUTH:undefined},
  {CHARAKK_MARKET_ENABLED:'true'},{CHARAKK_OIDC_ISSUER:'http://id.example'}])assert.throws(()=>create(extra));
 const app=create();
 assert.throws(()=>create({CHARAKK_NATIVE_AUTH:'on'}));
 const verified={owner:id,binding:randomUUID()};
 const req={method:'POST',headers:{'content-type':'application/json'}};
 const confirm=async proof=>{
  const res={};
  await app.handle(req,res,'/auth/confirm',null,proof);
  req.headers.cookie=res.cookie.split(';')[0];
 };
 await assert.rejects(confirm());
 await assert.rejects(confirm({...verified,owner:randomUUID()}));
 await confirm(verified);
 await assert.rejects(app.handle(req,{},'/auth/register',null,{...verified,binding:randomUUID()}));
 await confirm(verified);
 const options=await app.handle(req,{},'/auth/register',null,verified);
 assert.equal(options.rp.id,'practice.example');
 assert.equal(options.authenticatorSelection.userVerification,'required');
 await assert.rejects(app.handle(req,{},'/auth/register',null,verified));
 assert.equal(db.prepare('SELECT count(*) n FROM native_passkey').get().n,0);
 assert.equal(db.prepare('SELECT count(*) n FROM native_oidc').get().n,0);
 db.close();
});

test('recovery is atomic, scoped to the pinned owner and invalidates outstanding confirmations',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE);
  CREATE TABLE sessions(owner TEXT);
  CREATE TRIGGER fail_delete BEFORE DELETE ON sessions BEGIN SELECT RAISE(ABORT,'test'); END;`);
 const id=randomUUID(),other=randomUUID();
 for(const [owner,name] of [[id,'pilot'],[other,'another']]){
  db.prepare('INSERT INTO users VALUES (?,?)').run(owner,name);
  db.prepare('INSERT INTO sessions VALUES (?)').run(owner);
 }
 const config={CHARAKK_SIGNUPS:'closed',CHARAKK_NATIVE_AUTH:'setup',CHARAKK_OWNER_ID:id,
  CHARAKK_ACCESS_OWNER:JSON.stringify({userId:id,username:'pilot'}),
  CHARAKK_OIDC_ISSUER:'https://id.example',CHARAKK_OIDC_CLIENT_ID:'fixture',CHARAKK_OIDC_CLIENT_SECRET:randomUUID()};
 const app=nativeAuth({db,config,origin:'https://practice.example',move:(r,path,cookie)=>r.cookie=cookie,
  okAttempt:()=>true,sameSite:()=>true,body:async()=> 'confirm=sso'});
 for(const owner of [id,other])db.prepare('INSERT INTO native_oidc VALUES (?,?,?)').run(owner,config.CHARAKK_OIDC_ISSUER,randomUUID());
 const verified={owner:id,binding:randomUUID()};
 const post=(path,cookie)=>app.handle({method:'POST',headers:{cookie}}, {},path,null,verified);
 async function confirm(){
  const res={};
  await app.handle({method:'POST',headers:{}},res,'/auth/confirm',null,verified);
  return res.cookie.split(';')[0];
 }
 const outstanding=await confirm();
 await assert.rejects(post('/auth/revoke-sso',await confirm()),/test/);
 const owners=table=>db.prepare('SELECT owner FROM '+table+' ORDER BY rowid').all().map(x=>x.owner);
 for(const table of ['native_oidc','sessions'])assert.deepEqual(owners(table),[id,other]);
 db.exec('DROP TRIGGER fail_delete');
 await post('/auth/revoke-sso',await confirm());
 for(const table of ['native_oidc','sessions'])assert.deepEqual(owners(table),[other]);
 db.prepare('INSERT INTO native_oidc VALUES (?,?,?)').run(id,config.CHARAKK_OIDC_ISSUER,randomUUID());
 await assert.rejects(post('/auth/revoke-sso',outstanding),/Authentication unavailable/);
 db.close();
});

test('password setup requires both local pins and rejects assertion-based confirmation',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE)');
 const id=randomUUID();
 db.prepare('INSERT INTO users VALUES (?,?)').run(id,'pilot');
 const create=extra=>nativeAuth({db,origin:'https://practice.example',okAttempt:()=>true,sameSite:()=>true,
  config:{CHARAKK_SIGNUPS:'closed',CHARAKK_NATIVE_AUTH:'password-setup',CHARAKK_OWNER_ID:id,
   CHARAKK_OWNER_USERNAME:'pilot',CHARAKK_OIDC_ISSUER:'https://id.example',CHARAKK_OIDC_CLIENT_ID:'fixture',
   CHARAKK_OIDC_CLIENT_SECRET:randomUUID(),...extra}});
 for(const extra of [{CHARAKK_OWNER_USERNAME:undefined},{CHARAKK_OWNER_USERNAME:'other'},
  {CHARAKK_OWNER_ID:randomUUID()},{CHARAKK_ACCESS_OWNER:'{}'},{CHARAKK_NATIVE_AUTH:'on'}])assert.throws(()=>create(extra));
 const app=create();
 assert.throws(()=>app.passwordProof({},randomUUID()));
 await assert.rejects(app.handle({method:'POST',headers:{}},{},'/auth/confirm',null,{owner:id,binding:randomUUID()}));
 db.close();
});
