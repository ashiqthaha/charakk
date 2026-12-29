import {useEffect,useState} from 'react';
import Chart,{closer,type Level,type Mark} from './chart';
import Desk,{Deal,Decide,Dock,Head,Headlines,Owned,Player,Sheet,Trades,receipt,showChart,usePlay,worthOf,type Order} from './desk';
import {callText,clockAt,percent,type Call,type Game,type Move,type Run} from './game';
import {HabitList} from './score';
import Report,{dealt} from './report';
import type {Stories} from './story';
import type {Go} from './practice';

const hours=[3,9,15,21,27,33,39],start=50000;
const left=(minutes:number)=>minutes<60?minutes+' min left':(minutes%60?(minutes/60).toFixed(1).replace('.0',''):minutes/60)+' h left';
// How a guess turned out, one hour after the headline.
export function Guess({call}:{call:Call}){
 if(!call.result)return <small>You said “{callText[call.call].toLowerCase()}”. The answer comes at {clockAt(call.step+6)}.</small>;
 return <small>You said “{callText[call.call].toLowerCase()}”. An hour later it was {percent(call.move!)}. {call.result===call.call?'Right.':'Wrong.'}</small>;
}
// A hint for the very first day. After that, stay out of the way.
function hint(v:Run){
 if(v.path.days||v.hit!.length)return '';
 if(Object.keys(v.positions).length)return 'You’re in. The dashed line is your exit. If the price falls to it, sell.';
 if(v.trades!.length)return 'You’re back in cash. Buy again, or let the day play out.';
 return v.step===3?'Tap the companies, then press Play and watch the prices move.':'Like one of them? Pick a reason, then buy. The Sleeper already has.';
}

