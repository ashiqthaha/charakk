import {useEffect,useRef,useState,type ReactNode} from 'react';
import {Spark} from './chart';
import {percent,plural,reveal,signedUsd,tone,usd,whyText,type Why} from './game';
import {Duel} from './score';

// One trading desk for the kalari, the arena and the simulator. They differ in their clock, never in their controls.

// Where to play, what to learn: every choice of place looks the same.
export function Segments<T extends string>({label,items,value,go}:{label:string;items:{key:T;name:string;note?:string}[];value:T;go:(key:T)=>void}){
 return <div className="segments" role="group" aria-label={label}>{items.map(({key,name,note})=>
  <button key={key} aria-pressed={value===key} onClick={()=>go(key)}>{name}{note&&<small>{note}</small>}</button>)}</div>;
}

// What you’re worth on the left, what time it is on the right, and the race below.
export function Head({place,worth,time,left,duel,children}:{place:string;worth:number|null;time:string;left:string;duel?:{you:number;cents:number;hold:number|null};children?:ReactNode}){
 return <header className="head">
  <div className="worth"><p className="eyebrow">{place}</p><h1>{worth===null?'Unpriced':usd(worth)}</h1></div>
  <div className="time"><b>{time}</b><small>{left}</small></div>
  {duel&&<Duel {...duel} note="Bought all, then slept"/>}
  {children&&<p className="note">{children}</p>}
 </header>;
}

export type Tile={symbol:string;name:string;about:string;cents:number;openCents:number;closes:number[];shares:number};
function Companies({tiles,symbol,select}:{tiles:Tile[];symbol:string;select:(symbol:string)=>void}){
 return <div className="companies" role="group" aria-label="Companies">{tiles.map(t=>{
  const bp=Math.round((t.cents/t.openCents-1)*10000);
  return <button key={t.symbol} title={t.name} aria-pressed={t.symbol===symbol} onClick={()=>select(t.symbol)}>
   <span><b>{t.symbol}</b>{t.shares>0&&<em>{t.shares}<span> held</span></em>}</span><small>{t.about}</small>
   <span className={tone(bp)}><Spark values={t.closes}/></span>
   <span><b>{usd(t.cents)}</b><i className={tone(bp)}>{percent(bp,1)}</i></span>
  </button>;
 })}</div>;
}

// Small screens: bring the order panel to the thumb, or the race, the chart and the clock into one view.
const deck=()=>document.querySelector('.desk,.tool');
export const showDeal=()=>reveal(deck()?.querySelector('.deal,.wait')??null,'center');
export const showChart=()=>reveal(deck()?.querySelector('.chart')??null,'nearest');
export function showRace(){
 const box=deck()?.querySelector('.chart .plot')?.getBoundingClientRect();
 if(box&&(box.top<0||box.bottom>innerHeight-80))reveal(deck()!.querySelector('.head,.chart'),'start');
}
export default function Desk({label,head,tiles,symbol,select,chart,deal,cards,dock,pause,closed=''}:{
 label:string;head:ReactNode;tiles:Tile[];symbol:string;select:(symbol:string)=>void;chart:ReactNode;deal?:ReactNode;cards?:ReactNode;dock?:ReactNode;pause?:()=>void;closed?:string;
}){
 return <section className="desk" aria-label={label}>
  {head}
  <div className="board" data-closed={!!closed}>
   <div className="floor">{closed&&<p className="eyebrow">{closed}</p>}<Companies {...{tiles,symbol,select}}/>{chart}</div>
   {deal&&<aside onPointerDown={pause} onFocus={pause}>{deal}</aside>}
   {cards&&<div className="cards">{cards}</div>}
  </div>
  {dock}
 </section>;
}

