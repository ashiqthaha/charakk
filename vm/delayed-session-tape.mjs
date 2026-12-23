// Server-only historical chart replay. Never an Arena execution feed.
// The operator supplies a separately verified public-display entitlement and a
// SHA-256 pin; the input file cannot grant its own entitlement.
import { createHash } from 'node:crypto';
import { tenMinuteCandles } from './intraday-market.mjs';

const MIN=60_000, DAY=86_400_000;
const time=t=>Number.isSafeInteger(t)&&t>=0;
const minute=t=>time(t)&&t%MIN===0;
const text=(v,max=128)=>typeof v==='string'&&v.length>0&&v.length<=max&&/^[A-Za-z0-9._:/-]+$/.test(v);
const pin=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const fail=message=>{throw new Error(message);};

export function admitHistoricalTape(bytes, trusted, nowMs) {
  if (!Buffer.isBuffer(bytes)||bytes.length===0||bytes.length>2_000_000||
      !trusted||trusted.publicDisplayApproved!==true||!pin(trusted.sha256)||
      !text(trusted.sourceId)||!time(trusted.minDelayMs)||trusted.minDelayMs<MIN||
      !time(nowMs)||sha(bytes)!==trusted.sha256)
    fail('Unapproved or unpinned historical source');
  let t;
  try {t=JSON.parse(bytes.toString('utf8'));} catch {fail('Invalid tape JSON');}
  if (!t||t.version!==1||t.sourceId!==trusted.sourceId||!text(t.issuerId)||
      !text(t.symbol,32)||!text(t.exchange,16)||!text(t.currency,3)||
      !/^[A-Z]{3}$/.test(t.currency)||!minute(t.openMs)||!minute(t.closeMs)||
      t.closeMs<=t.openMs||t.closeMs-t.openMs>DAY||!time(t.availableMs)||
      !time(t.closeMs+trusted.minDelayMs)||t.availableMs<t.closeMs+trusted.minDelayMs||
      t.availableMs>nowMs||!Array.isArray(t.bars)||!Array.isArray(t.verifiedEmptyMinutes))
    fail('Invalid or unpublished session metadata');
  const max=(t.closeMs-t.openMs)/MIN;
  if (t.bars.length+t.verifiedEmptyMinutes.length>max)fail('Excess minute entries');
  const seen=new Set();
  for(const start of [...t.bars.map(b=>b?.startMs),...t.verifiedEmptyMinutes]){
    if(!minute(start)||start<t.openMs||start>=t.closeMs||seen.has(start))
      fail('Invalid or conflicting minute coverage');
    seen.add(start);
  }
  // Validate the entire tape before exposing a single historical candle.
  const session={openMs:t.openMs,closeMs:t.closeMs};
  const windows=tenMinuteCandles(t.bars,session,t.closeMs,{verifiedEmptyMinutes:t.verifiedEmptyMinutes})
    .map(w=>Object.freeze({...w,candle:w.candle===null?null:Object.freeze({...w.candle})}));
  const identity=Object.freeze({sha256:trusted.sha256,sourceId:t.sourceId,
    issuerId:t.issuerId,symbol:t.symbol,exchange:t.exchange,currency:t.currency,
    openMs:t.openMs,closeMs:t.closeMs,availableMs:t.availableMs,
    mode:'historical-chart-only'});
  return Object.freeze({identity, view(cursorMs){
    if(!time(cursorMs)||cursorMs<t.openMs||cursorMs>t.closeMs)fail('Invalid replay cursor');
    return Object.freeze(windows.filter(w=>w.endMs<=cursorMs));
  }});
}

// An existing replay must reopen exactly the same bytes, not the newest feed.
// The catalog deliberately exposes no file path or arbitrary URL from clients.
export function createHistoricalCatalog(entries, nowMs) {
  if(!Array.isArray(entries)||entries.length>150*365)fail('Invalid catalog');
  const tapes=new Map(),sessions=new Set();
  for(const {bytes,trusted} of entries){
    const tape=admitHistoricalTape(bytes,trusted,nowMs), id=tape.identity;
    const key=JSON.stringify([id.sourceId,id.issuerId,id.exchange,id.openMs,id.closeMs]);
    if(tapes.has(id.sha256)||sessions.has(key))fail('Duplicate or conflicting session');
    tapes.set(id.sha256,tape);sessions.add(key);
  }
  return Object.freeze({
    identities:Object.freeze([...tapes.values()].map(t=>t.identity)),
    open(exactSha){if(!pin(exactSha)||!tapes.has(exactSha))fail('Unknown pinned session');return tapes.get(exactSha);}
  });
}
