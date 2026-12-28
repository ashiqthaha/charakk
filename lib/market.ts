import {dailySymbols,type Quote} from './lab.ts';
type Settings = { ALPACA_DATA_KEY?:string; ALPACA_DATA_SECRET?:string; CHARAKK_MARKET_ENABLED?:string };
let memo:{expires:number;quotes:Quote[]}|undefined;
export const dailyConfigured=(env:Settings)=>env.CHARAKK_MARKET_ENABLED==='true'&&!!env.ALPACA_DATA_KEY&&!!env.ALPACA_DATA_SECRET;
export function easternDay(date=new Date()) {
 return new Intl.DateTimeFormat('en-CA',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
}
export async function market(env:Settings):Promise<{quotes:Quote[];status:string}>{
 if(!dailyConfigured(env))return {quotes:[],status:'Daily closes are not connected. Replay is ready now.'};
 if(memo&&memo.expires>Date.now())return {quotes:memo.quotes,status:'Alpaca · completed daily bars · not real-time'};
 const keys=Object.keys(dailySymbols);
 const now=new Date();
 const end=new Date(now.getTime()-20*60*1000);
 const start=new Date(now.getTime()-45*86400000);
 const params=new URLSearchParams({symbols:keys.join(','),timeframe:'1Day',start:start.toISOString(),end:end.toISOString(),feed:'sip',adjustment:'raw',limit:'1000'});
 try{
  const res=await fetch('https://data.alpaca.markets/v2/stocks/bars?'+params,{headers:{'APCA-API-KEY-ID':env.ALPACA_DATA_KEY,'APCA-API-SECRET-KEY':env.ALPACA_DATA_SECRET},signal:AbortSignal.timeout(5500)});
  if(!res.ok)throw Error('source unavailable');
  const data=await res.json() as {bars?:Record<string,Array<{t:string;c:number}>>};
  const today=easternDay(now);
  const hhmm=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(now);
  const quotes=keys.flatMap(symbol=>{
   const bars=(data.bars?.[symbol]??[]).filter(x=>typeof x.t==='string'&&Number.isFinite(Date.parse(x.t))&&Number.isFinite(x.c)&&x.c>0&&x.c<1000000)
    .map(x=>({date:easternDay(new Date(x.t)),cents:Math.round(x.c*100)}))
    .filter(x=>(x.date<today||(x.date===today&&hhmm>='16:30'))&&x.cents>0).sort((a,b)=>a.date.localeCompare(b.date)).slice(-32);
   const last=bars.at(-1);
   if(!last||Date.parse(today)-Date.parse(last.date)>7*86400000)return [];
   return [{symbol,name:dailySymbols[symbol as keyof typeof dailySymbols],...last,history:bars.map(x=>x.cents)}];
  });
  if(!quotes.length)throw Error('no completed bars');
  memo={quotes,expires:Date.now()+2*60*1000};
  return {quotes,status:'Alpaca · completed daily bars · not real-time'};
 }catch{return {quotes:[],status:'Daily source unavailable. Daily trades are disabled; replay still works.'};}
}
