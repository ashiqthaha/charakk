// The historical archive pins session boundaries as UTC milliseconds. Format
// those exact stamps in either UTC or America/New_York, including actual DST
// and shortened exchange sessions. This never advances the replay clock.
const eastern = new Intl.DateTimeFormat('en-US',{
 timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
});
const utc = new Intl.DateTimeFormat('en-US',{
 timeZone:'UTC',hour:'2-digit',minute:'2-digit',hourCycle:'h23',
});
export function historicalClock(ms,zone='ET'){
 if(zone==='elapsed'&&Number.isSafeInteger(ms)&&ms>=0&&ms<=86400000)return '+'+ms/60000+'m';
 if(!Number.isSafeInteger(ms)||!['ET','UTC'].includes(zone)||!Number.isFinite(new Date(ms).getTime()))return '—';
 return (zone==='ET'?eastern:utc).format(ms);
}
export function historicalWindow(openMs,closeMs,zone='ET'){
 if(!Number.isSafeInteger(openMs)||!Number.isSafeInteger(closeMs)||closeMs<=openMs)return null;
 const start=historicalClock(openMs,zone),end=historicalClock(closeMs,zone);
 return start==='—'||end==='—'?null:start+'–'+end+' '+zone;
}