// Type, tap or slide. Whole shares, except where fractions are allowed.
export function Shares({value,set,most,whole=true,busy=false,id}:{value:string;set:(value:string)=>void;most:number;whole?:boolean;busy?:boolean;id?:string}){
 const step=whole?1:.1,least=whole?1:.001,now=Number(value)||0;
 const to=(n:number)=>set(String(Math.round(Math.max(least,Math.min(Math.max(least,most),n))*1000)/1000));
 return <div className="shares">
  <button type="button" aria-label="Fewer shares" disabled={busy||now<=least} onClick={()=>to(now-step)}>−</button>
  <input id={id} aria-label="Number of shares" autoComplete="off" inputMode={whole?'numeric':'decimal'} disabled={busy} value={value} onChange={e=>set(e.target.value)}
   onKeyDown={e=>{if(e.key==='ArrowUp'||e.key==='ArrowDown'){e.preventDefault();to(now+(e.key==='ArrowUp'?step:-step));}}}/>
  <button type="button" aria-label="More shares" disabled={busy||now>=most} onClick={()=>to(now+step)}>+</button>
  <input type="range" aria-label="Slide to choose shares" disabled={busy||most<=step} min={step} max={Math.max(step,most)} step={step} value={Math.max(step,Math.min(most,now))} onChange={e=>to(Number(e.target.value))}/>
 </div>;
}
const typedShares=(text:string,whole:boolean)=>(whole?/^\d{1,5}$/:/^\d{1,5}(\.\d{1,3})?$/).test(text)?Number(text):0;
// What shares cost or bring in. Fractions round against the player, exactly as the server does it.
export const worthOf=(shares:number,price:number,up=false)=>{const n=price*Math.round(shares*1000)/1000;return up?Math.ceil(n):Math.floor(n);};
function affordable(cash:number,price:number,whole:boolean){
 let n=Math.floor(cash*(whole?1:1000)/price)/(whole?1:1000);
 while(n>0&&worthOf(n,price,true)>cash)n=Math.round(n*1000-1)/1000;
 return n;
}

// What each place asks of an order. day: a reason for every buy. live: exits sell by themselves. year: fractions and goals.
// old: the first sample sessions had neither reasons nor exits.
const rules={
 day:{reason:true,exits:true,whole:true,goals:false},live:{reason:false,exits:true,whole:true,goals:false},
 year:{reason:false,exits:true,whole:false,goals:true},old:{reason:false,exits:false,whole:true,goals:false}
};
export type Holding={shares:number;cost:number|null;exit?:number|null;goal?:number|null;broken?:boolean};
export type Order={kind:'buy'|'sell'|'exit';symbol:string;shares?:number;why?:Why;exit?:number;goal?:number};
type DealProps={mode:keyof typeof rules;symbol:string;price:number;cash:number;holding?:Holding;busy:boolean;act:(order:Order)=>Promise<unknown>};
const limit=1000,cuts=[2,3,5],budgets=[300,500,1000];

export function Deal({message,error,...props}:DealProps&{message?:string;error?:string}){
 const [more,expand]=useState(false),{symbol,price,holding}=props;
 return <section className="deal" aria-label={'Trade '+symbol}>
  {message&&<p className="receipt" role="status">{message}</p>}
  {error&&<p className="alert error" role="alert">{error}</p>}
  {!price?<p>No price for {symbol} right now.</p>:holding&&!more?<Held {...props} holding={holding} more={()=>expand(true)}/>:
   <Buy {...props} back={holding&&(()=>expand(false))} done={()=>expand(false)}/>}
 </section>;
}

