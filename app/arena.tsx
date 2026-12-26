import {CandlePlot} from './candles';
import {useState} from 'react';

type Mark={symbol:string;shares:number;price:number};
type Order={symbol:string;shares:number;side:string;submittedMs:number};
type Candle={endMs:number;open:number;high:number;low:number;close:number};
type Market={version:string;nowMs:number;status:string;asOfMs:number|null;
 quotes:{symbol:string;cents:number|null;bars:Candle[]}[]};
export const utc=(ms:number)=>new Date(ms).toISOString().replace('T',' ').replace('Z',' UTC');
export type Book={
 market?:Market;
 rev:number;tick:number;cash:number;message:string;
 positions:Record<string,number>;order:Order|null;
 last:(Order&{price:number;filledMs:number;review?:Review})|null;
 receipt:{run:string;amount:number;settlement:Mark[]|null}|null;
 offer:{cash:number;total:number;marks:Mark[]}|null;
};
type Props={book:Book;busy:boolean;send:(kind:string,values?:object)=>void};
const money=(n:number)=>'$'+(n/100).toFixed(2);

export type Review={costs:Record<string,number>;exit?:{cost:number;proceeds:number;realized:number}};
const signed=(n:number)=>(n<0?'−':n>0?'+':'')+money(Math.abs(n));

export function Holding({symbol,shares,cost,mark,stamp}:{
 symbol:string;shares:number;cost?:number;mark?:number|null;stamp?:string
}){
 const gain=cost!==undefined&&mark?shares*mark-cost:null;
 return <div>
  <strong>{symbol} · {shares} {shares===1?'share':'shares'}</strong>
  <div>Average entry {cost===undefined?'unavailable':money(cost/shares)}{cost!==undefined&&' · Basis '+money(cost)}</div>
  <div>{mark?'Synthetic '+money(mark)+' · '+stamp:'Synthetic quote unavailable'}</div>
  <div>Unrealized paper P/L {gain===null?'unavailable':signed(gain)}</div>
 </div>;
}
export function ExitReview({review}:{review?:Review}){
 const sale=review?.exit;
 return sale?<p>Sale proceeds {money(sale.proceeds)} · Average cost of shares sold {money(sale.cost)}<br/>
  <strong>Realized paper P/L on this sale {signed(sale.realized)}</strong></p>:
  <p>Realized paper P/L unavailable · Entry cost unknown</p>;
}
export function ArenaPositions({book,offline}:{book:Book;offline:boolean}){
 const market=book.market;
 const asOf=!offline&&market?.status==='open'?market.asOfMs:null;
 return <>{Object.entries(book.positions).map(([symbol,shares])=>
  <Holding key={symbol} symbol={symbol} shares={shares} cost={book.last?.review?.costs[symbol]}
   mark={asOf?market?.quotes.find(q=>q.symbol===symbol)?.cents:null} stamp={asOf?utc(asOf):undefined}/>)}
  {!Object.keys(book.positions).length&&<p>No open positions.</p>}</>;
}

export function Transfer({book,busy,send,open}:{open:()=>void}&Props){
 const [choice,pick]=useState('');
 const {receipt,offer}=book;
 if(receipt)return <section className="arenaCredit">
  <h3>Ankathattu funded · Synthetic</h3>
  <p>Transferred {money(receipt.amount)} once · {receipt.settlement?'Settled at the close':'Cash only'}</p>
  <button disabled={busy} onClick={open}>Open Ankathattu</button>
 </section>;
 if(!offer)return null;
 const settle=choice==='settle';
 return <section className="arenaCredit" id="transferOffer" tabIndex={-1} aria-labelledby="transferTitle">
  <h3 id="transferTitle">Transfer to synthetic Ankathattu</h3>
  <p>One optional transfer per account. Claim before retrying or starting a new session. Your score and holdings stay in history.</p>
  <p>Available cash <b>{money(offer.cash)}</b></p>
  {offer.marks.map(m=><p key={m.symbol}>{m.shares} {m.symbol} × {money(m.price)} final close = {money(m.shares*m.price)}</p>)}
  {!choice?<div>
   <button disabled={busy||!offer.cash} onClick={()=>pick('cash')}>Cash only · {money(offer.cash)}</button>
   {!!offer.marks.length&&<button disabled={busy} onClick={()=>pick('settle')}>Settle all · {money(offer.total)}</button>}
  </div>:<div className="kReview">
   <p>{settle?'Settle every holding at the final synthetic prices shown above.':'Leave all holdings unsettled. You cannot transfer their value later.'} Move {money(settle?offer.total:offer.cash)} in virtual cash? This is permanent and only usable here.</p>
   <button disabled={busy} onClick={()=>send('claim',{choice})}>Confirm transfer</button>
   <button disabled={busy} onClick={()=>pick('')}>Decline</button>
  </div>}
 </section>;
}

