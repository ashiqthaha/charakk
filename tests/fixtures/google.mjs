// Node preload only for google-browser.py. Never delegate fetch to the network.
import {generateKeyPairSync,sign,createHash} from 'node:crypto';
import {readFileSync,existsSync,unlinkSync} from 'node:fs';
import assert from 'node:assert/strict';
const {privateKey,publicKey}=generateKeyPairSync('rsa',{modulusLength:2048});
const issuer='https://accounts.google.com',dir=process.env.TEST_OIDC_DIRECTORY;
const token_endpoint='https://oauth2.googleapis.com/token',jwks_uri='https://www.googleapis.com/oauth2/v3/certs';
const encode=obj=>Buffer.from(JSON.stringify(obj)).toString('base64url');
globalThis.fetch=async(url,opts)=>{
 if(existsSync(dir+'/offline'))return Response.json({}, {status:503});
 if(String(url)===issuer+'/.well-known/openid-configuration')return Response.json({
  issuer,authorization_endpoint:issuer+'/o/oauth2/v2/auth',token_endpoint,jwks_uri,
  response_types_supported:['code'],subject_types_supported:['public'],id_token_signing_alg_values_supported:['RS256'],
  code_challenge_methods_supported:['S256'],token_endpoint_auth_methods_supported:['client_secret_post']});
 if(String(url)===jwks_uri)return Response.json({keys:[{...publicKey.export({format:'jwk'}),alg:'RS256',kid:'fixture',use:'sig'}]});
 assert.equal(String(url),token_endpoint);
 const p=new URLSearchParams(opts.body),code=p.get('code');
 assert.match(code,/^[0-9a-f]{32}$/);
 const path=dir+'/'+code,q=JSON.parse(readFileSync(path));
 unlinkSync(path);
 assert.equal(p.get('client_id'),'fixture');
 assert.ok(p.get('client_secret')===process.env.CHARAKK_GOOGLE_CLIENT_SECRET);
 assert.equal(p.get('redirect_uri'),process.env.PUBLIC_ORIGIN+'/auth/callback');
 assert.equal(createHash('sha256').update(p.get('code_verifier')).digest('base64url'),q.challenge);
 const now=Math.floor(Date.now()/1000);
 const claims={iss:issuer,sub:q.subject,aud:'fixture',nonce:q.nonce,iat:now,exp:now+300,
  email:'shared@example.invalid',email_verified:true,...q.override};
 const data=encode({alg:'RS256',kid:'fixture'})+'.'+encode(claims);
 const signature=sign('sha256',Buffer.from(data),privateKey);
 if(q.invalid)signature[0]^=1;
 return Response.json({access_token:'synthetic',token_type:'Bearer',id_token:data+'.'+signature.toString('base64url')});
};