function Buy({mode,symbol,price,cash,holding,busy,act,back,done}:DealProps&{back?:()=>void;done:()=>void}){
 const [why,because]=useState<Why|null>(null),[cut,leave]=useState(3),[budget,risk]=useState(500),[typed,type]=useState<string|null>(null);
 const {reason,exits,whole}=rules[mode],level=(percent:number)=>Math.min(price-1,Math.round(price*(1-percent/100)));
 // Adding to a holding keeps the exit that was already promised.
 const exit=!exits?null:holding?holding.exit??null:cut?level(cut):null,each=price-(exit??0),most=affordable(cash,price,whole);
 const round=(n:number)=>whole?Math.floor(n):Math.floor(n*10)/10,sized=Math.max(whole?1:.1,Math.min(most,round(exit?budget/each:most/4)));
 const text=typed??String(sized),shares=typedShares(text,whole),cost=worthOf(shares,price,true);
 const owned=holding?holding.shares+shares:0,spent=(holding?.cost??0)+cost,loss=Math.max(0,spent-worthOf(holding?owned:shares,exit??0));
 const problem=!most?'One share costs '+usd(price):!shares?whole?'Enter whole shares':'Enter a number of shares':shares>most?'Your cash covers '+plural(most,'share'):reason&&!why?'Pick a reason first':'';
 return <form aria-label={'Buy '+symbol} onSubmit={async e=>{
   e.preventDefault();
   if(problem||busy)return;
   if(await act({kind:'buy',symbol,shares,...(why?{why}:{}),...(exit&&!holding?{exit}:{})}))done();
  }}>
  <div className="line"><h3>Buy {holding?'more ':''}{symbol}</h3>{back?<button type="button" className="plain" onClick={back}>Back</button>:<span>{usd(cash)} cash</span>}</div>
  {reason&&<fieldset><legend>Why?</legend><div className="chips">{(Object.keys(whyText) as Why[]).map(k=>
   <button type="button" key={k} aria-pressed={why===k} onClick={()=>because(k)}>{whyText[k]}</button>)}</div></fieldset>}
  {exits&&!holding&&<fieldset><legend>Get out if it drops to</legend><div className="chips four">{cuts.map(k=>
   <button type="button" key={k} aria-pressed={cut===k} onClick={()=>leave(k)}>{usd(level(k))}<small>−{k}%</small></button>)}
   <button type="button" aria-pressed={!cut} onClick={()=>leave(0)}>No exit<small>risky</small></button></div></fieldset>}
  {!!exit&&<fieldset><legend>Lose at most</legend><div className="chips three">{budgets.map(k=>
   <button type="button" key={k} aria-pressed={typed===null&&budget===k} onClick={()=>{risk(k);type(null);}}>${k/100}</button>)}</div></fieldset>}
  <fieldset><legend>Shares</legend><Shares value={text} set={type} most={most} {...{whole,busy}}/></fieldset>
  {exits&&<p className="risk" data-over={loss>limit}>{exit?'You lose about '+usd(loss)+' if it falls to your exit.':'Without an exit, all of it is at risk.'}
   {!!exit&&loss>limit&&(reason?' That breaks your $10 rule.':' That’s more than $10.')}</p>}
  {!!holding?.cost&&!problem&&<p className="after">Then you own {Math.round(owned*1000)/1000} for {usd(spent)}, about {usd(Math.round(spent/owned))} each.</p>}
  <button className="primary wide" disabled={busy||!!problem}>{problem||(mode==='live'?'Order ':'Buy ')+text+' '+symbol+' · '+usd(cost)}</button>
 </form>;
}

