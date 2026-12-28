import {kalariStore} from './dist/kalari.mjs';
import {nativeAuth,googleAuth} from './dist/native.mjs';
import {ownerAccess} from './dist/access.mjs';
import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,createHash,scrypt,timingSafeEqual,randomUUID} from 'node:crypto';
import {promisify} from 'node:util';
import {readFileSync,mkdirSync,unlinkSync} from 'node:fs';
import {dirname,resolve} from 'node:path';
import {apply,initial,replayQuotes} from '../lib/lab.ts';
import {dailyConfigured,easternDay,market,privateIex,privateHistory} from '../lib/market.ts';
import {academyView,answer,blankAcademy,guess,writeJournal,notebookAction,changeKeptSession} from '../lib/academy.ts';
import {profileFields,worldRanking} from '../lib/profile.ts';
import {missionRecord,missionView,todayKey,validateDecision} from '../lib/mission.ts';
const config=process.env, port=Number(config.PORT??8095);
let origin=new URL(config.PUBLIC_ORIGIN??('http://127.0.0.1:'+port)).origin;
const secure=origin.startsWith('https:');
if(!secure&&origin!=='http://127.0.0.1:'+port)throw Error('Set an HTTPS PUBLIC_ORIGIN for non-local use.');
const access=ownerAccess(config.CHARAKK_ACCESS_OWNER,origin,config.CHARAKK_SIGNUPS);
const bridge=config.CHARAKK_NATIVE_AUTH==='password-setup';
const passwordLogin=bridge||config.CHARAKK_NATIVE_AUTH===undefined;
const cookieName=!passwordLogin?'__Host-charakk-native':secure?'__Host-charakk':'charakk-local',file=resolve(config.CHARAKK_DB??'data/charakk.sqlite');
process.umask(0o077);
mkdirSync(dirname(file),{recursive:true,mode:0o700});
const db=new DatabaseSync(file);
db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;');
db.exec(`
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE, salt TEXT NOT NULL, pass TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (digest TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES users(id), expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS player_profile (
 owner TEXT PRIMARY KEY REFERENCES users(id),
 display_name TEXT NOT NULL DEFAULT '', display_key TEXT UNIQUE,
 visible INTEGER NOT NULL DEFAULT 0 CHECK (visible IN (0,1)),
 mastered INTEGER NOT NULL DEFAULT 0 CHECK(mastered >= 0),
 first_pass INTEGER NOT NULL DEFAULT 0 CHECK(first_pass BETWEEN 0 AND mastered),
 CHECK (visible=0 OR display_key IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS player_world_rank ON player_profile(mastered DESC,first_pass DESC,display_key) WHERE visible=1 AND mastered>0;
CREATE TABLE IF NOT EXISTS daily_decision (
 owner TEXT NOT NULL REFERENCES users(id), day TEXT NOT NULL,
 choice TEXT NOT NULL, reason TEXT NOT NULL,
 PRIMARY KEY (owner,day)
);
CREATE TABLE IF NOT EXISTS academy_account (owner TEXT PRIMARY KEY REFERENCES users(id), saved TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS practice_account (owner TEXT NOT NULL REFERENCES users(id), mode TEXT NOT NULL CHECK(mode IN ('daily','replay')), rev INTEGER NOT NULL DEFAULT 0, saved TEXT NOT NULL, PRIMARY KEY(owner,mode));
`);
const dig=t=>createHash('sha256').update(t).digest('hex');
const derive=promisify(scrypt), dummy=randomBytes(16).toString('hex');
const ttl=7*86400, windowMs=15*60000;
const attempts=new Map();let hashing=0;
// Never accept a legacy token re-labelled as a native cookie (or the reverse).
const google=googleAuth({db,config,origin});
const namespace=bridge?randomBytes(32).toString('hex'):config.CHARAKK_NATIVE_AUTH;
const sessionDigest=(token,linked=false)=>dig(passwordLogin&&!linked?token:(google?'google:'+config.CHARAKK_GOOGLE_CLIENT_ID:namespace)+':'+token);
function issue(owner,session,linked=false){
 db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now());
 if(session)db.prepare('DELETE FROM sessions WHERE digest=?').run(session.digest);
 const token=randomBytes(32).toString('hex');
 db.prepare('INSERT INTO sessions(digest,owner,expires) VALUES(?,?,?)').run(sessionDigest(token,linked),owner,Date.now()+ttl*1000);
 return cookie(token,ttl);
}
const assets=new Map([['/assets/after-hours.jpg',['image/jpeg','after-hours.jpg']],['/assets/signin.js',['text/javascript; charset=utf-8','signin.js']],['/assets/client.js',['text/javascript; charset=utf-8','client.js']],['/assets/style.css',['text/css; charset=utf-8','style.css']],['/favicon.svg',['image/svg+xml','favicon.svg']]].map(([url,[mime,path]])=>[url,[mime,readFileSync(new URL('./dist/'+path,import.meta.url))]]));
// A single fixed public pageview. Never load vendor code or inspect the form.
const viewScript=`if(location.href===location.origin+'/login' && navigator.doNotTrack!=='1' && !navigator.globalPrivacyControl){
 fetch('https://stats.ashiqthaha.com/api/track',{
  method:'POST',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',
  headers:{'Content-Type':'application/json'},
  body:JSON.stringify({site_id:'443c974d878d',type:'pageview',hostname:location.hostname,pathname:'/login'})
 }).catch(()=>{});
}`;
function response(res,code,body,mime='application/json; charset=utf-8',extra={},publicView=false){
 const connect=publicView?' https://stats.ashiqthaha.com/api/track':'';
 res.writeHead(code,{'Content-Type':mime,'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Content-Security-Policy':`default-src 'self'; connect-src 'self'${connect}; img-src 'self'; script-src 'self'; style-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'`,...extra});
 res.end(mime.startsWith('application/json')?JSON.stringify(body):body);
}
// Native form POSTs need the document origin for the exact-origin check.
const html=(res,markup,status=200,publicView=false)=>response(res,status,'<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Charakk · Paper trading lab</title><link rel="icon" href="/favicon.svg"><link rel="stylesheet" href="/assets/style.css">'+(publicView?'<script defer src="/assets/login-view.js"></script>':'')+'</head><body>'+markup+'</body></html>','text/html; charset=utf-8',{'Referrer-Policy':'same-origin'},publicView);
const native=nativeAuth({db,config,origin,body,response,html,move,sameSite,okAttempt,issue:owner=>issue(owner,null,true)});
// Private market views exist only for the pinned owner. Setup cannot read them.
const ownerOnly=!!access&&!native||config.CHARAKK_NATIVE_AUTH==='on';
const iex=privateIex(config,ownerOnly);
// This optional pin authorizes only history reads. It never authenticates a request.
let historyOwner;
if(config.CHARAKK_HISTORY_OWNER!==undefined){
 const pin=JSON.parse(config.CHARAKK_HISTORY_OWNER);
 if(access||native||!secure||config.CHARAKK_SIGNUPS!=='closed'||!pin?.userId||!pin.username||
    db.prepare('SELECT username FROM users WHERE id=?').get(pin.userId)?.username!==pin.username)
  throw Error('Invalid private history configuration.');
 historyOwner=pin.userId;
}
const history=ownerOnly||historyOwner?privateHistory():null;
// Private history is optional, and an ordinary release leaves its files out. Load them only when switched on.
const {historyChart,blindPractice}=config.CHARAKK_HISTORICAL_CHART==='on'?await import('./history-chart.mjs'):{};
const historicalChart=historyChart?.(config)??null;
const archivePin=config.CHARAKK_HISTORICAL_MANIFEST_SHA256;
const drills=historicalChart?blindPractice(historicalChart,archivePin):null;
if(drills)setInterval(drills.sweep,60000).unref();
function pinnedView(sha256,manifest,steps){
 if(!historicalChart||manifest!==archivePin||!/^[a-f0-9]{64}$/.test(sha256))throw Error();
 // Callers verify the manifest before loading notebook state. Every step verifies the exact tape.
 return historicalChart.view(sha256,steps);
}
// Use the pinned catalog label only. No tape is opened on desk landing.
const historicalLabel=historicalChart?.symbols().sourceLabel.replaceAll('&','&amp;')
 .replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
