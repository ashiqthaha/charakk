// The only input to this readout is the already verified/revealed view.
// Unknown/no-trade windows are never imputed as observed volume.
export function revealedVolume(windows) {
 if(!Array.isArray(windows)||windows.length>144)return null;
 let max=0,observed=0;
 const rows=windows.map(w=>{
  const value=w?.coverage==='traded'&&typeof w?.candle?.volume==='number'&&
    Number.isFinite(w.candle.volume)&&w.candle.volume>=0?w.candle.volume:null;
  if(value!==null){max=Math.max(max,value);observed++;}
  return {endMs:w?.endMs,coverage:value!==null?'traded':w?.coverage==='no-trades'?'no-trades':'unknown',volume:value};
 });
 return {rows,max,observed};
}
export function displayHistoricalVolume(value) {
 return value===null||typeof value!=='number'||!Number.isFinite(value)||value<0?'—':
  new Intl.NumberFormat('en-US',{maximumFractionDigits:2}).format(value);
}
