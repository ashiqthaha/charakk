import {useEffect,useRef,useState} from 'react';
import type {Observation,KeptSession} from '../lib/academy';
import {objectives} from '../lib/history-objectives.mjs';

export function usePracticeNotebook(){
 const [kept,setKept]=useState<KeptSession[]>([]);
 const [entries,setEntries]=useState<Observation[]>([]);
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[confirm,setConfirm]=useState('');
 const pending=useRef(false);
 async function request(action:string,body:Partial<{token:string} & Observation & Pick<KeptSession,'sha256'|'manifest'>>={}){
  if(pending.current)return;
  pending.current=true;setBusy(true);setError('');setConfirm('');
  try{
   const page=document.getElementById('root')?.dataset;
   const scope=page?.notebook;
   if(!page||!scope)throw Error('Reopen historical practice to use the notebook.');
   const response=await fetch('/api/academy/notebook',{method:'POST',cache:'no-store',
    headers:{'Content-Type':'application/json','X-Practice-Notebook':scope},
    body:JSON.stringify({action,...body,revision:Number(page.notebookRevision)})});
   const data=await response.json();
   if(!response.ok||!Array.isArray(data.observations)||!Number.isSafeInteger(data.revision))throw Error(data.error||'Notebook unavailable.');
   // Keep the acknowledged revision across tab changes within this page.
   page.notebookRevision=String(data.revision);
   setKept(data.keptSessions??[]);setEntries(data.observations);
  }catch(e){
   setKept([]);setEntries([]);setError((e as Error).message||'Notebook unavailable. Try again.');
  }finally{pending.current=false;setBusy(false);}
 }
 function close(){setOpen(false);setConfirm('');setError('');}
 // A returning tab must reopen through the session-bound notebook request.
 useEffect(()=>{
  if(!open)return;
  function hide(){if(document.hidden)close();}
  document.addEventListener('visibilitychange',hide);
  window.addEventListener('pagehide',close);
  return ()=>{
   document.removeEventListener('visibilitychange',hide);
   window.removeEventListener('pagehide',close);
  };
 },[open]);
 function show(){setOpen(true);void request('notebook-list');}
 return {kept,entries,busy,open,error,confirm,setConfirm,close,show,request};
}
type Book=ReturnType<typeof usePracticeNotebook>;

export function PracticeNotebook({book,reopen}:{book:Book;reopen:(item:KeptSession)=>void}){
 return <section className="practiceBook" aria-label="Private practice notebook">
  <button type="button" aria-expanded={book.open} disabled={book.busy}
   onClick={book.open?book.close:book.show}>{book.open?'Close notebook':'Practice notebook'}</button>
  {book.open&&<>
   <p className="quiet">Private to your account · {book.entries.length} / 100 observations · Session dates in UTC</p>
   {book.busy?<p role="status">Loading notebook…</p>:book.error?<p role="alert">{book.error}</p>:
    <>
    {book.kept.length>0&&<section aria-label="Kept sessions" className="noteReview">
     <h3>Repeat practice</h3>
     <p>Reopen a known session from the start. This replaces any unsaved drill.</p>
     {book.kept.map(item=>{
      const key=item.manifest+item.sha256;
      return <div key={key} className="noteActions">
       <strong>{item.symbol} · {new Date(item.openMs).toISOString().slice(0,10)} · {item.exchange} · {item.sourceId}</strong>
       <button type="button" onClick={()=>{book.close();reopen(item);}}>Reopen session</button>
       {book.confirm===key?<><button type="button" onClick={()=>book.setConfirm('')}>Cancel</button>
        <button type="button" onClick={()=>book.request('forget-session',{manifest:item.manifest,sha256:item.sha256})}>Confirm forget</button></>:
        <button type="button" onClick={()=>book.setConfirm(key)}>Forget</button>}
      </div>;
     })}
    </section>}
    {book.entries.length===0?<p>No saved observations yet. Record a first impression in a guided drill, then revisit it after another observation.</p>:
    <ObservationReview book={book}/>}</>}
  </>}
 </section>;
}

function title(entry:Observation){
 return objectives[entry.objective as keyof typeof objectives].title;
}

