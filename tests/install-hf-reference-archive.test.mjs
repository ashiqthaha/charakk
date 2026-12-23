import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,existsSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
const script=new URL('../ops/install-hf-reference-archive.py',import.meta.url).pathname;
const sha=b=>createHash('sha256').update(b).digest('hex');
const pack=x=>Buffer.from(JSON.stringify(x));
const setup=t=>{
 const root=mkdtempSync(join(tmpdir(),'hf-install-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const tape=pack({fixture:true}),pin=sha(tape),manifest=pack({version:1,sourceId:'hf-iex-raw',sessions:[{sha256:pin}]}),mp=sha(manifest);
 const report=pack({sourceId:'hf-iex-raw',manifestSha256:mp});
 const create=(extra='',omit=false)=>{
  const path=join(root,Math.random()+'.tar.gz');
  const members=[[pin+'.json',tape.toString()],['manifest.json',manifest.toString()],['import-report.json',report.toString()]].filter(x=>!omit||x[0]!==pin+'.json');
  if(extra)members.push([extra,'untrusted']);
  const py='import tarfile,io,json,sys; f=tarfile.open(sys.argv[1],"w:gz"); entries=json.loads(sys.argv[2]);\nfor name,text in entries:\n b=text.encode(); i=tarfile.TarInfo(name); i.size=len(b); f.addfile(i,io.BytesIO(b))\nf.close()';
  const r=spawnSync('python3',['-c',py,path,JSON.stringify(members)]);assert.equal(r.status,0);
  return {path,archivePin:sha(readFileSync(path))};
 };
 return {root,mp,pin,tape,create};
};
const run=(a,mp,target)=>spawnSync('python3',[script,a.path,a.archivePin,mp,target],{encoding:'utf8'});
test('exact archive pins, private output, no overwrite',t=>{
 const f=setup(t),a=f.create(),out=join(f.root,'out'),r=run(a,f.mp,out);assert.equal(r.status,0,r.stderr);
 assert.deepEqual(readFileSync(join(out,f.pin+'.json')),f.tape);assert.equal(JSON.parse(r.stdout).activation,'off');assert.notEqual(run(a,f.mp,out).status,0);
});
test('bad archive and manifest pin, missing member and traversal refused',t=>{
 const f=setup(t),a=f.create();
 for(const [asset,pin] of [[{...a,archivePin:'0'.repeat(64)},f.mp],[a,'0'.repeat(64)],[f.create('',true),f.mp],[f.create('../escape'),f.mp]]){
  const out=join(f.root,'invalid');assert.notEqual(run(asset,pin,out).status,0);assert.equal(existsSync(out),false);
 }
});
