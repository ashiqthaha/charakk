import {useEffect,useState} from 'react';
import {dailySymbols} from '../lib/lab';
import type {privateHistory} from '../lib/market';
import {CandlePlot,Change} from './candles';

type History=Awaited<ReturnType<ReturnType<typeof privateHistory>>>;
const money=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:6});

function DailyChart({symbol}:{symbol:string}){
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
 if(error)return <div role="alert"><p>{error}</p><button onClick={()=>retry(v=>v+1)}>Retry</button></div>;
 if(!data)return <p role="status">Loading completed daily bars…</p>;
 const close=data.bars.at(-1)!.close;
 return <>
  <div className="last"><strong>{money.format(close)}</strong><Change value={close} previous={data.bars.at(-2)?.close}/></div>
  <p className="asOf">Close · {data.through} ET · USD · Not live</p>
  <CandlePlot bars={data.bars} label="Market History · Daily"/>
  <p className="quiet">Private research only. Unadjusted prices and share volume. Missing sessions are skipped. No orders.</p>
 </>;
}

export default function HistoryChart(){
 const [symbol,select]=useState<keyof typeof dailySymbols>('AAPL');
 return <section className="imported instrument historyView">
  <div className="line">
   <h2>{symbol} <small>{dailySymbols[symbol]}</small></h2><span className="sourceTag">HISTORICAL</span>
  </div>
  <div className="historySymbols" role="group" aria-label="US instruments">
   {(Object.keys(dailySymbols) as Array<keyof typeof dailySymbols>).map(k=>
    <button key={k} aria-pressed={k===symbol} onClick={()=>select(k)}>{k}</button>)}
  </div>
  <DailyChart key={symbol} symbol={symbol}/>
 </section>;
}
