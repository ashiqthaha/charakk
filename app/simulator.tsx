import {useEffect,useRef,useState} from 'react';
import {limit,replayStart,type Account,type Action,type Mode,type Quote} from '../lib/lab';
import Candles,{Change} from './candles';
import DayChart from './chart';
import {percent,reveal,signedUsd,tone,usd} from './game';
import Positions,{Level} from './positions';
import {Duel} from './score';
import Ticket from './ticket';

type View={account:Account;mode:Mode;quotes:Quote[];status:string;today:string;daily:boolean};
const modeKey='charakk.simulator-mode.v1';
function remembered():Mode{try{return localStorage.getItem(modeKey)==='daily'?'daily':'replay';}catch{return 'replay';}}

// The long game: one account, one fictional year, one session at a time.
export default function Simulator(){
 const [mode,setMode]=useState(remembered),[view,setView]=useState<View|null>(null),[ticker,setTicker]=useState('');
 const [notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,reload]=useState(0),[sure,ask]=useState(false);
 const pending=useRef(false),desk=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  try{localStorage.setItem(modeKey,mode);}catch{}
  const abort=new AbortController();setError('');setNotice('');
  fetch('/api/lab?mode='+mode,{signal:abort.signal,cache:'no-store'}).then(async r=>{
   const d=await r.json();if(!r.ok)throw Error(d.error);setView(d);
  }).catch(e=>{if(!abort.signal.aborted){setView(null);setError(e.message||'Could not load the account.');}});
  return ()=>abort.abort();
 },[mode,revision]);
 async function act(kind:string,extra:Partial<Action>={}){
  if(pending.current||!view)return false;
  pending.current=true;setBusy(true);setError('');setNotice('');ask(false);
  try{
   const r=await fetch('/api/lab?mode='+mode,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,id:crypto.randomUUID(),...extra})});
   const d=await r.json();if(!r.ok)throw Error(d.error);
   setView(d);setNotice(d.account.log[0]?.label??'Saved');return true;
  }catch(e){setError((e as Error).message||'Could not save.');return false;}finally{pending.current=false;setBusy(false);}
 }
 const active=view?.mode===mode?view:null,replay=mode==='replay';
 const switcher=(view?.daily||!replay)&&<div className="chips" role="group" aria-label="Prices">{([['replay','Made-up year'],['daily','Real daily closes']] as const).map(([k,label])=>
  <button key={k} disabled={busy} aria-pressed={mode===k} onClick={()=>setMode(k)}>{label}</button>)}</div>;
 const q=active?.quotes.find(x=>x.symbol===ticker)??active?.quotes[0];
 if(!active||!q)return <section aria-label="Simulator">{switcher}{error?<div className="alert error" role="alert">{error} <button onClick={()=>reload(n=>n+1)}>Try again</button></div>:
  <p role="status">{active?'Daily prices are unavailable, so orders are off.':'Loading prices…'}</p>}</section>;
 const a=active.account,value=(symbol:string)=>Math.floor((active.quotes.find(x=>x.symbol===symbol)?.cents??0)*a.positions[symbol].units/1000);
 const held=Object.keys(a.positions),marked=held.every(symbol=>active.quotes.some(x=>x.symbol===symbol));
 const invested=held.reduce((sum,symbol)=>sum+value(symbol),0),equity=a.cash+invested-a.debt,net=equity-a.deposits;
 const largest=marked&&invested?100*Math.max(...held.map(value))/(a.cash+invested):null,basket=active.quotes.find(x=>x.symbol==='WIDE');
 const previous=(x:Quote)=>x.history.at(-2)??(replay?replayStart[x.symbol]:undefined),over=replay&&a.day>=limit;
 return <section className="simulator" aria-label="Simulator">
  {switcher}
  <header className="dayHead">
   <div><p className="eyebrow">{replay?'THE LONG GAME':'DAILY CLOSES'}</p><h1>{marked?usd(equity):'Unpriced'}</h1>
    <p>{replay?over?'The year is over.':'One made-up year, one session at a time. Fractions of shares are fine.':active.status}</p></div>
   {replay&&basket&&marked&&<Duel you={Math.round(net/a.deposits*10000)} cents={net} hold={Math.round((basket.cents/replayStart.WIDE-1)*10000)} note="Bought the basket, slept"/>}
  </header>
  {error&&<p className="alert error" role="alert">{error}</p>}
  <div className="terminal" ref={desk}>
   <section className="instrument" aria-label="Instrument">
    <div className="line"><h2>{q.symbol} <small>{q.name}</small></h2><span className="sourceTag">{replay?'MADE UP':'DAILY CLOSE'}</span></div>
    <div className="last"><strong>{usd(q.cents)}</strong><Change value={q.cents/100} previous={previous(q)?previous(q)!/100:undefined}/></div>
    {replay?<Candles key={q.symbol+a.day} quote={q} day={a.day}/>:
     <DayChart name={q.name} candles={false} slots={q.history.length} ticks={[]} points={q.history.map((close,at)=>({at,label:at===q.history.length-1?q.date:(q.history.length-1-at)+' sessions earlier',open:close,high:close,low:close,close}))}/>}
    <Level p={a.positions[q.symbol]} q={q}/>
   </section>
   <Ticket notice={notice} key={mode+q.symbol+q.cents+'-'+a.day} account={a} q={q} mode={mode} act={act} busy={busy} error={error}/>
   <section className="watch" aria-label="Watchlist">
    <h2>Watchlist</h2>
    <div className="watchRow"><span>Symbol</span><span>Last</span><span>Change</span></div>
    {active.quotes.map(x=>{
     const start=previous(x),bp=start?Math.round((x.cents/start-1)*10000):null;
     return <button key={x.symbol} className="watchRow" aria-pressed={x.symbol===q.symbol} disabled={busy} onClick={()=>{
      setTicker(x.symbol);setNotice('');setError('');
      if(window.innerWidth<1000)window.scrollTo(0,0);
     }}><span>{x.symbol}<small>{x.name}</small></span><span>{usd(x.cents)}</span><span className={tone(bp)||'muted'}>{bp===null?'—':percent(bp)}</span></button>;
    })}
   </section>
  </div>
  <div className="portfolioGrid"><div>
   <section className="holdings">
    <div className="line"><h2>Positions · {held.length}</h2><small>Cash {usd(a.cash)} · Realized {signedUsd(a.realized)}</small></div>
    {held.length?<Positions account={a} quotes={active.quotes} {...{mode,act,busy,error}}/>:<p className="quiet">Nothing yet. Pick a company above.</p>}
    {largest!==null&&<div className="riskRead" aria-label="Largest position as a percent of cash plus holdings"><span>Largest holding</span><progress value={largest} max={100}/><strong>{largest.toFixed(0)}%</strong><small>How much of your account rides on one company.</small></div>}
   </section>
   <details className="bank"><summary>Virtual bank · {usd(a.debt)} debt</summary>
    <p className="quiet">You’ve put in {usd(a.deposits)}. None of it is real.</p>
    <button className="full" disabled={busy||a.lastDeposit===(replay?q.date:active.today)} onClick={()=>act('deposit')}>Add virtual $50</button>
    {replay&&<><div className="loan"><button disabled={busy||a.debt>0} onClick={()=>act('borrow')}>Borrow virtual $100</button><button disabled={busy||!a.debt||!a.cash} onClick={()=>act('repay')}>Repay</button></div>
     <small className="quiet loanNote">Interest is 0.2% per session.</small></>}</details>
  </div>
  <details className="panel activity"><summary>Activity · {a.log.length}</summary>{a.log.length?<div className="tableWrap"><table><thead><tr><th>When</th><th>Event</th><th>Cash change</th><th>Cash balance</th></tr></thead>
   <tbody>{a.log.map(x=><tr key={x.id}><td>{x.date}</td><td>{x.label}</td><td>{usd(x.amount)}</td><td>{usd(x.balance)}</td></tr>)}</tbody></table></div>:<p className="quiet">No activity yet.</p>}</details></div>
  {replay&&!over&&a.day>1&&<button className="plain" disabled={busy} onClick={()=>sure?act('restart'):ask(true)}>{sure?'Yes, reset to $500':'Start over'}</button>}
  {replay&&<div className="clockBar" role="group" aria-label="Year">
   {over?<button className="primary" disabled={busy} onClick={()=>act('restart')}>Start a new year</button>:<button className="primary" disabled={busy} onClick={()=>act('next')}>Next session</button>}
   <button className="toDeal" onClick={()=>reveal(desk.current!.querySelector('.mobileOrder'),'center')}>Trade</button>
   <div><progress aria-label="Year so far" value={a.day} max={limit}/><small>{a.day} of {limit}</small></div>
  </div>}
 </section>;
}
