import {Arena,Transfer,ArenaPositions,Holding,ExitReview,utc,type Review,type Book} from './arena';
import {useEffect,useRef,useState} from 'react';
import {CandlePlot,Change} from './candles';

type Bar={date:string;open:number;high:number;low:number;close:number;volume:number};
type Round={
 round:number;run:string;tape:string;debrief?:string;cash:number;equity:number|null;missing:string[];withdrawn:number;
 positions:Record<string,{units:number}>;finishedAt:string|null;
 result:{eligible:boolean;returnBasisPoints:number;netCents:number}|null;
};
type Run={
 arena?:Book;
 tape?:string;final?:Round;
 run:string;rev:number;step:number;length:number;cash:number;
 quotes:{symbol:string;name:string;cents:number|null;bars:Bar[]}[];
 positions:Record<string,{units:number}>;
 result:{eligible:boolean;returnBasisPoints:number;netCents:number}|null;
 receipt:{amount:number;run:string}|null;
 last:{symbol:string;kind:string;shares:number;price:number;step:number;review?:Review}|null;
};
const usd=(n:number)=>'$'+(n/100).toFixed(2);
const clock=(step:number)=>{
 const minutes=570+step*10;
 return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
};

function Score({item}:{item:Round}){
 const bp=item.result?.returnBasisPoints;
 return <div className="roundScore">
  <div className="line"><b>Round {item.round} · Synthetic {item.tape}</b>
   <strong>{bp===undefined?'Incomplete':(bp>=0?'+':'')+(bp/100).toFixed(2)+'%'}</strong></div>
  {item.equity===null?<p>Incomplete valuation · No closing quote for {item.missing.join(', ')}.</p>:
   <p>Equity {usd(item.equity)} · {item.result?.eligible?'Qualified':'Below 10%'}</p>}
  <span>Cash {usd(item.cash)}{Object.entries(item.positions).map(([ticker,p])=>' · '+p.units/1000+' '+ticker)}
   {item.withdrawn>0?' · Previously transferred '+usd(item.withdrawn):''}</span>
  {item.debrief&&<p>{item.debrief}</p>}
  <small>{item.finishedAt?new Date(item.finishedAt).toLocaleString():'Saved before round history'}</small>
 </div>;
}

function Rounds(){
 const [rows,show]=useState<Round[]>([]),[before,more]=useState<number|null>(null);
 const [loading,wait]=useState(false),[failed,fail]=useState(false);
 async function load(cursor:number|null){
  wait(true);fail(false);
  try{
   const r=await fetch('/api/kalari/rounds'+(cursor?'?before='+cursor:''),{cache:'no-store'});
   if(r.status===401){location.assign('/login');return;}
   if(!r.ok)throw Error();
   const data=await r.json();
   show(old=>cursor?[...old,...data.rounds]:data.rounds);more(data.before);
  }catch{fail(true);}finally{wait(false);}
 }
 return <details className="rounds" onToggle={e=>{if(e.currentTarget.open&&!loading)load(null)}}>
  <summary>Finished rounds</summary>
  {rows.map(item=><Score key={item.run} item={item}/>)}
  {failed?<p role="alert">History unavailable. Close and reopen to retry.</p>:loading?<p>Loading…</p>:
   before?<button onClick={()=>load(before)}>Older rounds</button>:!rows.length?<p>No finished rounds yet.</p>:null}
 </details>;
}

function ResetWarning({retry,cancel,transfer,proceed}:{
 retry:boolean;cancel:()=>void;transfer:()=>void;proceed:()=>void;
}){
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{
  const el=dialog.current!;
  el.showModal();
  return ()=>el.close();
 },[]);
 return <dialog className="resetWarning" ref={dialog} onCancel={cancel}
   aria-labelledby="resetTitle" aria-describedby="resetCost">
  <h3 id="resetTitle">{retry?'Retry the same session?':'Start a new session?'}</h3>
  <p id="resetCost">Your score stays in Finished rounds. {retry?'Retrying':'Starting a new session'} removes this round’s unclaimed transfer offer. You can’t claim it from history.</p>
  <button autoFocus onClick={cancel}>Cancel</button>
  <button onClick={transfer}>Review transfer</button>
  <button onClick={proceed}>{retry?'Retry without transferring':'Start new session without transferring'}</button>
 </dialog>;
}

