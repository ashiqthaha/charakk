import {useState,useEffect} from 'react';
import {dailySymbols} from '../lib/lab';
import type {MarketSnapshot as Snapshot} from '../lib/market';
import Chart,{closer} from './chart';
import {Tickers,type Ticker} from './history';
import {exact} from './imported';

const time=new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',month:'short',day:'numeric',year:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',timeZoneName:'short'});

function Instrument({symbol}:{symbol:Ticker}){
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
 const points=data.bars.map((b,at)=>({...b,at,label:b.date.slice(-5)})),latest=data.bars.at(-1);
 return <>
  <header className="head"><div className="worth"><p className="eyebrow">{symbol} · LAST TRADE</p><h1>{exact(data.last)}</h1></div>
   <div className="time"><b>{seconds}s ago</b><small>{seconds>freshness.staleSeconds?'Stale':status}</small></div>
   <p className="note">{source.provider} · {source.coverage} · {source.currency}</p></header>
  {latest?<Chart title={symbol} about={source.feed+' · 1 min ET'+(age(latest.at)>180?' · Stale':'')} unit="one minute" candlesFirst money={exact}
   views={closer({label:points.length+' min',from:0,slots:points.length,points,ticks:points.map(p=>({at:p.at,label:p.label}))},[['4 min',4],['8 min',8]])}/>:<p>Completed minute bars unavailable.</p>}
  <p>{status} · {time.format(data.at)}{seconds>freshness.staleSeconds?' · Stale':''}</p>
  {data.quote?<p>Bid {exact(data.quote.bid)} · Ask {exact(data.quote.ask)} · {time.format(data.quote.at)}{age(data.quote.at)>freshness.staleSeconds?' · Stale':''}</p>:<p>Bid and ask unavailable</p>}
  <p><small>IEX only. Read only · Polls every 15 seconds. Regular hours are estimated from weekdays, 9:30 AM to 4 PM ET. Holidays, early closes and halts are unconfirmed.</small></p>
 </>;
}
export default function Live(){
 const [symbol,select]=useState<Ticker>('AAPL');
 return <section className="tool" aria-label="Live market"><Tickers value={symbol} choose={select}/><Instrument key={symbol} symbol={symbol}/></section>;
}
