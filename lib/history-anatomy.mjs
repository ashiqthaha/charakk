// Educational readout of a single already-revealed, verified historical candle.
// Work at the same cent precision as the candle table, never invent a range,
// fetch data, or infer an investment signal from its shape.
function cents(value){
 if(typeof value!=='number'||!Number.isFinite(value)||value<=0)return null;
 const result=Math.round(Number(value.toFixed(2))*100);
 return Number.isSafeInteger(result)&&result>=0?result:null;
}
export function historicalAnatomy(windows,step){
 if(!Array.isArray(windows)||!Number.isSafeInteger(step)||step<1||step>windows.length)return null;
 const row=windows[step-1],c=row?.candle;
 if(row?.coverage!=='traded'||!c||!Number.isSafeInteger(row.endMs))return null;
 if(![c.open,c.high,c.low,c.close].every(v=>typeof v==='number'&&Number.isFinite(v)&&v>0)||c.high<Math.max(c.open,c.close)||c.low>Math.min(c.open,c.close))return null;
 const [open,high,low,close]=[c.open,c.high,c.low,c.close].map(cents);
 if([open,high,low,close].some(v=>v===null))return null;
 const range=high-low,body=Math.abs(close-open),upper=high-Math.max(open,close),lower=Math.min(open,close)-low;
 return {step,endMs:row.endMs,open,high,low,close,range,body,upper,lower,change:close-open,direction:close>open?'up':close<open?'down':'flat',bodyShare:range>0?body/range: null,upperShare:range>0?upper/range:null,lowerShare:range>0?lower/range:null};
}