// One day, ten minutes at a time.
export default function Kalari({game,stories,go}:{game:Game;stories:Stories;go:Go}){
 const {v,busy,error,send}=game;
 const [symbol,select]=useState('KITE'),[skipped,skip]=useState(''),[clocked,blame]=useState(true),[sure,ask]=useState(false);
 const here=v?v.run+v.step:'',done=!!v?.final;
 const news=v?.news?.find(e=>e.step===v.step&&!v.calls!.some(c=>c.step===v.step)&&skipped!==here&&!done);
 const hit=v?.hit?.[0],halted=!v||done||!!hit||!!news;
 const next=async()=>{blame(true);return !!await send('next');},player=usePlay(halted,v,1200,next),pause=()=>player.play(false);
 // The chart follows the news.
 useEffect(()=>{
  const about=hit??news?.symbol;
  if(about)select(about);
  if(hit||news)showChart();
 },[here,hit]);
 // A new morning and the day report both start at the top of the page.
 useEffect(()=>{
  window.scrollTo(0,0);ask(false);
  if(v?.final?.star)select(v.final.star);
 },[v?.run,done]);
 if(!v)return error?<div role="alert"><p>{error}</p><button onClick={()=>send()}>Try again</button></div>:<p role="status">Opening the market…</p>;
 const q=v.quotes.find(x=>x.symbol===symbol)!,held=v.positions[symbol],day=v.day,last=v.trades?.at(-1);
 const act=({kind,goal,...order}:Order)=>{blame(false);return send(kind,order);};
 const levels:Level[]=held?[...(held.cost?[{value:held.cost*1000/held.units,label:'You paid',tone:'entry' as const}]:[]),
  ...(held.exit&&!held.broken?[{value:held.exit,label:'Your exit',tone:'exit' as const}]:[])]:[];
 const marks:Mark[]=[...(v.final?.news??v.news??[]).filter(e=>!e.symbol||e.symbol===symbol).map(e=>({at:e.step-1,kind:'news' as const,label:e.text})),
  ...(v.trades??[]).filter(t=>t.symbol===symbol&&t.kind!=='hold').map(t=>({at:t.step-1,kind:t.kind as 'buy'|'sell',label:(t.kind==='buy'?'Bought ':'Sold ')+t.shares}))];
 const whole={label:'Day',from:0,slots:v.length,base:q.bars[2]?.close??q.bars[0].open,points:q.bars.map((b,i)=>({...b,at:i,label:clockAt(i+1)})),
  ticks:hours.filter(step=>step<=v.length).map(step=>({at:step-1,label:clockAt(step)}))};
 const own=Object.entries(v.positions).map(([symbol,p])=>{
  const cents=v.quotes.find(x=>x.symbol===symbol)!.cents;
  return {symbol,shares:p.units/1000,value:cents===null?null:worthOf(p.units/1000,cents),cost:p.cost??null,exit:p.broken?null:p.exit};
 });
 const paid=own.every(o=>o.cost!==null)?own.reduce((sum,o)=>sum+o.cost!,0):null,tip=day&&!done?hint(v):'',decision=held&&hit===symbol&&v.positions[hit];
 return <Desk label="Kalari" symbol={symbol} select={select} pause={pause} closed={done?'LOOK BACK AT THE DAY':''}
  tiles={v.quotes.map(x=>({symbol:x.symbol,name:x.name,about:x.about,cents:x.cents??x.bars.at(-1)!.close,openCents:x.bars[2]?.close??x.bars[0].open,
   closes:x.bars.map(b=>b.close),shares:(v.positions[x.symbol]?.units??0)/1000}))}
  head={done?<Report {...{v,stories,go,busy,error,send}}/>:<>
   <Head place={'KALARI · '+(day?'DAY '+day:'OLDER SESSION')+(v.practice?' · PRACTICE':'')} worth={v.result?.netCents??null} time={clockAt(v.step)} left={left((v.length-v.step)*10)}
    duel={day?{you:v.result!.returnBasisPoints,cents:v.result!.profitCents,hold:v.hold!}:undefined}>{v.brief??'Finish it here, or start the new training days.'}</Head>
   {!day&&<button className="start" disabled={busy} onClick={()=>send('new')}>Start day 1 instead</button>}
   {v.practice&&<div className="tip line"><span>Practice. This day doesn’t count.</span><button className="plain" disabled={busy} onClick={()=>send('new')}>Start the next day</button></div>}
   {tip&&<p className="tip" role="status">{tip}</p>}
  </>}
  chart={<Chart title={q.name} about={q.about} unit="ten minutes" levels={levels} marks={marks} views={closer(whole,[['1 hour',6],['3 hours',18]])}/>}
  deal={!done&&<>{hit?<p className="wait">Decide about {hit} first.</p>:<Deal key={symbol+(held?.units??0)} mode={day?'day':'old'} symbol={symbol} price={q.cents??0} cash={v.cash} busy={busy} act={act}
    holding={held&&{shares:held.units/1000,cost:held.cost??null,exit:held.exit,broken:held.broken}} error={clocked?'':error}
    message={last&&last.step===v.step&&last.symbol===symbol&&last.kind!=='hold'?receipt(last.kind,last.shares!,symbol,last.price,last.profit):''}/>}
   {day&&<section className="panel" aria-label="A clean day"><h3>A clean day</h3><HabitList habits={v.habits}/></section>}</>}
  cards={!done&&<>
   <Owned own={own} cash={v.cash} made={paid===null?null:v.cash+paid-start} select={select}/>
   {day&&<Trades deeds={dealt(v.trades!).reverse()}/>}
   {day&&<Headlines none="Nothing yet. News can come at any time." items={[...v.news!].reverse().map(e=>{
    const call=v.calls!.find(c=>c.step===e.step);
    return {key:e.step,when:clockAt(e.step),text:e.text,more:call&&<Guess call={call}/>};
   })}/>}
   {day&&v.step>3&&<button className="plain again" disabled={busy} onClick={()=>sure?send('restart'):ask(true)}>{sure?'Yes, start over. It won’t count.':'Start this day over'}</button>}
  </>}
  dock={hit&&decision?<Decide when={clockAt(v.step)} symbol={hit} level={decision.exit!} price={q.cents!} shares={decision.units/1000} cost={decision.cost??null} busy={busy} error={error}
    sell={()=>act({kind:'sell',symbol:hit,shares:decision.units/1000})} hold={()=>send('hold',{symbol:hit})}/>:
   news?<Sheet label="New headline" when={clockAt(news.step)+' · HEADLINE'} title={news.text} error={error} skip={()=>skip(here)}>
    <p>Where will {news.symbol??'the whole market'} be in an hour?</p>
    <div className="trio">{(Object.keys(callText) as Move[]).map(call=><button key={call} disabled={busy} onClick={()=>send('call',{call})}>{callText[call]}</button>)}</div></Sheet>:
   !done&&<Dock value={v.step} max={v.length} label="Day so far" text={clockAt(v.step)} message={clocked?error:''} pause={pause}>
    <Player player={player} halted={halted} hop="+10 min" step={next}/></Dock>}/>;
}
