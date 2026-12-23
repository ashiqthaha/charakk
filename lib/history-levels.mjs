// Personal educational annotations from already revealed observations only.
// Store a reference to an exact observed interval, never a future price,
// market recommendation, signal, order, or account record.
const fields = new Set(['open','high','low','close']);
export function historicalLevel(windows, step, field) {
 if(!Array.isArray(windows)||!Number.isSafeInteger(step)||step<1||step>windows.length||!fields.has(field))return null;
 const w=windows[step-1],price=w?.candle?.[field];
 if(w?.coverage!=='traded'||!Number.isSafeInteger(w.endMs)||typeof price!=='number'||!Number.isFinite(price)||price<=0)return null;
 return {step,field,endMs:w.endMs,price,id:`${step}:${field}`};
}
export function visibleHistoricalLevels(levels,windows) {
 if(!Array.isArray(levels)||!Array.isArray(windows))return [];
 const seen=new Set();
 return levels.slice(0,3).flatMap(level=>{
  const fresh=historicalLevel(windows,level?.step,level?.field);
  if(!fresh||fresh.endMs!==level.endMs||fresh.price!==level.price||fresh.id!==level.id||seen.has(fresh.id))return [];
  seen.add(fresh.id);return [fresh];
 });
}
export function addHistoricalLevel(levels,windows,step,field) {
 if(!Array.isArray(levels)||levels.length>=3)return levels;
 const level=historicalLevel(windows,step,field);
 if(!level||levels.some(l=>l.id===level.id||l.price.toFixed(2)===level.price.toFixed(2)))return levels;
 return [...levels,level];
}
