import {useEffect,useState} from 'react';
import type {KeptSession} from '../lib/academy';
import Ankathattu from './arena';
import Brand from './brand';
import {Segments} from './desk';
import {useGame} from './game';
import HistoricalReference from './historical-reference';
import HistoryChart from './history';
import Imported from './imported';
import Kalari from './kalari';
import Learn,{shelves,type Shelf} from './learn';
import Live from './live';
import Me from './me';
import MissionRoom from './mission';
import {PracticeNotebook,usePracticeNotebook} from './practice-notebook';
import Simulator from './simulator';
import {useStories} from './story';
import Today from './today';

// Every screen has an address, so Back, reload and bookmarks all work.
const games=['kalari','arena','simulator'] as const,tools=['csv','history','live','archive'] as const;
type Desk=typeof games[number];
type Tool=typeof tools[number];
export type Place='today'|'mission'|'me'|Desk|Tool|Shelf;
export type Go=(place:Place)=>void;
const within=<T extends string>(list:readonly T[],p:string):p is T=>(list as readonly string[]).includes(p),shelf=(p:string):p is Shelf=>shelves.some(([k])=>k===p);
function address():Place{
 const p=location.hash.slice(1);
 return p==='charts'?'csv':within(games,p)||within(tools,p)||shelf(p)||p==='mission'||p==='me'?p:'today';
}
// A reload never reads history by itself. The offer to resume a drill waits beside the other charts.
function arrival(){
 if(address()==='archive')window.history.replaceState(null,'','#csv');
 return address();
}

function HistoricalEntry({label,start,reopen,resume}:{resume?:()=>void;label:string;start:()=>void;reopen:(item:KeptSession)=>void}){
 const book=usePracticeNotebook();
 return <section className="historicalEntry" aria-label="Learn with historical sessions">
  <div>
   <h2>Read a past session <span>NOT LIVE</span></h2>
   <p>{label}</p>
   {resume&&<><p>Return to your paused chart within 20 minutes of starting. Only notes kept with Pause and keep draft return. Predictions reset. Starting a new drill replaces it.</p>
    <button type="button" className="primary" onClick={resume}>Resume blind drill</button></>}
   <p>Study 10-minute candles with the name and date hidden. The games use made-up prices and keep their own money.</p>
  </div>
  <button className={resume?undefined:"primary"} type="button" onClick={start}>Start guided drill</button>
  <PracticeNotebook book={book} reopen={reopen}/>
 </section>;
}
export default function App({iex=false,history=false,historicalChart=false,historicalExercise=false,historicalLabel='Historical archive'}:{
 iex?:boolean;history?:boolean;historicalChart?:boolean;historicalExercise?:boolean;historicalLabel?:string;
}){
 const [place,arrive]=useState(arrival),[last,remember]=useState<Desk>('kalari');
 const game=useGame(),stories=useStories(),{v,busy}=game,arena=v?.arena;
 // Historical drills keep their own, separate handover.
 const [repeat,setRepeat]=useState<KeptSession|null>(null),[guided,setGuided]=useState(false);
 const [offer,setOffer]=useState(()=>historicalChart?document.getElementById('root')?.dataset.resumeDrill:undefined),[resume,setResume]=useState<string>();
 useEffect(()=>{
  const move=()=>{arrive(address());window.scrollTo(0,0);};
  window.addEventListener('hashchange',move);
  return ()=>window.removeEventListener('hashchange',move);
 },[]);
 useEffect(()=>{game.send();},[]);
 useEffect(()=>{
  if(within(games,place))remember(place);
  if(place==='archive')setOffer(undefined);
  else{setGuided(false);setRepeat(null);setResume(undefined);}
 },[place]);
 const go:Go=next=>{location.hash=next;};
 function archive(blind:boolean,item:KeptSession|null=null,ticket?:string){setGuided(blind);setRepeat(item);setResume(ticket);go('archive');}
 const drill=offer?()=>archive(true,null,offer):undefined;
 const chart=within(tools,place),section=within(games,place)?'play':chart||shelf(place)?'learn':place==='me'?'me':'today';
 const charts=([['csv','CSV replay',true],['history','US history',history],['live','Live market',iex],['archive','Historical practice',historicalChart]] as [Tool,string,boolean][]).filter(([,,on])=>on);
 const seat=!arena?'':arena.offer?'Open for you':arena.down?'Knocked down':arena.receipt?'Live':v!.path.clean+'/'+v!.path.entry+' clean days';
 return <main className="practice">
  <header className="top"><a href="#today"><Brand/><span className="unseen">Go to Today</span></a>
   <nav aria-label="Sections">{([['today','Today','today'],['play','Play',last],['learn','Learn','learn'],['me','Me','me']] as const).map(([k,label,to])=>
    <a key={k} href={'#'+to} aria-current={section===k?'page':undefined}>{label}</a>)}</nav></header>
  {section==='play'&&<Segments label="Where to play" value={place as Desk} go={go} items={[{key:'kalari',name:'Kalari',note:'One day'},...(arena?[{key:'arena' as const,name:'Ankathattu',note:seat}]:[]),{key:'simulator',name:'Simulator',note:'One year'}]}/>}
  {place==='today'?<Today {...{game,stories,go,drill}}/>:place==='mission'?<MissionRoom onDesk={()=>go('kalari')}/>:place==='me'?<Me game={game}/>:
   place==='kalari'?<Kalari {...{game,stories,go}}/>:place==='arena'?arena?<Ankathattu {...{game,go}}/>:v?<p>The arena is closed right now.</p>:null:place==='simulator'?<Simulator/>:
   <Learn {...{game,stories}} shelf={chart?'charts':place as Shelf} go={next=>go(next==='charts'?'csv':next)}>{chart&&<>
    {charts.length>1&&<div className="chips" role="group" aria-label="Which chart">{charts.map(([k,label])=><button key={k} aria-pressed={place===k} onClick={()=>k==='archive'?archive(false):go(k)}>{label}</button>)}</div>}
    {place==='csv'?<Imported/>:place==='history'&&history?<HistoryChart/>:place==='live'&&iex?<Live/>:
     place==='archive'&&historicalChart?<HistoricalReference resume={resume} initialRepeat={repeat} guided={guided} exercise={historicalExercise}/>:<p>This isn’t switched on here.</p>}
    {historicalChart&&place!=='archive'&&<HistoricalEntry label={historicalLabel} resume={drill} reopen={item=>archive(false,item)} start={()=>archive(true)}/>}</>}</Learn>}
  <footer>Made-up companies, made-up prices, pretend money. For learning, not advice.</footer>
 </main>;
}
