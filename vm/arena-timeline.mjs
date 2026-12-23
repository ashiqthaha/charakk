// Fictional UTC schedule and original cent paths. Keep published versions immutable:
// a disconnected order replays the same events when the service returns.
import {paperFill} from '../lib/arena-clock.mjs';

export const version='utc-v1';
const day=86400000, interval=600000, step=10000;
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
function event(symbol,time){
 const tick=time/step,phase=tick%3;
 const base=instruments.get(symbol);
 const common=34*Math.sin(tick/110);
 const path={KITE:70*Math.sin(tick/53),COVE:52*Math.cos(tick/37),
  MOSS:-65*Math.sin(tick/53),LUME:84*Math.sin(tick/69+1)};
 return {symbol,timeMs:time-(phase===2?5000:0),eligible:phase!==1,
  priceCents:base+Math.round(common+path[symbol])};
}

// Evaluate freshness at publication, never at the later poll or restart.
// Day orders expire at the original session boundary, even across long outages.
export function resolve(order,now){
 const s=session(order.submittedMs);
 for(let time=(Math.floor(order.submittedMs/step)+1)*step;time<=now&&time<s.closeMs;time+=step){
  if(status(time)!=='open')continue;
  const trade=event(order.symbol,time);
  const fill=paperFill({session:s,nowMs:time,venueStatus:'open',openSinceMs:s.openMs,
   feedStatus:'healthy-realtime',maxAgeMs:2000,trade,order});
  if(fill.ok)return {filledMs:trade.timeMs,price:fill.priceCents};
 }
 return now>=s.closeMs?{expired:true}:null;
}

// Only phase zero is fresh and eligible. A closed or missing bucket stays absent.
export function timeline(now){
 const state=status(now),end=Math.floor(now/interval)*interval;
 const latest=Math.floor(now/30000)*30000;
 const quotes=Array.from(instruments.keys(),symbol=>{
  const bars=[];
  for(let start=end-36*interval;start<end;start+=interval){
   if(status(start)!=='open')continue;
   const prices=[];
   for(let t=start;t<start+interval;t+=30000)prices.push(event(symbol,t).priceCents);
   bars.push({endMs:start+interval,open:prices[0],close:prices.at(-1),
    high:Math.max(...prices),low:Math.min(...prices)});
  }
  return {symbol,bars,cents:state==='open'?event(symbol,latest).priceCents:null};
 });
 return {version,nowMs:now,status:state,asOfMs:state==='open'?latest:null,quotes};
}
