'use client';
import {useEffect,useRef,useState,type FormEvent} from 'react';
type Row={displayName:string;mastered:number;firstPass:number;days:number;rank:number};
type Rankings={rows:Row[];total:number;missionTotal:number};
type Profile={displayName:string;visible:boolean;mastered:number;firstPass:number;days:number;missionTotal:number;rank:number|null};
async function json<T>(url:string,options?:RequestInit):Promise<T>{
 const r=await fetch(url,{cache:'no-store',...options});
 const result=await r.json();if(!r.ok)throw Error(result.error||'The request could not be completed.');return result;
}
export function WorldScores({scores,error}:{scores:Rankings|null;error:string}){
 return <section className="panel leaderboard">
  <p className="eyebrow">CHARAKK COMMUNITY</p><h2>World leaderboard</h2>
  <p className="quiet">Ranked by skills mastered, then correct first attempts, then days practiced (daily decisions locked). Equal scores share a rank. Portfolio returns do not count.</p>
  {error?<p className="alert error" role="alert">{error}</p>:!scores?<p role="status">Loading global standings…</p>:scores.rows.length===0?<p className="quiet">No ranked players yet. Opt in and master one Academy skill to appear.</p>:<>
    <div className="tableWrap"><table><thead><tr><th scope="col">Rank</th><th scope="col">Player</th><th scope="col">Mastered</th><th scope="col">First try</th><th scope="col">Days</th></tr></thead><tbody>{scores.rows.map(r=><tr key={r.displayName}><td>#{r.rank}</td><th scope="row">{r.displayName}</th><td>{r.mastered}/{scores.missionTotal}</td><td>{r.firstPass}</td><td>{r.days}</td></tr>)}</tbody></table></div>
    <small className="quiet">{scores.total>scores.rows.length?'Showing '+scores.rows.length+' of ':''}{scores.total} ranked {scores.total===1?'player':'players'} worldwide</small>
  </>}
 </section>;
}
export function PublicLeaderboard(){
 const [scores,setScores]=useState<Rankings|null>(null),[error,setError]=useState('');
 useEffect(()=>{const c=new AbortController();json<Rankings>('/api/leaderboard',{signal:c.signal}).then(setScores).catch(e=>{if(!c.signal.aborted)setError(e.message);});return()=>c.abort();},[]);
 return <main><header className="mast"><div className="brand"><span aria-hidden="true">C</span>Charakk</div><a href="/" className="primary">Open practice lab</a></header><div className="publicBoard"><WorldScores scores={scores} error={error}/></div></main>;
}
export default function Profiles(){
 const [profile,setProfile]=useState<Profile|null>(null),[scores,setScores]=useState<Rankings|null>(null),[boardError,setBoardError]=useState('');
 const [name,setName]=useState(''),[visible,setVisible]=useState(false),[error,setError]=useState(''),[updated,setUpdated]=useState(''),[busy,setBusy]=useState(false);
 const pending=useRef(false);
 const hydrate=(p:Profile)=>{setProfile(p);setName(p.displayName);setVisible(p.visible);};
 useEffect(()=>{const c=new AbortController();json<Profile>('/api/profile',{signal:c.signal}).then(hydrate).catch(e=>{if(!c.signal.aborted)setError(e.message);});json<Rankings>('/api/leaderboard',{signal:c.signal}).then(setScores).catch(e=>{if(!c.signal.aborted)setBoardError(e.message);});return()=>c.abort();},[]);
 async function save(e:FormEvent){
  e.preventDefault();if(pending.current)return;
  pending.current=true;setBusy(true);setError('');setUpdated('');
  try{
   const p=await json<Profile>('/api/profile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({displayName:name,visible})});
   hydrate(p);setUpdated(p.visible?'Profile saved. Leaderboard visibility is on.':'Profile saved. You are hidden from the leaderboard.');
   setBoardError('');try{setScores(await json<Rankings>('/api/leaderboard'));}catch(e){setBoardError((e as Error).message);}
  }catch(e){setError((e as Error).message);}finally{setBusy(false);pending.current=false;}
 }
 return <div className="profileGrid"><form onSubmit={save} className="panel">
  <p className="eyebrow">YOUR ACCOUNT</p><h2>Player profile</h2>
  {profile&&<div className="profileStats"><div><strong>{profile.mastered}/{profile.missionTotal}</strong><small>Skills mastered</small></div><div><strong>{profile.firstPass}</strong><small>First-try answers</small></div><div><strong>{profile.days}</strong><small>Days practiced</small></div><div><strong>{profile.rank===null?'—':'#'+profile.rank}</strong><small>World rank</small></div></div>}
  <fieldset disabled={busy||!profile} className="profileForm">
   <legend className="quiet">Choose how other players see you.</legend>
   <label htmlFor="public-name">Display name</label><input id="public-name" value={name} onChange={e=>setName(e.target.value)} maxLength={48} autoComplete="off" aria-describedby="public-name-help"/>
   <small id="public-name-help" className="quiet">Use a nickname, not your real name or login.</small>
   <label className="optIn"><input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/><span>Show me on the world leaderboard</span></label>
   <p className="quiet">Only your display name, Academy scores, and rank are public if you opt in. Trades, balances, journal entries, and login details stay private.</p>
   <button className="primary">Save profile</button>
  </fieldset>{updated&&<p className="alert" role="status">{updated}</p>}{error&&<p className="alert error" role="alert">{error}</p>}
 </form><WorldScores scores={scores} error={boardError}/></div>;
}
