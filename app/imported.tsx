import {useEffect,useRef,useState} from 'react';
import {parseDaily,maxBytes,visibleDays,type DailyBar} from '../lib/imported';
import Chart,{closer} from './chart';
import {Dock,Player,usePlay} from './desk';

// Real prices can have more than two decimals.
export const exact=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:6,useGrouping:false}).format;
export const shortDate=(date:string)=>new Date(date.slice(0,10)+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'});
const most=16;
function Replay({days,clear}:{days:DailyBar[];clear:()=>void}){
 const [count,reveal]=useState(1),over=count===days.length,next=async()=>{reveal(count+1);return true;},player=usePlay(over,count,900,next);
 const shown=visibleDays(days,count),first=count-shown.length,points=shown.map((b,i)=>({...b,at:first+i,label:b.date}));
 return <>
  <Chart title={shown[0].symbol} about="Historical · CSV · Not live" unit="one day" candlesFirst money={exact}
   views={closer({label:most+' days',from:first,slots:most,points,ticks:points.map(p=>({at:p.at,label:shortDate(p.label)}))},[['4 days',4],['8 days',8]])}/>
  <div className="toolActions"><button disabled={count===1} onClick={()=>{player.play(false);reveal(1);}}>Restart</button><button onClick={clear}>Clear file</button></div>
  <Dock trade={false} value={count} max={days.length} label="File so far" text={count+' of '+days.length}><Player player={player} halted={over} hop={over?'End of file':'+1 day'} step={next}/></Dock>
 </>;
}

export default function Imported(){
 const [days,setDays]=useState<DailyBar[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const generation=useRef(0);
 useEffect(()=>{
  function clear(){generation.current++;setDays([]);setBusy(false);setError('');}
  window.addEventListener('pagehide',clear);
  return ()=>{generation.current++;window.removeEventListener('pagehide',clear);};
 },[]);
 async function load(file:File){
  const id=++generation.current;
  setBusy(true);setError('');
  try{
   if(file.size>maxBytes)throw Error('Choose a file up to 1 MiB.');
   const text=await file.text().catch(()=>{throw Error('Cannot read that file. Choose another CSV.');});
   if(generation.current===id)setDays(parseDaily(text));
  }catch(e){if(generation.current===id)setError((e as Error).message);}
  finally{if(generation.current===id)setBusy(false);}
 }
 return <section className="tool" aria-label="CSV replay">
  {days.length?<Replay days={days} clear={()=>setDays([])}/>:<div className="panel">
   <h2>Replay real prices</h2>
   <p>Choose a daily CSV you have permission to use. You start with one candle and reveal one trading day at a time.</p>
   <label htmlFor="bars">Daily prices in USD</label>
   <input type="file" id="bars" accept=".csv,text/csv" disabled={busy} onChange={e=>{
    const file=e.target.files?.[0];e.target.value='';if(file)void load(file);
   }}/>
   {busy&&<p role="status">Checking file…</p>}
   {error&&<p role="alert" className="alert error">{error}</p>}
   <p>Columns, in any order: <code>symbol,date,open,high,low,close,volume</code></p>
   <p><small>Volume is optional. Use one uppercase ticker and past New York session dates (YYYY-MM-DD), oldest first. Up to 10,000 rows or 1 MiB.</small></p></div>}
  <p><small>Unverified CSV. Chart only, no orders and no live feed. The file stays in this tab and clears when you leave this view.</small></p>
 </section>;
}