function Held({mode,symbol,price,cash,holding,busy,act,more}:DealProps&{holding:Holding;more:()=>void}){
 const {shares,cost,exit,goal}=holding,{exits,whole,goals}=rules[mode],[typed,type]=useState(String(shares));
 const selling=typedShares(typed,whole),fine=selling>0&&selling<=shares,all=selling===shares;
 const profit=cost===null?null:worthOf(shares,price)-cost,paid=cost===null?null:Math.ceil(cost/shares);
 const raises=exits?[...new Set([paid,Math.round(price*.97)])].filter((level):level is number=>level!==null&&level>(exit??0)&&level<price&&(!goal||level<goal)).sort((a,b)=>a-b):[];
 return <div role="group" aria-label={'Your '+symbol}>
  <div className="line"><h3>You own {shares} {symbol}</h3>{profit!==null&&<b className={tone(profit)}>{signedUsd(profit)}</b>}</div>
  <p>{cost!==null&&'Bought at about '+usd(Math.round(cost/shares))+'. '}{!exits?'':!exit?'No exit set.':holding.broken?'You held on past your exit at '+usd(exit)+'.':
   mode==='live'?'Sells by itself at '+usd(exit)+' or lower.':'You promised to sell at '+usd(exit)+'.'}{!!goal&&' Your goal is '+usd(goal)+'.'}</p>
  {shares!==1&&<fieldset><legend>Shares to sell</legend><Shares value={typed} set={type} most={shares} {...{whole,busy}}/>
   <div className="chips two"><button type="button" aria-pressed={all} onClick={()=>type(String(shares))}>All</button>
    <button type="button" aria-pressed={!all&&selling===half(shares,whole)} onClick={()=>type(String(half(shares,whole)))}>Half</button></div></fieldset>}
  <button className="primary wide" disabled={busy||!fine} onClick={()=>act({kind:'sell',symbol,shares:selling})}>{fine?'Sell '+(all?shares===1?'it':'all '+shares:selling)+' · '+usd(worthOf(selling,price)):'You own '+shares}</button>
  {raises.map(level=><button key={level} className="wide" disabled={busy} onClick={()=>act({kind:'exit',symbol,exit:level,...(goal?{goal}:{})})}>
   {!exit?'Set an exit at ':level===paid?'Move exit to what you paid, ':'Move exit up to '}{usd(level)}</button>)}
  {exits&&<Levels key={exit+'-'+goal} {...{symbol,price,exit,goal,goals,busy,act}}/>}
  {affordable(cash,price,whole)>=(whole?1:.1)&&<button className="plain" disabled={busy} onClick={more}>Buy more {symbol}</button>}
 </div>;
}
const half=(shares:number,whole:boolean)=>whole?Math.floor(shares/2):Math.ceil(shares*500)/1000;

// Your own prices, typed. Where exits are promises, they only move up.
function Levels({symbol,price,exit,goal,goals,busy,act}:Pick<DealProps,'symbol'|'price'|'busy'|'act'>&{exit?:number|null;goal?:number|null;goals:boolean}){
 const [wrong,tell]=useState(''),text=(v?:number|null)=>v?(v/100).toFixed(2):'';
 return <details className="levels"><summary>Type your own {goals?'exit or goal':'exit'}</summary><form onSubmit={e=>{
   e.preventDefault();
   const data=new FormData(e.currentTarget),read=(name:string)=>data.get(name)?Math.round(Number(data.get(name))*100):undefined,next=read('exit'),aim=read('goal');
   const trouble=!goals&&!next?'Enter a price.':next&&next>=price?'Your exit must be below '+usd(price)+'.':!goals&&exit&&next!<=exit?'An exit only moves up. Choose more than '+usd(exit)+'.':
    aim&&aim<=price?'Your goal must be above '+usd(price)+'.':'';
   tell(trouble);
   if(!trouble)act({kind:'exit',symbol,exit:next,...(goals?{goal:aim}:{})});
  }}>
  <div className="pair">{(goals?['exit','goal']:['exit']).map(name=><label key={name}>{name==='exit'?'Exit':'Goal'} ($)<input name={name} type="number" inputMode="decimal" min="0.01" max="999999.99" step="0.01" defaultValue={text(name==='exit'?exit:goal)}/></label>)}</div>
  {wrong&&<p role="alert">{wrong}</p>}
  <div className="pair"><button disabled={busy}>Save</button>{goals&&!!(exit||goal)&&<button type="button" disabled={busy} onClick={()=>act({kind:'exit',symbol})}>Clear</button>}</div>
 </form></details>;
}

