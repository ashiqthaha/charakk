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
