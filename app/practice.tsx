'use client';
import {useEffect,useRef,useState, type FormEvent} from 'react';
import type {Account,Quote,Mode,Action} from '../lib/lab';
import Academy from './academy';
import Profiles from './profiles';
import MissionRoom from './mission';
type View={account:Account;mode:Mode;quotes:Quote[];status:string;today:string;daily:boolean};
type Spot='top'|'market'|'order'|'bank';
const usd=(value:number)=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value/100);
function Spark({values}:{values:number[]}){
 if(values.length<2)return <div className="emptyChart">Not enough price history for a chart yet.</div>;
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
// Most thousandths of a share the cash covers at this price; buys round up to the next cent.
function affordable(cash:number,cents:number){let u=Math.min(10000000,Math.floor(cash*1000/cents));while(u>0&&Math.ceil(cents*u/1000)>cash)u--;return u;}
const sections=[['mission','Today’s Mission'],['desk','Trade desk'],['academy','Academy'],['history','Activity'],['profile','Profile'],['learn','Learn']] as const;
type Tab=typeof sections[number][0];
// The open section lives in the URL hash, so reload, Back and shared links keep it.
const tabFromUrl=():Tab=>sections.find(([k])=>'#'+k===location.hash)?.[0]??'mission';
const openDesk=()=>{location.hash='desk';};
export default function Lab({signed,signIn,local=false}:{signed:boolean;signIn:string;local?:boolean}){
 const [mode,setMode]=useState<Mode>('replay'),[tab,setTab]=useState<Tab>(tabFromUrl),[view,setView]=useState<View|null>(null);
 const [ticker,setTicker]=useState(''),[shares,setShares]=useState('0.5'),[side,setSide]=useState<'buy'|'sell'>('buy'),[note,setNote]=useState<{spot:Spot;text:string;bad:boolean}|null>(null),[busy,setBusy]=useState(false),[revision,reload]=useState(0);
 const pending=useRef(false),nav=useRef<HTMLElement>(null),shown=useRef(tab);
 useEffect(()=>{const sync=()=>setTab(tabFromUrl());window.addEventListener('hashchange',sync);return()=>window.removeEventListener('hashchange',sync);},[]);
 useEffect(()=>{
  if(shown.current!==tab){shown.current=tab;window.scrollTo(0,0);}
  const bar=nav.current,on=bar?.querySelector('[aria-current=page]');
  if(bar&&on){const b=bar.getBoundingClientRect(),o=on.getBoundingClientRect();if(o.left<b.left||o.right>b.right)bar.scrollLeft+=o.left-b.left-16;}
 },[tab]);
 useEffect(()=>{
  if(!signed)return;
  const abort=new AbortController();setNote(null);
  fetch('/api/lab?mode='+mode,{signal:abort.signal,cache:'no-store'}).then(async r=>{
   const d=await r.json();if(!r.ok)throw new Error(d.error);setView(d);setTicker(t=>d.quotes.some((q:Quote)=>q.symbol===t)?t:(d.quotes[0]?.symbol??''));
  }).catch(e=>{if(!abort.signal.aborted){setView(null);setNote({spot:'top',text:e.message||'Could not load the account.',bad:true});}});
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
 // Feedback appears beside the control that caused it, so it stays in view on a phone.
 async function act(spot:Spot,kind:string,extra:Partial<Action>={}){
  if(pending.current||!active)return;
  pending.current=true;setBusy(true);setNote(null);
  try{
   const r=await fetch('/api/lab?mode='+mode,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,id:crypto.randomUUID(),...extra})});
   const d=await r.json();if(!r.ok)throw Error(d.error);
   setView(d);setNote({spot,text:d.account.log[0]?.label??'Saved',bad:false});
  }catch(e){setNote({spot,text:(e as Error).message||'Could not save.',bad:true});}finally{pending.current=false;setBusy(false);}
 }
 const say=(spot:Spot)=>note?.spot===spot&&<p className={note.bad?'alert error':'alert'} role={note.bad?'alert':'status'}>{note.text}</p>;
 const units=/^\d{1,5}(\.\d{1,3})?$/.test(shares)?Math.round(Number(shares)*1000):null;
 const fill=q&&units!==null?(side==='buy'?Math.ceil(q.cents*units/1000):Math.floor(q.cents*units/1000)):null;
 const owned=q&&a?a.positions[q.symbol]?.units??0:0,canBuy=q&&a?affordable(a.cash,q.cents):0;
 // The server's order limits, checked as the player types so the ticket says what to change.
 const problem=!q||!a?'':units===null?'Enter shares with up to three decimals, e.g. 0.5.':units<1||units>10000000?'Enter 0.001 to 10,000 shares.':fill!==null&&fill<1?'The trade must be worth at least one cent.'
  :side==='buy'&&fill!==null&&fill>a.cash?(canBuy?'Not enough virtual cash. You can buy up to '+canBuy/1000+' '+q.symbol+'.':'Not enough virtual cash for any '+q.symbol+'.')
  :side==='sell'&&units>owned?(owned?'You own '+owned/1000+' '+q.symbol+'.':'You don’t own any '+q.symbol+' to sell.'):'';
 function submit(e:FormEvent){e.preventDefault();if(q&&fill&&!problem)act('order',side,{symbol:q.symbol,quantity:shares,quoteCents:q.cents});}
 return <main>
  <header className="mast"><div className="brand"><span aria-hidden="true">C</span><div>Charakk<small>PAPER MONEY ONLY</small></div></div>{signed&&local&&<form method="post" action="/logout"><button>Sign out</button></form>}</header>
  {!signed?<><div className="intro"><div><p className="eyebrow">THE PRACTICE FLOOR</p><h1>Trade to learn.</h1><p>Build a portfolio, make mistakes, and see what your decisions cost.</p></div></div><section className="panel signin"><h2>Open a practice account</h2><p>Start with $500 in virtual cash. Sign in to keep your trades and balances across devices.</p><a href={signIn} target="_top" className="primary">{local?'Open account or sign in':'Sign in with ChatGPT'}</a></section></>:<>
   <nav ref={nav} className="appTabs" aria-label="Sections">{sections.map(([k,label])=><a key={k} href={'#'+k} aria-current={tab===k?'page':undefined}>{label}</a>)}</nav>
   {(tab==='desk'||tab==='history')&&<><div className="status">{(view?.daily||mode==='daily')&&<div className="mode" role="group" aria-label="Practice mode"><button disabled={busy} data-on={mode==='replay'} onClick={()=>setMode('replay')}>Market replay</button><button disabled={busy} data-on={mode==='daily'} onClick={()=>setMode('daily')}>Daily closes</button></div>}<p className="statusText"><span>{active?.status??'Loading practice account…'}</span>{a&&mode==='replay'&&<span>Session {a.day} / 252</span>}</p><button disabled={busy} onClick={()=>reload(n=>n+1)}>Refresh</button></div>
   {say('top')}
   <div className="metrics">
    <div><small>VIRTUAL CASH</small><strong>{a?usd(a.cash):'—'}</strong></div>
    <div><small>NET EQUITY</small><strong>{equity!==null?usd(equity):'—'}</strong></div>
    <div><small>CONTRIBUTIONS</small><strong>{a?usd(a.deposits):'—'}</strong></div>
    <div><small>NET RESULT</small><strong className={net!=null?(net<0?'down':'up'):''}>{net!==null?(net>0?'+':'')+usd(net):'—'}</strong></div>
   </div>
   </>}
   {tab==='mission'&&<MissionRoom onDesk={openDesk}/>}
   {tab==='desk'&&<div className="desk"><div className="deskMain">
    <section className="panel deskMarket"><div className="bar"><h2>{mode==='replay'?'Market replay':'Daily closes'}</h2>{mode==='replay'&&<button className="primary" disabled={busy||!a||a.day>=252} onClick={()=>act('market','next')}>Next session</button>}</div>
     {say('market')}
     {q?<><div className="symbols" aria-label="Watchlist">{active?.quotes.map(x=><button key={x.symbol} data-on={q.symbol===x.symbol} onClick={()=>setTicker(x.symbol)}>{x.symbol}</button>)}</div>
     <div className="quote"><div><h3>{q.symbol} <small>{q.name}</small></h3><p>{q.date} · {mode==='replay'?'fictional instrument':'closing price'}</p></div><div><strong>{usd(q.cents)}</strong>{delta!==null&&<small className={delta<0?'down':'up'}>{delta>0?'+':''}{delta.toFixed(2)}%</small>}</div></div>
     <Spark values={q.history}/>
     </>:<div className="emptyChart">{active?.quotes.length===0?<>No daily prices are available right now.<button onClick={()=>setMode('replay')}>Practice in Market replay</button></>:'Waiting for prices…'}</div>}
    </section>
    <section className="panel deskHoldings"><div className="bar"><h2>Positions</h2>{a&&<span>Realized {usd(a.realized)}</span>}</div>
     {a&&Object.keys(a.positions).length>0?<div className="tableWrap"><table><thead><tr><th>Symbol</th><th>Shares</th><th>Cost</th><th>Value</th></tr></thead><tbody>{Object.entries(a.positions).map(([s,p])=>{const k=active?.quotes.find(x=>x.symbol===s);return <tr key={s}><th scope="row">{s}</th><td>{p.units/1000}</td><td>{usd(p.cost)}</td><td>{k?usd(Math.floor(k.cents*p.units/1000)):'—'}</td></tr>})}</tbody></table></div>:<p className="quiet">No holdings yet. Pick a symbol and place a practice order.</p>}
     {largest!==null&&<div className="riskRead" aria-label="Largest position as a percent of gross account assets"><span>Largest holding</span><progress value={largest} max={100}/><strong>{largest.toFixed(0)}%</strong><small>Share of cash plus holdings. A few holdings can still share the same risk.</small></div>}
    </section>
   </div><div className="deskSide">
    <form className="panel deskOrder" onSubmit={submit}><h2>Practice order</h2><p className="quiet">{q?q.symbol+' · '+usd(q.cents)+' per share':'Choose an available symbol.'}</p><div className="mode trade"><button type="button" data-on={side==='buy'} onClick={()=>setSide('buy')}>Buy</button><button type="button" data-on={side==='sell'} onClick={()=>setSide('sell')}>Sell</button></div><label htmlFor="qty">Shares <small>Up to three decimals</small></label><input id="qty" inputMode="decimal" autoComplete="off" value={shares} onChange={e=>setShares(e.target.value)} aria-invalid={!!problem} aria-describedby={problem?'qty-problem':undefined}/><p className="estimate">Estimated {side==='buy'?'cost':'proceeds'} <strong>{fill!==null?usd(fill):'—'}</strong></p>{problem&&<p className="orderProblem" id="qty-problem">{problem}</p>}<button className="primary full" disabled={busy||!q||!fill||!!problem} type="submit">Simulate {side}</button>{say('order')}</form>
    <section className="panel deskBank"><h2>Virtual bank</h2><p className="quiet">No real deposits, loans, or payments.</p><button className="full" disabled={busy||!a||a.lastDeposit===(mode==='daily'?active?.today:q?.date)} onClick={()=>act('bank','deposit')}>Add virtual $50</button>{mode==='replay'&&<><div className="estimate">Practice debt <strong>{a?usd(a.debt):'—'}</strong></div><div className="loan"><button disabled={busy||!a||a.debt>0} onClick={()=>act('bank','borrow')}>Borrow virtual $100</button><button disabled={busy||!a||!a.debt||!a.cash} onClick={()=>act('bank','repay')}>Repay</button></div><small className="quiet loanNote">0.2% interest per advanced session.</small></>}{say('bank')}</section>
   </div></div>}
   {tab==='history'&&<section className="panel"><h2>Practice activity</h2><p className="quiet">Contributions, simulated orders and bank activity are recorded separately.</p>{a?.log.length?<div className="tableWrap"><table><thead><tr><th>When</th><th>Event</th><th>Cash change</th><th>Cash balance</th></tr></thead><tbody>{a.log.map(x=><tr key={x.id}><td>{x.date}</td><td>{x.label}</td><td>{usd(x.amount)}</td><td>{usd(x.balance)}</td></tr>)}</tbody></table></div>:<p className="quiet">No activity yet. Your account starts with $500 in practice cash.</p>}</section>}
   {tab==='academy'&&<Academy onDesk={openDesk}/>}
   {tab==='profile'&&<Profiles/>}
   {tab==='learn'&&<section className="lessonGrid">{lessons.map(([n,title,body])=><article className="panel" key={n}><p className="eyebrow">{n}</p><h2>{title}</h2><p className="quiet">{body}</p></article>)}</section>}
  </>}
  <footer>CHARAKK / PRACTICE LAB <span>Education only. No brokerage connection. No real money.</span></footer>
 </main>
}
