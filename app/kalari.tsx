import {useEffect,useRef,useState} from 'react';
import DayChart,{type Level,type Mark} from './chart';
import Order,{Companies,type OrderKind} from './desk';
import {callText,clockAt,percent,reveal,usd,type Call,type Game,type Move,type News,type Run} from './game';
import {Duel,HabitList} from './score';
import Report from './report';
import type {Stories} from './story';
import type {Go} from './practice';

const speeds=[1,2,4],hours=[3,9,15,21,27,33,39];
const chartKey='charakk.candles.v1';
function remembered(){try{return localStorage.getItem(chartKey)==='1';}catch{return false;}}

function Headline({news,busy,guess,skip}:{news:News;busy:boolean;guess:(call:Move)=>void;skip:()=>void}){
 return <section className="ask" role="group" aria-label="New headline">
  <div className="line"><p className="eyebrow">{clockAt(news.step)} · HEADLINE</p><button className="plain" onClick={skip}>Skip</button></div><h2>{news.text}</h2>
  <p>Where will {news.symbol??'the whole market'} be in an hour?</p>
  <div className="trio">{(Object.keys(callText) as Move[]).map(call=><button key={call} disabled={busy} onClick={()=>guess(call)}>{callText[call]}</button>)}</div>
 </section>;
}
function Promised({v,symbol,busy,send}:{v:Run;symbol:string;busy:boolean;send:Game['send']}){
 const held=v.positions[symbol],shares=held.units/1000,price=v.quotes.find(q=>q.symbol===symbol)!.cents!;
 return <section className="ask" role="group" aria-label="Exit reached">
  <p className="eyebrow">{clockAt(v.step)} · YOUR EXIT IN {symbol}</p><h2>You said you’d sell at {usd(held.exit!)}</h2>
  <p>It’s {usd(price)} now. Selling costs you a little. Breaking your word can cost a lot.</p>
  <div className="pair"><button className="primary" disabled={busy} onClick={()=>send('sell',{symbol,shares})}>Sell {shares===1?'it':'all '+shares}</button>
   <button disabled={busy} onClick={()=>send('hold',{symbol})}>Break my word and hold</button></div>
 </section>;
}
const left=(minutes:number)=>minutes<60?minutes+' min left':(minutes%60?(minutes/60).toFixed(1).replace('.0',''):minutes/60)+' h left';
// How a guess turned out, one hour after the headline.
export function Guess({call}:{call:Call}){
 if(!call.result)return <small>You said “{callText[call.call].toLowerCase()}”. The answer comes at {clockAt(call.step+6)}.</small>;
 return <small>You said “{callText[call.call].toLowerCase()}”. An hour later it was {percent(call.move!)}. {call.result===call.call?'Right.':'Wrong.'}</small>;
}
// A hint for the very first day. After that, stay out of the way.
function hint(v:Run){
 if(v.path.days||v.hit!.length)return '';
 if(Object.keys(v.positions).length)return 'You’re in. The dashed red line is your exit. If the price falls to it, sell.';
 if(v.trades!.length)return 'You’re back in cash. Buy again, or let the day play out.';
 return v.step===3?'Tap the companies, then press Play and watch the prices move.':'Like one of them? Pick a reason, then buy. The Sleeper already has.';
}

