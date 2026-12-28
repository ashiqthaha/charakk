'use client';
import {useEffect,useState,useRef,type FormEvent} from 'react';
import type {academyView} from '../lib/academy';
type Model=ReturnType<typeof academyView>;
const lessons=[
 ['01','Read the price','A daily close is the final price for a session, not a live bid. Charakk fills practice trades at the displayed price and does not model fees, spreads or slippage.'],
 ['02','Separate deposits from returns','Adding $50 increases the account but isn’t a gain. Net result is cash plus marked holdings, minus loan balance and all contributions.'],
 ['03','See what borrowing costs','The virtual bank charges 0.2% of the remaining loan each replay session, rounded up to a cent. Debt lowers your equity even if positions rise. No borrowing in Daily closes.'],
 ['04','Compare decisions over time','Before each trade, name why you’re entering and what would change your mind. In replay, compare your result to the fictional Wide Market Basket. A good replay result is not evidence of real-world skill.']
];
export default function Academy({onDesk}:{onDesk:()=>void}){
 const [data,setData]=useState<Model|null>(null),[picked,setPicked]=useState(''),[selected,setSelected]=useState<number|null>(null);
 const [panel,setPanel]=useState<'missions'|'lessons'|'journal'>('missions'),[kind,setKind]=useState<'plan'|'review'>('plan');
 const [title,setTitle]=useState(''),[note,setNote]=useState(''),[error,setError]=useState(''),[saved,setSaved]=useState(''),[busy,setBusy]=useState(false);
 const pending=useRef(false);
 useEffect(()=>{
  const c=new AbortController();
  fetch('/api/academy',{signal:c.signal,cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error);setData(d);}).catch(e=>{if(!c.signal.aborted)setError(e.message||'Could not load the Academy.');});
  return ()=>c.abort();
 },[]);
 async function write(body:Record<string,unknown>){
  if(pending.current)return false;
  pending.current=true;setBusy(true);setError('');setSaved('');
  try{const r=await fetch('/api/academy',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});const d=await r.json();if(!r.ok)throw Error(d.error);setData(d);return true;}
  catch(e){setError((e as Error).message||'The Academy could not save your work.');return false;}
  finally{pending.current=false;setBusy(false);}
 }
 async function log(e:FormEvent){
  e.preventDefault();
  if(await write({action:'journal',id:crypto.randomUUID(),kind,title,note})){setTitle('');setNote('');setSaved('Journal entry saved.');}
 }
 const current=data?.missions.find(m=>m.id===picked)??data?.missions.find(m=>!data?.progress[m.id]?.right)??data?.missions[0];
 const score=current?data?.progress[current.id]:undefined;
 const next=data?.missions.find(m=>m.id!==current?.id&&!data.progress[m.id]?.right);
 return <section className="academy">
  <header className="academyHero"><div><p className="eyebrow">CHARAKK ACADEMY</p><h2>Build the habit, not the hype.</h2><p>Six short challenges for reading a portfolio, sizing risk, and reviewing decisions.</p></div>
   {data&&<div className="mastery"><strong>{data.mastered}/{data.missions.length} mastered</strong><progress value={data.mastered} max={data.missions.length} aria-label="Skills mastered"/><small>{data.firstPass} on the first attempt</small></div>}</header>
  <nav className="tabs academyTabs" aria-label="Academy sections"><button data-on={panel==='missions'} onClick={()=>setPanel('missions')}>Missions</button><button data-on={panel==='lessons'} onClick={()=>setPanel('lessons')}>Lessons</button><button data-on={panel==='journal'} onClick={()=>setPanel('journal')}>Decision journal</button></nav>
  {error&&<p className="alert error" role="alert">{error}</p>}{saved&&<p className="alert" role="status">{saved}</p>}
  {!data&&!error&&<p role="status">Loading your progress…</p>}
  {data&&panel==='missions'&&current&&<div className="academyGrid">
   <aside className="panel syllabus" aria-label="Mission list"><h2>Skill path</h2>{data.missions.map((m,i)=><button key={m.id} data-on={current.id===m.id} aria-current={current.id===m.id?'step':undefined} onClick={()=>{setPicked(m.id);setSelected(null);setError('');}}><span className="missionNumber">{String(i+1).padStart(2,'0')}</span><span>{m.title}<small>{data.progress[m.id]?.right?'Mastered':data.progress[m.id]?'In progress':'Not started'}</small></span></button>)}</aside>
   <article className="panel mission"><p className="eyebrow">{current.unit}</p><h2>{current.title}</h2><p className="brief">{current.brief}</p>
     <fieldset disabled={busy||score?.right}><legend>{current.question}</legend>
      <div className="choices">{current.choices.map((choice,i)=><label key={choice} data-picked={(selected??score?.lastChoice)===i}><input type="radio" name={'answer-'+current.id} checked={(selected??score?.lastChoice)===i} onChange={()=>setSelected(i)}/><span>{choice}</span></label>)}</div>
     </fieldset>
     {score&&<div className={score.right?'feedback success':'feedback'} role="status"><strong>{score.right?'Skill mastered':'Try another answer'}</strong><p>{score.why}</p>{score.right&&<><p><strong>Try it at the desk:</strong> {current.practice}</p><button onClick={onDesk}>Open the trade desk</button></>}</div>}
     {!score?.right?<button className="primary" disabled={busy||selected===null||selected===score?.lastChoice} onClick={()=>{setPicked(current.id);write({action:'answer',mission:current.id,choice:selected});}}>Check answer</button>:
      next?<button className="primary" onClick={()=>{setPicked(next.id);setSelected(null);}}>Next mission</button>:<button className="primary" onClick={()=>setPanel('journal')}>Review a decision</button>}
   </article>
  </div>}
  {panel==='lessons'&&<section className="lessonGrid">{lessons.map(([n,title,body])=><article className="panel" key={n}><p className="eyebrow">{n}</p><h2>{title}</h2><p className="quiet">{body}</p></article>)}</section>}
  {data&&panel==='journal'&&<div className="academyGrid journalGrid">
   <form className="panel journal" onSubmit={log}><h2>Write a decision note</h2><p className="quiet">Name the reason before you trade, then review what actually happened. Don’t enter personal or brokerage details.</p>
    <div className="mode"><button type="button" data-on={kind==='plan'} onClick={()=>setKind('plan')}>Plan before a trade</button><button type="button" data-on={kind==='review'} onClick={()=>setKind('review')}>Review after a trade</button></div>
    <label htmlFor="note-title">Title</label><input id="note-title" value={title} required maxLength={80} onChange={e=>setTitle(e.target.value)}/>
    <label htmlFor="note-body">{kind==='plan'?'Why enter? When would you exit, and what is your planned loss?':'What happened? Did you follow your plan? What changes next time?'}</label>
    <textarea id="note-body" value={note} required rows={5} minLength={8} maxLength={600} onChange={e=>setNote(e.target.value)}/>
    <button className="primary" disabled={busy||!title.trim()||note.trim().length<8}>Save note</button>
   </form>
   <section className="panel"><h2>Saved notes</h2>{data.journal.length===0?<p className="quiet">No notes yet. It’s fine to plan a trade and then decide not to take it.</p>:data.journal.map(x=><article className="journalEntry" key={x.id}><small>Session {x.day} · {x.kind==='plan'?'Plan':'Review'}</small><h3>{x.title}</h3><p>{x.note}</p></article>)}</section>
  </div>}
 </section>
}
