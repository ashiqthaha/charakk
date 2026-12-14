import {readFileSync} from 'node:fs';
import {createPublicKey} from 'node:crypto';
import {candidate,repo} from './release-policy.mjs';
const current=process.argv[2],key=process.argv[3];
try{
 const publicKey=createPublicKey(readFileSync(key));
 if(publicKey.asymmetricKeyType!=='ed25519')throw Error('Release trust file must contain an Ed25519 public key.');
 const get=async(path,{notFound=false}={})=>{
  const r=await fetch('https://api.github.com/repos/'+repo+path,{headers:{Accept:'application/vnd.github+json','User-Agent':'Charakk-release-watcher'},signal:AbortSignal.timeout(12000),redirect:'error'});
  if(notFound&&r.status===404)return null;
  if(!r.ok)throw Error('GitHub read failed with HTTP '+r.status+'. No deployment.');
  return r.json();
 };
 const p=await candidate({get,publicKey,current});
 if(p)process.stdout.write(p.sha+'\n');
}catch(e){console.error(e.message);process.exitCode=1;}
