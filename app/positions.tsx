import {useState} from 'react';
import type {Account,Action,Mode,Quote,Position} from '../lib/lab';
import Ticket,{Delta} from './ticket';
const usd=(v:number)=>(v/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
export function Level({p,q}:{p?:Position;q:Quote}){
 const plan=p?.plan;
 const hit=plan?.stop&&q.cents<=plan.stop?'Stop':plan?.target&&q.cents>=plan.target?'Target':'';
 return hit?<p className="levelHit" role="status">{hit} level reached at this close · No automatic trade</p>:null;
}
type Props={account:Account;quotes:Quote[];mode:Mode;busy:boolean;error:string;act:(kind:string,extra:Partial<Action>)=>Promise<boolean>};
function Plan({p,symbol,busy,act}:{p:Position;symbol:string}&Pick<Props,'act'|'busy'>){
 const [message,setMessage]=useState('');
 const amount=(v?:number)=>v?(v/100).toFixed(2):'';
 return <details className="plan">
  <summary>{p.plan?['Stop '+(amount(p.plan.stop)?usd(p.plan.stop!):'—'),'Target '+(amount(p.plan.target)?usd(p.plan.target!):'—')].join(' · '):'Add exit plan'}</summary>
  <small>Paper reminder only. Checked when prices are shown. No automatic orders or guaranteed fills.</small>
  <form key={JSON.stringify(p.plan)} onSubmit={async e=>{
   e.preventDefault();
   const data=new FormData(e.currentTarget);
   const cents=(name:string)=>data.get(name)?Math.round(Number(data.get(name))*100):undefined;
   const stop=cents('stop'),target=cents('target');
   if(stop&&target&&stop>=target)return setMessage('Stop must be below target.');
   const ok=await act('plan',{symbol,stop,target});
   setMessage(ok?(stop||target?'Plan saved':'Plan cleared'):'Could not save plan.');
  }}>
   <div className="planFields">{(['stop','target'] as const).map(key=><label key={key}>{key==='stop'?'Stop':'Target'} ($)
    <input name={key} inputMode="decimal" type="number" min="0.01" max="999999.99" step="0.01" defaultValue={amount(p.plan?.[key])}/></label>)}</div>
   <button disabled={busy}>Save plan</button>
   {p.plan&&<button type="button" disabled={busy} onClick={async()=>setMessage(await act('plan',{symbol})?'Plan cleared':'Could not clear plan.')}>Clear plan</button>}
   <small role="status">{message}</small>
  </form>
 </details>;
}
export default function Positions({account,quotes,mode,busy,error,act}:Props){
 return <div className="positionList">{Object.entries(account.positions).map(([symbol,p])=>{
  const q=quotes.find(x=>x.symbol===symbol),avg=p.cost*1000/p.units;
  const value=q?Math.floor(q.cents*p.units/1000):undefined;
  const latest=p.buys?.[0],prev=q?.history.at(-2);
  return <article className="position" key={mode+symbol} aria-label={symbol+' holding'}>
   <div className="line"><h3>{symbol} <small>{p.units/1000} shares</small></h3><strong>{q?usd(q.cents):'—'}</strong></div>
   <div className="line"><small>{mode==='replay'?'Simulated replay':'Alpaca daily close'}</small><small>{q?.date??'Quote unavailable'}</small></div>
   <div className="basis"><div>Avg entry<b>{usd(avg)}</b></div><div>Cost basis<b>{usd(p.cost)}</b></div><div>Value<b>{value===undefined?'—':usd(value)}</b></div></div>
   <div className="line pnl">Unrealized P/L <Delta now={value} base={p.cost}/></div>
   <div className="line">vs avg entry <Delta now={q?.cents} base={avg}/></div>
   <div className="line">vs last buy <Delta now={q?.cents} base={latest?.price}/></div>
   {prev!==undefined&&<div className="line">{mode==='replay'?'vs prior step':'vs prior close'} <Delta now={q?.cents} base={prev}/></div>}
   {latest&&<div className="line lastFill">Last buy <b>{latest.units/1000} × {usd(latest.price)}</b></div>}
   <details><summary>Buy fills · {p.buys?.length??0} recorded</summary>
    {(!p.buys||p.incomplete)&&<small>Earlier execution details unavailable.</small>}
    {p.buys?.map((f,i)=><div className="line fill" key={i}><span>{f.date}</span><b>{f.units/1000} × {usd(f.price)}</b></div>)}
    <small>Latest 50 purchases since opening, including shares later sold. Basis uses remaining shares.</small>
   </details>
   {q&&<Level p={p} q={q}/>}
   <Plan {...{p,symbol,act,busy}}/>
   {q&&<Ticket {...{account,q,mode,busy,error,act}} compact/>}
  </article>;
 })}</div>;
}