// Things that need an answer slide in where the clock was, so the chart stays in view.
export function Sheet({label,when,title,error,skip,children}:{label:string;when:string;title:string;error?:string;skip?:()=>void;children:ReactNode}){
 return <section className="ask" role="group" aria-label={label}>
  <div className="line"><p className="eyebrow">{when}</p>{skip&&<button className="plain" onClick={skip}>Skip</button>}</div><h2>{title}</h2>{children}{error&&<p className="alert error" role="alert">{error}</p>}
 </section>;
}
// The price reached your exit, or your goal. Time stops until you decide.
export function Decide({when,symbol,level,goal=false,price,shares,cost,busy,error,sell,hold}:{
 when:string;error?:string;symbol:string;level:number;goal?:boolean;price:number;shares:number;cost:number|null;busy:boolean;sell:()=>void;hold:()=>void;
}){
 const made=cost===null?null:worthOf(shares,price)-cost;
 return <Sheet label={goal?'Goal reached':'Exit reached'} error={error} when={when+' · YOUR '+(goal?'GOAL':'EXIT')+' IN '+symbol} title={goal?symbol+' reached your goal of '+usd(level):'You said you’d sell at '+usd(level)}>
  <p>It’s {usd(price)} now. {goal?'Take the money, or let it run and risk giving some back.':made===null?'Breaking your word can cost a lot.':made>=0?'Selling keeps your '+usd(made)+' gain. Breaking your word can cost it.':'Selling costs you '+usd(-made)+'. Breaking your word can cost a lot more.'}</p>
  <div className="pair"><button className="primary" disabled={busy} onClick={sell}>Sell {shares===1?'it':'all '+shares}</button><button disabled={busy} onClick={hold}>{goal?'Let it run':'Break my word and hold'}</button></div>
 </Sheet>;
}

// Everything you own, in one place. Tap a company to see the details and trade it.
export type Own={symbol:string;shares:number;value:number|null;cost:number|null;exit?:number|null;goal?:number|null;buys?:{when:string;shares:number;price:number}[];partial?:boolean};
export function Owned({own,cash,made,debt=0,select}:{own:Own[];cash:number;made:number|null;debt?:number;select:(symbol:string)=>void}){
 const values=own.map(o=>o.value??0),invested=values.reduce((sum,v)=>sum+v,0),priced=own.every(o=>o.value!==null),largest=invested?Math.round(100*Math.max(...values)/(cash+invested)):0;
 return <section className="panel owned" aria-label="What you own">
  <div className="line"><h3>What you own</h3><b>{priced?usd(cash+invested-debt):'—'}</b></div>
  {own.map(o=>{
   const gain=o.value===null||o.cost===null?null:o.value-o.cost,average=o.cost===null?null:Math.round(o.cost/o.shares);
   return <details key={o.symbol} onToggle={e=>{if(e.currentTarget.open)select(o.symbol);}}><summary><span><b>{o.symbol}</b> <small>{o.shares}</small></span><span>{o.value===null?'—':usd(o.value)}</span>
     {gain!==null&&<b className={tone(gain)}>{signedUsd(gain)}</b>}</summary>
    <dl>{([['Average price',average===null?'Unknown':usd(average)],['You paid',o.cost===null?'Unknown':usd(o.cost)],
      ...(gain===null?[]:[['Gain or loss',signedUsd(gain)+' ('+percent(Math.round(gain/o.cost!*10000))+')']]),
      ...(o.exit?[['Your exit',usd(o.exit)]]:[]),...(o.goal?[['Your goal',usd(o.goal)]]:[])] as [string,string][]).map(([k,n])=><div key={k}><dt>{k}</dt><dd>{n}</dd></div>)}</dl>
    {!!o.buys?.length&&<ul className="buys" aria-label={'Buys of '+o.symbol}>{o.buys.map((b,i)=><li key={i}><span>{b.when}</span><b>{b.shares} × {usd(b.price)}</b></li>)}</ul>}
    {o.partial&&<small>Some earlier buys are not listed.</small>}
   </details>;
  })}
  {!own.length&&<p>Only cash for now. Nothing can fall, and nothing can grow.</p>}
  <dl><div><dt>Cash</dt><dd>{usd(cash)}</dd></div>{made!==null&&<div><dt>Made on shares you sold</dt><dd className={tone(made)}>{signedUsd(made)}</dd></div>}</dl>
  {largest>0&&<label className="riding">{largest}% rides on one company<progress max={100} value={largest}/></label>}
 </section>;
}

