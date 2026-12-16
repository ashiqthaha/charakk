import {replayStart,type Quote} from './lab.ts';

// Illustrate one completed session. No simulated fills use these intermediate prices.
export function replayCandles(quote:Quote,day:number){
 const start=quote.history.at(-2)??replayStart[quote.symbol];
 const end=quote.cents;
 const seed=day*71+[...quote.symbol].reduce((s,c)=>s*31+c.charCodeAt(0),0);
 const wave=(i:number)=>Math.sin(seed+i*1.71)*.006+Math.cos(seed*.73+i*.81)*.009;
 let previous=start;
 return Array.from({length:16},(_,i)=>{
  const t=(i+1)/16;
  const open=previous;
  const close=i===15?end:Math.max(1,Math.round(start+(end-start)*t+start*wave(i)*Math.sin(Math.PI*t)));
  previous=close;
  const wick=(j:number)=>Math.max(1,Math.round(start*(.0015+.003*Math.abs(Math.sin(seed+j)))));
  return {open,high:Math.max(open,close)+wick(i),low:Math.max(1,Math.min(open,close)-wick(i+2)),close};
 });
}
