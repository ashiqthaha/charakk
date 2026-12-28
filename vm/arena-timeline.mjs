// Fictional UTC schedule and price tapes. Keep published versions immutable:
// a disconnected order replays the same events when the service returns.
import {paperFill} from '../lib/arena-clock.mjs';
import {companies,news} from './kalari-days.mjs';
import {seeded} from '../lib/lab.ts';

const day=86400000, interval=600000, step=10000, print=30000;
const instruments=new Map([['KITE',1920],['COVE',3200],['MOSS',1300],['LUME',2800]]);
function session(time){
 const openMs=Math.floor(time/day)*day;
 return {openMs,closeMs:openMs+day-interval};
}
export function status(time){
 const {openMs,closeMs}=session(time);
 if(time>=closeMs)return 'closed';
 const elapsed=time-openMs;
 return elapsed>=day/2&&elapsed<day/2+interval?'gap':'open';
}
function waves(symbol,time){
 const tick=time/step,base=instruments.get(symbol);
 const common=34*Math.sin(tick/110);
 const path={KITE:70*Math.sin(tick/53),COVE:52*Math.cos(tick/37),
  MOSS:-65*Math.sin(tick/53),LUME:84*Math.sin(tick/69+1)};
 return base+Math.round(common+path[symbol]);
}

// The second tape is a seeded random walk with occasional news. Unlike the waves of
// utc-v1, its past says nothing reliable about its next move.
const symbols=[...instruments.keys()],first=Math.floor(Date.UTC(2026,11,1)/day),prints=day/print;
const normal=r=>(r()+r()+r()+r()-2)*1.7320508;
function stories(number){
 const r=seeded(101,number),roll=r(),list=[];
 for(let k=0;k<(roll<.25?0:roll<.75?1:2);k++){
  const at=60+k*1500+Math.floor(r()*1200),i=Math.floor(r()*4),kind=r();
  const tone=kind<.4?'noise':kind<.7?'good':'bad',lines=news[tone][symbols[i]];
  const jump=tone==='noise'?0:(tone==='good'?1:-1)*(.025+r()*.055);
  // Keep a story out of the midday break.
  list.push({at:at>=1440&&at<1460?1460:at,symbol:symbols[i],text:lines[Math.floor(r()*lines.length)],jump});
 }
 return list;
}
const levels=[symbols.map(s=>instruments.get(s))];
function level(number){
 const wanted=Math.max(0,number-first);
 for(let k=levels.length;k<=wanted;k++){
  const r=seeded(103,first+k-1),market=normal(r),jumps=stories(first+k-1);
  levels.push(levels[k-1].map((price,i)=>{
   const base=instruments.get(symbols[i]),jump=jumps.reduce((sum,e)=>e.symbol===symbols[i]?sum+e.jump:sum,0);
   return Math.max(base*.35,price+.06*(base-price)+base*(.03*normal(r)+.012*market)+price*jump);
  }));
 }
 return levels[wanted];
}
const walks=new Map();
function walk(number){
 let paths=walks.get(number);
 if(paths)return paths;
 const from=level(number),to=level(number+1),jumps=stories(number);
 const common=[0],shared=seeded(107,number);
 for(let k=1;k<=prints;k++)common.push(common[k-1]+normal(shared));
 paths=symbols.map((symbol,i)=>{
  const r=seeded(109,number,i),own=[0],size=from[i]*.035/Math.sqrt(prints);
  for(let k=1;k<=prints;k++)own.push(own[k-1]+normal(r));
  const mine=jumps.filter(e=>e.symbol===symbol),total=mine.reduce((sum,e)=>sum+e.jump,0)*from[i];
  const noise=k=>size*(.85*(own[k]-own[prints]*k/prints)+.5*(common[k]-common[prints]*k/prints));
  return Array.from({length:prints},(_,k)=>Math.max(1,Math.round(from[i]+(to[i]-total-from[i])*k/prints+noise(k)+
   mine.reduce((sum,e)=>k>=e.at?sum+e.jump*from[i]:sum,0))));
 });
 walks.set(number,paths);
 if(walks.size>8)walks.delete(walks.keys().next().value);
 return paths;
}
function wander(symbol,time){
 const number=Math.floor(time/day);
 return walk(number)[symbols.indexOf(symbol)][Math.floor((time-number*day)/print)];
}

const tapes={'utc-v1':waves,'utc-v2':wander};
export const clock='utc-v2';
export const known=version=>Object.hasOwn(tapes,version);
function event(symbol,time,version){
 const phase=time/step%3;
 return {symbol,timeMs:time-(phase===2?5000:0),eligible:phase!==1,priceCents:tapes[version](symbol,time)};
}

// Evaluate freshness at publication, never at the later poll or restart.
// Day orders expire at the original session boundary, even across long outages.
export function resolve(order,now,version){
 const s=session(order.submittedMs);
 for(let time=(Math.floor(order.submittedMs/step)+1)*step;time<=now&&time<s.closeMs;time+=step){
  if(status(time)!=='open')continue;
  const trade=event(order.symbol,time,version);
  const fill=paperFill({session:s,nowMs:time,venueStatus:'open',openSinceMs:s.openMs,
   feedStatus:'healthy-realtime',maxAgeMs:2000,trade,order});
  if(fill.ok)return {filledMs:trade.timeMs,price:fill.priceCents};
 }
 return now>=s.closeMs?{expired:true,filledMs:s.closeMs}:null;
}
// The first print at or below an exit, strictly after a moment. A price can jump past the
// exit, so the fill is the print itself and never the exit level.
export function crossed(symbol,exit,from,until,version){
 for(let time=(Math.floor(from/print)+1)*print;time<=until;time+=print)
  if(status(time)==='open'&&tapes[version](symbol,time)<=exit)return {filledMs:time,price:tapes[version](symbol,time)};
 return null;
}
// Values an account while the market rests, too.
export function lastPrice(symbol,now,version){
 let time=Math.floor(now/print)*print;
 while(status(time)!=='open')time-=print;
 return tapes[version](symbol,time);
}
function headlines(now){
 const today=Math.floor(now/day);
 return [today-1,today].flatMap(number=>stories(number).map(({at,symbol,text})=>({atMs:number*day+at*print,symbol,text})))
  .filter(e=>e.atMs<=now&&e.atMs>now-day).sort((a,b)=>b.atMs-a.atMs);
}

// Only phase zero is fresh and eligible. A closed or missing bucket stays absent.
export function timeline(now,version){
 const state=status(now),end=Math.floor(now/interval)*interval;
 const latest=Math.floor(now/print)*print,{openMs}=session(now);
 const quotes=Array.from(instruments.keys(),symbol=>{
  const bars=[];
  for(let start=end-36*interval;start<end;start+=interval){
   if(status(start)!=='open')continue;
   const prices=[];
   for(let t=start;t<start+interval;t+=print)prices.push(event(symbol,t,version).priceCents);
   bars.push({endMs:start+interval,open:prices[0],close:prices.at(-1),
    high:Math.max(...prices),low:Math.min(...prices)});
  }
  return {symbol,name:companies.find(c=>c[0]===symbol)[1],bars,cents:state==='open'?event(symbol,latest,version).priceCents:null,
   lastCents:lastPrice(symbol,now,version),openCents:tapes[version](symbol,openMs)};
 });
 return {version,nowMs:now,status:state,asOfMs:state==='open'?latest:null,quotes,
  ...(version==='utc-v1'?{}:{news:headlines(now)})};
}
