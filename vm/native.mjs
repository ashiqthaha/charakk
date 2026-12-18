import * as oidc from 'openid-client';
import {generateRegistrationOptions,verifyRegistrationResponse,
 generateAuthenticationOptions,verifyAuthenticationResponse} from '@simplewebauthn/server';
import {randomBytes} from 'node:crypto';

const random=()=>randomBytes(32).toString('base64url');
const check=value=>{if(!value)throw Error('Authentication unavailable');};
const lifetime=300;
const flowName='__Host-charakk-flow';
const getCookie=(req,name)=>(req.headers.cookie??'').split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1);
const flowCookie=id=>flowName+'='+id+'; HttpOnly; Secure; Path=/; SameSite=Lax; Max-Age='+lifetime;

export function nativeAuth({db,config,origin,body,response,html,move,sameSite,okAttempt,issue}){
 const {CHARAKK_NATIVE_AUTH:mode,CHARAKK_OWNER_ID:owner,CHARAKK_OWNER_USERNAME:username,CHARAKK_OIDC_ISSUER:issuer,
  CHARAKK_OIDC_CLIENT_ID:clientId,CHARAKK_OIDC_CLIENT_SECRET:secret}=config;
 if(mode===undefined){
  check([owner,username,issuer,clientId,secret].every(x=>x===undefined));
  return null;
 }
 const bridge=mode==='password-setup',setup=mode==='setup'||bridge;
 check((setup||mode==='on')&&(mode==='setup'?!!config.CHARAKK_ACCESS_OWNER:config.CHARAKK_ACCESS_OWNER===undefined)&&config.CHARAKK_SIGNUPS==='closed'
  &&config.CHARAKK_MARKET_ENABLED!=='true'&&origin.startsWith('https://')&&owner&&issuer&&clientId&&secret);
 const provider=new URL(issuer);
 check(provider.protocol==='https:'&&!provider.username&&!provider.password&&!provider.hash&&!provider.search);
 const user=db.prepare('SELECT username FROM users WHERE id=?').get(owner);
 check(user);
 if(bridge||username!==undefined)check(username===user.username);
 if(mode==='setup'){
  const pin=JSON.parse(config.CHARAKK_ACCESS_OWNER);
  check(pin.userId===owner&&pin.username===user.username);
 }
 const rpID=new URL(origin).hostname;
 const callback=origin+'/auth/callback';
 if(setup)db.exec(`
  CREATE TABLE IF NOT EXISTS native_oidc(
   owner TEXT PRIMARY KEY REFERENCES users(id), issuer TEXT NOT NULL, subject TEXT NOT NULL, UNIQUE(issuer,subject));
  CREATE TABLE IF NOT EXISTS native_passkey(
   id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), rp TEXT NOT NULL,
   publicKey BLOB NOT NULL, counter INTEGER NOT NULL);
 `);
 const identity=()=>db.prepare('SELECT subject FROM native_oidc WHERE owner=? AND issuer=?').get(owner,issuer);
 const keys=()=>db.prepare('SELECT id FROM native_passkey WHERE owner=? AND rp=?').all(owner,rpID);
 if(!setup)check(identity()&&keys().length);
 let client;
 async function discover(){
  client??=oidc.discovery(provider,clientId,{client_secret:secret,id_token_signed_response_alg:'RS256'},undefined,
   {execute:[oidc.enableNonRepudiationChecks],timeout:6}).catch(e=>{client=undefined;throw e;});
  const c=await client;
  const meta=c.serverMetadata();
  check(meta.issuer===issuer&&[meta.authorization_endpoint,meta.token_endpoint,meta.jwks_uri].every(u=>new URL(u).protocol==='https:'));
  return c;
 }
 // Browser-bound, single-use transactions. Restart invalidates any in progress.
 const pending=new Map();
 let generation=0;
 function store(kind,binding,data={}){
  for(const [id,x] of pending)if(x.until<=Date.now())pending.delete(id);
  check(pending.size<256);
  const id=random();
  pending.set(id,{kind,binding,until:Date.now()+lifetime*1000,...data});
  return flowCookie(id);
 }
 function consume(req,kind,binding){
  const id=getCookie(req,flowName),x=pending.get(id);
  pending.delete(id);
  check(x?.kind===kind&&x.binding===binding&&x.until>Date.now());
  return x;
 }
 function page(res,link=false,failed=false,status=200){
  const first=setup&&!link&&!identity()&&!keys().length;
  html(res,`<main><section class="panel signin native">
   <div class="brokerHead"><svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="3" d="M3 11v9M10 3v15M17 1v10"/></svg>Charakk <span>PAPER ONLY</span></div>
   <h1>${first&&!bridge?'Set up sign-in':link?'Add a sign-in method':'Sign in to practice'}</h1>
   ${bridge&&!link?`<form method="post" action="/login">
   <label for="username">Username</label><input id="username" name="username" autocomplete="username" required maxlength="24">
   <label for="password">Password</label><input id="password" name="password" type="password" autocomplete="current-password" minlength="12" maxlength="128" required>
   <button class="primary full" type="submit">Sign in</button>
   <button class="full" type="submit" name="intent" value="manage">Manage sign-in</button></form>`:''}
   ${first?'': `<p>${link?'Choose one method. Confirm your private account again before each change.':'Open your private desk with a linked sign-in method.'}</p>
   <button class="primary full" data-auth="${link?'register':'passkey'}">${link?'Create a passkey':'Use a passkey'}</button>
   ${link&&identity()?'<p>Single sign-on linked.</p>':'<button class="full" data-auth="'+(link?'link':'sso')+'">'+(link?'Link single sign-on':'Continue with SSO')+'</button>'}`}
   <p role="alert">${failed?'Sign-in failed. Try again with a linked account.':''}</p>
   ${setup&&!bridge&&!link?`<form method="post" action="/auth/confirm">
   <p>Private setup allows changes to your existing practice account. Continue only on your own device.</p>
   <button type="submit">Confirm my practice account</button></form>`:''}
   ${link?`<details><summary>Recover account</summary>
   <p>Removing a method ends all practice sessions. Keep the private gate active until you replace it.</p>
   ${[['passkeys','all passkeys',keys().length],['sso','single sign-on',identity()]].map(([kind,label,linked])=>linked?
    `<form method="post" action="/auth/revoke-${kind}"><label><input type="checkbox" required name="confirm" value="${kind}"> Remove ${label} and end sessions</label>
    <button>Revoke ${label}</button></form>`:'').join('')}</details>`:''}
   ${link?'<a href="/login">Back to sign in</a>':''}
   ${!setup?'<details><summary>Can’t sign in?</summary><p>Try your other linked method. For a lost device or blocked provider, ask your operator to reopen private recovery. Never share a password or sign-in code.</p></details>':''}
  </section></main><script defer src="/assets/signin.js"></script>`,status);
 }
 async function handle(req,res,path,session,verified){
  if(setup&&!bridge)check(verified?.owner===owner&&verified.binding);
  const binding=verified?.binding;
  const epoch=generation;
  const save=(kind,data)=>{
   check(epoch===generation);
   return store(kind,binding,data);
  };
  const take=(req,kind)=>consume(req,kind,binding);
  const post=req.method==='POST';
  if(path==='/signup'||path==='/enroll'||(path==='/login'&&post))
   return response(res,403,{error:'Registration and local login are closed.'});
  if(path==='/login'&&!post)return session?move(res,'/'):page(res,false,req.url==='/login?failed=1');
  if(path==='/auth/setup'&&setup&&!post){
   const p=pending.get(getCookie(req,flowName));
   return p?.kind==='proof'&&p.binding===binding&&p.until>Date.now()?page(res,true):move(res,'/login');
  }
  check(!session&&okAttempt('native',120));
  if(setup&&post&&sameSite(req)){
   if(!bridge&&path==='/auth/confirm')return move(res,'/auth/setup',save('proof'));
   if(path==='/auth/revoke-passkeys'||path==='/auth/revoke-sso'){
    const passkeys=path==='/auth/revoke-passkeys';
    const form=new URLSearchParams(await body(req,128));
    check(form.get('confirm')===(passkeys?'passkeys':'sso'));
    take(req,'proof');
    db.exec('BEGIN IMMEDIATE');
    try{
     const sql=passkeys?'DELETE FROM native_passkey WHERE owner=?':'DELETE FROM native_oidc WHERE owner=?';
     check(db.prepare(sql).run(owner).changes>0);
     db.prepare('DELETE FROM sessions WHERE owner=?').run(owner);
     db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e;}
    generation++;
    pending.clear();
    return move(res,'/login');
   }
  }
  if(path==='/auth/callback'&&req.method==='GET'){
   const tx=take(req,'oidc');
   const url=new URL(req.url,origin);
   check(url.origin===origin&&url.pathname==='/auth/callback');
   const tokens=await oidc.authorizationCodeGrant(await discover(),url,{
    expectedState:tx.state,expectedNonce:tx.nonce,pkceCodeVerifier:tx.verifier,idTokenExpected:true});
   const claims=tokens.claims();
   check(claims?.iss===issuer&&typeof claims.sub==='string'&&claims.sub.length>0&&claims.sub.length<=255&&
    (claims.azp===undefined||claims.azp===clientId)&&
    (!Array.isArray(claims.aud)||claims.aud.length===1||claims.azp===clientId)&&epoch===generation&&tx.until>Date.now());
   if(tx.link){
    check(setup);
    db.prepare('INSERT INTO native_oidc(owner,issuer,subject) VALUES(?,?,?)').run(owner,issuer,claims.sub);
   }else check(identity()?.subject===claims.sub);
   return move(res,'/',issue(owner));
  }
  check(post&&sameSite(req)&&req.headers['content-type']?.startsWith('application/json'));
  if(path==='/auth/link'||path==='/auth/sso'){
   const link=path==='/auth/link';
   if(link){check(setup&&!identity());take(req,'proof');}
   const verifier=oidc.randomPKCECodeVerifier(),state=oidc.randomState(),nonce=oidc.randomNonce();
   const url=oidc.buildAuthorizationUrl(await discover(),{redirect_uri:callback,scope:'openid',response_type:'code',
    code_challenge:await oidc.calculatePKCECodeChallenge(verifier),code_challenge_method:'S256',state,nonce,prompt:'select_account'});
   return response(res,200,{url:url.href},undefined,{'Set-Cookie':save('oidc',{link,verifier,state,nonce})});
  }
  if(path==='/auth/register'||path==='/auth/passkey'){
   const register=path==='/auth/register';
   if(register){check(setup&&keys().length<8);take(req,'proof');}
   const options=register?await generateRegistrationOptions({rpID,rpName:'Charakk',userName:user.username,
    userID:Buffer.from(owner),excludeCredentials:keys(),attestationType:'none',supportedAlgorithmIDs:[-7,-257],
    authenticatorSelection:{residentKey:'required',userVerification:'required'}}):
    await generateAuthenticationOptions({rpID,userVerification:'required'});
   return response(res,200,options,undefined,{'Set-Cookie':save('webauthn',{register,challenge:options.challenge})});
  }
  check(path==='/auth/finish');
  const tx=take(req,'webauthn');
  const result=JSON.parse(await body(req,65536));
  const opts={response:result,expectedChallenge:tx.challenge,expectedOrigin:origin,expectedRPID:rpID,requireUserVerification:true};
  if(tx.register){
   check(setup);
   const {verified,registrationInfo}=await verifyRegistrationResponse(opts);
   check(verified&&registrationInfo&&epoch===generation&&tx.until>Date.now());
   const {id,publicKey,counter}=registrationInfo.credential;
   db.prepare('INSERT INTO native_passkey(id,owner,rp,publicKey,counter) VALUES(?,?,?,?,?)').run(id,owner,rpID,publicKey,counter);
  }else{
   const credential=db.prepare('SELECT id,publicKey,counter FROM native_passkey WHERE id=? AND owner=? AND rp=?').get(result.id,owner,rpID);
   check(credential&&result.response.userHandle===Buffer.from(owner).toString('base64url'));
   const {verified,authenticationInfo}=await verifyAuthenticationResponse({...opts,credential});
   check(verified&&epoch===generation&&tx.until>Date.now());
   check(db.prepare('UPDATE native_passkey SET counter=? WHERE id=? AND counter=?').run(authenticationInfo.newCounter,credential.id,credential.counter).changes===1);
  }
  return response(res,200,{url:'/'},undefined,{'Set-Cookie':issue(owner)});
 }
 function passwordProof(res,id){
  check(bridge&&id===owner);
  return move(res,'/auth/setup',store('proof',undefined));
 }
 return {owner,handle,page,bridge,passwordProof};
}
export {googleAuth} from './google.mjs';
