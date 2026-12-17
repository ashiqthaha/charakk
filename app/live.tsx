import {useState,useEffect} from 'react';
import {dailySymbols} from '../lib/lab';
import type {MarketSnapshot as Snapshot} from '../lib/market';
import {CandlePlot} from './candles';


const dollars=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:6});
const time=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'});

function Instrument({symbol}:{symbol:string}){
 const [result,setResult]=useState<{data:Snapshot;received:number}|null>(),[clock,setClock]=useState(Date.now);
 useEffect(()=>{
  let stopped=false,timer:number;
  const abort=new AbortController();
  async function poll(){
   if(!document.hidden){
    try{
     const response=await fetch('/api/iex?symbol='+symbol,{cache:'no-store',signal:abort.signal});
     if(!response.ok)throw Error();
     const data=await response.json();
     if(data.symbol!==symbol||data.source?.feed!=='IEX'||data.source.intervalSeconds!==60)throw Error();
     if(!stopped)setResult({data,received:Date.now()});
    }catch{if(!stopped)setResult(null);}
   }
   if(!stopped)timer=window.setTimeout(poll,15000);
  }
  poll();
  const tick=window.setInterval(()=>setClock(Date.now()),1000);
  return ()=>{stopped=true;abort.abort();clearInterval(tick);clearTimeout(timer);};
 },[symbol]);
 if(!result)return <p role="status">{result===null?'IEX unavailable · Retrying in 15 seconds.':'Checking IEX…'}</p>;
 const {data,received}=result;
 const {source,session,freshness}=data;
 const age=(at:number)=>Math.max(0,Math.floor((freshness.asOf-at+Math.max(0,clock-received))/1000));
 const seconds=age(data.at);
 const status=!session.regular?'Outside regular hours':seconds>freshness.staleSeconds?'Market status unknown':'Recent trade · Regular hours';
 const latest=data.bars.at(-1);
 return <>
  <p>{source.provider} · {source.coverage} · {source.currency}</p>
  <div className="last"><strong>{dollars.format(data.last)}</strong><span>{status}</span></div>
  <p>Last trade · {time.format(data.at)} · {seconds}s ago{seconds>freshness.staleSeconds?' · Stale':''}</p>
  {data.quote?<p>Bid {dollars.format(data.quote.bid)} · Ask {dollars.format(data.quote.ask)}<br/>{time.format(data.quote.at)}{age(data.quote.at)>freshness.staleSeconds?' · Stale':''}</p>:<p>Bid and ask unavailable</p>}
  {latest?<CandlePlot key={latest.at} bars={data.bars} label={source.feed+' · 1 min ET'+(age(latest.at)>180?' · Stale':'')}/>:<p>Completed minute bars unavailable.</p>}
  <p className="quiet">Read only · Polls every 15 seconds. Regular hours are estimated from weekdays, 9:30 AM to 4 PM ET. Holidays, early closes and halts are unconfirmed.</p>
 </>;
}
export default function Live(){
 const [symbol,setSymbol]=useState('AAPL');
 return <section className="imported">
  <div className="line"><h2>IEX only</h2>
   <select aria-label="IEX symbol" value={symbol} onChange={e=>setSymbol(e.target.value)}>{Object.keys(dailySymbols).map(k=><option key={k}>{k}</option>)}</select>
  </div>

  <Instrument key={symbol} symbol={symbol}/>
 </section>;
}