// Display rights alone never enable the hypothetical exercise.
const exerciseClient=historicalChart&&config.CHARAKK_HISTORICAL_EXERCISE_APPROVED==='yes'
 ?readFileSync(new URL('./dist/exercise-client.js',import.meta.url)):null;
const allow=config.CHARAKK_SIGNUPS==='open';
const countLoginViews=allow&&!native&&!access&&config.CHARAKK_RYBBIT==='login';
const enrollment=secure&&config.CHARAKK_SIGNUPS==='closed';
function validCode(username,code){
 if(!/^[A-Za-z0-9_-]{43}$/.test(code))return false;
 try{
  const {expires,digest}=JSON.parse(readFileSync(file+'.enroll','utf8'));
  const remaining=expires-Date.now();
  if(!Number.isSafeInteger(expires)||remaining<=0||remaining>600_000||typeof digest!=='string'||!/^[0-9a-f]{64}$/.test(digest))return false;
  return timingSafeEqual(Buffer.from(digest),Buffer.from(dig(JSON.stringify([expires,username,code]))));
 }catch{return false;}
}
function login(res,err='',status=200,isSignup=false,enroll=false,publicView=false,decision=''){
 if(native)return native.page(res,false,true,status);
 const codeField=enroll?'<label for="code">One-time enrollment code</label><input id="code" name="code" type="password" autocomplete="one-time-code" required maxlength="43">':'';
 const form=`${err?'<p class="alert error" role="alert">'+err+'</p>':''}<form method="post" action="${enroll?'/enroll':isSignup?'/signup':'/login'}">${decision?'<input type="hidden" name="googleProof" value="'+decision+'">':''}<label for="username">Username</label><input id="username" name="username" pattern="[a-zA-Z0-9_]{3,24}" autocomplete="username" required maxlength="24">${codeField}<label for="password">Password${isSignup?' (12–128 characters)':''}</label><input id="password" name="password" type="password" autocomplete="${isSignup?'new-password':'current-password'}" minlength="12" maxlength="128" required><p><button class="primary" type="submit">${decision?(isSignup?'Create and link account':'Link existing account'):isSignup?'Create practice account':'Sign in'}</button></p></form>`;
 if(!enroll)return html(res,`<main class="afterHours${isSignup?' joining':''}">
  <div class="cover">
   <img src="/assets/after-hours.jpg" width="1122" height="1402" alt="Charakk After Hours. Cherries with price-chart stems and a loss receipt. You saw the red flags. You bought more. 18+ · Paper trading only · No real money.">
  </div>
  <div class="edition">
   <section aria-labelledby="enter">
    <div class="charakkLockup"><svg aria-hidden="true" width="30" height="30" viewBox="0 0 32 32" focusable="false"><rect width="32" height="32" rx="7" fill="#98182b"/><circle cx="10.5" cy="21" r="4" fill="#fff8ef"/><circle cx="21.5" cy="21" r="4" fill="#fff8ef"/><path d="M10.5 17 16 9l5.5 8M16 9l5-3" stroke="#fff8ef" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg><strong>Charakk</strong><span>Paper trading</span></div>
    <h1 id="enter">${decision&&!isSignup?'Link account':isSignup?'Create account':'Sign in'}<span aria-hidden="true">.</span></h1>
    <p class="paperNote">${decision?'No real money. Your practice account stays yours.':isSignup?'Start with $500 of pretend money. No deposits. No real money.':'Practice trading without putting real money on the line.'}</p>
    ${isSignup?`<p class="joinHelp">Pick a username of 3–24 letters, numbers or underscores. Save your password: there’s no email reset.</p>`:''}
    ${decision?`<p class="joinHelp">Only continue if you selected your own Google account. ${isSignup?'Choose a new Charakk username and password to create a separate account.':'Enter your current Charakk username and password to link it.'}</p>`:''}
    ${google&&!decision?`<button type="button" class="alternate googleEntry" data-auth="google"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 48 48" focusable="false"><path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5Z"/><path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6C44.4 38.03 46.98 31.87 46.98 24.55Z"/><path fill="#FBBC05" d="M10.53 28.59a14.41 14.41 0 0 1 0-9.18l-7.98-6.19a24 24 0 0 0 0 21.56l7.98-6.19Z"/><path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.8l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48Z"/></svg><span>Continue with Google</span></button><div role="alert" data-google-error></div><p class="authDivider">or use your password</p><script defer src="/assets/signin.js"></script>`:''}
    ${form}
    ${decision?`<a class="alternate" href="${isSignup?'/auth/choose':'/auth/create'}">${isSignup?'Link an existing account instead':'Create a new account instead'}</a><a href="/login">Cancel</a>`:isSignup?'<a class="alternate" href="/login">Already registered? Sign in</a>':allow?'<a class="alternate" href="/signup">Create account</a>':''}
    ${allow&&!isSignup&&!decision?'<details class="resetHelp"><summary>Forgot your password?</summary>Check your password manager. Charakk cannot retrieve your password or reset it by email. Never share it in a public issue.</details>':''}
    <aside aria-label="Feedback">
     <h2>Charakk is still in development.</h2>
     <p>Found a bug or have an idea? We’d love to hear what would make Charakk better.</p>
     <a href="https://github.com/ashiqthaha/charakk/issues" rel="noreferrer">Share feedback on GitHub <svg aria-hidden="true" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7"><path d="M3 13 13 3M4 3h9v9"/></svg></a>
     <small>Issues are public. Leave out personal details.</small>
    </aside>
    <a class="boardLink" href="/leaderboard">World leaderboard</a>
   </section>
  </div>
 </main>`,status,publicView);
 html(res,`<main><header class="mast"><div class="brand"><span>C</span>Charakk</div><span class="pill">PAPER MONEY ONLY</span></header><div class="intro"><div><p class="eyebrow">THE PRACTICE FLOOR</p><h1>Trade to learn.</h1><p>Start with $500 in virtual cash. No real money.</p></div></div><section class="panel signin"><h2>${isSignup?'Create a practice account':'Sign in'}</h2>${form}${isSignup?'<a href="/login">Already have an account? Sign in</a>':allow?'<a href="/signup">Create practice account</a>':''}<p><a href="/leaderboard">World leaderboard</a></p></section></main>`,status);
}
// Bind notebook requests to the signed-in page even if another tab changes accounts.
const notebookScope=session=>dig('practice-notebook:'+session.owner+':'+(session.digest??''));
function notebookAttributes(session,scope){
 if(!historicalChart)return '';
 const row=db.prepare('SELECT saved FROM academy_account WHERE owner=?').get(session.owner);
 const revision=row?JSON.parse(row.saved).notebookRevision??0:0;
 if(!Number.isSafeInteger(revision)||revision<0)throw Error('Invalid notebook revision.');
 const ticket=drills.offer(scope);
 return (ticket?' data-resume-drill="'+ticket+'"':'')+(exerciseClient?' data-historical-exercise="1"':'')+' data-historical-chart="1" data-historical-label="'+historicalLabel+'" data-notebook="'+notebookScope(session)+'" data-notebook-revision="'+revision+'"';
}
function getSession(req){
 const token=(req.headers.cookie??'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.slice(cookieName.length+1);
 if(!token||!(/^[a-f0-9]{64}$/).test(token))return null;
 const lookup=db.prepare('SELECT owner FROM sessions WHERE digest=? AND expires>?');
 // Test sessions are accepted only during the supervised window.
 for(const digest of (bridge||google)?[sessionDigest(token),sessionDigest(token,true)]:[sessionDigest(token)]){
  const row=lookup.get(digest,Date.now());
  if(row)return {digest,owner:row.owner};
 }
 return null;
}
function move(res,path,cookie){res.writeHead(303,{'Referrer-Policy':'no-referrer','Location':path,'Cache-Control':'no-store',...(cookie?{'Set-Cookie':cookie}:{})});res.end();}
function cookie(token,seconds){return cookieName+'='+token+'; Path=/; HttpOnly; SameSite=Lax; Max-Age='+seconds+(secure?'; Secure':'');}
async function body(req,max=4096){
 const chunks=[];let size=0;
 for await(const b of req){size+=b.length;if(size>max)throw Error('oversize');chunks.push(b);}
 return Buffer.concat(chunks).toString();
}
function okAttempt(key,max){
 const now=Date.now(),old=attempts.get(key);
 if(old&&old.until>now){if(old.n>=max)return false;old.n++;return true;}
 if(attempts.size>=5000)for(const [k,v] of attempts)if(v.until<=now)attempts.delete(k);
 if(attempts.size>=5000&&!old)return false;
 attempts.set(key,{n:1,until:now+windowMs});return true;
}
function sameSite(req){return req.headers.origin===origin&&req.headers['sec-fetch-site']!=='cross-site';}
async function show(a,mode){
 return {account:a,mode,today:easternDay(),daily:dailyConfigured(config),...(mode==='replay'?{quotes:replayQuotes(a.day,a.season),status:'Synthetic prices · market replay · not live'}:await market(config))};
}
const kalari=kalariStore(db,config);
// Pending UTC orders also settle without an attached browser. Reads and
// cancellations reconcile first, including after a service interruption.
if(kalari.sweep)setInterval(()=>{
 try{kalari.sweep();}catch{console.error('Paper clock settlement deferred');}
},2000).unref();
const server=createServer(async(req,res)=>{
 const method=req.method;
 let pathname;
 try{
  const target=new URL(req.url,origin);
  if(!req.url.startsWith('/')||target.origin!==origin)throw Error();
  pathname=target.pathname;
 }catch{return response(res,400,{error:'Invalid request target.'});}
 try{
  if(method==='GET'&&pathname==='/health')return response(res,200,{ok:true,paperOnly:true});
  const assertion=req.headers['cf-access-jwt-assertion'];
  const verified=access?await access(assertion,db,native?900:undefined):null;
  if(access&&!verified)return response(res,403,{error:'Access denied.'});
  const session=access&&!native?verified:getSession(req);
  if(access&&!native){
   if(pathname==='/login'&&method==='GET')return move(res,'/');
   if(['/login','/signup','/enroll'].includes(pathname))return response(res,403,{error:'Local authentication disabled.'});
  }
  if(native){
   if(!bridge&&session&&session.owner!==native.owner)return response(res,403,{error:'Access denied.'});
   if(pathname.startsWith('/auth/')||pathname==='/signup'||pathname==='/enroll'||
      (pathname==='/login'&&!(bridge&&method==='POST'))){
    try{return await native.handle(req,res,pathname,session,verified&&{owner:verified.owner,binding:dig(assertion)});}
    catch{
     if(pathname==='/auth/callback')return move(res,'/login?failed=1');
     return response(res,403,{error:'Sign-in failed.'});
    }
   }
   if(!session&&['/leaderboard','/api/leaderboard'].includes(pathname))return response(res,401,{error:'Sign in first.'});
  }
  if(google&&pathname.startsWith('/auth/')){
   if(session)return move(res,'/');
   try{
    if(!okAttempt('google',120))return response(res,429,{error:'Try again later.'});
    if(method==='POST'&&pathname==='/auth/google'&&sameSite(req)&&req.headers['content-type']?.startsWith('application/json')){
     const {url,cookie}=await google.start(req);
     return response(res,200,{url},undefined,{'Set-Cookie':cookie});
    }
    if(method==='GET'&&pathname==='/auth/callback'){
     const result=await google.finish(req);
     return result.owner?move(res,'/',issue(result.owner,null,true)):move(res,'/auth/choose',result.cookie);
    }
    if(method==='GET'&&['/auth/choose','/auth/create'].includes(pathname))
     return login(res,'',200,pathname==='/auth/create',false,false,google.form(req));
    return response(res,403,{error:'Sign-in unavailable.'});
   }catch{
    if(method==='GET')return move(res,'/login?google=failed');
    return response(res,503,{error:'Google is unavailable.'});
   }
  }
  const canReadHistory=history&&session&&(ownerOnly||session.owner===historyOwner);
  const drillScope=drills&&session?session.digest??dig(assertion):null;
  function stillSignedIn(){
   if(res.destroyed||!session||(session.digest&&getSession(req)?.digest!==session.digest))throw Error();
   // Only inspect the assertion already authenticated above; it may expire while queued.
   if(verified&&JSON.parse(Buffer.from(assertion.split('.')[1],'base64url')).exp<=Date.now()/1000)throw Error();
  }
  if(pathname==='/api/history-blind'){
   if(!session)return response(res,401,{error:'Sign in first.'});
   if(!drills)return response(res,404,{error:'Historical reference is not enabled.'});
   if(method!=='POST'||req.url!==pathname||!sameSite(req)||req.headers['x-practice-notebook']!==notebookScope(session)||
      !req.headers['content-type']?.startsWith('application/json'))return response(res,403,{error:'Reopen practice.'});
   try{
    const input=JSON.parse(await body(req,7000));
    stillSignedIn();
    return response(res,200,await drills.request(drillScope,input,stillSignedIn));
   }catch{return response(res,409,{error:'Drill unavailable. Start a new drill.'});}
  }
  if(pathname==='/api/history-reference'){
   if(!session)return response(res,401,{error:'Sign in first.'});
   if(!historicalChart)return response(res,404,{error:'Historical reference is not enabled.'});
   if(method!=='GET')return response(res,405,{error:'Read only.'});
   if(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')return response(res,403,{error:'Same-origin requests only.'});
   // Retire pre-gate browser clients on navigation. This is a protocol
   // version check only. It never grants permission to exercise.
   // Require a current client for catalog/session navigation even on older
   // browsers without Fetch Metadata. Preserve direct pinned step QA reads.
   const query=new URL(req.url,origin).searchParams;
   if((!query.has('sha')||req.headers['sec-fetch-site']==='same-origin')&&req.headers['x-charakk-history']!=='2')
    return response(res,409,{error:'Reload historical practice.'});
   if(exerciseClient)res.setHeader('X-Charakk-Exercise','1');
   try{
    res.setHeader('X-Charakk-Manifest',archivePin);
    const keys=[...query.keys()];
    if(query.has('repeat')){
     const sha=query.get('sha'),manifest=req.headers['x-repeat-manifest'];
     if(keys.length!==3||query.get('repeat')!=='1'||!keys.includes('sha')||
        !/^(0|[1-9][0-9]{0,2})$/.test(query.get('steps')??'')||
        req.headers['x-practice-notebook']!==notebookScope(session))throw Error();
     if(query.get('steps')==='0'){await drills.verify(drillScope);stillSignedIn();}
     const row=db.prepare('SELECT saved FROM academy_account WHERE owner=?').get(session.owner);
     const kept=row&&JSON.parse(row.saved).keptSessions?.find(s=>s.sha256===sha&&s.manifest===manifest);
     if(!kept||kept.sourceId!==config.CHARAKK_HISTORICAL_SOURCE)throw Error();
     const view=pinnedView(sha,manifest,Number(query.get('steps')));
     if(['symbol','exchange','openMs','closeMs'].some(key=>view.identity[key]!==kept[key]))throw Error();
     return response(res,200,view);
    }
    if(!keys.length)return response(res,200,historicalChart.symbols());
    if(keys.length===1&&keys[0]==='symbol')return response(res,200,historicalChart.sessions(query.get('symbol')));
    if(keys.length===2&&keys.includes('sha')&&keys.includes('steps')&&/^(0|[1-9][0-9]{0,2})$/.test(query.get('steps')??''))
     return response(res,200,historicalChart.view(query.get('sha'),Number(query.get('steps'))));
    return response(res,400,{error:'Invalid historical selection.'});
   }catch{return response(res,503,{error:'Historical reference unavailable.'});}
  }
  if(pathname==='/api/iex'||pathname==='/api/history'){
   const read=pathname==='/api/iex'?iex:canReadHistory&&history;
   if(!read||!session)return response(res,403,{error:'Private feed disabled.'});
   if(method!=='GET')return response(res,405,{error:'Read only.'});
   if(req.headers['sec-fetch-site']&&req.headers['sec-fetch-site']!=='same-origin')return response(res,403,{error:'Private feed.'});
   try{return response(res,200,await read(new URL(req.url,origin).searchParams.get('symbol')));}
   catch(e){
    if(e.message==='Cooldown')return response(res,429,{error:'Please wait 31 seconds before loading another symbol.'});
    return response(res,503,{error:'Market data unavailable.'});
   }
  }
  if(method==='GET'&&pathname==='/assets/login-view.js'&&countLoginViews&&!session)
   return response(res,200,viewScript,'text/javascript; charset=utf-8');
  if(pathname==='/assets/exercise-client.js'){
   if(!session||!exerciseClient||method!=='GET')return response(res,404,{error:'Not found.'});
   return response(res,200,exerciseClient,'text/javascript; charset=utf-8');
  }
  const asset=assets.get(pathname);
  if(method==='GET'&&asset)return response(res,200,asset[1],asset[0]);

  if(method==='GET'&&pathname==='/'){
   if(!session)return move(res,'/login');
   return html(res,'<div id="root" data-signed="1"'+(canReadHistory?' data-history="1"':'')+notebookAttributes(session,drillScope)+(iex?' data-iex="1"':'')+'></div><script defer src="/assets/'+(exerciseClient?'exercise-client':'client')+'.js"></script>');
  }
  if(method==='GET'&&pathname==='/leaderboard'){
   return html(res,'<div id="root" data-view="leaderboard"></div><script defer src="/assets/client.js"></script>');
  }
  if(method==='GET'&&pathname==='/api/leaderboard'){
   const rows=db.prepare(worldRanking+'SELECT displayName,mastered,firstPass,days,rank FROM ranked ORDER BY rank, displayName COLLATE NOCASE, displayName LIMIT 50').all();
   return response(res,200,{rows,total:db.prepare('SELECT count(*) AS n FROM player_profile WHERE visible=1 AND mastered>0').get().n,missionTotal:academyView(blankAcademy()).missions.length});
  }
  const enroll=pathname==='/enroll';
  if(enroll&&!enrollment)return response(res,404,{error:'Not found.'});
  if((enroll||pathname==='/signup'||pathname==='/login')&&method==='GET'){
   if(session)return move(res,'/');if(pathname==='/signup'&&!allow)return move(res,'/login');
   google?.cancel(req);
   if(google&&req.url==='/login?google=failed')return login(res,'Google sign-in failed. Use your password or try again.',403);
   return login(res,'',200,enroll||pathname==='/signup',enroll,countLoginViews&&req.url==='/login');
  }
  if(method==='POST'&&!sameSite(req))return response(res,403,{error:'Same-origin requests only.'});
  if(method==='POST'&&pathname==='/logout'){
   drills?.revoke(drillScope);
   google?.cancel(req);
   if(access&&!native)return move(res,'/cdn-cgi/access/logout',cookie('',0));
   if(session)db.prepare('DELETE FROM sessions WHERE digest=?').run(session.digest);
   return move(res,'/login',cookie('',0));
  }
  if(method==='POST'&&(enroll||pathname==='/signup'||pathname==='/login')){
   const signup=enroll||pathname==='/signup';
   const denied=()=>login(res,'Enrollment unavailable. Check your details or request a new code.',403,true,true);
   if(!enroll&&signup&&!allow)return login(res,'Signups are currently closed.',403,false);
   if(!req.headers['content-type']?.startsWith('application/x-www-form-urlencoded'))return response(res,415,{error:'Invalid form.'});
   const f=new URLSearchParams(await body(req)),username=(f.get('username')??'').trim().toLowerCase(),password=f.get('password')??'';
   const linking=f.has('googleProof');
   if(linking&&(!google||session||enroll))return response(res,403,{error:'Link unavailable.'});
   const proof=f.get('googleProof');
   if(linking){
    try{if(google.form(req)!==proof)throw Error();}
    catch{return move(res,'/login?google=failed');}
   }
   const retry=(message,status)=>login(res,message,status,signup,enroll,false,proof);
   if(!/^[a-z0-9_]{3,24}$/.test(username)||password.length<12||password.length>128)return retry('Use 3–24 letters, numbers or underscores for your username and 12–128 characters for your password.',400);
   // Behind the local proxy all connections share the global cap. Configure ingress rate limiting before public use.
   if(hashing>=4||!okAttempt('ip:'+req.socket.remoteAddress,120)||!okAttempt('user:'+username,12))return retry('Too many attempts. Try again later.',429);
   const code=f.get('code')??'';
   if(enroll&&!validCode(username,code))return denied();
   hashing++;
   try{
    const record=db.prepare('SELECT id,salt,pass FROM users WHERE username=?').get(username);
    const salt=signup?randomBytes(16).toString('hex'):(record?.salt??dummy);
    const hash=await derive(password,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024});
    let owner;
    if(signup){
     if(enroll){
      // Recheck expiry and revocation after scrypt. No await before
      // consumption and the unique insert. Never replace a password.
      if(record||!validCode(username,code))return denied();
      try{unlinkSync(file+'.enroll');}catch{return denied();}
     }
     if(record)return retry('This username is unavailable.',409);
     owner=randomUUID();
     if(linking){
      try{
       const create=()=>db.prepare('INSERT INTO users(id,username,salt,pass) VALUES(?,?,?,?)').run(owner,username,salt,hash.toString('hex'));
       return move(res,'/',google.bind(req,proof,owner,create,issue));
      }catch{return move(res,'/login?google=failed');}
     }
     const created=db.prepare('INSERT OR IGNORE INTO users(id,username,salt,pass) VALUES(?,?,?,?)').run(owner,username,salt,hash.toString('hex'));
     if(created.changes!==1)return enroll?denied():login(res,'This username is unavailable.',409,true);
    }else{
     if(!record||!timingSafeEqual(hash,Buffer.from(record.pass,'hex')))return retry('Username or password not recognized.',401);
     owner=record.id;
     if(linking){
      try{return move(res,'/',google.bind(req,proof,owner,null,issue));}
      catch{return move(res,'/login?google=failed');}
     }
     if(bridge&&f.get('intent')==='manage'){
      if(session||owner!==native.owner)return login(res,'Sign-in failed.',401);
      return native.passwordProof(res,owner);
     }
    }
    google?.cancel(req);
    return move(res,'/',issue(owner,session));
   }finally{hashing--;}
  }
  if(pathname==='/api/mission'&&(method==='GET'||method==='POST')){
   if(!session)return response(res,401,{error:'Sign in to save a daily decision.'});
   const owner=session.owner;
   let input;
   if(method==='POST'){
    if(!req.headers['content-type']?.startsWith('application/json'))return response(res,415,{error:'JSON required.'});
    try{input=JSON.parse(await body(req,2500));}catch{return response(res,400,{error:'Invalid decision request.'});}
   }
   const day=todayKey();
   const prior=db.prepare('SELECT choice,reason FROM daily_decision WHERE owner=? AND day=?').get(owner,day);
   const reply=saved=>response(res,200,{...missionView(day,saved),...missionRecord(day,db.prepare('SELECT day,choice,reason FROM daily_decision WHERE owner=? ORDER BY day DESC LIMIT 366').all(owner))});
   if(method==='GET'||prior)return reply(prior);
   let decision;
   try{decision=validateDecision(day,input);}catch(e){return response(res,422,{error:e.message});}
   db.prepare('INSERT OR IGNORE INTO daily_decision(owner,day,choice,reason) VALUES (?,?,?,?)').run(owner,day,decision.choice,decision.reason);
   return reply(db.prepare('SELECT choice,reason FROM daily_decision WHERE owner=? AND day=?').get(owner,day));
  }
  if(pathname==='/api/profile'&&(method==='GET'||method==='POST')){
   if(!session)return response(res,401,{error:'Sign in to edit your profile.'});
   const owner=session.owner;
   const readProfile=()=>{
    const p=db.prepare('SELECT display_name AS displayName, visible FROM player_profile WHERE owner=?').get(owner);
    const a=db.prepare('SELECT saved FROM academy_account WHERE owner=?').get(owner);
    const {mastered,firstPass,missions}=academyView(a?JSON.parse(a.saved):blankAcademy());
    const standing=p?.visible===1&&mastered>0?db.prepare(worldRanking+'SELECT rank FROM ranked WHERE owner=?').get(owner):null;
    const days=db.prepare('SELECT count(*) AS n FROM daily_decision WHERE owner=?').get(owner).n;
    return {displayName:p?.displayName??'',visible:p?.visible===1,mastered,firstPass,days,missionTotal:missions.length,rank:standing?.rank??null};
   };
   if(method==='GET')return response(res,200,readProfile());
   if(!req.headers['content-type']?.startsWith('application/json'))return response(res,415,{error:'JSON required.'});
   let form;
   try{form=profileFields(JSON.parse(await body(req,1500)));}catch(e){return response(res,422,{error:e instanceof SyntaxError?'Invalid profile request.':e.message});}
   const a=db.prepare('SELECT saved FROM academy_account WHERE owner=?').get(owner);
   const {mastered,firstPass}=academyView(a?JSON.parse(a.saved):blankAcademy());
   try{
    db.prepare('INSERT INTO player_profile(owner,display_name,display_key,visible,mastered,first_pass) VALUES (?,?,?,?,?,?) ON CONFLICT(owner) DO UPDATE SET display_name=excluded.display_name,display_key=excluded.display_key,visible=excluded.visible,mastered=excluded.mastered,first_pass=excluded.first_pass').run(owner,form.displayName,form.key,Number(form.visible),mastered,firstPass);
   }catch(e){if(e.errcode===2067)return response(res,409,{error:'That display name is already in use.'});throw e;}
   return response(res,200,readProfile());
  }
  const notebook=pathname==='/api/academy/notebook'&&method==='POST';
  if(notebook||(pathname==='/api/academy'&&(method==='GET'||method==='POST'))){
   if(!session)return response(res,401,{error:'Sign in to use Charakk Academy.'});
   const owner=session.owner;
   if(notebook&&(!historicalChart||req.headers['x-practice-notebook']!==notebookScope(session)))
    return response(res,403,{error:'Reopen practice in your current session.'});
   let input;
   if(method==='POST'){
    if(!req.headers['content-type']?.startsWith('application/json'))return response(res,415,{error:'JSON required.'});
    try{input=JSON.parse(await body(req,notebook?7000:3000));if(!input||typeof input.action!=='string')throw Error();}catch{return response(res,400,{error:'Invalid Academy action.'});}
   }
   // Never hold a notebook snapshot or a transaction across verification.
   if(notebook&&input.action==='keep-session'){
    try{
     if(!drills.canKeep(drillScope,input.token,input.sha256,input.manifest))throw Error();
     await drills.verify(drillScope);
     stillSignedIn();
    }catch{return response(res,409,{error:'Session unavailable. Reload historical practice.'});}
   }
   // A logout can complete while this request body is still arriving.
   if(method==='POST'&&session.digest&&getSession(req)?.digest!==session.digest)
    return response(res,401,{error:'Sign in again.'});
   const loaded=db.prepare('SELECT saved FROM academy_account WHERE owner=?').get(owner);
   const state=loaded?JSON.parse(loaded.saved):blankAcademy();
   if(method==='GET')return response(res,200,academyView(state));
   if(notebook&&input.action!=='notebook-list'&&input.revision!==(state.notebookRevision??0))
    return response(res,409,{error:'Notebook changed. Reopen it to review the latest entries before trying again.'});
   let next;
   try{
    if(notebook&&(input.action==='keep-session'||input.action==='forget-session')){
     const {sha256,manifest}=input;
     if(typeof sha256!=='string'||typeof manifest!=='string'||![sha256,manifest].every(s=>/^[a-f0-9]{64}$/.test(s)))
      throw Error('Invalid session reference.');
     let verified;
     if(input.action==='keep-session'){
      try{
       if(!drills.canKeep(drillScope,input.token,sha256,manifest))throw Error();
       const {sourceId,identity:{symbol,exchange,openMs,closeMs}}=pinnedView(sha256,manifest,0);
       verified={sha256,manifest,sourceId,symbol,exchange,openMs,closeMs};
      }catch{return response(res,409,{error:'Session unavailable. Reload historical practice.'});}
     }
     next=changeKeptSession(state,sha256,manifest,verified);
    }else if(notebook)next=notebookAction(state,input);
    else if(input.action==='answer')next=answer(state,input.mission,input.choice);
    else if(input.action==='story')next=guess(state,input.story,input.choice);
    else if(input.action==='journal'){
     const replay=db.prepare("SELECT saved FROM practice_account WHERE owner=? AND mode='replay'").get(owner);
     const day=replay?JSON.parse(replay.saved).day:1;
     next=writeJournal(state,input,day);
    }else throw Error('Unknown Academy action.');
   }catch(e){return response(res,422,{error:e.message});}
   const result=academyView(next);
   if(next!==state){
    db.exec('BEGIN IMMEDIATE');
    try{
     // Only replace the exact Academy snapshot used to compute this edit.
     const saved=JSON.stringify(next);
     const write=loaded
      ?db.prepare('UPDATE academy_account SET saved=? WHERE owner=? AND saved=?').run(saved,owner,loaded.saved)
      :db.prepare('INSERT OR IGNORE INTO academy_account(owner,saved) VALUES(?,?)').run(owner,saved);
     if(write.changes!==1){
      db.exec('ROLLBACK');
      return response(res,409,{error:'Academy changed. Refresh and review before trying again.'});
     }
     if(input.action==='answer')db.prepare('UPDATE player_profile SET mastered=?, first_pass=? WHERE owner=?').run(result.mastered,result.firstPass,owner);
     db.exec('COMMIT');
    }catch(e){db.exec('ROLLBACK');throw e;}
   }
   return response(res,200,notebook?{keptSessions:next.keptSessions??[],observations:next.observations??[],revision:next.notebookRevision??0}:result);
  }
  if(pathname==='/api/kalari/rounds'&&method==='GET'){
   if(!session)return response(res,401,{error:'Sign in to practice.'});
   const before=Number(new URL(req.url,origin).searchParams.get('before')??Number.MAX_SAFE_INTEGER);
   if(!Number.isSafeInteger(before)||before<1)return response(res,400,{error:'Invalid round.'});
   return response(res,200,kalari.rounds(session.owner,before));
  }
  if(pathname==='/api/kalari/record'&&method==='GET'){
   if(!session)return response(res,401,{error:'Sign in to practice.'});
   return response(res,200,kalari.record(session.owner));
  }
  if(pathname==='/api/kalari'&&(method==='GET'||method==='POST')){
   if(!session)return response(res,401,{error:'Sign in to practice.'});
   let input;
   if(method==='POST'){
    if(!req.headers['content-type']?.startsWith('application/json'))return response(res,415,{error:'JSON required.'});
    try{input=JSON.parse(await body(req,1000));}catch{return response(res,400,{error:'Invalid practice action.'});}
   }
   const [code,data]=kalari(session.owner,input);
   return response(res,code,data);
  }
  if(pathname==='/api/lab'&&(method==='GET'||method==='POST')){
   if(!session)return response(res,401,{error:'Sign in to use the practice account.'});
   const mode=new URL(req.url,origin).searchParams.get('mode')??'replay',owner=session.owner;
   if(!['replay','daily'].includes(mode))return response(res,400,{error:'Unknown practice mode.'});
   const row=db.prepare('SELECT rev,saved FROM practice_account WHERE owner=? AND mode=?').get(owner,mode);
   const v=await show(row?JSON.parse(row.saved):initial(),mode);
   if(method==='GET')return response(res,200,v);
   if(!req.headers['content-type']?.startsWith('application/json'))return response(res,415,{error:'JSON required.'});
   let input;try{input=JSON.parse(await body(req,1500));if(!input||typeof input.kind!=='string'||typeof input.id!=='string'||!(/^[0-9a-f-]{36}$/i).test(input.id))throw Error();}catch{return response(res,400,{error:'Invalid practice action.'});}
   let next;try{next=apply(v.account,mode,input,v.quotes,v.today);}catch(e){return response(res,422,{error:e.message});}
   if(next===v.account)return response(res,200,v);
   const saved=row
    ?db.prepare('UPDATE practice_account SET saved=?,rev=rev+1 WHERE owner=? AND mode=? AND rev=?').run(JSON.stringify(next),owner,mode,row.rev)
    :db.prepare('INSERT OR IGNORE INTO practice_account(owner,mode,saved) VALUES(?,?,?)').run(owner,mode,JSON.stringify(next));
   if(saved.changes!==1)return response(res,409,{error:'Account changed in another tab. Refresh and review before retrying.'});
   return response(res,200,await show(next,mode));
  }
  return response(res,404,{error:'Not found.'});
 }catch{if(!res.headersSent)return response(res,500,{error:'Could not complete that action. Refresh before retrying.'});res.end();}
});
server.requestTimeout=15000;server.headersTimeout=10000;server.listen(port,'127.0.0.1',()=>{const bound=server.address().port;if(port===0&&!config.PUBLIC_ORIGIN)origin='http://127.0.0.1:'+bound;console.log('Charakk paper lab listening on loopback port '+bound);});
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{server.close(()=>{db.close();process.exit(0);});server.closeIdleConnections();});
