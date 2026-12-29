import type {Quote} from './lab.ts';

// Illustrate one completed session. No simulated fills use these intermediate prices.
export function replayCandles(quote:Quote,day:number){
 const start=quote.history.at(-2)??quote.cents;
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
// One candle for each day in the quote's history, built from that day's own steps. The first close only opens the next day.
export function dailyCandles(quote:Quote,day:number){
 return quote.history.slice(1).map((close,i)=>{
  const k=day-quote.history.length+2+i,steps=replayCandles({...quote,cents:close,history:[quote.history[i],close]},k);
  return {day:k,open:steps[0].open,high:Math.max(...steps.map(s=>s.high)),low:Math.min(...steps.map(s=>s.low)),close};
 });
}
