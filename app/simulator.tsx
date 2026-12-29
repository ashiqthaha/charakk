import {useEffect,useRef,useState} from 'react';
import {dailyCandles,replayCandles} from '../lib/candles';
import {limit,reached,type Account,type Action,type Mode,type Quote} from '../lib/lab';
import Chart,{closer,type Level,type Mark,type View} from './chart';
import Desk,{Deal,Decide,Dock,Head,Headlines,Owned,Player,Trades,usePlay,worthOf,type Order,type Own} from './desk';
import {about,call,percent,plural,refused,trouble,usd} from './game';

type News={day:number;symbol:string;text:string};
type Reply={account:Account;mode:Mode;quotes:Quote[];status:string;today:string;daily:boolean;hold?:number;news?:News[]};
const modeKey='charakk.simulator-mode.v1';
function remembered():Mode{try{return localStorage.getItem(modeKey)==='daily'?'daily':'replay';}catch{return 'replay';}}
// The server files days as “Session 009”. Players count days.
const numbered=(date:string)=>Number(date.match(/^Session (\d+)$/)?.[1]);
const dayName=(k:number)=>k>0?'Day '+k:plural(1-k,'day')+' before';
const calendar=(date:string)=>new Date(date+'T12:00:00Z').toLocaleDateString([],{month:'short',day:'numeric',timeZone:'UTC'});
const spoken=(date:string)=>/^\d{4}-/.test(date)?calendar(date):date.replace(/^Session 0*/,'Day ');