const arenaKey='charakk.kalari-account.v1';
function rememberedArena(){try{return typeof window!=='undefined'&&localStorage.getItem(arenaKey)==='arena';}catch{return false;}}
export default function Kalari({portfolio=false}:{portfolio?:boolean}){
 const [v,set]=useState<Run|null>(null),[error,fail]=useState(''),[busy,wait]=useState(false);
 const [symbol,select]=useState('KITE'),[wantArena,setArena]=useState(rememberedArena);
 function switchMode(arena:boolean){setArena(arena);try{localStorage.setItem(arenaKey,arena?'arena':'kalari');}catch{}}
 const arena=wantArena&&!!v?.arena?.receipt;
 const [playing,play]=useState(false),[speed,rate]=useState(1);
 const [qty,edit]=useState('1');
 const [confirm,review]=useState(''),pending=useRef(false);
 const [offline,disconnect]=useState(false);
 const polling=useRef<AbortController|null>(null);
 async function request(kind='',extra={}){
  if(pending.current)return;
  polling.current?.abort();
  pending.current=true;wait(true);fail('');review('');
  try{
   const r=await fetch('/api/kalari',kind?{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({kind,run:v?.run,rev:v?.rev,...extra})}:{cache:'no-store'});
   if(r.status===401){location.assign('/login');return;}
   if(kind==='arena'&&r.status===409&&v?.arena?.market){
    const current=await fetch('/api/kalari',{cache:'no-store'});
    if(!current.ok)throw Error('Reload Kalari to check your order.');
    set(await current.json());return;
   }
   const data=await r.json();
   if(!r.ok)throw Error(data.error);
   disconnect(false);set(data);
   if(data.step===data.length)play(false);
   if(kind!=='next'){edit('1');}
  }catch(e){play(false);set(null);fail((e as Error).message||'Replay unavailable.');}
  finally{pending.current=false;wait(false);}
 }
 useEffect(()=>{
  request();
  const stop=()=>{if(document.hidden)play(false);};
  document.addEventListener('visibilitychange',stop);
  return ()=>document.removeEventListener('visibilitychange',stop);
 },[]);
 useEffect(()=>{if(portfolio){play(false);review('');}},[portfolio]);
 useEffect(()=>{
  if(portfolio||!playing||busy||!v||arena)return;
  const timer=setTimeout(()=>request('next'),2000/speed);
  return ()=>clearTimeout(timer);
 },[portfolio,playing,busy,v,speed,arena]);
 const clockActive=arena&&!!v?.arena?.market;
 useEffect(()=>{
  if(!clockActive)return;
  async function refresh(){
   if(document.hidden||pending.current||polling.current)return;
   const controller=new AbortController();
   polling.current=controller;
   const timeout=setTimeout(()=>{disconnect(true);controller.abort();},6000);
   try{
    const r=await fetch('/api/kalari',{cache:'no-store',signal:controller.signal});
    if(r.status===401){location.assign('/login');return;}
    if(!r.ok)throw Error();
    const data=await r.json();
    if(!controller.signal.aborted){set(data);disconnect(false);}
   }catch{if(!controller.signal.aborted)disconnect(true);}
   finally{clearTimeout(timeout);polling.current=null;}
  }
  refresh();
  const timer=setInterval(refresh,2000);
  window.addEventListener('online',refresh);
  document.addEventListener('visibilitychange',refresh);
  return ()=>{
   polling.current?.abort();clearInterval(timer);window.removeEventListener('online',refresh);
   document.removeEventListener('visibilitychange',refresh);
  };
 },[clockActive]);
 if(!v)return error?<div role="alert">{error} <button onClick={()=>request()}>Reload Kalari</button></div>:<p>Loading replay…</p>;
 const q=v.quotes.find(item=>item.symbol===symbol)!;
 const bars=q.bars.map(b=>({...b,open:b.open/100,high:b.high/100,low:b.low/100,close:b.close/100}));
 const held=(v.positions[symbol]?.units??0)/1000,shares=Number(qty),total=shares*(q.cents??0);
 const valid=!!q.cents&&/^[1-9]\d{0,3}$/.test(qty);
 const finished=!!v.final;
 const locked=busy||playing||!!confirm;
 const bp=v.result?.returnBasisPoints;
 const credited=v.receipt?.run===v.run?v.receipt.amount:0;
 const book=v.arena;
 const funded=!!book?.receipt;
 const ready=!!book?.offer&&!v.receipt&&!funded;
 const disabled=!book||!!v.receipt&&!funded;
 const warn=ready&&(confirm==='restart'||confirm==='new');
 function showOffer(){
  review('');
  requestAnimationFrame(()=>{
   const panel=document.getElementById('transferOffer');
   panel?.focus({preventScroll:true});
   panel?.scrollIntoView({block:'center'});
  });
 }
 const send=(kind:string,values={})=>request('arena',{action:{run:v.run,rev:book?.rev,kind,...values}});
 const trade=confirm==='buy'||confirm==='sell';
 function reset(){play(false);review('');edit('1');}
 return <section className="kalari" aria-label="Practice arena">
  <div className="kHead">
   <div className="kModes">
    <button aria-pressed={!arena} onClick={()=>{reset();switchMode(false)}}>Kalari Thara</button>
    <button disabled={busy||(!funded&&(!ready||portfolio))} aria-pressed={arena}
     onClick={()=>{if(ready){if(!portfolio)showOffer();return;}reset();switchMode(true)}}>
     {funded?'Ankathattu · Funded':ready?'Ankathattu · Transfer ready':disabled?'Ankathattu · Off':'Ankathattu · Locked'}
    </button>
   </div>
   {!portfolio&&<select aria-label="Practice company" value={symbol} onChange={e=>{reset();select(e.target.value)}}>
    {v.quotes.map(x=><option key={x.symbol} value={x.symbol}>{x.symbol} · {x.name}{!arena&&v.positions[x.symbol]?' · '+v.positions[x.symbol].units/1000+' held':''}</option>)}
   </select>}
  </div>
  {clockActive&&offline&&<p role="alert">Connection lost. Prices may be stale. Pending orders continue on the server.</p>}
 {portfolio?<section className="instrument" aria-label="Mode-specific portfolio">
  <div className="line"><h2>{arena?'Ankathattu':'Kalari Thara'} portfolio</h2><span className="sourceTag">PAPER ONLY</span></div>
  <p>Settled cash <strong>{usd(arena&&book?book.cash:v.cash)}</strong></p>
  <h3>Positions</h3>
  {arena&&book?<ArenaPositions book={book} offline={offline}/>:
   Object.keys(v.positions).length?Object.entries(v.positions).map(([symbol,{units}])=>
    <Holding key={symbol} symbol={symbol} shares={units/1000} cost={v.last?.review?.costs[symbol]}
     mark={v.quotes.find(x=>x.symbol===symbol)?.cents} stamp={'Replay '+clock(v.step)+' ET'}/>):<p>No open positions.</p>}
  {arena&&book?<><h3>Arena activity</h3>{book.order&&<p>Pending {book.order.side} · {book.order.shares} {book.order.symbol}</p>}
   {book.last?<><p>Last fill · {book.last.side} {book.last.shares} {book.last.symbol} at {usd(book.last.price)} · {book.market?utc(book.last.filledMs):'Simulated +'+book.last.filledMs/1000+'s'}</p>
    {book.last.side==='sell'&&<ExitReview review={book.last.review}/>}</>:<p>No fills yet.</p>}</>:<>
   <h3>Kalari progress</h3><p>{finished?'Round complete':v.step+' of '+v.length+' intervals'} · {bp===undefined?'Return unavailable':(bp/100).toFixed(2)+'% net return'}</p>
   <progress max="1000" value={Math.max(0,bp??0)} aria-label="Progress toward ten percent"/>
   {v.last&&<p>Last order · {v.last.kind} {v.last.shares} {v.last.symbol} at {usd(v.last.price)} · Replay {clock(v.last.step)} ET</p>}
   {v.last?.kind==='sell'&&<ExitReview review={v.last.review}/>}
   <Rounds key={v.run+finished}/></>}
  <h3>Arena unlock</h3>
  <p>{funded?'Ankathattu funded. Its paper balance is separate.':ready?'Transfer ready. Review the offer in Markets to fund Ankathattu.':disabled?'Ankathattu is off. Transfers and orders are unavailable.':'Locked. Finish a Kalari round with at least 10% net return to qualify.'}</p>
 </section>:arena&&book?<Arena offline={offline} key={symbol} book={book} busy={busy||offline} send={send} symbol={symbol} back={()=>switchMode(false)}/>:<div className={book&&finished?'kGrid fundedRound':'kGrid'}>
  <div className="instrument">
   <div className="line"><h2>{q.symbol} <small>{q.name}</small></h2><span className="sourceTag">SYNTHETIC</span></div>
    <div className="last"><strong>{q.cents?usd(q.cents):'No quote'}</strong>
     {q.cents&&bars.at(-2)?.date==='Sample '+clock(v.step-1)&&<Change value={q.cents/100} previous={bars.at(-2)?.close}/>}</div>
    <div className="line"><b>Synthetic{v.tape?' '+v.tape:''} · {v.length===21?'Early close':'Full session'}</b><span>{clock(v.length)} ET close</span></div>
    <div className="line kControls">
     <button disabled={finished||!!confirm||busy&&!playing} onClick={()=>play(!playing)}>{playing?'Pause':'Play'}</button>
     <select aria-label="Replay speed" value={speed} onChange={e=>rate(Number(e.target.value))}>
      {[1,2,4].map(x=><option key={x} value={x}>{x}×</option>)}
     </select>
     <button disabled={finished||locked} onClick={()=>request('next')}>+10 min</button>
     <b>{clock(v.step)} ET</b>
    </div>
    <progress aria-label="Replay progress" value={v.step} max={v.length}/>
    {!q.cents&&!finished&&<p role="status">Incomplete interval. Orders paused until a complete candle.</p>}
    <CandlePlot key={symbol+v.run} bars={bars} label="Synthetic · 10 min ET"/>
    <p role="status">{finished?'Replay complete':v.step+' of '+v.length+' intervals'}</p>
    <div className="kModes">
     <button disabled={locked} onClick={()=>review('restart')}>Retry Same Session</button>
     <button disabled={locked} onClick={()=>review('new')}>New Session</button>
    </div>
  </div>
  <aside>
   {v.final&&<><h3>Final result · Orders closed</h3><Score item={v.final}/></>}
   {book&&(ready||funded)&&<Transfer key={'transfer-'+v.run+warn} book={book} busy={busy} send={send} open={()=>{reset();switchMode(true)}}/>}
   {!finished&&<>
    <div className="line"><b>Settled cash</b><b>{usd(v.cash)}</b></div>
    <p>{held} shares of {symbol} held · Instant paper settlement</p>
    <label>Whole shares<input inputMode="numeric" value={qty} disabled={locked} onChange={e=>edit(e.target.value)}/></label>
    <div className="kModes">
     <button disabled={locked||!valid||total>v.cash} onClick={()=>review('buy')}>Paper buy</button>
     <button disabled={locked||!valid||shares>held} onClick={()=>review('sell')}>Paper sell</button>
    </div>
    {playing&&<p>Pause to trade.</p>}
    {v.last&&<p role="status">Last {v.last.kind} · {v.last.shares} {v.last.symbol} at {usd(v.last.price)} · {clock(v.last.step)} ET</p>}
   </>}
   {warn?<ResetWarning retry={confirm==='restart'} cancel={()=>review('')} transfer={showOffer} proceed={()=>request(confirm)}/>:
    confirm&&<div className="kReview">
    <p>{trade?confirm+' '+shares+' '+symbol+' at '+usd(q.cents!)+' · '+usd(total):
      (finished?'Your result stays saved. ':'Discard this unfinished round? ')+
      (confirm==='restart'?'Replay the same synthetic prices':'Switch to a different synthetic session')+' with $500 and no holdings.'}</p>
    <button onClick={()=>request(confirm,trade?{symbol,shares}:{})}>Confirm {confirm==='restart'?'retry':confirm==='new'?'new session':confirm}</button>
    <button autoFocus onClick={()=>review('')}>Cancel</button>
   </div>}
   {!finished&&<><h3>Kalari return</h3>
   <div className="line"><b>{bp===undefined?'Unpriced':(bp>=0?'+':'')+(bp/100).toFixed(2)+'%'}</b>
    <span>{v.result?'Equity '+usd(v.result.netCents-credited):'Quote missing'}</span></div>
   <progress max="1000" value={Math.max(0,bp??0)} aria-label="Progress toward ten percent"/>
   <p>Separate $500 sample account. Earn 10% net to qualify.</p></>}
   {disabled?<p>{v.receipt?'Previous transfer of '+usd(v.receipt.amount)+' preserved. ':''}Ankathattu is off. Transfers and orders are unavailable.</p>:
    !ready&&!funded&&finished&&<p>{!v.result?'Missing closing prices prevent a transfer.':v.result.eligible?
     'No transfer is available for this result.':'This round finished below 10%. Reach 10% net in a completed round to fund Ankathattu.'}</p>}
   <Rounds key={v.run+finished}/>
  </aside>
 </div>}
 </section>;
}
