import {useEffect,useRef,useState} from 'react';
import {CandlePlot,Change} from './candles';

type Bar={date:string;open:number;high:number;low:number;close:number;volume:number};
type Run={
 run:string;rev:number;step:number;length:number;cash:number;
 quotes:{symbol:string;name:string;cents:number|null;bars:Bar[]}[];
 positions:Record<string,{units:number}>;
 result:{eligible:boolean;returnBasisPoints:number;netCents:number}|null;
 receipt:{amount:number;run:string}|null;
 last:{symbol:string;kind:string;shares:number;price:number;step:number}|null;
};
const usd=(n:number)=>'$'+(n/100).toFixed(2);
const clock=(step:number)=>{
 const minutes=570+step*10;
 return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
};

export default function Kalari(){
 const [v,set]=useState<Run|null>(null),[error,fail]=useState(''),[busy,wait]=useState(false);
 const [symbol,select]=useState('KITE'),[arena,switchMode]=useState(false);
 const [playing,play]=useState(false),[speed,rate]=useState(1);
 const [qty,edit]=useState('1'),[amount,change]=useState('');
 const [confirm,review]=useState(''),pending=useRef(false);
 async function request(kind='',extra={}){
  if(pending.current)return;
  pending.current=true;wait(true);fail('');review('');
  try{
   const r=await fetch('/api/kalari',kind?{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({kind,run:v?.run,rev:v?.rev,...extra})}:{cache:'no-store'});
   if(r.status===401){location.assign('/login');return;}
   const data=await r.json();
   if(!r.ok)throw Error(data.error);
   set(data);
   if(data.step===data.length)play(false);
   if(kind!=='next'){edit('1');change('');}
  }catch(e){play(false);set(null);fail((e as Error).message||'Replay unavailable.');}
  finally{pending.current=false;wait(false);}
 }
 useEffect(()=>{
  request();
  const stop=()=>{if(document.hidden)play(false);};
  document.addEventListener('visibilitychange',stop);
  return ()=>document.removeEventListener('visibilitychange',stop);
 },[]);
 useEffect(()=>{
  if(!playing||busy||!v||arena)return;
  const timer=setTimeout(()=>request('next'),2000/speed);
  return ()=>clearTimeout(timer);
 },[playing,busy,v,speed,arena]);
 if(!v)return error?<div role="alert">{error} <button onClick={()=>request()}>Reload Kalari</button></div>:<p>Loading replay…</p>;
 const q=v.quotes.find(item=>item.symbol===symbol)!;
 const bars=q.bars.map(b=>({...b,open:b.open/100,high:b.high/100,low:b.low/100,close:b.close/100}));
 const held=(v.positions[symbol]?.units??0)/1000,shares=Number(qty),total=shares*(q.cents??0);
 const valid=!!q.cents&&/^[1-9]\d{0,3}$/.test(qty);
 const cash=Math.round(Number(amount)*100),finished=v.step===v.length;
 const locked=busy||playing||!!confirm;
 const bp=v.result?.returnBasisPoints;
 const credited=v.receipt?.run===v.run?v.receipt.amount:0;
 const trade=confirm==='buy'||confirm==='sell';
 function reset(){play(false);review('');edit('1');change('');}
 return <section className="kalari" aria-label="Practice arena">
  <div className="kHead">
   <div className="kModes">
    <button aria-pressed={!arena} onClick={()=>{reset();switchMode(false)}}>Kalari Thara</button>
    <button aria-pressed={arena} onClick={()=>{reset();switchMode(true)}}>Ankathattu · Locked</button>
   </div>
   <select aria-label="Practice company" value={symbol} onChange={e=>{reset();select(e.target.value)}}>
    {v.quotes.map(x=><option key={x.symbol} value={x.symbol}>{x.symbol} · {x.name}{v.positions[x.symbol]?' · '+v.positions[x.symbol].units/1000+' held':''}</option>)}
   </select>
  </div>
 <div className="kGrid">
  <div className="instrument">
   <div className="line"><h2>{q.symbol} <small>{q.name}</small></h2><span className="sourceTag">{arena?'OFFLINE':'SYNTHETIC'}</span></div>
   {arena?<><h3>Market unavailable</h3><p>No authorized market feed is connected. Quotes and paper orders are locked. These companies are fictional.</p>
    <button onClick={()=>switchMode(false)}>Return to Kalari</button></>:<>
    <div className="last"><strong>{q.cents?usd(q.cents):'No quote'}</strong>
     {q.cents&&bars.at(-2)?.date==='Sample '+clock(v.step-1)&&<Change value={q.cents/100} previous={bars.at(-2)?.close}/>}</div>
    <div className="line kControls">
     <button disabled={finished||!!confirm||busy&&!playing} onClick={()=>play(!playing)}>{playing?'Pause':'Play'}</button>
     <select aria-label="Replay speed" value={speed} onChange={e=>rate(Number(e.target.value))}>
      {[1,2,4].map(x=><option key={x} value={x}>{x}×</option>)}
     </select>
     <button disabled={finished||locked} onClick={()=>request('next')}>+10 min</button>
     <b>{clock(v.step)} ET</b>
    </div>
    <progress aria-label="Replay progress" value={v.step} max={v.length}/>
    {!q.cents&&<p role="status">Incomplete interval. Orders paused until a complete candle.</p>}
    <CandlePlot key={symbol+v.run} bars={bars} label="Synthetic · 10 min ET"/>
    <div className="line"><span>{finished?'Replay complete':v.step+' of '+v.length+' intervals'}</span>
     <button disabled={locked} onClick={()=>review('restart')}>Restart replay</button></div>
   </>}
  </div>
  <aside>
   {!arena&&<>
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
   {confirm&&<div className="kReview">
    <p>{trade?confirm+' '+shares+' '+symbol+' at '+usd(q.cents!)+' · '+usd(total):
      confirm==='restart'?'Discard Kalari holdings and start again with $500? Any past transfer stays credited.':
      'Move '+usd(cash)+' permanently to the locked paper balance? Positions stay in Kalari. You can transfer only once.'}</p>
    <button onClick={()=>request(confirm,trade?{symbol,shares,cents:q.cents}:confirm==='transfer'?{amount:cash,id:crypto.randomUUID()}:{})}>Confirm {confirm}</button>
    <button autoFocus onClick={()=>review('')}>Cancel</button>
   </div>}
   <h3>Kalari return</h3>
   <div className="line"><b>{bp===undefined?'Unpriced':(bp>=0?'+':'')+(bp/100).toFixed(2)+'%'}</b>
    <span>{v.result?'Equity '+usd(v.result.netCents-credited):'Quote missing'}</span></div>
   <progress max="1000" value={Math.max(0,bp??0)} aria-label="Progress toward ten percent"/>
   <p>Separate $500 sample account. Earn 10% net to qualify. A transfer counts toward this run’s return as withdrawn cash.</p>
   <h3>Ankathattu · {usd(v.receipt?.amount??0)}</h3>
   {v.receipt?<p>Transfer complete. Market locked.</p>:v.result?.eligible&&!arena?<><label>One-time transfer (USD)
    <input inputMode="decimal" value={amount} disabled={locked} onChange={e=>change(e.target.value)}/></label>
    <button disabled={locked||!/^\d{1,6}(\.\d{1,2})?$/.test(amount)||cash<=0||cash>v.cash} onClick={()=>review('transfer')}>Review transfer</button></>:
    <p>Market locked. No live prices or real money.</p>}
  </aside>
 </div>
 </section>;
}
