'use client';
import {useEffect,useRef,useState} from 'react';
import type {Account,Quote,Mode,Action} from '../lib/lab';
import Kalari from './kalari';
import Imported from './imported';
import HistoryChart from './history';
import {PracticeNotebook,usePracticeNotebook} from './practice-notebook';
import type {KeptSession} from '../lib/academy';
import HistoricalReference from './historical-reference';
import Live from './live';
import Positions,{Level} from './positions';
import Ticket from './ticket';
import {replayStart} from '../lib/lab';
import Candles,{Change} from './candles';
import Academy from './academy';
import Profiles from './profiles';
import MissionRoom from './mission';
type TradingDesk='kalari'|'desk';
type MarketTab=TradingDesk|'import'|'live'|'us'|'reference';
type Tab=MarketTab|'mission'|'history'|'academy'|'learn'|'profile';
const tradingKey='charakk.trading-desk.v1';
const quoteModeKey='charakk.simulator-mode.v1';
function stored(key:string){try{return typeof window==='undefined'?null:window.localStorage.getItem(key);}catch{return null;}}
function store(key:string,value:string){try{window.localStorage.setItem(key,value);}catch{}}
function startingDesk(local:boolean):TradingDesk{
 if(!local)return 'desk';
 if(typeof window!=='undefined'&&window.location.hash==='#kalari')return 'kalari';
 return stored(tradingKey)==='desk'?'desk':'kalari';
}
type View={account:Account;mode:Mode;quotes:Quote[];status:string;today:string};
const usd=(value:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value/100);
function Spark({values}:{values:number[]}){
 if(values.length<2)return <div className="emptyChart">Advance the replay to draw the price history.</div>;
 const min=Math.min(...values),span=Math.max(1,Math.max(...values)-min);
 const p=values.map((v,i)=>[10+(i/(values.length-1))*580,135-(v-min)*107/span].join(',')).join(' ');
 return <svg viewBox="0 0 600 160" className="chart" role="img" aria-label="Recent closing price trend"><defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#a2e57f" stopOpacity=".29"/><stop offset="1" stopColor="#a2e57f" stopOpacity="0"/></linearGradient></defs>{[27,54,81,108,135].map(y=><path key={y} d={'M10 '+y+'H590'} stroke="#263c34" strokeDasharray="3 7"/>)}<polygon points={'10,149 '+p+' 590,149'} fill="url(#fill)"/><polyline points={p} stroke="#a2e57f" strokeWidth="2.5" strokeLinejoin="round" fill="none" vectorEffect="non-scaling-stroke"/></svg>;
}
const lessons=[
 ['01','Read the price','A daily close is the final price for a session, not a live bid. Charakk fills practice trades at the displayed price and does not model fees, spreads or slippage.'],
 ['02','Separate deposits from returns','Adding $50 increases the account but isn’t a gain. Net result is cash plus marked holdings, minus loan balance and all contributions.'],
 ['03','See what borrowing costs','The virtual bank charges 0.2% of the remaining loan each replay session, rounded up to a cent. Debt lowers your equity even if positions rise. No borrowing in Daily closes.'],
 ['04','Compare decisions over time','Before each trade, name why you’re entering and what would change your mind. In replay, compare your result to the fictional Wide Market Basket. A good replay result is not evidence of real-world skill.']
];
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
export default function Lab({signed,signIn,local=false,iex=false,history=false,historicalChart=false,historicalExercise=false,historicalLabel='Historical archive'}:{historicalLabel?:string;historicalExercise?:boolean;historicalChart?:boolean;history?:boolean;iex?:boolean;signed:boolean;signIn:string;local?:boolean}){
 const [mode,setMode]=useState<Mode>(()=>stored(quoteModeKey)==='daily'?'daily':'replay');
 const [trading,setTrading]=useState<TradingDesk>(()=>startingDesk(local));
 const [repeat,setRepeat]=useState<KeptSession|null>(null);
 const [guided,setGuided]=useState(false);
 const [offer,setOffer]=useState(()=>historicalChart?document.getElementById('root')?.dataset.resumeDrill:undefined);
 const [resume,setResume]=useState<string>();
 const [marketTab,setMarketTab]=useState<MarketTab>(()=>startingDesk(local));
 const [tab,setTab]=useState<Tab>(()=>startingDesk(local)),[view,setView]=useState<View|null>(null);
 function selectTrading(next:TradingDesk){
  setTrading(next);setMarketTab(next);if(local)store(tradingKey,next);
  if(typeof window!=='undefined'&&window.location.hash==='#kalari'&&next==='desk')window.history.replaceState(null,'',window.location.pathname+window.location.search);
 }
 function openMarket(next:MarketTab,blind=false){
  setRepeat(null);setGuided(blind);setResume(undefined);
  if(next==='reference')setOffer(undefined);
  setTab(next);setMarketTab(next);
  if(next==='kalari'||next==='desk')selectTrading(next);
 }
 useEffect(()=>{if(signed&&local)store(quoteModeKey,mode);},[signed,local,mode]);
 const kalariPortfolio=local&&tab==='history'&&trading==='kalari';
 const desk=tab==='kalari'||tab==='desk'||tab==='import'||tab==='live'||tab==='us'||tab==='reference';
 const [more,setMore]=useState(false);
 const [ticker,setTicker]=useState(''),[notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,reload]=useState(0);
 const pending=useRef(false);
 useEffect(()=>{
  if(!signed)return;
  const abort=new AbortController();setError('');setNotice('');
  fetch('/api/lab?mode='+mode,{signal:abort.signal,cache:'no-store'}).then(async r=>{
   const d=await r.json();if(!r.ok)throw new Error(d.error);setView(d);setTicker(t=>d.quotes.some((q:Quote)=>q.symbol===t)?t:(d.quotes[0]?.symbol??''));
  }).catch(e=>{if(!abort.signal.aborted){setView(null);setError(e.message||'Could not load the account.');}});
  return ()=>abort.abort();
 },[mode,signed,revision]);
 const active=view?.mode===mode?view:null, a=active?.account;
 const q=active?.quotes.find(x=>x.symbol===ticker)??active?.quotes[0];
 const allMarked=!!a&&Object.keys(a.positions).every(symbol=>active?.quotes.some(x=>x.symbol===symbol));
 const invested=Object.entries(a?.positions??{}).reduce((sum,[symbol,p])=>sum+Math.floor((active?.quotes.find(x=>x.symbol===symbol)?.cents??0)*p.units/1000),0);
 const largest=a&&allMarked&&a.cash+invested>0?100*Math.max(0,...Object.entries(a.positions).map(([s,p])=>Math.floor((active?.quotes.find(x=>x.symbol===s)?.cents??0)*p.units/1000)))/(a.cash+invested):null;
 const equity=a&&allMarked?a.cash+invested-a.debt:null;
 const net=a&&equity!==null?equity-a.deposits:null;
 const previous=(x:Quote)=>x.history.at(-2)??(mode==='replay'?replayStart[x.symbol]:undefined);
 const priorClose=q&&previous(q);
 async function act(kind:string,extra:Partial<Action>={}){
  if(pending.current||!active)return false;
  pending.current=true;setBusy(true);setError('');setNotice('');
  try{
   const r=await fetch('/api/lab?mode='+mode,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,id:crypto.randomUUID(),...extra})});
   const d=await r.json();if(!r.ok)throw Error(d.error);
   setView(d);setNotice(d.account.log[0]?.label??'Saved');return true;
  }catch(e){setError((e as Error).message||'Could not save.');return false;}finally{pending.current=false;setBusy(false);}
 }
 return <main className="practice" data-market={desk}>
  <header className="brokerHead"><svg width="22" height="22" viewBox="0 0 22 22" aria-hidden="true"><path fill="none" stroke="currentColor" strokeWidth="3" d="M3 11v9M10 3v15M17 1v10"/></svg>Charakk <span>PAPER ONLY</span></header>
  {signed&&local&&<form className="exitDesk" method="post" action="/logout"><button>Sign out</button></form>}
  {!signed?<section className="panel signin"><h2>Open a practice account</h2><p>Start with $500 in virtual cash. Sign in to keep your trades and balances across devices.</p><a href={signIn} target="_top" className="primary">{local?'Open account or sign in':'Sign in with ChatGPT'}</a></section>:<>
   <nav className="deskNav" aria-label="Sections">
    <button aria-pressed={desk} onClick={()=>{openMarket(marketTab);setMore(false)}}>Markets</button>
    <button aria-pressed={tab==='history'} onClick={()=>{setTab('history');setMore(false)}}>Portfolio</button>
    <button aria-pressed={tab==='mission'} onClick={()=>{setTab('mission');setMore(false)}}>Mission</button>
    <button aria-expanded={more} onClick={()=>setMore(!more)}>More {more?'−':'+'}</button>
    {more&&<div className="extras">{([['academy','Academy'],['profile','Profile'],['learn','Learn']] as const).map(([k,label])=><button key={k} onClick={()=>{setTab(k);setMore(false)}}>{label}</button>)}</div>}
   </nav>
   {desk&&<div className="sourceBar" role="group" aria-label="Chart source">
    <button disabled={busy} aria-pressed={tab==='desk'} onClick={()=>openMarket('desk')}>{mode==='replay'?'Simulator':'Daily closes'}</button>
    {local&&<button disabled={busy} aria-pressed={tab==='kalari'} onClick={()=>openMarket('kalari')}>Kalari</button>}
    {historicalChart&&<button aria-pressed={tab==='reference'} onClick={()=>openMarket('reference')}>Historical practice</button>}
    {history&&<button disabled={busy} aria-pressed={tab==='us'} onClick={()=>openMarket('us')}>US history</button>}
    <button disabled={busy} aria-pressed={tab==='import'} onClick={()=>openMarket('import')}>CSV replay</button>
    <button disabled={!iex||busy} aria-pressed={tab==='live'} onClick={()=>openMarket('live')}>{iex?'Live market':'Live market · Off'}</button>
   </div>}
   {historicalChart&&(tab==='kalari'||tab==='desk')&&
    <HistoricalEntry label={historicalLabel} resume={offer?()=>{openMarket('reference',true);setResume(offer);}:undefined} reopen={item=>{openMarket('reference');setRepeat(item);}} start={()=>openMarket('reference',true)}/>}
   {local&&tab==='history'&&<div className="sourceBar" role="group" aria-label="Portfolio account">
    <button aria-pressed={trading==='kalari'} disabled={busy} onClick={()=>selectTrading('kalari')}>Kalari / Arena</button>
    <button aria-pressed={trading==='desk'} disabled={busy} onClick={()=>selectTrading('desk')}>Simulator / Daily closes</button>
   </div>}
   {local&&(tab==='kalari'||kalariPortfolio)&&<Kalari portfolio={kalariPortfolio}/>}
   {tab==='import'&&<Imported/>}
   {history&&tab==='us'&&<HistoryChart/>}
   {historicalChart&&tab==='reference'&&<HistoricalReference resume={resume} initialRepeat={repeat} guided={guided} exercise={historicalExercise}/>}
   {iex&&tab==='live'&&<Live/>}
   {(tab==='desk'||tab==='history'&&!kalariPortfolio)&&<>
    {error&&<p className={error?'alert error':'alert'} role={error?'alert':'status'}>{error||notice}</p>}
   </>}
   {tab==='desk'&&(q&&a?<div className="terminal">
    <section className="instrument" aria-label="Instrument">
     <div className="line">
      <h2>{q.symbol} <small>{q.name}</small></h2>
      <span className="sourceTag">{mode==='replay'?'SIMULATED':'DAILY CLOSE'}</span>
     </div>
     <div className="last"><strong>{usd(q.cents)}</strong><Change value={q.cents/100} previous={priorClose?priorClose/100:undefined}/></div>
     {mode==='replay'?<Candles key={q.symbol+a.day} quote={q} day={a.day}/>:<><p>{q.date} · Completed close · USD</p><Spark values={q.history}/></>}
     <div className="line balance"><span>Paper cash <b>{usd(a.cash)}</b></span>
      {mode==='replay'&&<button disabled={busy||a.day>=252} onClick={()=>act('next')}>{a.day===252?'Replay complete':'Next session →'}</button>}
     </div>
     <Level p={a.positions[q.symbol]} q={q}/>

    </section>
    <Ticket notice={notice} key={mode+q.symbol+q.cents+'-'+a.day} account={a} q={q} mode={mode} act={act} busy={busy} error={error}/>

    <section className="watch" aria-label="Watchlist">
     <h2>Watchlist</h2>
     <div className="watchRow"><span>Symbol</span><span>Last</span><span>Change</span></div>
     {active?.quotes.map(x=>{
      const start=previous(x),change=start?100*(x.cents/start-1):null;
      return <button key={x.symbol} className="watchRow" aria-pressed={x.symbol===q.symbol} disabled={busy} onClick={()=>{
       setTicker(x.symbol);setNotice('');setError('');
       if(window.innerWidth<1000)window.scrollTo(0,0);
      }}><span>{x.symbol}<small>{x.name}</small></span><span>{usd(x.cents)}</span>
       <span className={!change?'muted':change<0?'loss':'gain'}>{change===null?'—':(change>0?'+':'')+change.toFixed(2)+'%'}</span>
      </button>;
     })}
    </section>
   </div>:<div className="emptyChart">{active?.quotes.length===0?<><p>Daily prices unavailable. Orders are disabled.</p><button onClick={()=>setMode('replay')}>Return to simulator</button></>:error?<button onClick={()=>reload(n=>n+1)}>Retry</button>:'Loading prices…'}</div>)}
   {tab==='mission'&&<MissionRoom onDesk={()=>openMarket(marketTab)}/>}
   {tab==='history'&&!kalariPortfolio&&<>
    <details className="accountSummary" key={tab} open={tab==='history'}>
     <summary>{mode==='replay'?'Simulator':'Daily closes'} · Cash {a?usd(a.cash):'…'} · Account</summary>
     <div className="mode" aria-label="Practice mode"><button disabled={busy} data-on={mode==='replay'} onClick={()=>setMode('replay')}>Market replay</button><button disabled={busy} data-on={mode==='daily'} onClick={()=>setMode('daily')}>Daily closes</button><button disabled={busy} onClick={()=>reload(n=>n+1)}>Refresh</button></div>
     <div className="status"><span>{active?.status??'Loading practice account…'}</span></div>
   <div className="metrics">
    <div><small>VIRTUAL CASH</small><strong>{a?usd(a.cash):'—'}</strong></div>
    <div><small>NET EQUITY</small><strong>{equity!==null?usd(equity):'—'}</strong></div>
    <div><small>CONTRIBUTIONS</small><strong>{a?usd(a.deposits):'—'}</strong></div>
    <div><small>NET RESULT</small><strong className={net!=null?(net<0?'down':'up'):''}>{net!==null?(net>0?'+':'')+usd(net):'—'}</strong></div>
   </div>
    </details>
     <div className="portfolioGrid"><div>
     <section className="holdings">
     <div className="line"><h2>Positions · {Object.keys(a?.positions??{}).length}</h2>{a&&<small>Realized {usd(a.realized)}</small>}</div>
     {a&&Object.keys(a.positions).length?<Positions account={a} quotes={active?.quotes??[]} {...{mode,act,busy,error}}/>:<p className="quiet">No holdings yet. Choose a symbol in Markets.</p>}
     {notice&&<p role="status" className="receipt">{notice}</p>}
     {largest!==null&&<div className="riskRead" aria-label="Largest position as a percent of gross account assets"><span>Largest holding</span><progress value={largest} max={100}/><strong>{largest.toFixed(0)}%</strong><small>Share of cash plus holdings. A few holdings can still share the same risk.</small></div>}
     </section>
     <details className="bank"><summary>Virtual bank · {a?usd(a.debt):'—'} debt</summary><p className="quiet">No real deposits, loans, or payments.</p><button className="full" disabled={busy||!a||a.lastDeposit===(mode==='daily'?active?.today:q?.date)} onClick={()=>act('deposit')}>Add virtual $50</button>{mode==='replay'&&<><div className="estimate">Practice debt <strong>{a?usd(a.debt):'—'}</strong></div><div className="loan"><button disabled={busy||!a||a.debt>0} onClick={()=>act('borrow')}>Borrow virtual $100</button><button disabled={busy||!a||!a.debt||!a.cash} onClick={()=>act('repay')}>Repay</button></div><small className="quiet loanNote">0.2% interest per advanced session.</small></>}</details>
   </div>
   <section className="panel"><h2>Practice activity</h2><p className="quiet">Contributions, simulated orders and bank activity are recorded separately.</p>{a?.log.length?<div className="tableWrap"><table><thead><tr><th>When</th><th>Event</th><th>Cash change</th><th>Cash balance</th></tr></thead><tbody>{a.log.map(x=><tr key={x.id}><td>{x.date}</td><td>{x.label}</td><td>{usd(x.amount)}</td><td>{usd(x.balance)}</td></tr>)}</tbody></table></div>:<p className="quiet">No activity yet. Your account starts with $500 in practice cash.</p>}</section></div></>}
   {tab==='academy'&&<Academy onDesk={()=>openMarket(marketTab)}/>}
   {tab==='profile'&&<Profiles/>}
   {tab==='learn'&&<section className="lessonGrid">{lessons.map(([n,title,body])=><article className="panel" key={n}><p className="eyebrow">{n}</p><h2>{title}</h2><p className="quiet">{body}</p></article>)}</section>}
  </>}
  <footer>CHARAKK / PRACTICE LAB <span>Education only. No brokerage connection. No real money.</span></footer>
 </main>
}