export default function Kalari({game,stories,go}:{game:Game;stories:Stories;go:Go}){
 const {v,busy,error,send}=game;
 const [symbol,select]=useState('KITE'),[playing,play]=useState(false),[speed,rate]=useState(1);
 const [candles,draw]=useState(remembered),[skipped,skip]=useState('');
 const top=useRef<HTMLElement>(null),chart=useRef<HTMLDivElement>(null),deal=useRef<HTMLElement>(null);
 const here=v?v.run+v.step:'',done=!!v?.final;
 const news=v?.news?.find(e=>e.step===v.step&&!v.calls!.some(c=>c.step===v.step)&&skipped!==here&&!done);
 const hit=v?.hit?.[0],halted=!v||done||!!hit||!!news;
 // The chart follows the news.
 useEffect(()=>{
  const next=hit??news?.symbol;
  if(next)select(next);
  if(hit||news)reveal(chart.current,'nearest');
 },[here,hit]);
 // A new morning and the day report both start at the top of the page.
 useEffect(()=>{
  window.scrollTo(0,0);
  if(v?.final?.star)select(v.final.star);
 },[v?.run,done]);
 useEffect(()=>{if(halted)play(false);},[halted]);
 useEffect(()=>{
  if(!playing||halted)return;
  const timer=setTimeout(async()=>{if(!await send('next'))play(false);},1200/speed);
  return ()=>clearTimeout(timer);
 },[playing,halted,v,speed]);
 useEffect(()=>{
  const stop=()=>{if(document.hidden)play(false);};
  document.addEventListener('visibilitychange',stop);
  return ()=>document.removeEventListener('visibilitychange',stop);
 },[]);
 if(!v)return error?<div role="alert"><p>{error}</p><button onClick={()=>send()}>Try again</button></div>:<p role="status">Opening the market…</p>;
 const q=v.quotes.find(x=>x.symbol===symbol)!,held=v.positions[symbol],day=v.day;
 const levels:Level[]=held?[...(held.cost?[{value:held.cost*1000/held.units,label:'You paid',tone:'entry' as const}]:[]),
  ...(held.exit&&!held.broken?[{value:held.exit,label:'Your exit',tone:'exit' as const}]:[])]:[];
 const marks:Mark[]=[...(v.final?.news??v.news??[]).filter(e=>!e.symbol||e.symbol===symbol).map(e=>({at:e.step-1,kind:'news' as const,label:e.text})),
  ...(v.trades??[]).filter(t=>t.symbol===symbol&&t.kind!=='hold').map(t=>({at:t.step-1,kind:t.kind as 'buy'|'sell',label:(t.kind==='buy'?'Bought ':'Sold ')+t.shares}))];
 const tiles=v.quotes.map(x=>({symbol:x.symbol,name:x.name,about:x.about,cents:x.cents??x.bars.at(-1)!.close,openCents:x.bars[2].close,
  closes:x.bars.map(b=>b.close),shares:(v.positions[x.symbol]?.units??0)/1000}));
 const act=(kind:OrderKind,values:object)=>send(kind,values);
 function press(){
  // Small screens: keep the race, the chart and the clock in one view while time runs.
  const box=chart.current!.getBoundingClientRect();
  if(!playing&&(box.top<0||box.bottom>innerHeight-90))reveal(top.current,'start');
  play(!playing);
 }
 const tip=day?hint(v):'';
 return <section className="trading" aria-label="Kalari">
  {done?<Report {...{v,stories,go,busy,send}}/>:<header className="dayHead clock" ref={top}>
   <div><p className="eyebrow">{day?'DAY '+day:'OLDER SESSION'}{v.practice?' · PRACTICE, DOESN’T COUNT':''}</p><h1>{clockAt(v.step)}</h1><p>{v.brief??'Finish it here, or start the new training days.'}</p></div>
   {day?<Duel you={v.result!.returnBasisPoints} cents={v.result!.profitCents} hold={v.hold!} note="Bought all four, then slept"/>:
    <button disabled={busy} onClick={()=>send('new')}>Start day 1 instead</button>}
  </header>}
  {error&&<p className="alert error" role="alert">{error}</p>}
  {tip&&<p className="tip" role="status">{tip}</p>}
  {v.practice&&!done&&<button className="plain leaveDay" disabled={busy} onClick={()=>send('new')}>Leave practice and start the next day</button>}
  <div className="dayGrid" data-done={done}>
   <div className="floor">
    {done&&<p className="eyebrow">LOOK BACK AT THE DAY</p>}
    <Companies tiles={tiles} symbol={symbol} select={select}/>
    <h2>{q.name} <small>{q.about}</small></h2>
    <div ref={chart} className="view"><DayChart name={q.name} points={q.bars.map((b,i)=>({...b,at:i,label:clockAt(i+1)}))} slots={v.length} levels={levels} marks={marks} candles={candles}
     ticks={hours.filter(step=>step<=v.length).map(step=>({at:step-1,label:clockAt(step)}))}/></div>
    <button className="plain" aria-pressed={candles} onClick={()=>{draw(!candles);try{localStorage.setItem(chartKey,candles?'0':'1');}catch{}}}>{candles?'Show a line':'Show candles'}</button>
    {candles&&<small>Each candle is ten minutes. The thick part runs from the first price to the last: green rose, red fell. The thin line shows the extremes.</small>}
   </div>
   {!done&&<aside ref={deal} onPointerDown={()=>play(false)} onFocus={()=>play(false)}>
    {hit?<p className="wait">Decide about {hit} first.</p>:<Order key={symbol+(held?.units??0)} mode={day?'day':'old'} symbol={symbol} price={q.cents??0} cash={v.cash} busy={busy} act={act}
     holding={held&&{shares:held.units/1000,cost:held.cost??null,exit:held.exit,broken:held.broken}}/>}
    {day&&<><h3>A clean day</h3><HabitList habits={v.habits}/></>}
   </aside>}
   {!done&&!!v.news?.length&&<div className="paper"><h3>Today’s headlines</h3><ul className="headlines">{[...v.news].reverse().map(e=>{
    const call=v.calls!.find(c=>c.step===e.step);
    return <li key={e.step}><time>{clockAt(e.step)}</time><div>{e.text}{call&&<Guess call={call}/>}</div></li>;
   })}</ul></div>}
  </div>
  {hit?<Promised v={v} symbol={hit} busy={busy} send={send}/>:news?<Headline news={news} busy={busy} guess={call=>send('call',{call})} skip={()=>skip(here)}/>:
  !done&&<div className="clockBar dayBar" role="group" aria-label="Clock">
   <button className="primary" disabled={halted&&!playing} onClick={press}>{playing?'Pause':v.step===3?'Play':'Keep playing'}</button>
   <button disabled={halted||playing} onClick={()=>send('next')}>+10 min</button>
   <button aria-label={'Speed '+speed+'×'} onClick={()=>rate(speeds[(speeds.indexOf(speed)+1)%speeds.length])}>{speed}×</button>
   <button className="toDeal" onClick={()=>{play(false);reveal(deal.current,'center');}}>Trade</button>
   <div><progress aria-label="Day so far" value={v.step} max={v.length}/><small>{left((v.length-v.step)*10)}</small></div>
  </div>}
 </section>;
}
