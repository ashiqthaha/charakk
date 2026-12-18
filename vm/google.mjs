import * as oidc from 'openid-client';
import {randomBytes} from 'node:crypto';

const issuer='https://accounts.google.com';
const random=()=>randomBytes(32).toString('base64url');
function check(ok){if(!ok)throw Error('Google sign-in unavailable');}

// Additional checks after openid-client validates the signed ID token, state and nonce.
export function googleSubject(claims,clientId){
 const aud=claims?.aud;
 check(claims?.iss===issuer&&typeof claims.sub==='string'&&/^\S{1,255}$/.test(claims.sub));
 check((aud===clientId||(Array.isArray(aud)&&aud.length===1&&aud[0]===clientId))&&
  (claims.azp===undefined||claims.azp===clientId));
 return claims.sub;
}

export function googleAuth({config,origin,db}){
 if(config.CHARAKK_GOOGLE!=='on')return null;
 const clientId=config.CHARAKK_GOOGLE_CLIENT_ID,secret=config.CHARAKK_GOOGLE_CLIENT_SECRET;
 check(clientId?.trim()&&secret?.trim()&&origin.startsWith('https://')&&config.CHARAKK_SIGNUPS==='open'&&
  config.CHARAKK_NATIVE_AUTH===undefined&&config.CHARAKK_ACCESS_OWNER===undefined);
 // Do not silently import or shadow a private pilot identity.
 if(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='native_oidc'").get())
  check(!db.prepare('SELECT 1 FROM native_oidc LIMIT 1').get());
 db.exec(`CREATE TABLE IF NOT EXISTS google_accounts(
  issuer TEXT NOT NULL, subject TEXT NOT NULL, owner TEXT NOT NULL UNIQUE REFERENCES users(id),
  PRIMARY KEY(issuer,subject))`);
 const lookup=db.prepare('SELECT owner FROM google_accounts WHERE issuer=? AND subject=?');
 const insert=db.prepare('INSERT INTO google_accounts(issuer,subject,owner) VALUES (?,?,?)');
 const callback=origin+'/auth/callback';
 let discovery;
 async function client(){
  discovery??=oidc.discovery(new URL(issuer),clientId,{client_secret:secret,id_token_signed_response_alg:'RS256'},
   oidc.ClientSecretPost(secret),{execute:[oidc.enableNonRepudiationChecks],timeout:6})
   .catch(e=>{discovery=undefined;throw e;});
  const c=await discovery,m=c.serverMetadata();
  check(m.issuer===issuer&&m.authorization_endpoint===issuer+'/o/oauth2/v2/auth'&&
   m.token_endpoint==='https://oauth2.googleapis.com/token'&&m.jwks_uri==='https://www.googleapis.com/oauth2/v3/certs');
  return c;
 }
 const pending=new Map();
 const key=req=>(req.headers.cookie??'').split(';').map(s=>s.trim()).find(s=>s.startsWith('__Host-charakk-google='))?.split('=')[1];
 function cancel(req){pending.delete(key(req));}
 function save(data){
  for(const [id,item] of pending)if(item.expires<=Date.now())pending.delete(id);
  check(pending.size<256);
  const id=random();
  pending.set(id,{...data,expires:Date.now()+300000});
  return '__Host-charakk-google='+id+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=300';
 }
 function read(req,kind,consume=false){
  const item=pending.get(key(req));
  if(consume)cancel(req);
  check(item?.kind===kind&&item.expires>Date.now());
  return item;
 }
 async function start(req){
  cancel(req);
  const c=await client(),state=oidc.randomState(),nonce=oidc.randomNonce(),verifier=oidc.randomPKCECodeVerifier();
  const url=oidc.buildAuthorizationUrl(c,{redirect_uri:callback,response_type:'code',scope:'openid',
   prompt:'select_account',state,nonce,code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256'});
  return {url:url.href,cookie:save({kind:'code',state,nonce,verifier})};
 }
 async function finish(req){
  const tx=read(req,'code',true),url=new URL(req.url,origin);
  check(url.origin===origin&&url.pathname==='/auth/callback');
  const tokens=await oidc.authorizationCodeGrant(await client(),url,{
   expectedState:tx.state,expectedNonce:tx.nonce,pkceCodeVerifier:tx.verifier,idTokenExpected:true});
  const subject=googleSubject(tokens.claims(),clientId);
  check(tx.expires>Date.now());
  const account=lookup.get(issuer,subject);
  if(account)return {owner:account.owner};
  return {cookie:save({kind:'decision',subject,form:random()})};
 }
 // Called only after fresh password verification or explicit signup. Synchronous
 // transaction prevents a conflicting link from leaving an orphan account.
 function bind(req,form,owner,create,issue){
  const tx=read(req,'decision',true);
  check(tx.form===form);
  db.exec('BEGIN IMMEDIATE');
  try{
   if(create)create();
   insert.run(issuer,tx.subject,owner);
   const cookie=issue(owner,null,true);
   db.exec('COMMIT');
   return cookie;
  }catch(e){db.exec('ROLLBACK');throw e;}
 }
 return {start,finish,bind,cancel,form:req=>read(req,'decision').form};
}
