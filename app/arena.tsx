import {useEffect,useRef,useState} from 'react';
import DayChart,{type Level,type Mark} from './chart';
import Order,{Companies,type OrderKind} from './desk';
import {percent,plural,signedUsd,tone,usd,type Game,type Run} from './game';
import {Duel,Path} from './score';
import type {Go} from './practice';

type Settled={symbol:string;shares:number;price:number};
type Candle={endMs:number;open:number;high:number;low:number;close:number};
type Fill={side:'buy'|'sell';symbol:string;shares:number;price:number;atMs:number;auto?:boolean;profit?:number|null};
type Market={version:string;nowMs:number;status:'open'|'gap'|'closed';asOfMs:number|null;news?:{atMs:number;symbol:string;text:string}[];
 quotes:{symbol:string;name:string;cents:number|null;lastCents:number;openCents:number;bars:Candle[]}[]};
export type Book={
 rev:number;cash:number;message:string;positions:Record<string,number>;exits?:Record<string,{exit:number;from:number}>;
 order:{symbol:string;shares:number;side:'buy'|'sell';submittedMs:number;exit?:number}|null;
 last:{review?:{costs:Record<string,number>}}|null;log?:Fill[];
 receipt:{run:string;amount:number;settlement:Settled[]|null}|null;
 offer:{run:string;round:number;day:number|null;cash:number;marks:Settled[];total:number}|null;
 stake?:{run:string;after:number;amount:number;atMs:number};falls?:number;
 equity:number;down:boolean;hold:number|null;market?:Market;
};

const seenKey='charakk.arena-seen.v1';
function lastSeen(){try{return Number(localStorage.getItem(seenKey)??0);}catch{return 0;}}
// Fills this browser has not shown yet.
export const missedFills=(book:Book)=>(book.log??[]).filter(t=>t.atMs>lastSeen());

const when=(ms:number)=>new Date(ms).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
const dated=(ms:number)=>new Date(ms).toLocaleString([],{weekday:'short',hour:'2-digit',minute:'2-digit'});
const hour=(ms:number)=>new Date(ms).toLocaleTimeString([],{hour:'numeric'});
const day=86400000,slotMs=600000,midnight=(ms:number)=>Math.floor(ms/day)*day;
// The market rests twice a day: ten minutes at noon and at midnight, UTC.
const reopens=(m:Market)=>midnight(m.nowMs)+(m.status==='gap'?day/2+slotMs:day);
const about:Record<string,string>={KITE:'Delivery drones',COVE:'Ferries and harbours',MOSS:'Medicine from plants',LUME:'Solar glass'};

function Fills({fills}:{fills:Fill[]}){
 return <ul className="deeds">{fills.map(t=><li key={t.atMs+t.symbol+t.side}><time>{dated(t.atMs)}</time>
  <div>{t.auto?'Your exit sold ':t.side==='buy'?'Bought ':'Sold '}{t.shares} {t.symbol} at {usd(t.price)}</div>
  {t.profit!=null&&<b className={tone(t.profit)}>{signedUsd(t.profit)}</b>}</li>)}</ul>;
}
// The way in, and the way back in.
function Entry({book,busy,enter}:{book:Book;busy:boolean;enter:()=>void}){
 const {offer,down,equity}=book;
 return <section className="hero" aria-label="Enter Ankathattu">
  <p className="eyebrow">{down?'SECOND CHANCE':'YOU EARNED A SEAT'}</p>
  <h1>{down?'Back on your feet':'Step onto the platform'}</h1>
  <p>{down?'You were down to '+usd(equity)+'. A clean day earned you a fresh start.':'Ankathattu was the raised platform where Kerala’s champions fought their duels. This one is a live market: prices keep moving while you’re away.'}</p>
  <p>You enter with <strong>{usd(offer!.total)}</strong>{offer!.day?', from your best clean day (day '+offer!.day+').':'.'}
   {offer!.marks.length>0&&' Shares you still held are sold at that day’s closing price.'}</p>
  <button className="primary" disabled={busy} onClick={enter}>Enter with {usd(offer!.total)}</button>
 </section>;
}
function Outside({v,go}:{v:Run;go:Go}){
 const down=v.arena!.down;
 return <div className="stack">
  <section className="hero" aria-label="Ankathattu">
   <p className="eyebrow">{down?'KNOCKED DOWN':'NOT YET OPEN TO YOU'}</p>
   <h1>{down?'Down to '+usd(v.arena!.equity)+'. It happens.':'The live arena'}</h1>
   <p>{down?'Every trader gets knocked down. One clean day in the kalari earns you a fresh start.':
    'Ankathattu was the raised platform where Kerala’s champions fought their duels. Yours is a live market: prices keep moving while you’re away, and your exits work while you sleep.'}</p>
   <button className="primary" onClick={()=>go('kalari')}>Train in the kalari</button>
  </section>
  {!down&&<Path v={v} explain/>}
 </div>;
}

