import {useRef,useState} from 'react';
import type {Observation} from '../lib/academy';
import {objectives} from '../lib/history-objectives.mjs';

export function usePracticeNotebook(){
 const [entries,setEntries]=useState<Observation[]>([]);
 const [open,setOpen]=useState(false),[busy,setBusy]=useState(false);
 const [error,setError]=useState(''),[confirm,setConfirm]=useState('');
 const pending=useRef(false);
 async function request(action:string,body:Partial<Observation>={}){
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
   setEntries(data.observations);
  }catch(e){
   setEntries([]);setError((e as Error).message||'Notebook unavailable. Try again.');
  }finally{pending.current=false;setBusy(false);}
 }
 function close(){setOpen(false);setConfirm('');setError('');}
 function show(){setOpen(true);void request('notebook-list');}
 return {entries,busy,open,error,confirm,setConfirm,close,show,request};
}
type Book=ReturnType<typeof usePracticeNotebook>;

export function PracticeNotebook({book}:{book:Book}){
 return <section className="practiceBook" aria-label="Private practice notebook">
  <button type="button" aria-expanded={book.open} disabled={book.busy}
   onClick={book.open?book.close:book.show}>{book.open?'Close notebook':'Practice notebook'}</button>
  {book.open&&<>
   <p className="quiet">Private to your account · {book.entries.length} / 100 observations · Session dates in UTC</p>
   {book.busy?<p role="status">Loading notebook…</p>:book.error?<p role="alert">{book.error}</p>:
    book.entries.length===0?<p>No saved observations yet. Record a first impression in a blind drill, then revisit it after another observation.</p>:
    book.entries.map((entry,i)=><article key={entry.id}>
     <h3>{objectives[entry.objective as keyof typeof objectives].title} · {entry.impression}</h3>
     <time dateTime={entry.date}>{entry.date}</time>
     <p>{entry.reflection}</p>
     {book.confirm===entry.id?<div className="sourceBar">
      <button type="button" onClick={()=>book.setConfirm('')}>Cancel</button>
      <button type="button" onClick={()=>book.request('notebook-remove',{id:entry.id})}>Confirm removal</button>
     </div>:<button type="button" aria-label={'Remove observation '+(i+1)} onClick={()=>book.setConfirm(entry.id)}>Remove</button>}
    </article>)}
  </>}
 </section>;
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
