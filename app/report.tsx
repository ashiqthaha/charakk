import {useState} from 'react';
import {Guess} from './kalari';
import {Deeds,Head,type Deed} from './desk';
import {clockAt,percent,usd,whyText,type Final,type Game,type Run,type Trade} from './game';
import {HabitList,Path} from './score';
import StoryCard,{type Stories} from './story';
import {storyFor} from '../lib/stories';
import type {Go} from './practice';

// Judge the decision and the result separately. Only one of them was yours to control.
export function verdict({habits,result,hold,positions}:Final):[string,string]{
 const made=result!.profitCents;
 if(!habits)return hold!>0?['You sat this one out','Nothing risked, nothing gained. The Sleeper made '+percent(hold!)+'.']:
  ['You sat this one out','And that beat the Sleeper today. Waiting is a choice too.'];
 if(Object.values(habits).every(Boolean))return made>0?['You earned that','Good plan, good result.']:
  made<0?['Good trading, bad luck','You did it right and still lost '+usd(-made)+'. Good plans lose sometimes. Keep the plan.']:['Good trading, no reward','You did it right and broke even.'];
 return made>0?['You got lucky','You made '+usd(made)+' while breaking your own rule. That feels great, until it doesn’t.']:
  ['That was tuition','Every trader pays for this lesson. You paid with pretend money.'];
}
const verdicts={moved:'Real news',known:'Already known',noise:'Noise'};

// A day's trades as a readable list, with the reason and the risk behind each one.
export const dealt=(trades:Trade[]):Deed[]=>trades.map((t,i)=>({key:String(i),when:clockAt(t.step),profit:t.profit,
 text:t.kind==='hold'?'Broke your word and held '+t.symbol+' at '+usd(t.price):(t.kind==='buy'?'Bought ':'Sold ')+t.shares+' '+t.symbol+' at '+usd(t.price),
 note:t.kind==='buy'?whyText[t.why!]+'. '+(t.exit?'Exit '+usd(t.exit)+', risking '+usd(t.risk!)+'.':'No exit.'):t.kind==='hold'?'Your exit was '+usd(t.exit!)+'.':t.kept?'You kept your word.':''}));
export function DayDeeds({f}:{f:Final}){
 return <Deeds deeds={[...dealt(f.trades!),...Object.entries(f.positions).map(([symbol,p])=>
  ({key:symbol,when:clockAt(f.step),text:'Held '+p.units/1000+' '+symbol+' to the close',profit:p.profit}))]}/>;
}

export default function Report({v,stories,go,busy,error,send}:{v:Run;stories:Stories;go:Go;busy:boolean;error:string;send:Game['send']}){
 const f=v.final!,[sure,ask]=useState(false),trouble=error&&<p className="alert error" role="alert">{error}</p>;
 if(!f.day)return <section className="report" aria-label="Session result">
  <p className="eyebrow">OLDER SESSION · CLOSED</p><h1>{f.result?percent(f.result.returnBasisPoints):'Incomplete'}</h1>
  <p>{f.debrief??'This session is saved in your finished days.'}</p>
  {trouble}<button className="primary" disabled={busy} onClick={()=>send('new')}>Start day 1</button>
 </section>;
 const [title,text]=verdict(f),story=storyFor(f.kind!),offer=v.arena?.offer;
 return <section className="report" aria-label="Day report">
  <Head place={'KALARI · DAY '+f.day+(f.practice?' · PRACTICE':'')} worth={f.result!.netCents} time={clockAt(f.step)} left="closed"
   duel={{you:f.result!.returnBasisPoints,cents:f.result!.profitCents,hold:f.hold!}}/>
  <div className="stamp" data-clean={!!f.clean}><h2>{title}</h2><p>{text}</p>
   {f.habits&&<><b>{f.clean?'Clean day':f.practice?'Practice doesn’t count':'Not a clean day'}</b><HabitList habits={f.habits} tips/></>}</div>
  <div className="nextUp">
   {offer?<><button className="primary" onClick={()=>go('arena')}>Enter Ankathattu with {usd(offer.total)}</button>
     <button disabled={busy} onClick={()=>send('new')}>Start day {v.tomorrow!.day}</button></>:
    <button className="primary" disabled={busy} onClick={()=>send('new')}>Start day {v.tomorrow!.day}</button>}
   <button disabled={busy} onClick={()=>sure?send('restart'):ask(true)}>{sure?'Yes, replay it for practice':'Try this day again'}</button>
   {trouble}
   <p>{sure?'Same prices, so it won’t count. Try the opposite of what you did.':'Next morning: '+v.tomorrow!.brief}</p>
  </div>
  <div className="reportGrid">
   <section className="panel lesson"><p className="eyebrow">WHAT KIND OF DAY WAS IT?</p><h2>{f.title}</h2><p>{f.takeaway}</p>
    <ul className="headlines">{f.news!.map(e=>{
     const call=f.calls!.find(c=>c.step===e.step);
     return <li key={e.step}><time>{clockAt(e.step)}</time><div><b className="tag" data-kind={e.verdict}>{verdicts[e.verdict!]}</b> {e.text}<small>{e.why}</small>{call&&<Guess call={call}/>}</div></li>;
    })}</ul></section>
   {story&&<StoryCard key={story.id} story={story} stories={stories} title="IT HAPPENED FOR REAL"/>}
   {(!!f.trades!.length||!!Object.keys(f.positions).length)&&<section className="panel"><h3>What you did</h3><DayDeeds f={f}/></section>}
   <Path v={v}/>
  </div>
 </section>;
}
