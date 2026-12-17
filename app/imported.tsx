import {useEffect,useRef,useState} from 'react';
import {parseDaily,maxBytes,visibleDays,type DailyBar} from '../lib/imported';
import {CandlePlot} from './candles';

const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:6,useGrouping:false});
function Replay({days}:{days:DailyBar[]}){
 const [count,setCount]=useState(1);
 const shown=visibleDays(days,count),bar=shown[shown.length-1];
 const label=bar.symbol+' · '+bar.date+' · Imported daily bar';
 return <>
  <div className="quote" aria-live="polite"><div><h3>{bar.symbol}</h3><p>{bar.date} · New York</p></div><strong>{usd.format(bar.close)}</strong></div>
  <figure className="candles">
   <figcaption>Imported CSV · Daily USD · Unverified</figcaption>
   <CandlePlot bars={shown} label={label+', close '+usd.format(bar.close)} format={usd.format}/>
   <div className="range"><span>{shown[0].date}</span>{shown.length>1&&<span>{bar.date}</span>}</div>
   <div className="barValues">{(['open','high','low','close'] as const).map(key=><span key={key}>{key} <b>{usd.format(bar[key])}</b></span>)}</div>
   {bar.volume!==undefined&&<small>Volume {bar.volume.toLocaleString('en-US')}</small>}
   <div className="deskActions">
    <button disabled={count===1} onClick={()=>setCount(1)}>Restart</button>
    <button className="primary" disabled={count===days.length} onClick={()=>setCount(count+1)}>{count===days.length?'End of file':'Next day'}</button>
   </div>
   <details><summary>How to read this chart</summary>
    <p>Each candle is one file row. Missing days stay missing. Hollow means the close matched or exceeded the open. Filled means it fell. Wicks show the high and low. The price above is the latest revealed close.</p>
    <div className="tableWrap" tabIndex={0}><table aria-label="Revealed daily bars in USD">
     <thead><tr>{['Date','Open','High','Low','Close'].map(h=><th key={h}>{h}</th>)}</tr></thead>
     <tbody>{shown.map(day=><tr key={day.date}><th scope="row">{day.date}</th>{[day.open,day.high,day.low,day.close].map((v,i)=><td key={i}>{usd.format(v)}</td>)}</tr>)}</tbody>
    </table></div>
   </details>
  </figure>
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
 return <section className="panel imported">
  {days.length?<><Replay days={days}/><button onClick={()=>setDays([])}>Clear file</button></>:<>
   <h2>Historical replay</h2>
   <p>Choose a daily CSV you have permission to use. Start with one candle and reveal one trading day at a time.</p>
   <label htmlFor="bars">Daily prices in USD</label>
   <input type="file" id="bars" accept=".csv,text/csv" disabled={busy} onChange={e=>{
    const file=e.target.files?.[0];e.target.value='';if(file)void load(file);
   }}/>
   {busy&&<p role="status">Checking file…</p>}
   {error&&<p role="alert" className="alert error">{error}</p>}
   <p>Columns in any order</p>
   <code>symbol,date,open,high,low,close,volume</code>
   <p className="quiet">Volume is optional. Use one uppercase ticker and past New York session dates (YYYY-MM-DD), oldest first. Up to 10,000 rows or 1 MiB.</p>
  </>}
  <p className="quiet">Chart only · No orders or live feed. The file stays in this tab and clears when you leave this view.</p>
 </section>;
}
