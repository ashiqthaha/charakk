// Invented daily closes for the browser tests, loaded before the server. No request leaves the machine.
globalThis.fetch=async url=>{
 const at=new URL(url);
 if(at.origin!=='https://data.alpaca.markets'||at.pathname!=='/v2/stocks/bars'||at.searchParams.get('timeframe')!=='1Day')throw Error('Unexpected request');
 const bars={},end=Date.parse(at.searchParams.get('end').slice(0,10)+'T05:00:00Z');
 at.searchParams.get('symbols').split(',').forEach((symbol,i)=>{
  bars[symbol]=[];
  for(let k=40;k>0;k--){
   const day=new Date(end-k*86400000);
   if(![0,6].includes(day.getUTCDay()))bars[symbol].push({t:day.toISOString(),c:100+i*50+Math.round(Math.sin(k)*300)/100});
  }
 });
 return Response.json({bars});
};
