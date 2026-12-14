import {verify} from 'node:crypto';
export const repo='ashiqthaha/charakk', shaPattern=/^[0-9a-f]{40}$/;
const tagPattern=/^charakk-v\d{1,4}\.\d{1,4}\.\d{1,4}$/;
export const approvalText=(tag,sha)=>`charakk-release-v1\n${tag}\n${sha}\nno-migrations\n`;
export function approved(release,publicKey){
 if(!release||release.draft!==false||release.prerelease!==false||release.author?.login!=='ashiqthaha'||!tagPattern.test(release.tag_name??''))return null;
 let note;try{note=JSON.parse(release.body??'');}catch{return null;}
 if(note?.version!==1||note.migrations!=='none'||!shaPattern.test(note.commit??'')||!/^[A-Za-z0-9+/]{86}==$/.test(note.signature??''))return null;
 const signature=Buffer.from(note.signature,'base64');
 if(signature.length!==64||!verify(null,Buffer.from(approvalText(release.tag_name,note.commit)),publicKey,signature))return null;
 return {tag:release.tag_name,sha:note.commit};
}
export async function candidate({get,publicKey,current}){
 if(!shaPattern.test(current))throw Error('No trusted installed release SHA.');
 const release=await get('/releases/latest',{notFound:true});
 const a=approved(release,publicKey);
 if(!a||a.sha===current)return null;
 const tag=await get('/commits/'+a.tag);
 if(tag?.sha!==a.sha)throw Error('Approved tag does not match signed commit.');
 const relation=await get('/compare/'+current+'...'+a.sha);
 if(relation?.status!=='ahead'||relation?.merge_base_commit?.sha!==current)throw Error('Candidate would roll back or move off the installed lineage.');
 const main=await get('/compare/'+a.sha+'...main');
 if(!['ahead','identical'].includes(main?.status)||main?.merge_base_commit?.sha!==a.sha)throw Error('Candidate is not reachable from main.');
 const result=await get('/actions/workflows/ci.yml/runs?per_page=10&event=push&branch=main&head_sha='+a.sha);
 const runs=(result?.workflow_runs??[]).filter(x=>x.head_sha===a.sha&&x.head_branch==='main'&&x.event==='push');
 const latest=runs.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)||b.id-a.id)[0];
 if(latest?.status!=='completed'||latest.conclusion!=='success')throw Error('Required GitHub workflow has not passed for the exact commit.');
 return a;
}
