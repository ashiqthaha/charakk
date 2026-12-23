import {useEffect,useState} from 'react';
type Source={sourceId:string;sourceLabel:string;attribution:string;kind:string};
type Session={sha256:string;symbol:string;exchange:string;openMs:number;closeMs:number};
type Candle={open:number;high:number;low:number;close:number;volume:number};
type Window={startMs:number;endMs:number;coverage:'traded'|'no-trades'|'unknown';candle:Candle|null};
type View=Source&{identity:Session;steps:number;maxSteps:number;windows:Window[]};
const date=(t:number)=>new Date(t).toISOString().slice(0,10);
const time=(t:number)=>new Date(t).toISOString().slice(11,16);
const money=(n:number)=>n.toFixed(2);
function useRequest<T>(query:string|null){
 const [result,set]=useState<{key:string;value?:T;error?:boolean}>();
 useEffect(()=>{
  if(query===null)return;
  const abort=new AbortController();
  fetch('/api/history-reference'+query,{signal:abort.signal,cache:'no-store'}).then(async r=>{
   if(!r.ok)throw Error();
   const value=await r.json();if(value.kind!=='historical-chart-only')throw Error();
   if(!abort.signal.aborted)set({key:query,value});
  }).catch(()=>{if(!abort.signal.aborted)set({key:query,error:true});});
  return ()=>abort.abort();
 },[query]);
 return result?.key===query?result:undefined;
}
function Plot({windows}:{windows:Window[]}){
 const candles=windows.flatMap(w=>w.candle?[w.candle]:[]);
 if(!candles.length)return <p>No verified candle revealed yet.</p>;
 const min=Math.min(...candles.map(c=>c.low)),max=Math.max(...candles.map(c=>c.high)),padding=Math.max(.01,(max-min)*.06);
 const low=Math.max(0,min-padding),high=max+padding,span=high-low;
 const edge=528,step=edge/Math.max(10,windows.length),y=(p:number)=>12+160*(high-p)/span;
 return <svg viewBox="0 0 600 195" className="historyReferencePlot" role="img" aria-label="Revealed historical candles. Shaded columns represent missing or no-trade intervals.">
 {[0,1,2,3,4].map(i=>{const p=high-i*span/4;return <g key={i}><line x1="0" x2={edge} y1={y(p)} y2={y(p)} stroke="#d8dfe8"/><text x="596" y={y(p)+4} textAnchor="end" fontSize="12">{money(p)}</text></g>;})}
 {windows.map((w,i)=>{const x=(i+.5)*step,c=w.candle,ink=c&&c.close>=c.open?'#087560':'#b34a5c';return <g key={w.endMs}>
  {c?<><line x1={x} x2={x} y1={y(c.high)} y2={y(c.low)} stroke={ink} strokeWidth="1.5"/><rect x={x-step*.28} width={step*.56} y={y(Math.max(c.open,c.close))} height={Math.max(1,Math.abs(y(c.open)-y(c.close)))} fill={ink}/></>:<rect x={i*step} width={step-1} height="180" fill={w.coverage==='unknown'?'#f2d6b6':'#e3e8ee'}/>}
  {(i===0||i===windows.length-1||i%Math.max(1,Math.ceil(windows.length/6))===0)&&<text x={Math.max(20,Math.min(edge-20,x))} y="192" fontSize="14" textAnchor="middle">{time(w.endMs)}</text>}
 </g>;})}
 </svg>;
}
function Replay({session}:{session:Session}){
 const [steps,setSteps]=useState(0);
 // Discard stale responses on session change or step change, including rapid navigation.
 const result=useRequest<View>('?sha='+session.sha256+'&steps='+steps);
 // Retry by remounting here is handled at the parent; stepping back never fetches future candles.
 const v=result?.value;
 const max=Math.ceil((session.closeMs-session.openMs)/600000);
 return <>
  <p>{date(session.openMs)} · {session.exchange} · UTC · USD</p>
  <div className="sourceBar" role="group" aria-label="Replay controls">
   <button onClick={()=>setSteps(0)} disabled={steps===0}>Restart</button>
   <button onClick={()=>setSteps(s=>Math.max(0,s-1))} disabled={steps===0}>Back</button>
   <button onClick={()=>setSteps(s=>Math.min(max,s+1))} disabled={steps===max||!v}>Reveal next 10 min</button>
   <span role="status">{steps} of {max} intervals revealed</span>
  </div>
  {result?.error?<p role="alert">Historical session unavailable. Choose another date or reload.</p>:!v?<p role="status">Loading selected interval…</p>:<>
   <Plot windows={v.windows}/>
   <p className="quiet">Unknown gaps (amber) and verified no-trade intervals (gray) have no fabricated candles.</p>
   <div className="tableWrap"><table aria-label="Revealed historical intervals"><thead><tr><th>End UTC</th><th>Open</th><th>High</th><th>Low</th><th>Close</th><th>Coverage</th></tr></thead>
   <tbody>{v.windows.map(w=><tr key={w.endMs}><th scope="row">{time(w.endMs)}</th>{(['open','high','low','close'] as const).map(k=><td key={k}>{w.candle?money(w.candle[k]):'—'}</td>)}<td>{w.coverage==='unknown'?'Unknown':w.coverage==='no-trades'?'No trades':'Observed'}</td></tr>)}</tbody>
   </table></div>
  </>}
 </>;
}
function Dates({symbol}:{symbol:string}){
 const r=useRequest<Source&{sessions:Session[]}>('?symbol='+encodeURIComponent(symbol));
 const [selected,setSelected]=useState('');
 if(r?.error)return <p role="alert">No sessions available for this symbol.</p>;
 if(!r?.value)return <p role="status">Loading historical dates…</p>;
 const sessions=r.value.sessions,session=sessions.find(s=>s.sha256===selected)??sessions[0];
 if(!session)return <p>No sessions available.</p>;
 return <><label htmlFor="historical-date">Session date</label>
 <select id="historical-date" value={session.sha256} onChange={e=>setSelected(e.target.value)}>{sessions.map(s=><option key={s.sha256} value={s.sha256}>{date(s.openMs)} · {s.exchange}</option>)}</select>
 <Replay key={session.sha256} session={session}/></>;
}
export default function HistoricalReference(){
 const r=useRequest<Source&{symbols:{symbol:string;count:number}[]}>('');
 const [symbol,select]=useState('');
 const selected=r?.value?.symbols.find(s=>s.symbol===symbol)?.symbol??r?.value?.symbols[0]?.symbol;
 return <section className="instrument historyView historicalReference" aria-label="Historical practice">
 <div className="line"><h2>Historical pattern practice</h2><span className="sourceTag">NOT LIVE</span></div>
 <p>Practice reading earlier market movements one interval at a time. No trades, balances, orders or investment signals come from this reference chart.</p>
 {r?.error?<p role="alert">Historical reference is unavailable.</p>:!r?.value?<p role="status">Loading historical catalog…</p>:<>
  <p><strong>{r.value.sourceLabel}</strong> · At least one day delayed</p>
  <label htmlFor="historical-symbol">US instrument</label><select id="historical-symbol" value={selected??''} onChange={e=>select(e.target.value)}>{r.value.symbols.map(s=><option key={s.symbol}>{s.symbol}</option>)}</select>
  {selected&&<Dates key={selected} symbol={selected}/>}
  <p className="quiet">{r.value.attribution}</p>
  {r.value.sourceId==='hf-iex-raw'&&<p className="quiet">Review the <a href="https://www.iex.io/legal/hist-data-terms" target="_blank" rel="noopener noreferrer">IEX Historical Data Terms of Use</a> and <a href="https://hfdatalibrary.com/pages/terms" target="_blank" rel="noopener noreferrer">HF Data Library Terms of Use</a>. This is IEX-only split-adjusted data for educational reference, never real-world trading.</p>}

 </>}
 </section>;
}