// Mounted only for an open, successfully loaded notebook. No storage or fetch.
function ObservationReview({book}:{book:Book}){
 const [objective,setObjective]=useState(''),[date,setDate]=useState(''),[query,setQuery]=useState('');
 const [picked,setPicked]=useState<string[]>([]),[review,setReview]=useState(false);
 const needle=query.trim().toLowerCase();
 const dates=[...new Set(book.entries.map(e=>e.date))].sort().reverse();
 const matches=book.entries.filter(e=>(!objective||objective===e.objective)&&(!date||date===e.date)
  &&[title(e),e.date,e.impression,e.reflection].some(text=>text.toLowerCase().includes(needle)));
 function clear(){setObjective('');setDate('');setQuery('');book.setConfirm('');}
 function toggle(id:string){
  book.setConfirm('');
  setPicked(picked.includes(id)?picked.filter(key=>key!==id):[...picked,id].slice(0,2));
 }
 if(review)return <section className="noteReview" aria-label="Selected observations">
  <button autoFocus type="button" onClick={()=>setReview(false)}>Back to notes</button>
  <h3>What changed between your first impression and your reflection?</h3>
  <div className="notePair">{picked.map(id=>{
   const entry=book.entries.find(e=>e.id===id)!;
   return <article key={id}>
    <time dateTime={entry.date}>{entry.date}</time>
    <h3>{title(entry)}</h3>
    <h4>First impression</h4><p>{entry.impression}</p>
    <h4>Reflection</h4><p>{entry.reflection}</p>
   </article>;
  })}</div>
 </section>;
 return <div className="noteReview">
  <p>Filter on this page and select two notes to read together. Your saved notes stay unchanged.</p>
  <div className="noteFilters" onChange={()=>book.setConfirm('')}>
   <label>Objective<select value={objective} onChange={e=>setObjective(e.target.value)}>
    <option value="">All objectives</option>
    {Object.entries(objectives).map(([key,item])=><option key={key} value={key}>{item.title}</option>)}
   </select></label>
   <label>Session date<select value={date} onChange={e=>setDate(e.target.value)}>
    <option value="">All dates</option>
    {dates.map(day=><option key={day}>{day}</option>)}
   </select></label>
   <label>Keyword<input type="search" autoComplete="off" spellCheck={false} value={query}
    placeholder="Impression or reflection" onChange={e=>setQuery(e.target.value)}/></label>
  </div>
  <div className="noteActions">
   <span role="status">{matches.length} of {book.entries.length} shown · {picked.length} selected</span>
   {(objective||date||query)&&<button type="button" onClick={clear}>Clear filters</button>}
   {picked.length>0&&<button type="button" onClick={()=>{setPicked([]);book.setConfirm('');}}>Clear selection</button>}
   <button type="button" className="primary" disabled={picked.length!==2}
    onClick={()=>{book.setConfirm('');setReview(true);}}>Review pair</button>
  </div>
  {!matches.length&&<p>No observations match these filters.</p>}
  {matches.map((entry,i)=>{
   const selected=picked.includes(entry.id);
   return <article key={entry.id}>
    <h3>{title(entry)} · {entry.impression}</h3>
    <time dateTime={entry.date}>{entry.date}</time>
    <p>{entry.reflection}</p>
    <div className="noteActions">
     <button type="button" aria-pressed={selected} aria-label={'Select observation '+(i+1)}
      disabled={!selected&&picked.length===2} onClick={()=>toggle(entry.id)}>{selected?'Selected':'Select'}</button>
     {book.confirm===entry.id?<><button type="button" onClick={()=>book.setConfirm('')}>Cancel</button>
      <button type="button" onClick={()=>book.request('notebook-remove',{id:entry.id})}>Confirm removal</button>
     </>:<button type="button" aria-label={'Remove observation '+(i+1)} onClick={()=>book.setConfirm(entry.id)}>Remove</button>}
    </div>
   </article>;
  })}
 </div>;
}

export function SaveObservation({book,entry,concealed,paused}:{book:Book;entry:Observation;concealed:boolean;paused:boolean}){
 if(concealed)return <p>Reveal the instrument and date to save this observation privately.</p>;
 const saved=book.entries.find(row=>row.id===entry.id);
 return <div>
  {saved?<p role="status">Saved to your practice notebook.{saved.reflection!==entry.reflection.trim()?' Later edits are unsaved. Remove the saved copy to replace it.':''}</p>:<>
   <p className="quiet">Save the session date, objective, impression and reflection to your private Academy notebook.</p>
   <button type="button" disabled={book.busy||!entry.reflection.trim()||!paused}
    onClick={()=>book.request('notebook-save',entry)}>Save observation</button>
  </>}
  {book.error&&!book.open&&<p role="alert">{book.error}</p>}
 </div>;
}