export function Arena({book,busy,send,symbol,back,offline}:Props&{offline:boolean;symbol:string;back:()=>void}){
 const {order,last,positions,cash,market}=book;
 const quote=market?.quotes.find(q=>q.symbol===symbol);
 const bars=quote?.bars.map(b=>({endMs:b.endMs,date:utc(b.endMs).slice(0,16),open:b.open/100,
  close:b.close/100,high:b.high/100,low:b.low/100}))??[];
 const stamp=(ms:number)=>market?utc(ms):'+'+ms/1000+'s';
 const blocked=!!market&&(!quote?.cents||market.status!=='open');
 const held=positions[symbol]??0;
 return <div className="kGrid arenaDesk">
  <div className="instrument">
   <div className="line"><h2>Ankathattu</h2><span className="sourceTag">SYNTHETIC</span></div>
   {market&&<>
    <p>Simulated prices · Real-time server clock · No brokerage</p>
    <div className="line"><strong>{symbol} · {quote?.cents?money(quote.cents):'No quote'}</strong>
     <b>{market.status==='gap'?'Data gap':market.status==='open'?'Open':'Closed'}</b></div>
    <p>{market.asOfMs?'Print '+utc(market.asOfMs):utc(market.nowMs)}</p>
    {bars.length>0&&<CandlePlot utcNow={market.nowMs} bars={bars} label="Simulated · 10 min UTC"/>}
    <p>Completed bars only. Fictional daily session 00:00–23:50 UTC, with a gap from 12:00 to 12:10. Pending orders expire at the close.</p>
   </>}
   <p>Paper cash · USD</p><div className="last"><strong>{money(cash)}</strong></div>
   <h3>{symbol} · {held} {held===1?'share':'shares'} held</h3>
   {!book.receipt?<p>Qualify and confirm a transfer from Kalari to trade here.</p>:<>
    {!market&&<p>Manual simulated clock +{book.tick*10}s. Each step publishes another print. Orders wait for a later eligible trade. Prices can change.</p>}
    <div className="arenaStatus" role="status">{book.message||'Ready for your first paper order.'}</div>
    {order?<><p>Pending {order.side} · {order.shares} {order.symbol} · submitted {stamp(order.submittedMs)}</p>
     <div className="kModes">{!market&&<button disabled={busy} onClick={()=>send('print')}>Next print</button>}
     <button disabled={busy} onClick={()=>send('cancel')}>Cancel order</button></div></>:<>
     <Ticket key={book.rev} {...{symbol,held,cash,busy,blocked,send}}/>
    </>}
   </>}
  </div>
  <aside>
   <h3>Arena portfolio</h3>
   <ArenaPositions book={book} offline={offline}/>
   {last&&<><h3>Last fill</h3><p>{last.side} · {last.shares} {last.symbol} at {money(last.price)}</p>
    <p>Submitted {stamp(last.submittedMs)} · Filled {stamp(last.filledMs)}</p>{last.side==='sell'&&<ExitReview review={last.review}/>}</>}
   <p>Fictional trades only. This balance stays separate from Kalari and the main portfolio.</p>
   <button onClick={back}>Return to Kalari</button>
  </aside>
 </div>;
}

// Reset stale ticket input on a book revision without unmounting the chart.
function Ticket({symbol,held,cash,busy,blocked,send}:Omit<Props,'book'>&{
 symbol:string;held:number;cash:number;blocked:boolean;
}){
 const [side,review]=useState(''),[qty,edit]=useState('1');
 const shares=Number(qty);
 const invalid=busy||blocked||!/^[1-9]\d{0,3}$/.test(qty);
 return <>
     <label>Whole shares<input disabled={busy||!!side} inputMode="numeric" value={qty} onChange={e=>edit(e.target.value)}/></label>
     {side?<div className="kReview">
      <p>Paper {side} {shares} {symbol} at the next eligible synthetic trade? A buy above your balance will cancel.</p>
      <button disabled={busy||blocked} onClick={()=>{send('submit',{side,shares,symbol});review('');edit('1')}}>Submit paper order</button>
      <button disabled={busy} onClick={()=>review('')}>Back</button>
     </div>:<div className="kModes">
      <button disabled={invalid||!cash} onClick={()=>review('buy')}>Paper buy</button>
      <button disabled={invalid||shares>held} onClick={()=>review('sell')}>Paper sell</button>
     </div>}
 </>;
}
