// Loaded only by the isolated browser rehearsal, after the Access fixture.
const previous=globalThis.fetch;
globalThis.fetch=async(url,options)=>{
 const parsed=new URL(url);
 if(parsed.origin!=='https://data.alpaca.markets')return previous(url,options);
 if(parsed.searchParams.get('feed')!=='iex'||options.redirect!=='error'||options.method)throw Error('Unexpected request');
 const [,version,stocks,symbol,endpoint]=parsed.pathname.split('/');
 if(version!=='v2'||stocks!=='stocks'||symbol==='MSFT')return new Response(null,{status:503});
 const now=Date.now(),t=new Date(now-(symbol==='SPY'?180000:1000)).toISOString();
 if(endpoint==='snapshot')return Response.json({symbol,latestTrade:{x:'V',p:51.55,t},latestQuote:{ax:'V',bx:'V',ap:51.56,bp:51.54,t}});
 if(endpoint!=='bars')throw Error('Unexpected endpoint');
 const bars=Array.from({length:17},(_,i)=>{
  const o=51.5-i*.09+Math.sin(i)*.42,c=o+Math.cos(i)*.24;
  return {o,c,h:Math.max(o,c)+.1,l:Math.min(o,c)-.1,v:120+i*9,t:new Date(Math.floor(now/60000)*60000-i*60000).toISOString()};
 });
 return Response.json({symbol,bars});
};
