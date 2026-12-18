// Server-side; sessions and minute bars must come from an authorized source.
// The caller supplies the replay cursor or the latest publishable market time.
const MIN = 60_000;
const STEP = 10 * MIN;
const aligned = value => Number.isSafeInteger(value) && value >= 0 && value % MIN === 0;
const valid = b => [b.open,b.high,b.low,b.close].every(p=>Number.isFinite(p)&&p>0)
  && b.low<=Math.min(b.open,b.close) && b.high>=Math.max(b.open,b.close)
  && Number.isSafeInteger(b.volume) && b.volume>=0;

// Single issuer, single actual exchange session. Never join sessions or fill empty bars.
// Gaps are explicit; a bar with fewer than ten reported minutes isn't an executable quote.
export function tenMinuteCandles(bars,{openMs,closeMs},visibleThroughMs) {
  if (!aligned(openMs)||!aligned(closeMs)||closeMs<=openMs||closeMs-openMs>24*60*MIN||
      !Number.isSafeInteger(visibleThroughMs)||visibleThroughMs<0) {
    throw new Error('Invalid market session or cutoff');
  }
  const buckets=new Map();
  const seen=new Set();
  for(const b of bars) {
    if(!aligned(b.startMs)) throw new Error('Invalid minute timestamp');
    if(b.startMs<openMs||b.startMs>=closeMs||b.startMs+MIN>visibleThroughMs) continue;
    const start=openMs+Math.floor((b.startMs-openMs)/STEP)*STEP;
    const end=Math.min(start+STEP,closeMs);
    if(end>visibleThroughMs) continue;
    if(seen.has(b.startMs)||!valid(b)) throw new Error('Duplicate or invalid minute bar');
    seen.add(b.startMs);
    if(!buckets.has(start)) buckets.set(start,[]);
    buckets.get(start).push(b);
  }
  const candles=[];
  for(let start=openMs;start<closeMs;start+=STEP) {
    const end=Math.min(start+STEP,closeMs);
    if(end>visibleThroughMs) break;
    const bucket=buckets.get(start);
    if(!bucket) {candles.push({startMs:start,endMs:end,candle:null});continue;}
    const m=bucket.sort((a,b)=>a.startMs-b.startMs);
    const volume=m.reduce((sum,b)=>sum+b.volume,0);
    if(!Number.isSafeInteger(volume)) throw new Error('Volume out of range');
    candles.push({startMs:start,endMs:end,complete:m.length===(end-start)/MIN,candle:{
      open:m[0].open,high:Math.max(...m.map(b=>b.high)),low:Math.min(...m.map(b=>b.low)),
      close:m.at(-1).close,volume
    }});
  }
  return candles;
}
