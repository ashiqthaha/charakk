import {useRef,useState,useEffect} from 'react';
import {apply,type Account,type Quote,type Mode,type Action} from '../lib/lab';

const usd=(cents:number)=>(cents/100).toLocaleString('en-US',{style:'currency',currency:'USD'});
type Side='buy'|'sell';
export default function Ticket({account,q,mode,busy,act,error}:{account:Account;q:Quote;mode:Mode;busy:boolean;act:(kind:string,extra:Partial<Action>)=>Promise<boolean>;error:string}){
 const [side,setSide]=useState<Side>('buy'),[qty,setQty]=useState('0.5'),[review,setReview]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null);
 const [wide,setWide]=useState(()=>matchMedia('(min-width: 1000px)').matches);
 useEffect(()=>{
  const media=matchMedia('(min-width: 1000px)');
  const change=()=>{setWide(media.matches);setReview(false)};
  media.addEventListener('change',change);return ()=>media.removeEventListener('change',change);
 },[]);
 const order={kind:side,symbol:q.symbol,quantity:qty,quoteCents:q.cents};
 let problem='',total=0;
 try{
  const after=apply(account,mode,{...order,id:'preview'},[q],'');
  total=Math.abs(after.cash-account.cash);
 }catch(e){problem=(e as Error).message;}
 const held=(account.positions[q.symbol]?.units??0)/1000;
 function choose(s:Side){setSide(s);setReview(false);if(!wide)dialog.current?.showModal();}
 const actions=<div className="sides">{(['buy','sell'] as const).map(s=><button type="button" key={s} className={s} disabled={busy}
  aria-pressed={wide?side===s:undefined} onClick={()=>choose(s)}>Paper {s}</button>)}</div>;
 const title=side==='buy'?'Buy':'Sell';
 const form=<form className="order" onSubmit={e=>e.preventDefault()}>
  <div className="line"><h2>{review?'Review order':'Paper order'}</h2>{!wide&&<button type="button" disabled={busy} onClick={()=>dialog.current?.close()}>Close</button>}</div>
  {wide&&!review&&actions}
  <p className="orderTitle">{title} {q.symbol} <span>{mode==='replay'?'Simulated':'Daily close'}</span></p>
  {review?<div className="line">Shares <b>{qty}</b></div>:<label htmlFor="qty">Shares<input id="qty" autoComplete="off" inputMode="decimal" disabled={busy} value={qty} onChange={e=>setQty(e.target.value)}/></label>}
  <div className="line">Price at close <b>{usd(q.cents)}</b></div>
  <div className="line">Available cash <b>{usd(account.cash)}</b></div>
  <div className="line">Shares held <b>{held}</b></div>
  <div className="line total">Est. {side==='buy'?'cost':'proceeds'} <b>{problem?'—':usd(total)}</b></div>
  {problem&&<p role="alert">{problem}</p>}
  {review&&<><p>Practice only. Fills at the displayed close without fees or slippage.</p>
   <button type="button" className="edit" disabled={busy} onClick={()=>setReview(false)}>Edit quantity</button></>}
  {!wide&&error&&<p role="alert">{error}</p>}
  {review?<button key="place" type="button" className={'full '+side} disabled={busy||!!problem} onClick={async()=>{
   const ok=await act(side,order);
   setReview(false);if(ok)dialog.current?.close();
  }}>Confirm paper {side}</button>:<button key="review" type="button" className={'full '+side} disabled={busy||!!problem} onClick={()=>setReview(true)}>Review {side}</button>}
 </form>;
 return wide?<aside className="ticket">{form}</aside>:<div className="mobileOrder">{actions}<dialog ref={dialog} aria-label="Paper order" onCancel={e=>{if(busy)e.preventDefault()}}>{form}</dialog></div>;
}