// What just happened to an order, in one sentence.
export const receipt=(kind:'buy'|'sell',shares:number,symbol:string,price:number,profit?:number|null)=>
 (kind==='buy'?'Bought ':'Sold ')+shares+' '+symbol+' at '+usd(price)+'.'+(profit?profit>0?' You made '+usd(profit)+'.':' You lost '+usd(-profit)+'.':'');
// What you did, newest first or in order of the day. The same list everywhere.
export type Deed={key:string;when:string;text:string;note?:string;profit?:number|null};
export function Deeds({deeds}:{deeds:Deed[]}){
 return <ul className="deeds">{deeds.map(d=><li key={d.key}><time>{d.when}</time><div>{d.text}{d.note&&<small>{d.note}</small>}</div>{d.profit!=null&&<b className={tone(d.profit)}>{signedUsd(d.profit)}</b>}</li>)}</ul>;
}
export function Trades({deeds,few=5}:{deeds:Deed[];few?:number}){
 return <section className="panel" aria-label="Your trades"><h3>Your trades</h3>
  {deeds.length?<Deeds deeds={deeds.slice(0,few)}/>:<p>None yet.</p>}
  {deeds.length>few&&<details><summary>{deeds.length-few} more</summary><Deeds deeds={deeds.slice(few)}/></details>}
 </section>;
}
export function Headlines({items,none}:{items:{key:string|number;when:string;text:string;more?:ReactNode}[];none:string}){
 return <section className="panel" aria-label="Headlines"><h3>Headlines</h3>{items.length?<ul className="headlines">{items.map(e=><li key={e.key}><time>{e.when}</time><div>{e.text}{e.more}</div></li>)}</ul>:<p>{none}</p>}</section>;
}

// The clock at the bottom of every desk. children: whatever makes this clock move.
export function Dock({children,value,max,text,label,message,pause,trade=true}:{children:ReactNode;value:number;max:number;text?:string;label:string;message?:string;pause?:()=>void;trade?:boolean}){
 return <div className="dock" role="group" aria-label="Clock">
  {message&&<p className="alert error" role="alert">{message}</p>}
  {children}
  {trade&&<button className="toDeal" onClick={()=>{pause?.();showDeal();}}>Trade</button>}
  <div><progress aria-label={label} value={value} max={max}/>{text&&<small>{text}</small>}</div>
 </div>;
}
const speeds=[1,2,4];
export const faster=(speed:number)=>speeds[(speeds.indexOf(speed)+1)%speeds.length];
// Time moves by itself while playing, one step at a time. It stops as soon as there is something to decide.
export function usePlay(halted:boolean,beat:unknown,pace:number,step:()=>Promise<boolean>){
 const [playing,play]=useState(false),[speed,rate]=useState(1),latest=useRef(step);
 latest.current=step;
 useEffect(()=>{if(halted)play(false);},[halted]);
 useEffect(()=>{
  if(!playing||halted)return;
  const timer=setTimeout(async()=>{if(!await latest.current())play(false);},pace/speed);
  return ()=>clearTimeout(timer);
 },[playing,halted,beat,speed]);
 useEffect(()=>{
  const stop=()=>{if(document.hidden)play(false);};
  document.addEventListener('visibilitychange',stop);
  return ()=>document.removeEventListener('visibilitychange',stop);
 },[]);
 return {playing,play,speed,faster:()=>rate(faster(speed))};
}
// Play, one step, and speed: the same three buttons for a day and for a year.
export function Player({player,halted,still=false,hop,step}:{player:{playing:boolean;play:(on:boolean)=>void;speed:number;faster:()=>void};halted:boolean;still?:boolean;hop:string;step:()=>void}){
 const {playing,play,speed,faster}=player;
 return <><button className="primary" disabled={(halted||still)&&!playing} onClick={()=>{if(!playing)showRace();play(!playing);}}>{playing?'Pause':'Play'}</button>
  <button disabled={halted||playing} onClick={step}>{hop}</button><button aria-label={'Speed '+speed+'×'} onClick={faster}>{speed}×</button></>;
}
