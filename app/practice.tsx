'use client';
import {useEffect,useRef,useState, type FormEvent} from 'react';
import type {Account,Quote,Mode,Action} from '../lib/lab';
import Imported from './imported';
import Candles from './candles';
import Academy from './academy';
import Profiles from './profiles';
import MissionRoom from './mission';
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
export default function Lab({signed,signIn,local=false}:{signed:boolean;signIn:string;local?:boolean}){
 const [mode,setMode]=useState<Mode>('replay'),[tab,setTab]=useState<'mission'|'import'|'desk'|'history'|'academy'|'learn'|'profile'>('desk'),[view,setView]=useState<View|null>(null);
 const desk=tab==='desk'||tab==='import';
 const [more,setMore]=useState(false);
 const [ticker,setTicker]=useState(''),[shares,setShares]=useState('0.5'),[side,setSide]=useState<'buy'|'sell'>('buy'),[notice,setNotice]=useState(''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[revision,reload]=useState(0);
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
 const delta=q&&q.history.length>1?100*(q.cents/q.history[q.history.length-2]-1):null;
 async function act(kind:string,extra:Partial<Action>={}){
  if(pending.current||!active)return;
  pending.current=true;setBusy(true);setError('');setNotice('');
  try{
   const r=await fetch('/api/lab?mode='+mode,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,id:crypto.randomUUID(),...extra})});
   const d=await r.json();if(!r.ok)throw Error(d.error);
   setView(d);setNotice(d.account.log[0]?.label??'Saved');
  }catch(e){setError((e as Error).message||'Could not save.');}finally{pending.current=false;setBusy(false);}
 }
 const fill=q&&/^\d{1,5}(\.\d{1,3})?$/.test(shares)?(side==='buy'?Math.ceil(q.cents*Math.round(Number(shares)*1000)/1000):Math.floor(q.cents*Math.round(Number(shares)*1000)/1000)):null;
 function submit(e:FormEvent){e.preventDefault();if(q&&fill&&fill>0)act(side,{symbol:q.symbol,quantity:shares,quoteCents:q.cents});}
 return <main className="practice">
  <header className="mast"><div className="brand"><span aria-hidden="true">C</span>Charakk</div><span className="pill">Paper only</span></header>
  {!signed?<section className="panel signin"><h2>Open a practice account</h2><p>Start with $500 in virtual cash. Sign in to keep your trades and balances across devices.</p><a href={signIn} target="_top" className="primary">{local?'Open account or sign in':'Sign in with ChatGPT'}</a></section>:<>
   <nav className="tabs practiceNav" aria-label="Sections">
    <button aria-pressed={desk} data-on={desk} onClick={()=>{setMore(false);if(tab!=='import')setTab('desk')}}>Trade desk</button>
    <button aria-pressed={tab==='mission'} data-on={tab==='mission'} onClick={()=>{setMore(false);setTab('mission')}}>Today’s Mission</button>
    <button aria-expanded={more} data-on={more} onClick={()=>setMore(!more)}>More {more?'−':'+'}</button>
    {more&&<div className="tabs extras">{([['academy','Academy'],['history','Activity'],['profile','Profile'],['learn','Learn']] as const).map(([k,label])=><button key={k} data-on={tab===k} onClick={()=>{setTab(k);setMore(false)}}>{label}</button>)}</div>}
   </nav>
   {desk&&<div className="mode sources" role="group" aria-label="Chart source">
    <button disabled={busy} data-on={tab==='desk'} aria-pressed={tab==='desk'} onClick={()=>setTab('desk')}>{mode==='replay'?'Simulator':'Daily desk'}</button>
    <button disabled={busy} data-on={tab==='import'} aria-pressed={tab==='import'} onClick={()=>setTab('import')}>Historical CSV</button>
   </div>}
   {tab==='import'&&<Imported/>}
   {(tab==='desk'||tab==='history')&&<>
    <details className="accountSummary" key={tab} open={tab==='history'}>
     <summary>{mode==='replay'?'Replay':'Daily closes'} · Cash {a?usd(a.cash):'…'} · Account</summary>
     <div className="mode" aria-label="Practice mode"><button disabled={busy} data-on={mode==='replay'} onClick={()=>setMode('replay')}>Market replay</button><button disabled={busy} data-on={mode==='daily'} onClick={()=>setMode('daily')}>Daily closes</button></div>
     <div className="status"><span>{active?.status??'Loading practice account…'}</span><button disabled={busy} onClick={()=>reload(n=>n+1)}>Refresh</button></div>
   <div className="metrics">
    <div><small>VIRTUAL CASH</small><strong>{a?usd(a.cash):'—'}</strong></div>
    <div><small>NET EQUITY</small><strong>{equity!==null?usd(equity):'—'}</strong></div>
    <div><small>CONTRIBUTIONS</small><strong>{a?usd(a.deposits):'—'}</strong></div>
    <div><small>NET RESULT</small><strong className={net!=null?(net<0?'down':'up'):''}>{net!==null?(net>0?'+':'')+usd(net):'—'}</strong></div>
   </div>
    </details>
    {(error||notice)&&<p className={error?'alert error':'alert'} role={error?'alert':'status'}>{error||notice}</p>}
   </>}
   {tab==='mission'&&<MissionRoom onDesk={()=>setTab('desk')}/>}
   {tab==='desk'&&<div className="grid">
    <section className="panel market">
     {q?<><div className="symbols" role="group" aria-label="Watchlist">{active?.quotes.map(x=><button key={x.symbol} aria-pressed={q.symbol===x.symbol} data-on={q.symbol===x.symbol} onClick={()=>setTicker(x.symbol)}>{x.symbol}</button>)}</div>
     <div className="quote"><div><h3>{q.symbol} <small>{q.name}</small></h3><p>{mode==='replay'?'Fictional instrument':q.date+' · Daily close'}</p></div><div><strong>{usd(q.cents)}</strong>{delta!==null&&<small className={delta<0?'down':'up'}>{delta>0?'+':''}{delta.toFixed(2)}%</small>}</div></div>
     {mode==='replay'&&a?<Candles quote={q} day={a.day}/>:<Spark values={q.history}/>}
     <div className="deskActions">
      <button className="primary jumpOrder" onClick={()=>document.getElementById('qty')?.focus()}>Trade {q.symbol}</button>
      {mode==='replay'&&<button disabled={busy||!a||a.day>=252} onClick={()=>act('next')}>Next session</button>}
     </div>
     </>:<div className="emptyChart">{active?.quotes.length===0?'No daily quote is available yet. Switch to Market replay to practice.':'Waiting for prices…'}</div>}
     <details className="holdings"><summary>Positions &amp; risk ({Object.keys(a?.positions??{}).length})</summary>
     {largest!==null&&<div className="riskRead" aria-label="Largest position as a percent of gross account assets"><span>Largest holding</span><progress value={largest} max={100}/><strong>{largest.toFixed(0)}%</strong><small>Share of cash plus holdings. A few holdings can still share the same risk.</small></div>}
     <div className="bar positionsHeader"><h2>Positions</h2>{a&&<span>Realized {usd(a.realized)}</span>}</div>
     {a&&Object.keys(a.positions).length>0?<div className="tableWrap"><table><thead><tr><th>Symbol</th><th>Shares</th><th>Cost</th><th>Value</th></tr></thead><tbody>{Object.entries(a.positions).map(([s,p])=>{const k=active?.quotes.find(x=>x.symbol===s);return <tr key={s}><th scope="row">{s}</th><td>{p.units/1000}</td><td>{usd(p.cost)}</td><td>{k?usd(Math.floor(k.cents*p.units/1000)):'—'}</td></tr>})}</tbody></table></div>:<p className="quiet">No holdings yet. Pick a symbol and place a practice order.</p>}
     </details>
    </section>
    <aside className="rail">
     <form className="panel" onSubmit={submit}><h2>Practice order</h2><p className="quiet">{q?q.symbol+' · '+usd(q.cents)+' per share':'Choose an available symbol.'}</p><div className="mode trade"><button type="button" data-on={side==='buy'} onClick={()=>setSide('buy')}>Buy</button><button type="button" data-on={side==='sell'} onClick={()=>setSide('sell')}>Sell</button></div><label htmlFor="qty">Shares <small>Up to three decimals</small></label><input id="qty" inputMode="decimal" autoComplete="off" value={shares} onChange={e=>setShares(e.target.value)}/><p className="estimate">Estimated {side==='buy'?'cost':'proceeds'} <strong>{fill!==null?usd(fill):'—'}</strong></p><button className="primary full" disabled={busy||!q||!fill||fill<1} type="submit">Simulate {side}</button></form>
     <section className="panel"><h2>Virtual bank</h2><p className="quiet">No real deposits, loans, or payments.</p><button className="full" disabled={busy||!a||a.lastDeposit===(mode==='daily'?active?.today:q?.date)} onClick={()=>act('deposit')}>Add virtual $50</button>{mode==='replay'&&<><div className="estimate">Practice debt <strong>{a?usd(a.debt):'—'}</strong></div><div className="loan"><button disabled={busy||!a||a.debt>0} onClick={()=>act('borrow')}>Borrow virtual $100</button><button disabled={busy||!a||!a.debt||!a.cash} onClick={()=>act('repay')}>Repay</button></div><small className="quiet loanNote">0.2% interest per advanced session.</small></>}</section>
    </aside>
   </div>}
   {tab==='history'&&<section className="panel"><h2>Practice activity</h2><p className="quiet">Contributions, simulated orders and bank activity are recorded separately.</p>{a?.log.length?<div className="tableWrap"><table><thead><tr><th>When</th><th>Event</th><th>Cash change</th><th>Cash balance</th></tr></thead><tbody>{a.log.map(x=><tr key={x.id}><td>{x.date}</td><td>{x.label}</td><td>{usd(x.amount)}</td><td>{usd(x.balance)}</td></tr>)}</tbody></table></div>:<p className="quiet">No activity yet. Your account starts with $500 in practice cash.</p>}</section>}
   {tab==='academy'&&<Academy onDesk={()=>setTab('desk')}/>}
   {tab==='profile'&&<Profiles/>}
   {tab==='learn'&&<section className="lessonGrid">{lessons.map(([n,title,body])=><article className="panel" key={n}><p className="eyebrow">{n}</p><h2>{title}</h2><p className="quiet">{body}</p></article>)}</section>}
  </>}
  <footer>CHARAKK / PRACTICE LAB <span>Education only. No brokerage connection. No real money.</span></footer>
 </main>
}
