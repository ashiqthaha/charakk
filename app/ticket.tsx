import {useRef,useState,useEffect} from 'react';
import {apply,type Account,type Quote,type Mode,type Action} from '../lib/lab';

const usd=(cents:number)=>(cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
const signed=(v:number)=>(v>0?'+':'')+usd(v);
export function Delta({now,base}:{now?:number;base?:number}){
 if(now===undefined||!base)return <>—</>;
 const d=now-base,pct=100*d/base;
 return <span className={d<0?'loss':d>0?'gain':'muted'}>{signed(d)} ({d>0?'+':''}{pct.toFixed(2)}%)</span>;
}
export function Quantity({qty,setQty,busy,id}:{id:string;qty:string;setQty:(v:string)=>void;busy:boolean}){
 const drag=useRef<{x:number;units:number}|null>(null);
 const units=Math.round((Number(qty)||0)*1000);
 const update=(n:number)=>setQty(String(Math.max(1,Math.min(10000000,n))/1000));
 return <div className="quantity">
  <label htmlFor={id}>Shares</label>
  <div className="stepper">
   <button type="button" disabled={busy} aria-label="Decrease shares" onClick={()=>update(units-100)}>−</button>
   <input id={id} autoComplete="off" inputMode="decimal" disabled={busy} value={qty} onChange={e=>setQty(e.target.value)}
    onKeyDown={e=>{if(['ArrowUp','ArrowDown'].includes(e.key)){e.preventDefault();update(units+(e.key==='ArrowUp'?100:-100))}}}/>
   <button type="button" disabled={busy} aria-label="Increase shares" onClick={()=>update(units+100)}>+</button>
  </div>
  <button type="button" className="dial" disabled={busy} aria-label="Drag to adjust shares or use arrow keys"
   onPointerDown={e=>{drag.current={x:e.clientX,units};e.currentTarget.setPointerCapture(e.pointerId)}}
   onPointerMove={e=>{const d=drag.current;if(d&&e.currentTarget.hasPointerCapture(e.pointerId))update(d.units+Math.round((e.clientX-d.x)/12)*100)}}
   onLostPointerCapture={()=>drag.current=null}
   onKeyDown={e=>{if(['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();update(units+(e.key==='ArrowRight'?100:-100))}}}
   onClick={e=>{if(!e.detail)document.getElementById(id)?.focus()}}>‹ Drag by 0.1 ›</button>
 </div>;
}
// Most thousandths of a share the cash covers at this price. Buys round up to the next cent.
function affordable(cash:number,cents:number){let u=Math.min(10000000,Math.floor(cash*1000/cents));while(u>0&&Math.ceil(cents*u/1000)>cash)u--;return u;}
type Side='buy'|'sell';
export default function Ticket({account,q,mode,busy,act,error,compact=false,notice}:{compact?:boolean;notice?:string;account:Account;q:Quote;mode:Mode;busy:boolean;act:(kind:string,extra:Partial<Action>)=>Promise<boolean>;error:string}){
 const [side,setSide]=useState<Side>('buy'),[qty,setQty]=useState('0.5'),[review,setReview]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const [desktop,setWide]=useState(()=>matchMedia('(min-width: 1000px)').matches);
 useEffect(()=>{
  const media=matchMedia('(min-width: 1000px)');
  const change=()=>{setWide(media.matches);setReview(false)};
  media.addEventListener('change',change);return ()=>media.removeEventListener('change',change);
 },[]);
 const wide=desktop&&!compact;
 const scroll=useRef<number|null>(null);
 function reset(){
  setReview(false);setQty('0.5');setSide('buy');
  dialog.current?.close();
  const y=scroll.current;
  scroll.current=null;
  if(y!==null)requestAnimationFrame(()=>window.scrollTo({top:y,behavior:'instant'}));
 }
 const order={kind:side,symbol:q.symbol,quantity:qty,quoteCents:q.cents};
 let problem='',total=0,projected:Account['positions'][string]|undefined;
 try{
  const after=apply(account,mode,{...order,id:'preview'},[q],'');
  projected=after.positions[q.symbol];
  total=Math.abs(after.cash-account.cash);
 }catch(e){problem=(e as Error).message;}
 const held=(account.positions[q.symbol]?.units??0)/1000,most=affordable(account.cash,q.cents)/1000;
 if(problem.startsWith('Not enough'))problem=most?'Not enough virtual cash. You can buy up to '+most+' '+q.symbol+'.':'Not enough virtual cash for any '+q.symbol+'.';
 else if(problem.startsWith('You don’t own'))problem=held?'You own '+held+' '+q.symbol+'.':'You don’t own any '+q.symbol+' to sell.';
 function choose(s:Side){scroll.current=window.scrollY;setSide(s);setReview(false);if(!wide)dialog.current?.showModal();}
 const actions=<div className="sides">{(['buy','sell'] as const).map(s=><button type="button" key={s} className={s} disabled={busy}
  aria-pressed={wide?side===s:undefined} onClick={()=>choose(s)}>Paper {s}</button>)}</div>;
 const title=side==='buy'?'Buy':'Sell';
 const form=<form className="order" onSubmit={e=>e.preventDefault()}>
  <div className="line"><h2>{review?'Review order':'Paper order'}</h2>{(!wide||review)&&<button type="button" disabled={busy} onClick={reset}>{wide?'Cancel':'Close'}</button>}</div>
  {wide&&!review&&actions}
  <p className="orderTitle">{title} {q.symbol} <span>{mode==='replay'?'Simulated':'Daily close'}</span></p>
  {review?<div className="line">Shares <b>{qty}</b></div>:<Quantity id={compact?'qty-'+q.symbol:'qty'} {...{qty,setQty,busy}}/>}
  <div className="line">Price at close <b>{usd(q.cents)}</b></div>
  {side==='buy'&&held>0&&<div className="line">vs last buy <Delta now={q.cents} base={account.positions[q.symbol].buys?.[0]?.price}/></div>}
  <div className="line">Available cash <b>{usd(account.cash)}</b></div>
  <div className="line">Shares held <b>{held}</b></div>
  <div className="line total">Est. {side==='buy'?'cost':'proceeds'} <b>{problem?'—':usd(total)}</b></div>
  {side==='buy'&&projected&&<div className="projection">
   <div className="line">Shares after <b>{projected.units/1000}</b></div>
   <div className="line">New basis <b>{usd(projected.cost)}</b></div>
   <div className="line">Avg entry <b>{usd(projected.cost*1000/projected.units)}</b></div>
  </div>}
  {problem&&<p role="alert">{problem}</p>}
  {review&&<><p>Practice only. Fills at the displayed close without fees or slippage.</p>
   <button type="button" className="edit" disabled={busy} onClick={()=>setReview(false)}>Edit quantity</button></>}
  {!wide&&error&&<p role="alert">{error}</p>}
  {review?<button key="place" type="button" className={'full '+side} disabled={busy||!!problem} onClick={async()=>{
   const ok=await act(side,order);
   if(ok)reset();else setReview(false);
  }}>Confirm paper {side}</button>:<button key="review" type="button" className={'full '+side} disabled={busy||!!problem} onClick={()=>{scroll.current??=window.scrollY;setReview(true)}}>Review {side}</button>}
 </form>;
 const receipt=notice?<div className="receipt alert" role="status">{notice}</div>:null;
 return wide?<aside className="ticket">{form}{receipt}</aside>:<div className="mobileOrder">{actions}{receipt}<dialog ref={dialog} aria-label="Paper order" onCancel={e=>{e.preventDefault();if(!busy)reset()}}>{form}</dialog></div>;
}
