import {useEffect,useState} from 'react';
import {dailySymbols} from '../lib/lab';
import type {privateHistory} from '../lib/market';
import Chart,{closer,type Point} from './chart';
import {exact,shortDate} from './imported';

type History=Awaited<ReturnType<ReturnType<typeof privateHistory>>>;
export type Ticker=keyof typeof dailySymbols;
// Real companies to look at. Chart only.
export function Tickers({value,choose}:{value:Ticker;choose:(symbol:Ticker)=>void}){
 return <div className="chips" role="group" aria-label="US instruments">{(Object.keys(dailySymbols) as Ticker[]).map(k=>
  <button key={k} aria-pressed={k===value} onClick={()=>choose(k)}>{k}</button>)}</div>;
}

function DailyChart({symbol}:{symbol:Ticker}){
 const [data,setData]=useState<History>(),[error,setError]=useState(''),[version,retry]=useState(0);
 useEffect(()=>{
  const abort=new AbortController();
  setError('');
  async function load(){
   const response=await fetch('/api/history?symbol='+symbol,{cache:'no-store',signal:abort.signal});
   if(response.status===429)throw Error('Wait 31 seconds between new symbols, then retry.');
   if(!response.ok)throw Error('Daily bars unavailable. Try again later.');
   const value=await response.json();
   if(value.kind!=='historical'||value.symbol!==symbol||value.source!=='Market History'||!value.bars?.length)
    throw Error('No verified response for this symbol.');
   if(!abort.signal.aborted)setData(value);
  }
  load().catch(e=>{if(!abort.signal.aborted)setError(e instanceof TypeError?'Cannot reach the data service.':e.message);});
  return ()=>abort.abort();
 },[symbol,version]);
 if(error)return <div className="panel" role="alert"><p>{error}</p><button onClick={()=>retry(v=>v+1)}>Try again</button></div>;
 if(!data)return <p role="status">Loading completed daily bars…</p>;
 const points:Point[]=data.bars.map((b:Omit<Point,'at'|'label'>&{date:string},at:number)=>({...b,at,label:b.date}));
 return <>
  <Chart title={symbol} about={dailySymbols[symbol]} unit="one day" candlesFirst money={exact}
   views={closer({label:points.length+' days',from:0,slots:points.length,points,ticks:points.map(p=>({at:p.at,label:shortDate(p.label)}))},[['4 days',4],['8 days',8]])}/>
  <p>Market History · Close of {data.through} ET · USD · Not live</p>
  <p><small>Private research only. Unadjusted prices and share volume. Missing sessions are skipped. No orders.</small></p>
 </>;
}

export default function HistoryChart(){
 const [symbol,select]=useState<Ticker>('AAPL');
 return <section className="tool historyView" aria-label="US history"><Tickers value={symbol} choose={select}/><DailyChart key={symbol} symbol={symbol}/></section>;
}
