import {useEffect,useState} from 'react';
import {missedFills} from './arena';
import {call,clockAt,percent,plural,signedUsd,usd,type Game,type Run} from './game';
import {Path} from './score';
import StoryCard,{type Stories} from './story';
import {storyOfDay} from '../lib/stories';
import type {Go} from './practice';

type Daily={title:string;streak:number;reveal:unknown};
type Step={eyebrow:string;title:string;text:string;label:string;place:'kalari'|'arena';fresh?:boolean};
// Always exactly one suggestion: the most useful thing to do right now.
function nextStep(v:Run):Step{
 const {arena,day,final,tomorrow,step,trades,brief,result}=v;
 if(arena?.offer)return {eyebrow:arena.down?'SECOND CHANCE':'YOU EARNED A SEAT',title:'Enter Ankathattu with '+usd(arena.offer.total),
  text:'The arena is live. Prices keep moving while you’re away.',label:'Go to the arena',place:'arena'};
 if(!day&&final)return {eyebrow:'NEW IN THE KALARI',title:'Training days are here',text:'Every day is a different market with its own news. Your older results are safe under Me.',label:'Start day 1',place:'kalari',fresh:true};
 if(!day)return {eyebrow:'KALARI',title:'You left an older session open',text:'It stopped at '+clockAt(step)+'. Finish it, or begin the new training days.',label:'Open it',place:'kalari'};
 if(final&&tomorrow)return {eyebrow:'DAY '+tomorrow.day,title:'The next morning is ready',text:tomorrow.brief,label:'Start day '+tomorrow.day,place:'kalari',fresh:true};
 if(step>3||trades!.length)return {eyebrow:'DAY '+day,title:'It’s '+clockAt(step)+' and the market is waiting',
  text:'You’re at '+percent(result?.returnBasisPoints??0)+'. The market closes at '+clockAt(v.length)+'.',label:'Continue',place:'kalari'};
 if(day===1)return {eyebrow:'DAY 1',title:'Your first trading day',
  text:'You get $500 of pretend money, four made-up companies and one day. It takes about three minutes.',label:'Start day 1',place:'kalari'};
 return {eyebrow:'DAY '+day,title:'The market is about to open',text:brief!,label:'Start day '+day,place:'kalari'};
}
export default function Today({game,stories,go,drill}:{game:Game;stories:Stories;go:Go;drill?:()=>void}){
 const {v,busy,error,send}=game,[daily,set]=useState<Daily|null>(null);
 useEffect(()=>{
  const abort=new AbortController();
  call<Daily>('/api/mission',undefined,abort.signal).then(set).catch(()=>{});
  return ()=>abort.abort();
 },[]);
 const next=v&&nextStep(v),arena=v?.arena,missed=arena?missedFills(arena):[];
 async function start(step:Step){
  if(step.fresh&&!await send('new'))return;
  go(step.place);
 }
 return <div className="today">
  {next?<section className="hero" aria-label="Next step">
   <p className="eyebrow">{next.eyebrow}</p><h1>{next.title}</h1><p>{next.text}</p>
   <button className="primary" disabled={busy} onClick={()=>start(next)}>{next.label}</button>{error&&<p role="alert">{error}</p>}
  </section>:error?<section className="hero" aria-label="Next step"><h1>The market isn’t answering</h1><p role="alert">{error}</p><button className="primary" disabled={busy} onClick={()=>send()}>Try again</button></section>:
   <section className="hero" aria-busy="true"><p role="status">Opening the market…</p></section>}
  {drill&&<section className="panel paused" aria-label="Paused drill"><p>Your history drill is paused. It waits for 20 minutes from its start.</p><button onClick={drill}>Resume blind drill</button></section>}
  <div className="todayGrid">
   <StoryCard story={storyOfDay()} stories={stories} title="TODAY’S TRUE STORY"/>
   <div className="stack">
    {v&&<Path v={v} explain/>}
    {arena?.receipt&&!arena.offer&&<section className="panel" aria-label="Ankathattu">
     <div className="line"><h3>Ankathattu</h3><b>{usd(arena.equity)}</b></div>
     <p>{missed.length?plural(missed.length,'thing')+' happened while you were away. ':''}{arena.hold!==null&&
      'You’re at '+percent(Math.round((arena.equity/arena.stake!.amount-1)*10000))+', the Sleeper is at '+percent(arena.hold)+'.'}</p>
     <button onClick={()=>go('arena')}>Visit the arena</button>
    </section>}
    {daily&&<section className="panel" aria-label="Daily decision">
     <div className="line"><h3>Daily decision</h3>{daily.streak>0&&<b className="streak">{daily.streak}-day streak</b>}</div>
     <p>{daily.reveal?'Done for today. A new one opens at midnight UTC.':daily.title}</p>
     <button onClick={()=>go('mission')}>{daily.reveal?'See how it went':'Decide'}</button>
    </section>}
   </div>
  </div>
 </div>;
}
