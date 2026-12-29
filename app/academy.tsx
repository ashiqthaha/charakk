import {useEffect,useState,useRef,type FormEvent} from 'react';
import type {academyView} from '../lib/academy';
import {call,trouble} from './game';
import type {Shelf} from './learn';
import type {Go} from './practice';
type Model=ReturnType<typeof academyView>;
const basics=[
 ['What is a share?','A small piece of a company. When people think the company will earn more, they pay more for the piece.'],
 ['What moves a price?','Surprise. News that everyone expected is already in the price.'],
 ['What is an exit?','The price where you admit you were wrong. Choose it before you buy, while you’re calm.'],
 ['Why risk only $10?','It’s 2% of $500. Be wrong ten times in a row and you still have $400 to trade with.'],
 ['Who is the Sleeper?','A rival who buys all four companies and goes to bed. Doing nothing is surprisingly hard to beat.'],
 ['What is a candle?','A piece of time in one shape: ten minutes in the kalari, a day in the simulator. The thick part runs from the first price to the last. The thin line shows the highest and the lowest.'],
 ['Skill or luck?','One day can’t tell you. A good plan can lose and a bad one can win. That’s why clean days count here, not profit.'],
 ['Is adding money a gain?','No. Putting in $50 makes the account bigger, not your trading better. Your result is what you have, minus what you owe and everything you put in.'],
 ['What does borrowing do?','It makes wins and losses bigger, and it costs interest while you wait. In the simulator that’s 0.2% a day.'],
 ['What isn’t real here?','The companies, the prices and the money. Trades are free. They fill at the price you see, or at the next one in Ankathattu. Real ones cost a little more.']
];
export default function Academy({panel,go}:{panel:Shelf;go:Go}){
 const [data,setData]=useState<Model|null>(null),[picked,setPicked]=useState(''),[selected,setSelected]=useState<number|null>(null);
 const [kind,setKind]=useState<'plan'|'review'>('plan');
 const [title,setTitle]=useState(''),[note,setNote]=useState(''),[error,setError]=useState(''),[saved,setSaved]=useState(''),[busy,setBusy]=useState(false),[tries,again]=useState(0);
 const pending=useRef(false),unanswered=useRef({what:'',id:''});
 useEffect(()=>{
  const c=new AbortController();setError('');
  call<Model>('/api/academy',undefined,c.signal).then(setData).catch(e=>{if(!c.signal.aborted)setError(trouble(e));});
  return ()=>c.abort();
 },[tries]);
 async function write(body:Record<string,unknown>){
  if(pending.current)return false;
  pending.current=true;setBusy(true);setError('');setSaved('');
  try{setData(await call<Model>('/api/academy',body));return true;}
  catch(e){setError(trouble(e,true));return false;}
  finally{pending.current=false;setBusy(false);}
 }
 async function log(e:FormEvent){
  e.preventDefault();
  // A note whose answer got lost keeps its number, so saving it again never makes two.
  const what=JSON.stringify([kind,title,note]);
  if(unanswered.current.what!==what)unanswered.current={what,id:crypto.randomUUID()};
  if(await write({action:'journal',id:unanswered.current.id,kind,title,note})){unanswered.current.what='';setTitle('');setNote('');setSaved('Journal entry saved.');}
 }
 const current=data?.missions.find(m=>m.id===picked)??data?.missions.find(m=>!data?.progress[m.id]?.right)??data?.missions[0];
 const score=current?data?.progress[current.id]:undefined;
 const next=data?.missions.find(m=>m.id!==current?.id&&!data.progress[m.id]?.right);
 return <section className="academy">
  {data&&panel==='skills'&&<div className="mastery"><strong>{data.mastered}/{data.missions.length} mastered</strong><progress value={data.mastered} max={data.missions.length} aria-label="Skills mastered"/><small>{data.firstPass} on the first attempt</small></div>}
  {error&&<p className="alert error" role="alert">{error}{!data&&<button onClick={()=>again(n=>n+1)}>Try again</button>}</p>}{saved&&<p className="alert" role="status">{saved}</p>}
  {!data&&!error&&<p role="status">Loading your progress…</p>}
  {data&&panel==='skills'&&current&&<div className="academyGrid">
   <aside className="panel syllabus" aria-label="Mission list"><h2>Skill path</h2>{data.missions.map((m,i)=><button key={m.id} data-on={current.id===m.id} aria-current={current.id===m.id?'step':undefined} onClick={()=>{setPicked(m.id);setSelected(null);setError('');}}><span className="missionNumber">{String(i+1).padStart(2,'0')}</span><span>{m.title}<small>{data.progress[m.id]?.right?'Mastered':data.progress[m.id]?'In progress':'Not started'}</small></span></button>)}</aside>
   <article className="panel mission"><p className="eyebrow">{current.unit}</p><h2>{current.title}</h2><p className="brief">{current.brief}</p>
     <fieldset disabled={busy||score?.right}><legend>{current.question}</legend>
      <div className="choices">{current.choices.map((choice,i)=><label key={choice} data-picked={(selected??score?.lastChoice)===i}><input type="radio" name={'answer-'+current.id} checked={(selected??score?.lastChoice)===i} onChange={()=>setSelected(i)}/><span>{choice}</span></label>)}</div>
     </fieldset>
     {score&&<div className={score.right?'feedback success':'feedback'} role="status"><strong>{score.right?'Skill mastered':'Try another answer'}</strong><p>{score.why}</p>{score.right&&<><p><strong>Try it at the desk:</strong> {current.practice}</p><button onClick={()=>go('simulator')}>Open the simulator</button></>}</div>}
     {!score?.right?<button className="primary" disabled={busy||selected===null||selected===score?.lastChoice} onClick={()=>{setPicked(current.id);write({action:'answer',mission:current.id,choice:selected});}}>Check answer</button>:
      next?<button className="primary" onClick={()=>{setPicked(next.id);setSelected(null);}}>Next mission</button>:<button className="primary" onClick={()=>go('journal')}>Review a decision</button>}
   </article>
  </div>}
  {panel==='basics'&&<section className="lessonGrid">{basics.map(([title,body])=><article className="panel" key={title}><h2>{title}</h2><p>{body}</p></article>)}</section>}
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
