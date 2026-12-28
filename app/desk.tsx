import {useState} from 'react';
import {Spark} from './chart';
import {percent,plural,signedUsd,tone,usd,whyText,type Why} from './game';

// Pieces shared by the training day and the live arena.
export type Tile={symbol:string;name:string;about:string;cents:number;openCents:number;closes:number[];shares:number};
export function Companies({tiles,symbol,select}:{tiles:Tile[];symbol:string;select:(symbol:string)=>void}){
 return <div className="companies" role="group" aria-label="Companies">{tiles.map(t=>{
  const bp=Math.round((t.cents/t.openCents-1)*10000);
  return <button key={t.symbol} aria-label={t.name+', '+usd(t.cents)+', '+percent(bp)+(t.shares?', '+t.shares+' held':'')} aria-pressed={t.symbol===symbol} onClick={()=>select(t.symbol)}>
   <span><b>{t.symbol}</b>{t.shares>0&&<em>{t.shares}<span> held</span></em>}</span><small>{t.about}</small>
   <span className={tone(bp)}><Spark values={t.closes}/></span>
   <span><b>{usd(t.cents)}</b><i className={tone(bp)}>{percent(bp)}</i></span>
  </button>;
 })}</div>;
}

// day: every buy needs a reason. live: exits sell by themselves. old: the first sample sessions had neither.
type Desk='day'|'live'|'old';
export type Holding={shares:number;cost:number|null;exit?:number|null;broken?:boolean};
export type OrderKind='buy'|'sell'|'exit';
type Props={mode:Desk;symbol:string;price:number;cash:number;holding?:Holding;busy:boolean};
const limit=1000,cuts=[2,3,5],budgets=[300,500,1000];
export default function Order({act,...props}:Props&{act:(kind:OrderKind,values:object)=>void}){
 const [more,expand]=useState(false),{mode,symbol,price,cash,holding,busy}=props;
 if(!price)return <p className="wait">No price for {symbol} right now.</p>;
 if(!holding||more)return <Buy {...props} act={values=>{expand(false);act('buy',values);}} back={holding&&(()=>expand(false))}/>;
 const {shares,cost,exit}=holding,profit=cost===null?null:shares*price-cost,paid=cost===null?null:Math.ceil(cost/shares);
 const follow=Math.round(price*.97),raises=mode==='old'?[]:[...new Set([paid,follow])]
  .filter((level):level is number=>level!==null&&level>(exit??0)&&level<price).sort((a,b)=>a-b);
 return <section className="deal" aria-label={'Your '+symbol}>
  <div className="line"><h3>You own {shares} {symbol}</h3>{profit!==null&&<b className={tone(profit)}>{signedUsd(profit)}</b>}</div>
  <p>{cost!==null&&'Bought at about '+usd(Math.round(cost/shares))+'. '}{mode==='old'?'':!exit?'No exit set.':holding.broken?'You held on past your exit at '+usd(exit)+'.':
   mode==='live'?'Sells by itself at '+usd(exit)+' or lower.':'You promised to sell at '+usd(exit)+'.'}</p>
  <div className="pair"><button className="primary" disabled={busy} onClick={()=>act('sell',{symbol,shares})}>Sell {shares===1?'it':'all '+shares}</button>
   {shares>1&&<button disabled={busy} onClick={()=>act('sell',{symbol,shares:Math.floor(shares/2)})}>Sell {Math.floor(shares/2)}</button>}</div>
  {raises.map(level=><button key={level} className="wide" disabled={busy} onClick={()=>act('exit',{symbol,exit:level})}>
   {!exit?'Set an exit at ':level===paid?'Move exit to what you paid, ':'Move exit up to '}{usd(level)}</button>)}
  {cash>=price&&<button className="plain" disabled={busy} onClick={()=>expand(true)}>Buy more {symbol}</button>}
 </section>;
}

function Buy({mode,symbol,price,cash,holding,busy,act,back}:Props&{act:(values:object)=>void;back?:()=>void}){
 const [why,because]=useState<Why|null>(null),[cut,leave]=useState(3),[budget,risk]=useState(500),[typed,type]=useState<string|null>(null);
 const reasoned=mode==='day',planned=mode!=='old',level=(percent:number)=>Math.min(price-1,Math.round(price*(1-percent/100)));
 // Adding to a holding keeps the exit that was already promised.
 const exit=!planned?null:holding?holding.exit??null:cut?level(cut):null,each=price-(exit??0),most=Math.floor(cash/price);
 const sized=Math.max(1,Math.min(most,exit?Math.floor(budget/each):Math.floor(most/4)));
 const shares=typed===null?sized:/^[1-9]\d{0,3}$/.test(typed)?Number(typed):0;
 const already=holding?Math.max(0,(holding.cost??0)-holding.shares*(exit??0)):0,loss=shares*each+already;
 const problem=!most?'One share costs '+usd(price):!shares?'Enter whole shares':shares>most?'Your cash covers '+plural(most,'share'):reasoned&&!why?'Pick a reason first':'';
 return <form className="deal" aria-label={'Buy '+symbol} onSubmit={e=>{e.preventDefault();if(!problem&&!busy)act({symbol,shares,...(reasoned?{why}:{}),...(exit&&!holding?{exit}:{})});}}>
  <div className="line"><h3>Buy {holding?'more ':''}{symbol}</h3>{back?<button type="button" className="plain" onClick={back}>Back</button>:<span>{usd(cash)} cash</span>}</div>
  {reasoned&&<fieldset><legend>Why?</legend><div className="chips">{(Object.keys(whyText) as Why[]).map(k=>
   <button type="button" key={k} aria-pressed={why===k} onClick={()=>because(k)}>{whyText[k]}</button>)}</div></fieldset>}
  {planned&&!holding&&<fieldset><legend>Get out if it drops to</legend><div className="chips four">{cuts.map(k=>
   <button type="button" key={k} aria-pressed={cut===k} onClick={()=>leave(k)}>{usd(level(k))}<small>−{k}%</small></button>)}
   <button type="button" aria-pressed={!cut} onClick={()=>leave(0)}>No exit<small>risky</small></button></div></fieldset>}
  {!!exit&&<fieldset><legend>Lose at most</legend><div className="chips three">{budgets.map(k=>
   <button type="button" key={k} aria-pressed={typed===null&&budget===k} onClick={()=>{risk(k);type(null);}}>${k/100}</button>)}</div></fieldset>}
  <label className="count"><input inputMode="numeric" aria-label="Number of shares" value={typed??String(sized)} onChange={e=>type(e.target.value)}/>{shares===1?'share':'shares'} for {usd(shares*price)}</label>
  {planned&&<p className="risk" data-over={loss>limit}>{exit?'You lose about '+usd(loss)+' if it falls to your exit.':'Without an exit, all of it is at risk.'}
   {loss>limit&&(reasoned?' That breaks your $10 rule.':' That’s more than $10.')}</p>}
  <button className="primary wide" disabled={busy||!!problem}>{problem||(mode==='live'?'Order ':'Buy ')+shares+' '+symbol}</button>
 </form>;
}
