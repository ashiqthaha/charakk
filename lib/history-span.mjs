// Educational measurements of two already revealed candle closes and the
// observed envelope between them. No new requests, values or trading signals.
import {historicalAnatomy} from './history-anatomy.mjs';
export function historicalSpan(windows,a,b){
 if(!Array.isArray(windows)||!Number.isSafeInteger(a)||!Number.isSafeInteger(b)||a<1||b<=a||b>windows.length)return null;
 const start=historicalAnatomy(windows,a),end=historicalAnatomy(windows,b);
 if(!start||!end)return null;
 let high=-Infinity,low=Infinity,observed=0,unknown=0,noTrades=0,lastEnd=null;
 for(let step=a;step<=b;step++){
  const w=windows[step-1];
  if(!w||!Number.isSafeInteger(w.startMs)||!Number.isSafeInteger(w.endMs)||w.endMs<=w.startMs||
    w.endMs-w.startMs>600000||(lastEnd!==null&&w.startMs!==lastEnd))return null;
  lastEnd=w.endMs;
  if(w.coverage==='traded'){
   const candle=historicalAnatomy(windows,step);if(!candle)return null;
   observed++;high=Math.max(high,candle.high);low=Math.min(low,candle.low);
  }else if(w.coverage==='unknown'&&w.candle===null)unknown++;
  else if(w.coverage==='no-trades'&&w.candle===null)noTrades++;
  else return null;
 }
 const change=end.close-start.close;
 return {a,b,aEnd:start.endMs,bEnd:end.endMs,aClose:start.close,bClose:end.close,
   elapsedMinutes:(end.endMs-start.endMs)/60000,change,changeShare:start.close>0?change/start.close:null,
   observed,unknown,noTrades,high,low,range:high-low};
}
