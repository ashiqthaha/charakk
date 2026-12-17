import {easternDay} from './market.ts';

export type DailyBar={date:string;symbol:string;open:number;high:number;low:number;close:number;volume?:number};
export const maxBytes=1024*1024;

// Strict, unquoted CSV. Session dates are exchange-local calendar labels.
export function parseDaily(csv:string,now=new Date()):DailyBar[]{
 if(csv.length>maxBytes)throw Error('Choose a file up to 1 MiB.');
 const [header,...rows]=csv.trim().split(/\r?\n/);
 const fields=header.toLowerCase().split(',').map(x=>x.trim());
 const required=['symbol','date','open','high','low','close'];
 if(!required.every(k=>fields.includes(k))||new Set(fields).size!==fields.length||
    fields.some(k=>!required.includes(k)&&k!=='volume'))
  throw Error('Use symbol, date, open, high, low, close and optional volume columns.');
 if(!rows.length||rows.length>10000)throw Error('Include 1 to 10,000 daily rows.');
 const today=easternDay(now),bars:DailyBar[]=[];
 for(const row of rows){
  const cells=row.split(',').map(v=>v.trim());
  const fail=(why:string)=>{throw Error('Row '+(bars.length+2)+' — '+why);};
  if(cells.length!==fields.length)fail('Check the number of fields.');
  const get=(k:string)=>cells[fields.indexOf(k)];
  const symbol=get('symbol'),date=get('date');
  if(!/^[A-Z][A-Z0-9]{0,7}([.-][A-Z0-9]{1,3})?$/.test(symbol)||(bars.length&&bars[0].symbol!==symbol))
   fail('Use one uppercase ticker throughout.');
  const day=new Date(date+'T00:00:00Z');
  if(!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(+day)||day.toISOString().slice(0,10)!==date||
     date<'1900-01-01'||date>=today||[0,6].includes(day.getUTCDay()))
   fail('Use a past New York weekday in YYYY-MM-DD format.');
  if(bars.length&&bars[bars.length-1].date>=date)fail('Use unique dates, oldest first.');
  const [open,high,low,close]=required.slice(2).map(k=>{
   const s=get(k);
   if(!/^\d{1,6}(\.\d{1,6})?$/.test(s)||Number(s)<=0)fail('Use positive USD prices below one million with up to six decimals.');
   return Number(s);
  });
  if(low>Math.min(open,close)||high<Math.max(open,close))fail('Low and high must contain both open and close.');
  const v=get('volume');
  if(v!==undefined&&(!/^\d+$/.test(v)||!Number.isSafeInteger(Number(v))))fail('Volume must be a nonnegative whole number.');
  bars.push({symbol,date,open,high,low,close,volume:v===undefined?undefined:Number(v)});
 }
 return bars;
}

export function visibleDays(bars:DailyBar[],count:number){
 if(!Number.isInteger(count)||count<1||count>bars.length)throw Error('Invalid replay position.');
 return bars.slice(Math.max(0,count-16),count);
}
