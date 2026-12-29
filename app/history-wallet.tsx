import {useState} from 'react';
import {newWallet,exerciseOrder,walletValue,currentClose} from '../lib/history-wallet.mjs';
import {historicalClock} from '../lib/history-clock.mjs';
import {Shares} from './desk';

type Quote=NonNullable<ReturnType<typeof currentClose>>;
type Fill=Quote&{side:string;units:number;total:number};
type Wallet={cash:number;units:number;fills:Fill[]};
const usd=(cents:number)=>'$'+(cents/100).toFixed(2);
const price=(n:number)=>'$'+(Number.isInteger(n*100)?n.toFixed(2):String(n));

function ExerciseTicket({wallet,quote,commit}:{wallet:Wallet;quote:Quote;commit:(next:Wallet)=>void}){
 const [side,setSide]=useState<'buy'|'sell'>('buy'),[qty,setQty]=useState('0.1'),[review,setReview]=useState(false);
 const order=exerciseOrder(wallet,quote,side,qty);
 return <div className="exerciseTicket">
  {!review&&<>
   <div className="sourceBar" role="group" aria-label="Exercise side">
    <button type="button" aria-pressed={side==='buy'} onClick={()=>setSide('buy')}>Buy</button>
    <button type="button" aria-pressed={side==='sell'} onClick={()=>setSide('sell')}>Sell</button>
   </div>
   <Shares id="exercise-shares" value={qty} set={setQty} most={side==='buy'?Math.floor(wallet.cash*10/(quote.price*100))/10:wallet.units/1000} whole={false}/>
  </>}
  <div aria-live="polite">
   {order.error?<p>{order.error}</p>:<p>{side==='buy'?'Buy':'Sell'} {qty} shares at {price(quote.price)} · {side==='buy'?'Cost':'Proceeds'} {usd(order.total)}<br/>Cash after {usd(order.next.cash)} · Shares after {order.next.units/1000}</p>}
  </div>
  {review?<div className="sourceBar">
   <button type="button" onClick={()=>setReview(false)}>Cancel</button>
   <button type="button" className="primary" disabled={!order.next} onClick={()=>{if(order.next)commit(order.next);}}>Confirm practice {side}</button>
  </div>:<button type="button" className="primary" disabled={!order.next} onClick={()=>setReview(true)}>Review practice {side}</button>}
 </div>;
}

export default function HistoryWallet({quote,reviewing,playing,zone}:{quote:Quote|null;reviewing:boolean;playing:boolean;zone:'ET'|'UTC'}){
 const [wallet,setWallet]=useState<Wallet>(newWallet),[open,setOpen]=useState(false);
 const total=walletValue(wallet,quote);
 return <section className="historyWallet" aria-label="Historical paper exercise">
  <button type="button" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?'Hide exercise':'Try $50 paper exercise'}</button>
  {open&&<>
   <p className="quiet">Hypothetical $50 · No real value or account impact. Restart, leave or change sessions to clear.</p>
   {reviewing?<p role="status">Review only. Return to the latest interval to see your wallet and continue.</p>:<>
    <dl>
     <div><dt>Cash</dt><dd>{usd(wallet.cash)}</dd></div>
     <div><dt>Shares</dt><dd>{wallet.units/1000}</dd></div>
     <div><dt>Total value</dt><dd>{total===null?'Unavailable':usd(total)}</dd></div>
    </dl>
    {quote?<>
     <p><strong>Observed close {price(quote.price)}</strong> · {historicalClock(quote.endMs,zone)} {zone} · Interval {quote.step}</p>
     <ExerciseTicket key={quote.step+'-'+wallet.fills.length} wallet={wallet} quote={quote} commit={setWallet}/>
     <p className="quiet">Hypothetical fills use this close. Costs round up and proceeds down to cents. No fees or slippage.</p>
    </>:<p role="status">{playing?'Pause playback to practice.':'No verified close at this interval. No orders available.'}</p>}
    {wallet.fills.length>0&&<ol aria-label="Exercise fills">{wallet.fills.map((fill,i)=>
     <li key={wallet.fills.length-i}>{fill.side==='buy'?'Bought':'Sold'} {fill.units/1000} at {price(fill.price)} · {usd(fill.total)} · Interval {fill.step}</li>)}</ol>}
   </>}
  </>}
 </section>;
}
