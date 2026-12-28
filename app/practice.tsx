import {useEffect,useState} from 'react';
import type {KeptSession} from '../lib/academy';
import Ankathattu from './arena';
import Brand from './brand';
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
const desks=['kalari','arena','simulator','csv','archive','history','live'] as const;
type Desk=typeof desks[number];
export type Place='today'|'mission'|'me'|Desk|Shelf;
export type Go=(place:Place)=>void;
const shelf=(p:string):p is Shelf=>shelves.some(([k])=>k===p),desk=(p:string):p is Desk=>(desks as readonly string[]).includes(p);
function address():Place{
 const p=location.hash.slice(1);
 return desk(p)||shelf(p)||p==='mission'||p==='me'?p:'today';
}
// A reload never reads history by itself. The offer to resume a drill waits in the kalari.
function arrival(){
 if(address()==='archive')window.history.replaceState(null,'','#kalari');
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
   <p>Study 10-minute candles with the name and date hidden. Kalari and Arena use simulated prices and separate portfolios.</p>
  </div>
  <button className={resume?undefined:"primary"} type="button" onClick={start}>Start guided drill</button>
  <PracticeNotebook book={book} reopen={reopen}/>
 </section>;
}
export default function App({iex=false,history=false,historicalChart=false,historicalExercise=false,historicalLabel='Historical archive'}:{
 iex?:boolean;history?:boolean;historicalChart?:boolean;historicalExercise?:boolean;historicalLabel?:string;
}){
 const [place,arrive]=useState(arrival),[last,remember]=useState<Desk>('kalari'),[more,open]=useState(false);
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
  if(desk(place))remember(place);
  open(false);
  if(place==='archive')setOffer(undefined);
  else{setGuided(false);setRepeat(null);setResume(undefined);}
 },[place]);
 const go:Go=next=>{location.hash=next;};
 function archive(blind:boolean,item:KeptSession|null=null,ticket?:string){setGuided(blind);setRepeat(item);setResume(ticket);go('archive');}
 const drill=offer?()=>archive(true,null,offer):undefined;
 const section=desk(place)?'play':shelf(place)?'learn':place==='me'?'me':'today';
 const extra:[Desk,string,boolean][]=[['simulator','Simulator',true],['csv','CSV replay',true],['history','US history',history],['live','Live market',iex]];
 const tools=extra.filter(([,,on])=>on),inside=tools.some(([k])=>k===place);
 return <main className="practice">
  <header className="top"><a href="#today" aria-label="Charakk, today"><Brand/></a>
   <nav aria-label="Sections">{([['today','Today','today'],['play','Play',last],['learn','Learn','learn'],['me','Me','me']] as const).map(([k,label,to])=>
    <a key={k} href={'#'+to} aria-current={section===k?'page':undefined}>{label}</a>)}</nav></header>
  {section==='play'&&<div className="subnav" role="group" aria-label="Where to play">
   <button aria-pressed={place==='kalari'} onClick={()=>go('kalari')}>Kalari</button>
   {arena&&<button aria-pressed={place==='arena'} onClick={()=>go('arena')}>Ankathattu{arena.offer?' · Open':arena.receipt?'':' · '+v!.path.clean+'/'+v!.path.entry}</button>}
   {historicalChart&&<button aria-pressed={place==='archive'} onClick={()=>archive(false)}>Historical practice</button>}
   {(more||inside)&&tools.map(([k,label])=><button key={k} aria-pressed={place===k} onClick={()=>go(k)}>{label}</button>)}
   {!inside&&<button className="plain" aria-expanded={more} onClick={()=>open(!more)}>{more?'Less':'More'}</button>}
  </div>}
  {place==='today'?<Today {...{game,stories,go,drill}}/>:place==='mission'?<MissionRoom onDesk={()=>go('kalari')}/>:place==='me'?<Me game={game}/>:
   shelf(place)?<Learn {...{shelf:place,game,stories,go}}/>:
   place==='kalari'?<Kalari {...{game,stories,go}}/>:place==='arena'?arena?<Ankathattu {...{game,go}}/>:v?<p>The arena is closed right now.</p>:null:
   place==='simulator'?<Simulator/>:place==='csv'?<Imported/>:place==='history'&&history?<HistoryChart/>:place==='live'&&iex?<Live/>:
   place==='archive'&&historicalChart?<HistoricalReference resume={resume} initialRepeat={repeat} guided={guided} exercise={historicalExercise}/>:<p>This isn’t switched on here.</p>}
  {historicalChart&&(place==='kalari'||place==='simulator')&&<HistoricalEntry label={historicalLabel} resume={drill}
   reopen={item=>archive(false,item)} start={()=>archive(true)}/>}
  <footer>Made-up companies, made-up prices, pretend money. For learning, not advice.</footer>
 </main>;
}
