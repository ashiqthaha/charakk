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

// Independent, display-only IEX path. Never produce a lab Quote or an order price.
type IexSettings={CHARAKK_IEX_ENABLED?:string;CHARAKK_IEX_KEY?:string;CHARAKK_IEX_SECRET?:string};
const easternTime=new Intl.DateTimeFormat('en-GB',{timeZone:'America/New_York',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const priceOk=(v:number)=>Number.isFinite(v)&&v>0&&v<1e6;
function instant(s:string,now:number){
 const t=Date.parse(s);
 if(typeof s!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,9})?Z$/.test(s)||!Number.isFinite(t)||t>now||new Date(t).toISOString().slice(0,19)!==s.slice(0,19))throw Error('Invalid timestamp');
 return t;
}
export function regularWindow(now:number){
 const d=new Date(now),time=easternTime.format(d);
 const day=new Date(easternDay(d)+'T00:00:00Z').getUTCDay();
 return day>0&&day<6&&time>='09:30'&&time<'16:00';
}
async function loadIex(symbol:string,headers:Record<string,string>){
 const base='https://data.alpaca.markets/v2/stocks/'+symbol;
 async function request(path:string){
  const r=await fetch(base+path,{headers,redirect:'error',signal:AbortSignal.timeout(5000)});
  if(!r.ok)throw Error('IEX unavailable');
  return r.json();
 }
 const [snapshot,data]=await Promise.all([request('/snapshot?feed=iex'),request('/bars?feed=iex&timeframe=1Min&sort=desc&limit=17&adjustment=raw&start='+encodeURIComponent(new Date(Date.now()-7*86400000).toISOString()))]);
 const now=Date.now(),trade=snapshot.latestTrade,q=snapshot.latestQuote;
 if(snapshot.symbol!==symbol||data.symbol!==symbol||trade?.x!=='V'||!priceOk(trade.p)||!Array.isArray(data.bars)||data.bars.length>17)throw Error('Invalid snapshot');
 const at=instant(trade.t,now);
 const quote=q?.ax==='V'&&q?.bx==='V'&&priceOk(q.bp)&&priceOk(q.ap)&&q.ap>=q.bp?
  {bid:q.bp,ask:q.ap,at:instant(q.t,now)}:null;
 const bars:{date:string;open:number;high:number;low:number;close:number;volume:number;at:number}[]=[];
 let previous=Infinity;
 for(const b of data.bars){
  const t=instant(b.t,now);
  if(t>=previous||t%60000!==0||![b.o,b.h,b.l,b.c].every(priceOk)||b.l>Math.min(b.o,b.c)||b.h<Math.max(b.o,b.c)||!Number.isSafeInteger(b.v)||b.v<0)throw Error('Invalid bar');
  previous=t;
  if(t+60000>now||bars.length>=16)continue;
  const d=new Date(t);
  bars.push({date:easternDay(d)+' '+easternTime.format(d),open:b.o,high:b.h,low:b.l,close:b.c,volume:b.v,at:t});
 }
 return {symbol,at,last:trade.p,quote,bars:bars.reverse()};
}
export type MarketSnapshot={
 source:{provider:string;feed:string;coverage:string;currency:string;intervalSeconds:number};
 session:{regular:boolean;basis:string;zone:string};
 freshness:{asOf:number;tradeAgeSeconds:number;quoteAgeSeconds:number|null;barAgeSeconds:number|null;staleSeconds:number};
 symbol:string;last:number;at:number;
 quote:{bid:number;ask:number;at:number}|null;
 bars:{date:string;open:number;high:number;low:number;close:number;volume:number;at:number}[];
};
export function privateIex(env:IexSettings,verifiedOwnerMode:boolean){
 if(!verifiedOwnerMode||env.CHARAKK_IEX_ENABLED!=='true'||!env.CHARAKK_IEX_KEY?.trim()||!env.CHARAKK_IEX_SECRET?.trim())return null;
 const headers={'APCA-API-KEY-ID':env.CHARAKK_IEX_KEY,'APCA-API-SECRET-KEY':env.CHARAKK_IEX_SECRET};
 // Cache failures too. Five fixed symbols, at most two upstream GETs per symbol per 15 seconds.
 const cache=new Map<string,{until:number;result:ReturnType<typeof loadIex>}>();
 return async(symbol:string):Promise<MarketSnapshot>=>{
  if(!Object.hasOwn(dailySymbols,symbol))throw Error('Unsupported instrument');
  const entry=cache.get(symbol);
  const result=entry&&entry.until>Date.now()?entry.result:loadIex(symbol,headers);
  if(result!==entry?.result)cache.set(symbol,{until:Date.now()+15000,result});
  const value=await result,now=Date.now();
  const age=(at:number)=>Math.max(0,Math.floor((now-at)/1000));
  const lastBar=value.bars.at(-1);
  return {...value,
   source:{provider:'Alpaca Basic',feed:'IEX',coverage:'Single exchange',currency:'USD',intervalSeconds:60},
   session:{regular:regularWindow(now),basis:'Weekday schedule estimate',zone:'America/New_York'},
   freshness:{asOf:now,tradeAgeSeconds:age(value.at),quoteAgeSeconds:value.quote?age(value.quote.at):null,
    barAgeSeconds:lastBar?age(lastBar.at):null,staleSeconds:60}
  };
 };
}