// The long game: one account and one made-up year, a day at a time. Or the same account rules on real daily closes.
export default function Simulator(){
 const [mode,setMode]=useState(remembered),[view,show]=useState<Reply|null>(null),[symbol,select]=useState('');
 const [error,fail]=useState(''),[clocked,blame]=useState(true),[busy,wait]=useState(false),[revision,reload]=useState(0),[sure,ask]=useState(false),[fresh,arrive]=useState('');
 const pending=useRef(false),unanswered=useRef({what:'',id:''});
 useEffect(()=>{
  try{localStorage.setItem(modeKey,mode);}catch{}
  const abort=new AbortController();fail('');arrive('');
  call<Reply>('/api/lab?mode='+mode,undefined,abort.signal).then(reply=>{unanswered.current.what='';show(reply);})
   .catch(e=>{if(!abort.signal.aborted){show(null);fail(trouble(e));}});
  return ()=>abort.abort();
 },[mode,revision]);
 async function send(kind:string,extra:Partial<Action>={},clock=false){
  if(pending.current||!view)return false;
  pending.current=true;blame(clock);fail('');ask(false);
  if(!clock)wait(true);
  // Without an answer nobody knows whether an order arrived. Sent again it keeps its number, so it never counts twice.
  const url='/api/lab?mode='+mode,what=JSON.stringify([mode,kind,extra]),id=unanswered.current.what===what?unanswered.current.id:crypto.randomUUID();
  unanswered.current={what,id};
  try{
   show(await call<Reply>(url,{kind,id,...extra}));unanswered.current.what='';arrive(id);return true;
  }catch(e){
   fail(trouble(e,true));
   if(refused(e))await call<Reply>(url).then(show,()=>{});
   return false;
  }finally{pending.current=false;wait(false);}
 }
 const now=view?.mode===mode?view:null,a=now?.account,replay=mode==='replay',over=replay&&!!a&&a.day>=limit;
 const due=now&&Object.entries(a!.positions).flatMap(([symbol,p])=>{
  const q=now.quotes.find(x=>x.symbol===symbol),kind=q&&reached(p,q.cents);
  return kind?[{symbol,p,q,kind}]:[];
 })[0];
 const halted=!now||!replay||over||!!due,next=()=>send('next',{},true),player=usePlay(halted,view,900,next),pause=()=>player.play(false);
 useEffect(()=>{if(due)select(due.symbol);},[due?.symbol,a?.day]);
 const switcher=(view?.daily||!replay)&&<div className="chips" role="group" aria-label="Prices">{([['replay','Made-up year'],['daily','Real daily closes']] as const).map(([k,name])=>
  <button key={k} disabled={busy} aria-pressed={mode===k} onClick={()=>setMode(k)}>{name}</button>)}</div>;
 const q=now?.quotes.find(x=>x.symbol===symbol)??now?.quotes[0];
 if(!a||!q)return <section className="desk" aria-label="Simulator">{switcher}{error?<div className="alert error" role="alert">{error} <button onClick={()=>reload(n=>n+1)}>Try again</button></div>:
  <p role="status">{now?'Daily prices are unavailable right now, so orders are off.':'Opening the market…'}</p>}</section>;
 const quote=(symbol:string)=>now!.quotes.find(x=>x.symbol===symbol);
 const own:Own[]=Object.entries(a.positions).map(([symbol,p])=>{
  const cents=quote(symbol)?.cents;
  return {symbol,shares:p.units/1000,value:cents===undefined?null:worthOf(p.units/1000,cents),cost:p.cost,exit:p.plan?.stop,goal:p.plan?.target,
   buys:p.buys?.map(b=>({when:spoken(b.date),shares:b.units/1000,price:b.price})),partial:!p.buys||p.incomplete};
 });
 const priced=own.every(o=>o.value!==null),worth=a.cash+own.reduce((sum,o)=>sum+(o.value??0),0)-a.debt,net=worth-a.deposits,you=Math.round(net/a.deposits*10000);
 const held=a.positions[q.symbol],holding=held&&{shares:held.units/1000,cost:held.cost,exit:held.plan?.stop,goal:held.plan?.target};
 const act=({kind,symbol,shares,exit,goal}:Order)=>kind==='exit'?send('plan',{symbol,stop:exit,target:goal}):send(kind,{symbol,quantity:String(shares),quoteCents:quote(symbol)?.cents,...(exit?{stop:exit}:{})});
 const levels:Level[]=held?[{value:held.cost*1000/held.units,label:'You paid',tone:'entry'},...(holding.exit?[{value:holding.exit,label:'Your exit',tone:'exit' as const}]:[]),
  ...(holding.goal?[{value:holding.goal,label:'Your goal',tone:'goal' as const}]:[])]:[];
 const count=q.history.length,previous=q.history.at(-2)??q.cents,news=now!.news??[];
 const marks:Mark[]=[...news.filter(e=>e.symbol===q.symbol||q.symbol==='WIDE').map(e=>({at:e.day,kind:'news' as const,label:e.text})),
  ...a.log.flatMap(e=>{
   const [,side,shares,symbol]=e.label.match(/^(Bought|Sold) ([\d.]+) (\w+)/)??[],at=numbered(e.date);
   return symbol===q.symbol&&at?[{at,kind:side==='Bought'?'buy' as const:'sell' as const,label:side+' '+shares}]:[];
  })];
 // A year shows its days, and the latest day in sixteen steps. Real closes are only that: closes.
 const days:View=replay?{label:'Max',from:a.day-count+2,slots:count-.4,points:dailyCandles(q,a.day).map(b=>({...b,at:b.day,label:dayName(b.day)})),
   ticks:Array.from({length:count},(_,i)=>a.day-i).reverse().filter(k=>k>0&&(k===1||k%5===0)).map(k=>({at:k,label:'Day '+k}))}:
  {label:'Max',from:0,slots:count,ticks:[],points:q.history.map((close,at)=>({at,label:at===count-1?calendar(q.date):plural(count-1-at,'close')+' earlier',open:close,high:close,low:close,close}))};
 const views=replay?[{label:'Day',from:0,slots:16.6,base:previous,marks:[],ticks:[{at:0,label:'Open'},{at:15,label:'Close'}],
   points:replayCandles(q,a.day).map((b,at)=>({...b,at,label:at===15?'Close':'Step '+(at+1)}))},...closer(days,[['Week',5],['Month',21]])]:[days];
 const latest=a.log[0],told=fresh&&latest?.id===fresh?latest.label+'.'+(latest.profit?latest.profit>0?' You made '+usd(latest.profit)+'.':' You lost '+usd(-latest.profit)+'.':''):'';
 const hold=now!.hold??null,lead=hold===null?0:you-hold;
 return <Desk label="Simulator" symbol={q.symbol} select={select} pause={pause} closed={over?'LOOK BACK AT THE YEAR':''}
  tiles={now!.quotes.map(x=>({symbol:x.symbol,name:x.name,about:about[x.symbol]??x.name,cents:x.cents,openCents:x.history.at(-2)??x.cents,closes:x.history,shares:(a.positions[x.symbol]?.units??0)/1000}))}
  head={<>{switcher}
   <Head place={'SIMULATOR · '+(!replay?'REAL CLOSES':a.season?'YEAR '+a.season:'OLDER YEAR')} worth={priced?worth:null} time={replay?'Day '+a.day:calendar(q.date)} left={replay?'of '+limit:'last close'}
    duel={priced?{you,cents:net,hold}:undefined}>{replay?'One made-up year, a day at a time. Fractions of shares are fine.':now!.status}</Head>
   {over&&<section className="stamp" data-clean={lead>0} aria-label="The year is over"><h2>{lead>0?'You beat the Sleeper':you>0?'A good year. The Sleeper’s was better':'That was tuition'}</h2>
    <p>You finished at {percent(you)}, the Sleeper at {percent(hold??0)}. {lead>0?'Most people don’t. Can you do it twice?':'Buying everything and doing nothing is hard to beat.'}</p></section>}
   {over&&!due&&<div className="nextUp"><button className="primary" disabled={busy} onClick={()=>send('restart')}>Start year {(a.season??0)+1}</button>
    {error&&<p className="alert error" role="alert">{error}</p>}<p>New prices, new headlines and a fresh $500.</p></div>}
  </>}
  chart={<Chart title={q.name} about={about[q.symbol]??q.symbol} unit={replay?'one day':'the last price of one day'} bare={!replay} levels={levels} marks={marks} views={views}/>}
  deal={!over&&<>{due?<p className="wait">Decide about {due.symbol} first.</p>:<Deal key={q.symbol+(held?.units??0)} mode="year" symbol={q.symbol} price={q.cents} cash={a.cash} holding={holding} busy={busy} act={act} message={told} error={clocked?'':error}/>}
   <details className="panel bank"><summary>Virtual bank{a.debt>0&&' · you owe '+usd(a.debt)}</summary>
    <p>You’ve put in {usd(a.deposits)}. Adding money isn’t a gain, so your result leaves it out.</p>
    <button className="wide" disabled={busy||a.lastDeposit===(replay?q.date:now!.today)} onClick={()=>send('deposit')}>Add $50</button>
    {replay&&<><div className="pair"><button disabled={busy||a.debt>0} onClick={()=>send('borrow')}>Borrow $100</button><button disabled={busy||!a.debt||!a.cash} onClick={()=>send('repay')}>Pay back</button></div>
     <p><small>A loan costs 0.2% a day. It makes wins and losses bigger.</small></p></>}</details></>}
  cards={<>
   <Owned own={own} cash={a.cash} debt={a.debt} made={a.realized} select={select}/>
   <Trades deeds={a.log.map(e=>({key:e.id,when:spoken(e.date),text:e.label,profit:e.profit,note:e.amount?'Cash '+usd(e.balance):undefined}))}/>
   {replay&&!!a.season&&<Headlines none="Nothing in the last weeks. Quiet times are normal." items={[...news].reverse().map(e=>({key:e.day+e.symbol,when:dayName(e.day),text:e.text}))}/>}
   {replay&&!over&&a.day>1&&<button className="plain again" disabled={busy} onClick={()=>sure?send('restart'):ask(true)}>{sure?'Yes, reset to $500':'Start a new year now'}</button>}
  </>}
  dock={due?<Decide when={replay?'DAY '+a.day:'LAST CLOSE'} symbol={due.symbol} goal={due.kind==='target'} level={due.p.plan![due.kind]!} price={due.q.cents} shares={due.p.units/1000} cost={due.p.cost} busy={busy} error={error}
    sell={()=>act({kind:'sell',symbol:due.symbol,shares:due.p.units/1000})} hold={()=>send('hold',{symbol:due.symbol})}/>:
   over?undefined:replay?<Dock value={a.day} max={limit} label="Year so far" text={'Day '+a.day} message={clocked?error:''} pause={pause}>
    <Player player={player} halted={halted} hop="+1 day" step={next}/></Dock>:
   <Dock value={1} max={1} label="Prices" text="one price a day" message={clocked?error:''}><button disabled={busy} onClick={()=>reload(n=>n+1)}>Refresh prices</button></Dock>}/>;
}
