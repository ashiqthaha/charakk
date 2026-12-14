import {DatabaseSync,backup} from 'node:sqlite';
import {existsSync,lstatSync} from 'node:fs';
function open(path){
 if(!existsSync(path)||!lstatSync(path).isFile()||lstatSync(path).isSymbolicLink())throw Error('Missing or invalid database: '+path);
 return new DatabaseSync(path,{readOnly:true});
}
function healthy(db){
 const checks=db.prepare('PRAGMA quick_check').all();
 if(checks.length!==1||Object.values(checks[0])[0]!=='ok')throw Error('Database failed quick_check.');
}
function schema(db){
 return JSON.stringify(db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all());
}
const [mode,live,other]=process.argv.slice(2);
if(!live||!other||live===other||!['backup','compare'].includes(mode))throw Error('Expected backup or compare and distinct database paths.');
const db=open(live);
try{
 healthy(db);
 if(mode==='backup'){
  if(existsSync(other))throw Error('Refusing to replace an existing backup.');
  await backup(db,other);
 }
 const check=open(other);
 try{healthy(check);if(schema(db)!==schema(check))throw Error(mode==='compare'?'Migration required: staged schema differs from the live schema.':'Backup schema did not match.');}
 finally{check.close();}
}finally{db.close();}
