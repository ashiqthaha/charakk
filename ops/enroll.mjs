// Run from a trusted terminal. The service must be able to read and
// unlink the verifier in its private state directory.
import {createHash,randomBytes} from 'node:crypto';
import {closeSync,fchownSync,lstatSync,openSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export function issue(database,name){
 const username=name.trim().toLowerCase();
 const db=lstatSync(database);
 if(!/^[a-z0-9_]{3,24}$/.test(username)||!db.isFile())throw Error('Invalid username or database.');
 const code=randomBytes(32).toString('base64url');
 const expires=Date.now()+600_000;
 const digest=createHash('sha256').update(JSON.stringify([expires,username,code])).digest('hex');
 const fd=openSync(database+'.enroll','wx',0o600);
 try{
  writeFileSync(fd,JSON.stringify({expires,digest}));
  // Match the database owner even with a systemd dynamic service UID.
  if(process.getuid()===0)fchownSync(fd,db.uid,db.gid);
 }finally{closeSync(fd);}
 return code;
}

if(import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 if(!process.stdout.isTTY||process.argv.length!==4)throw Error('Use a private terminal: node enroll.mjs DATABASE USERNAME');
 console.log(issue(process.argv[2],process.argv[3]));
}
