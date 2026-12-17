import {createRemoteJWKSet,jwtVerify} from 'jose';

// The only trust anchors are local settings. No token-provided key URLs.
export function ownerAccess(raw,origin,signups){
 if(raw===undefined)return null;
 let cfg;
 try{cfg=JSON.parse(raw);}catch{}
 const {issuer,audience,email,subject,username,userId}=cfg??{};
 const valid=(s,re)=>typeof s==='string'&&re.test(s);
 if(!origin.startsWith('https://')||signups!=='closed'||
    !valid(issuer,/^https:\/\/[a-z0-9][a-z0-9-]{0,62}\.cloudflareaccess\.com$/)||
    !valid(audience,/^[a-f0-9]{64}$/)||!valid(email,/^[^@\s]+@[^@\s]+$/)||
    !valid(subject,/^\S{1,256}$/)||!valid(username,/^[a-z0-9_]{3,24}$/)||
    !valid(userId,/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/)){
  throw Error('Invalid private Access configuration');
 }
 const keys=createRemoteJWKSet(new URL(issuer+'/cdn-cgi/access/certs'),{
  timeoutDuration:3000,cooldownDuration:5000,cacheMaxAge:60000
 });
 return async function authenticate(assertion,db,maxAge=Infinity){
  if(typeof assertion!=='string'||!assertion||assertion.includes(','))return null;
  try{
   const {payload,protectedHeader}=await jwtVerify(assertion,keys,{
    issuer,audience,subject,algorithms:['RS256'],requiredClaims:['exp','iat','email','type']
   });
   const now=Math.floor(Date.now()/1000);
   if(!valid(protectedHeader.kid,/^\S+$/)||payload.type!=='app'||payload.email!==email||
      !Number.isSafeInteger(payload.iat)||payload.iat>now||now-payload.iat>maxAge||!Number.isSafeInteger(payload.exp)||
      (payload.nbf!==undefined&&!Number.isSafeInteger(payload.nbf)))return null;
   return db.prepare('SELECT id AS owner FROM users WHERE id=? AND username=?').get(userId,username)??null;
  }catch{return null;}
 };
}