// Fixed private research window. Never expose a general proxy or persist vendor data.
type HistoryBar={symbol:string;timestamp:string;open:number;high:number;low:number;close:number;volume:number;is_gap:boolean};
export function privateHistory(){
 let next=0;
 const cache=new Map<string,{expires:number;value:Awaited<ReturnType<typeof load>>}>();
 async function load(symbol:string,now:number){
  const today=easternDay(new Date(now));
  const start=new Date(Date.parse(today)-50*86400000).toISOString().slice(0,10);
  const end=new Date(Date.parse(today)-86400000).toISOString().slice(0,10);
  const query=new URLSearchParams({start,end,format:'json'});
  const response=await fetch('https://getmarkethistory.com/api/v1/bars/stocks/us/'+symbol+'/1d?'+query,{
   redirect:'error',signal:AbortSignal.timeout(10000)
  });
  if(response.status===429)throw Error('Cooldown');
  if(!response.ok)throw Error('Unavailable');
  const result=await response.json();
  if(!Array.isArray(result.bars)||!result.bars.length||result.bars.length>50||result.next_cursor)throw Error('Incomplete window');
  let prior='';
  const bars=result.bars.map((row:HistoryBar)=>{
   const {open,high,low,close,volume}=row;
   const time=instant(row.timestamp,now),day=new Date(time),date=easternDay(day);
   if(row.symbol!==symbol||row.is_gap!==false||time%60000||easternTime.format(day)!=='00:00'||
      date<=prior||date<start||date>end||[0,6].includes(new Date(date).getUTCDay())||
      ![open,high,low,close].every(priceOk)||high<Math.max(open,close)||low>Math.min(open,close)||
      !Number.isSafeInteger(volume)||volume<0)throw Error('Invalid history');
   prior=date;
   return {date,open,high,low,close,volume};
  });
  return {symbol,source:'Market History',kind:'historical',currency:'USD',zone:'America/New_York',
   adjustment:'raw',through:prior,asOf:now,bars:bars.slice(-16)};
 }
 return async(symbol:string)=>{
  if(!Object.hasOwn(dailySymbols,symbol))throw Error('Unsupported instrument');
  const now=Date.now(),entry=cache.get(symbol);
  if(entry&&entry.expires>now)return entry.value;
  if(now<next)throw Error('Cooldown');
  next=now+31000;
  const value=await load(symbol,now);
  cache.set(symbol,{expires:now+6*3600000,value});
  return value;
 };
}
