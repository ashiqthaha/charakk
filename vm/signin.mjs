import {startRegistration,startAuthentication} from '@simplewebauthn/browser';
async function post(action,data={}){
 const r=await fetch('/auth/'+action,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
 if(!r.ok)throw Error();
 return r.json();
}
const buttons=document.querySelectorAll('[data-auth]');
for(const button of buttons)button.onclick=async()=>{
 buttons.forEach(b=>b.disabled=true);
 try{
  const action=button.dataset.auth;
  const optionsJSON=await post(action);
  if(action==='sso'||action==='link')return location.assign(optionsJSON.url);
  const result=action==='register'?await startRegistration({optionsJSON}):await startAuthentication({optionsJSON});
  await post('finish',result);
  location.replace('/');
 }catch{
  document.querySelector('[role=alert]').textContent='Could not complete sign-in. Try again or return to sign in.';
  buttons.forEach(b=>b.disabled=false);
 }
};
