import {useEffect,useMemo,useRef,useState,type ReactNode} from 'react';
import Chart,{closer,type Level,type Mark} from './chart';
import Desk,{Deal,Deeds,Dock,Head,Headlines,Owned,Trades,type Deed,type Order} from './desk';
import {about,usd,type Game,type Run} from './game';
import {Path} from './score';
import type {Go} from './practice';

type Settled={symbol:string;shares:number;price:number};
type Candle={endMs:number;open:number;high:number;low:number;close:number};
// Sold without a tap: true when an exit was reached, 'moved' when the arena itself changed its prices.
type Fill={side:'buy'|'sell';symbol:string;shares:number;price:number;atMs:number;auto?:true|'moved';profit?:number|null};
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
const filled=(fills:Fill[]):Deed[]=>fills.map(t=>({key:t.atMs+t.symbol+t.side,when:dated(t.atMs),profit:t.profit,
 text:(t.auto===true?'Your exit sold ':t.side==='buy'?'Bought ':'Sold ')+t.shares+' '+t.symbol+' at '+usd(t.price),
 note:t.auto==='moved'?'The arena has new prices. This was the last old one.':undefined}));
// Prices print every 30 seconds. Count down here between two answers from the server.
const beat=30000;
const wait=(ms:number)=>beat-ms%beat;
function Countdown({market,children}:{market:Market;children:(seconds:number)=>ReactNode}){
 const ahead=useMemo(()=>market.nowMs-Date.now(),[market]),[,tick]=useState(0);
 useEffect(()=>{const timer=setInterval(()=>tick(n=>n+1),1000);return ()=>clearInterval(timer);},[]);
 return <>{children(Math.ceil(wait(Date.now()+ahead)/1000))}</>;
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
 const live=!!book?.receipt,waiting=!!book?.order,opened=useRef(false),market=book?.market;
 useEffect(()=>{
  if(!live)return;
  const abort=new AbortController();
  let timer=0,running=false;
  async function tick(){
   if(running)return;
   running=true;clearTimeout(timer);
   let next=waiting?2000:6000;
   if(!document.hidden)try{
    const now=(await refresh(abort.signal))?.arena?.market;
    lose(false);
    // Look again just after a new price, so the countdown and the chart agree.
    if(now?.status==='open')next=Math.min(next,wait(now.nowMs)+400);
   }catch{if(!abort.signal.aborted)lose(true);}
   running=false;
   if(!abort.signal.aborted)timer=window.setTimeout(tick,next);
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
 if(!live||book.down||!market)return <Outside v={v} go={go}/>;
 const open=market.status==='open',q=market.quotes.find(x=>x.symbol===symbol)!,shares=book.positions[symbol]??0,costs=book.last?.review?.costs??{};
 const cost=costs[symbol]??null,exit=book.exits?.[symbol]?.exit??null,opens=reopens(market);
 const first=q.bars[0].endMs-slotMs,slot=(ms:number)=>Math.floor((ms-first)/slotMs),now=slot(market.nowMs),before=q.bars.at(-1)!.close,cents=q.lastCents;
 const points=[...q.bars.map(b=>({...b,at:slot(b.endMs)-1,label:when(b.endMs)})),
  ...(open?[{at:now,live:true,label:when(market.nowMs),open:before,high:Math.max(before,cents),low:Math.min(before,cents),close:cents}]:[])];
 const whole={label:'6 hours',from:0,slots:Math.max(37,now+1),base:q.openCents,points,
  ticks:points.map(p=>({at:p.at,end:first+(p.at+1)*slotMs})).filter(p=>new Date(p.end).getMinutes()<10).map(p=>({at:p.at,label:hour(p.end)}))};
 const levels:Level[]=shares?[...(cost?[{value:cost/shares,label:'You paid',tone:'entry' as const}]:[]),...(exit?[{value:exit,label:'Your exit',tone:'exit' as const}]:[])]:[];
 const marks:Mark[]=[...(market.news??[]).filter(e=>e.symbol===symbol&&e.atMs>=first).map(e=>({at:slot(e.atMs),kind:'news' as const,label:e.text})),
  ...(book.log??[]).filter(t=>t.symbol===symbol&&t.atMs>=first).map(t=>({at:slot(t.atMs),kind:t.side,label:(t.side==='buy'?'Bought ':'Sold ')+t.shares}))];
 const act=({kind,goal,why,...order}:Order)=>{miss([]);return send('arena',{action:{rev:book.rev,...order,...(kind==='exit'?{kind}:{kind:'submit',side:kind})}});};
 const own=Object.entries(book.positions).map(([symbol,shares])=>({symbol,shares,value:shares*market.quotes.find(x=>x.symbol===symbol)!.lastCents,cost:costs[symbol]??null,exit:book.exits?.[symbol]?.exit}));
 const stake=book.stake!.amount,paid=own.every(o=>o.cost!==null)?own.reduce((sum,o)=>sum+o.cost!,0):null;
 return <Desk label="Ankathattu" symbol={symbol} select={select}
  tiles={market.quotes.map(x=>({symbol:x.symbol,name:x.name,about:about[x.symbol],cents:x.lastCents,openCents:x.openCents,closes:x.bars.map(b=>b.close),shares:book.positions[x.symbol]??0}))}
  head={<>
   <Head place={'ANKATHATTU · '+(open?'LIVE':'RESTING')} worth={book.equity} time={when(market.nowMs)} left={open?'your time':'opens at '+when(opens)}
    duel={{you:Math.round((book.equity/stake-1)*10000),cents:book.equity-stake,hold:book.hold}}>
    {open?'Prices move every 30 seconds, day and night. Your exits work while you’re away.':'The market is resting. It opens again at '+when(opens)+'.'}</Head>
   {offline&&<p className="alert error" role="alert">No connection. Your exits still work on the server.</p>}
   {missed.length>0&&<section className="panel away" role="group" aria-label="While you were away"><h2>While you were away</h2><Deeds deeds={filled(missed.slice(0,5))}/><button onClick={()=>miss([])}>Got it</button></section>}
  </>}
  chart={<Chart title={q.name} about={about[symbol]} unit="ten minutes" levels={levels} marks={marks} views={closer(whole,[['1 hour',6],['3 hours',18]])}/>}
  deal={<>{book.order?<section className="deal" aria-label="Waiting order"><h3>{book.order.side==='buy'?'Buying ':'Selling '}{book.order.shares} {book.order.symbol}</h3>
     <p role="status">{open?'Waiting for the next price. This takes up to 30 seconds, and it may move a little.':'The market is resting. Your order goes in when it opens at '+when(opens)+'.'}</p>
     {error&&<p className="alert error" role="alert">{error}</p>}
     <button className="wide" disabled={busy} onClick={()=>send('arena',{action:{kind:'cancel',rev:book.rev}})}>Cancel</button></section>:
    !open?<section className="deal" aria-label="Orders">{!missed.length&&book.message&&<p className="receipt" role="status">{book.message}</p>}<p>Orders open again at {when(opens)}.</p></section>:
    <Deal key={symbol+shares} mode="live" symbol={symbol} price={cents} cash={book.cash} busy={busy||offline} act={act} holding={shares?{shares,cost,exit}:undefined}
     message={missed.length?'':book.message} error={error}/>}
   <section className="panel" aria-label="Staying in"><h3>Stay on your feet</h3><p>Fall below $250 and you’re knocked down. One clean day in the kalari earns you a fresh start.</p></section></>}
  cards={<>
   <Owned own={own} cash={book.cash} made={paid===null?null:book.cash+paid-stake} select={select}/>
   <Trades deeds={filled(book.log??[])}/>
   <Headlines none="No news in the last day. Quiet days are normal." items={(market.news??[]).map(e=>({key:e.atMs+e.symbol,when:dated(e.atMs),text:e.text}))}/>
  </>}
  dock={<Countdown market={market}>{s=><Dock value={open?30-s:0} max={30} label="Time to the next price">
   <p className="live" data-open={open&&!offline}><i/>{offline?'No connection':open?'Next price in '+s+' s':'Opens at '+when(opens)}</p></Dock>}</Countdown>}/>;
}
