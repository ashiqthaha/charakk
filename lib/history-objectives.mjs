// Only inspect the verified prefix passed by Replay. Never classify the market.
export const objectives = {
 trend: {title:'Trend or range', prompt:'Are closes progressing in one direction or returning to the same area?',
  choices:['Trending','Ranging','Unclear'], review:'Which later closes supported or challenged your first impression?'},
 volume: {title:'Volume', prompt:'Compare the last two observed volume bars. Did trading activity change?',
  choices:['Busier','Quieter','Similar','Unclear'], review:'Did the change in activity persist? What did price do alongside it?'},
 volatility: {title:'Volatility', prompt:'Compare the high-to-low spans of the last two candles. Are they changing size?',
  choices:['Wider','Narrower','Similar','Unclear'], review:'Did the next candle spans reinforce or change your view of volatility?'}
};

export function observationPhase(windows, objective, mark, complete) {
 if(!Array.isArray(windows)||!Object.hasOwn(objectives,objective))return 'waiting';
 const seen=windows.flatMap((w,i)=>w?.coverage==='traded'&&w.candle&&
  (objective!=='volume'||(Number.isFinite(w.candle.volume)&&w.candle.volume>=0))?[i+1]:[]);
 if(mark){
  if(!seen.includes(mark.step))return 'waiting';
  if(seen.at(-1)>mark.step)return 'review';
  return complete?'insufficient':'later';
 }
 if(complete)return seen.length>=2?'review':'insufficient';
 return seen.length>=2&&seen.at(-1)===windows.length?'observe':'waiting';
}
