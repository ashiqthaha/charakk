// User-facing catalog navigation only; no prices, order or account state.
export function searchHistoricalSymbols(symbols, query, current) {
 const needle=String(query??'').trim().toUpperCase();
 const matches=symbols.filter(row=>row.symbol.toUpperCase().includes(needle));
 // A search never silently changes the instrument or discards the replay.
 // Preserve the currently selected option even if it doesn't match.
 const active=symbols.find(row=>row.symbol===current);
 return {count:matches.length,options:active&&!matches.some(row=>row.symbol===current)?[active,...matches]:matches};
}
export function randomHistoricalSession(sessions,current,random=Math.random) {
 const other=sessions.filter(session=>session.sha256!==current);
 if(!other.length)return null;
 const n=random();
 if(typeof n!=='number'||!Number.isFinite(n)||n<0||n>=1)throw Error('Invalid random selection');
 return other[Math.floor(n*other.length)].sha256;
}

// Pick a symbol without inspecting any prices or future intervals.
export function randomHistoricalInstrument(symbols,current,random=Math.random) {
 if(!Array.isArray(symbols))return null;
 const available=symbols.filter(row=>typeof row.symbol==='string'&&row.symbol&&Number.isSafeInteger(row.count)&&row.count>0);
 const different=available.filter(row=>row.symbol!==current);
 const choices=different.length?different:available;
 if(!choices.length)return null;
 const n=random();
 if(typeof n!=='number'||!Number.isFinite(n)||n<0||n>=1)throw Error('Invalid random selection');
 return choices[Math.floor(n*choices.length)].symbol;
}

// A blind retry must stay on the selected symbol, with a real pinned session ID.
export function validBlindSessionList(sessions,symbol) {
 if(!Array.isArray(sessions)||typeof symbol!=='string'||!symbol)return false;
 const seen=new Set();
 for(const row of sessions){
  if(!row||row.symbol!==symbol||typeof row.sha256!=='string'||!/^[0-9a-f]{64}$/.test(row.sha256)||seen.has(row.sha256)||
    typeof row.exchange!=='string'||!row.exchange||
    !Number.isSafeInteger(row.openMs)||!Number.isSafeInteger(row.closeMs)||
    !Number.isFinite(new Date(row.openMs).getTime())||!Number.isFinite(new Date(row.closeMs).getTime())||
    row.closeMs<=row.openMs||row.closeMs-row.openMs>86400000)return false;
  seen.add(row.sha256);
 }
 return true;
}

// Use the same UTC opening date as the session selector and practice recap.
// Only catalog metadata is needed. Keep the current tape separate from matches.
export function filterSessionDates(sessions,{query='',from='',through=''}={}) {
 const valid=day=>/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&
  new Date(day).toISOString().slice(0,10)===day;
 const prefix=query.trim();
 if(prefix&&!/^\d{4}(-(?:0[1-9]|1[0-2]))?$/.test(prefix)&&!valid(prefix))
  return {matches:[],error:'Enter a year, month or date as YYYY, YYYY-MM or YYYY-MM-DD.'};
 if((from&&!valid(from))||(through&&!valid(through)))
  return {matches:[],error:'Use a valid date in YYYY-MM-DD format.'};
 if(from&&through&&from>through)
  return {matches:[],error:'The start date must be on or before the end date.'};
 const matches=sessions.filter(row=>{
  const day=new Date(row.openMs).toISOString().slice(0,10);
  return day.startsWith(prefix)&&(!from||day>=from)&&(!through||day<=through);
 });
 return {matches,error:''};
}