export default function Ankathattu({game,go}:{game:Game;go:Go}){
 const {v,busy,error,send,refresh}=game,book=v?.arena;
 const [symbol,select]=useState('KITE'),[offline,lose]=useState(false),[missed,miss]=useState<Fill[]>([]);
 const live=!!book?.receipt,waiting=!!book?.order,opened=useRef(false);
 useEffect(()=>{
  if(!live)return;
  const abort=new AbortController();
  let timer=0,running=false;
  async function tick(){
   if(running)return;
   running=true;clearTimeout(timer);
   if(!document.hidden)try{await refresh(abort.signal);lose(false);}catch{if(!abort.signal.aborted)lose(true);}
   running=false;
   if(!abort.signal.aborted)timer=window.setTimeout(tick,waiting?2000:6000);
  }
  tick();
  document.addEventListener('visibilitychange',tick);window.addEventListener('online',tick);
  return ()=>{abort.abort();clearTimeout(timer);document.removeEventListener('visibilitychange',tick);window.removeEventListener('online',tick);};
 },[live,waiting]);
 // Show what happened since the last visit once, then remember it as seen.
 const newest=book?.log?.[0]?.atMs??0;
 useEffect(()=>{
  if(!live)return;
  if(!opened.current){opened.current=true;miss(missedFills(book!));}
  if(newest)try{localStorage.setItem(seenKey,String(newest));}catch{}
 },[live,newest]);
 if(!v||!book)return error?<div role="alert"><p>{error}</p><button onClick={()=>send()}>Try again</button></div>:<p role="status">Opening the arena…</p>;
 const enter=()=>{miss([]);send('arena',{action:{kind:'claim',run:book.offer!.run}});};
 if(book.offer)return <>{error&&<p className="alert error" role="alert">{error}</p>}<Entry {...{book,busy,enter}}/></>;
 if(!live||book.down)return <Outside v={v} go={go}/>;
 const market=book.market!,open=market.status==='open',q=market.quotes.find(x=>x.symbol===symbol)!,shares=book.positions[symbol]??0;
 const cost=book.last?.review?.costs[symbol]??null,exit=book.exits?.[symbol]?.exit??null;
 const first=q.bars[0].endMs-slotMs,slot=(ms:number)=>Math.floor((ms-first)/slotMs),now=slot(market.nowMs);
 const points=[...q.bars.map(b=>({...b,at:slot(b.endMs)-1,label:when(b.endMs)})),
  ...(open?[{at:now,live:true,label:when(market.nowMs),open:q.lastCents,high:q.lastCents,low:q.lastCents,close:q.lastCents}]:[])];
 const levels:Level[]=shares?[...(cost?[{value:cost/shares,label:'You paid',tone:'entry' as const}]:[]),...(exit?[{value:exit,label:'Your exit',tone:'exit' as const}]:[])]:[];
 const marks:Mark[]=[...(market.news??[]).filter(e=>e.symbol===symbol&&e.atMs>=first).map(e=>({at:slot(e.atMs),kind:'news' as const,label:e.text})),
  ...(book.log??[]).filter(t=>t.symbol===symbol&&t.atMs>=first).map(t=>({at:slot(t.atMs),kind:t.side,label:(t.side==='buy'?'Bought ':'Sold ')+t.shares}))];
 const act=(kind:OrderKind,values:object)=>send('arena',{action:{rev:book.rev,...values,...(kind==='exit'?{kind}:{kind:'submit',side:kind})}});
 return <section className="trading" aria-label="Ankathattu">
  <header className="dayHead">
   <div><p className="eyebrow">ANKATHATTU · {open?'LIVE':'RESTING'}</p><h1>{usd(book.equity)}</h1>
    <p>{usd(book.cash)} in cash. {open?'Prices move every 30 seconds, day and night.':'The market opens again at '+when(reopens(market))+'.'}</p></div>
   <Duel you={Math.round((book.equity/book.stake!.amount-1)*10000)} cents={book.equity-book.stake!.amount} hold={book.hold!} note="Bought all four, then slept"/>
  </header>
  {offline&&<p className="alert error" role="alert">No connection. Your exits still work on the server.</p>}
  {error&&<p className="alert error" role="alert">{error}</p>}
  {missed.length>0&&<section className="ask news" role="group" aria-label="While you were away"><p className="eyebrow">WHILE YOU WERE AWAY</p><Fills fills={missed.slice(0,5)}/><button onClick={()=>miss([])}>Got it</button></section>}
  {!missed.length&&book.message&&<p className="tip" role="status">{book.message}</p>}
  <div className="dayGrid">
   <div className="floor">
    <Companies symbol={symbol} select={select} tiles={market.quotes.map(x=>({symbol:x.symbol,name:x.name,about:about[x.symbol],cents:x.lastCents,openCents:x.openCents,
     closes:x.bars.map(b=>b.close),shares:book.positions[x.symbol]??0}))}/>
    <h2>{q.name} <small>{about[symbol]}</small></h2>
    <DayChart name={q.name} points={points} slots={Math.max(37,now+1)} levels={levels} marks={marks} candles={false}
     ticks={points.map(p=>({at:p.at,end:first+(p.at+1)*slotMs})).filter(p=>new Date(p.end).getMinutes()<10).map(p=>({at:p.at,label:hour(p.end)}))}/>
    <small>The last six hours. Gains and losses count from {when(midnight(market.nowMs))}.</small>
   </div>
   <aside>{book.order?<section className="deal" aria-label="Waiting order"><h3>{book.order.side==='buy'?'Buying ':'Selling '}{book.order.shares} {book.order.symbol}</h3>
     <p role="status">{open?'Waiting for the next trade. This takes up to 30 seconds, and the price may move a little.':
      'The market is resting. Your order goes in when it opens at '+when(reopens(market))+'.'}</p>
     <button disabled={busy} onClick={()=>send('arena',{action:{kind:'cancel',rev:book.rev}})}>Cancel</button></section>:
    !open?<p className="wait">Orders open again at {when(reopens(market))}.</p>:
    <Order key={symbol+shares} mode="live" symbol={symbol} price={q.lastCents} cash={book.cash} busy={busy||offline} act={act} holding={shares?{shares,cost,exit}:undefined}/>}</aside>
   <div className="paper"><h3>News from the last day</h3>{market.news?.length?<ul className="headlines">{market.news.map(e=><li key={e.atMs+e.symbol}><time>{dated(e.atMs)}</time><div>{e.text}</div></li>)}</ul>:<p>No news. Quiet days are normal.</p>}
    {!!book.log?.length&&<details><summary>Your last {plural(book.log.length,'trade')}</summary><Fills fills={book.log}/></details>}</div>
  </div>
 </section>;
}
