import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {randomUUID} from 'node:crypto';
import {nativeAuth} from '../vm/dist/native.mjs';

test('native sign-in requires a pinned existing owner and a single fresh proof per link',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE users(id TEXT PRIMARY KEY,username TEXT UNIQUE)');
 const id=randomUUID();
 const settings={CHARAKK_SIGNUPS:'closed',CHARAKK_NATIVE_AUTH:'setup',CHARAKK_OWNER_ID:id,
  CHARAKK_OIDC_ISSUER:'https://id.example',CHARAKK_OIDC_CLIENT_ID:'fixture',CHARAKK_OIDC_CLIENT_SECRET:randomUUID()};
 const create=(extra={})=>nativeAuth({db,config:{...settings,...extra},origin:'https://practice.example',
  move:(r,path,cookie)=>r.cookie=cookie,okAttempt:()=>true,sameSite:()=>true,
  response:(_,status,options)=>options});
 assert.throws(()=>create());
 db.prepare('INSERT INTO users VALUES (?,?)').run(id,'pilot');
 for(const extra of [{CHARAKK_SIGNUPS:'open'},{CHARAKK_ACCESS_OWNER:'{}'},{CHARAKK_NATIVE_AUTH:undefined},
  {CHARAKK_MARKET_ENABLED:'true'},{CHARAKK_OIDC_ISSUER:'http://id.example'}])assert.throws(()=>create(extra));
 const app=create();
 assert.throws(()=>create({CHARAKK_NATIVE_AUTH:'on'}));
 assert.throws(()=>app.proof({},randomUUID()));
 const res={};
 app.proof(res,id);
 const req={method:'POST',headers:{cookie:res.cookie.split(';')[0],'content-type':'application/json'}};
 const options=await app.handle(req,{},'/auth/register');
 assert.equal(options.rp.id,'practice.example');
 assert.equal(options.authenticatorSelection.userVerification,'required');
 await assert.rejects(app.handle(req,{},'/auth/register'));
 assert.equal(db.prepare('SELECT count(*) n FROM native_passkey').get().n,0);
 assert.equal(db.prepare('SELECT count(*) n FROM native_oidc').get().n,0);
 db.close();
});
