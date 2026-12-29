// The four companies every part of the game trades: symbol, name, first price and what they do.
export const companies:[string,string,number,string][]=[['KITE','Kite Works',2000,'Delivery drones'],['COVE','Cove Marine',3575,'Ferries and ports'],
 ['MOSS','Moss Labs',1250,'Plant medicine'],['LUME','Lume Glass',2680,'Solar glass']];
// The first published year had its own five.
export const replaySymbols = { JOLT:'Jolt Mobility', LUMA:'Luma Systems', ROOT:'Root Foods', BOND:'Birch Utilities', WIDE:'Wide Market Basket' };
export const dailySymbols = { SPY:'S&P 500 ETF', QQQ:'Nasdaq-100 ETF', AAPL:'Apple', MSFT:'Microsoft', NVDA:'NVIDIA' };
export type Mode = 'replay'|'daily';
export type Quote = { symbol:string; name:string; cents:number; history:number[]; date:string };
type Entry = {id:string; label:string; amount:number; date:string; balance:number; profit?:number};
export type Position={units:number;cost:number;buys?:{units:number;price:number;date:string}[];incomplete?:boolean;plan?:{stop?:number;target?:number}};
export type Account = { season?:number; cash:number; deposits:number; debt:number; interest:number; day:number; positions:Record<string,Position>; log:Entry[]; ids:string[]; realized:number; lastDeposit:string };
// A year without a season replays the first published prices. Every later year draws its own.
export const initial = (season=1):Account => ({season,cash:50000,deposits:50000,debt:0,interest:0,day:1,positions:{},log:[],ids:[],realized:0,lastDeposit:''});
export const limit=252;
const replayKeys=Object.keys(replaySymbols);
const replayStart:Record<string,number>={JOLT:8875,LUMA:14245,ROOT:3840,BOND:5200,WIDE:10100};
// Price multiplier for symbol i in session k. Keep the sum's order: it fixes every replay price.
const factor=(i:number,k:number)=>1+Math.sin(k*(1.73+i*.11)+i*2.31)*[.028,.019,.013,.008,.011][i]+(k>=9&&k<=13?-.018:k>=29&&k<=31?.021:Math.cos(k*.36+i)*.004)+[.0018,.0013,.0008,.0005,.001][i];
// Integer-seeded generator. No Math.sin, so every engine draws the same numbers.
export function seeded(...parts:number[]){
 let h=2166136261;
 for(const p of parts)h=Math.imul(h^p,16777619)>>>0;
 return ()=>{
  h=(h+0x6D2B79F5)>>>0;
  let t=Math.imul(h^h>>>15,1|h);
  t=t+Math.imul(t^t>>>7,61|t)^t;
  return ((t^t>>>14)>>>0)/4294967296;
 };
}
const normal=(r:()=>number)=>(r()+r()+r()+r()-2)*1.7320508;
// Daily drift, share of the market's mood, own noise, size of a shock, pain in a slump. Ferries are calm. New medicine isn't.
const nature=[[.0012,.009,.018,.09,1.2],[.0007,.005,.009,.04,.7],[.0014,.008,.023,.12,1.3],[.0009,.007,.014,.06,1]];
// One day of a drawn year: a shared market mood, each company's own noise, rare shocks with a headline,
// and one slump that nobody announces. Yesterday says nothing about tomorrow.
function drawn(season:number,i:number,k:number){
 const [drift,share,noise,size,pain]=nature[i],mood=normal(seeded(211,season,k+100)),own=seeded(223,season,k+100,i),wobble=normal(own),shock=own();
 const start=40+Math.floor(seeded(227,season)()*150),slump=k>=start&&k<start+14?-.011*pain:0;
 const jump=shock<.014?(own()<.5?-1:1)*size*(.6+own()):0;
 return {move:1+drift+mood*share+wobble*noise+slump+jump,jump};
}
export const jumpOn=(season:number,company:number,day:number)=>drawn(season,company,day).jump;
// 30 sessions before the first one, worked backwards from the opening price, so day 1 already has a chart.
function path(day:number,start:number,least:number,step:(k:number)=>number){
 let p=start;
 const list=[p];
 for(let k=0;list.length<31;k--)list.unshift(Math.max(least,Math.round(list[0]/step(k))));
 for(let k=1;k<=day;k++){p=Math.max(least,Math.round(p*step(k)));list.push(p);}
 return list;
}
export function replayQuotes(day:number,season=0):Quote[] {
 const quote=(symbol:string,name:string,list:number[])=>({symbol,name,cents:list.at(-1)!,history:list.slice(-32),date:'Session '+String(day).padStart(3,'0')});
 if(!season)return replayKeys.map((symbol,i)=>quote(symbol,replaySymbols[symbol as keyof typeof replaySymbols],path(day,replayStart[symbol],400,k=>factor(i,k))));
 const paths=companies.map(([,,start],i)=>path(day,start,100,k=>drawn(season,i,k).move));
 // The basket is what it says: the same money in each of the four.
 const basket=paths[0].map((_,at)=>Math.round(2500*paths.reduce((sum,list,i)=>sum+list[at]/companies[i][2],0)));
 return [...companies.map(([symbol,name],i)=>quote(symbol,name,paths[i])),quote('WIDE','Wide Basket',basket)];
}
// The Sleeper splits the same money between the first four on day 1, then never looks again. In basis points.
export function sleeper(day:number,season=0){
 const first=replayQuotes(1,season),now=replayQuotes(day,season);
 return Math.round([0,1,2,3].reduce((sum,i)=>sum+now[i].cents/first[i].cents-1,0)*2500);
}
export type Action={kind:string;symbol?:string;quantity?:unknown;quoteCents?:unknown;stop?:number;target?:number;id:string};
function requireThat(ok:unknown,msg:string):asserts ok {if(!ok)throw new Error(msg);}
const dollars=(cents:number)=>'$'+(cents/100).toFixed(2);
// Which promise a price has reached, if any. The player decides what happens next.
export const reached=(p:Position|undefined,cents:number):'stop'|'target'|undefined=>
 p?.plan?.stop&&cents<=p.plan.stop?'stop':p?.plan?.target&&cents>=p.plan.target?'target':undefined;
export function apply(account:Account, mode:Mode, action:Action, quotes:Quote[], today:string):Account {
 if(account.ids.includes(action.id))return account;
 if(action.kind==='restart'){
  requireThat(mode==='replay','Only the simulator can start over.');
  const fresh=initial((account.season??0)+1);
  return {...fresh,ids:[action.id],log:[{id:action.id,label:'Started a new year with new prices',amount:0,date:'Session 001',balance:fresh.cash}]};
 }
 const a=structuredClone(account);
 const symbol=String(action.symbol??'');
 let label='',amount=0,profit:number|undefined;
 const date=mode==='replay'?'Session '+String(a.day).padStart(3,'0'):today;
 if(action.kind==='deposit'){
  requireThat(a.lastDeposit!==date,'You already added your virtual $50 for this '+(mode==='replay'?'session.':'day.'));
  a.lastDeposit=date; a.cash+=5000; a.deposits+=5000; amount=5000; label='Added $50';
 } else if(action.kind==='borrow'){
  requireThat(mode==='replay','Virtual loans are available in replay only.');
  requireThat(a.debt===0,'Repay the current loan before borrowing again.');
  a.cash+=10000;a.debt=10000;amount=10000;label='Borrowed $100';
 } else if(action.kind==='repay'){
  requireThat(mode==='replay'&&a.debt>0,'No loan to repay.');
  const payment=Math.min(a.debt,a.cash);
  requireThat(payment>0,'No practice cash available.');
  a.cash-=payment;a.debt-=payment;amount=-payment;label='Paid back '+dollars(payment);
 } else if(action.kind==='next'){
  requireThat(mode==='replay'&&a.day<limit,'This replay has reached its final session.');
  a.day++;
  const fee=a.debt===0?0:Math.ceil(a.debt*0.002);
  a.debt+=fee;a.interest+=fee;
  // An ordinary day is not worth a line. Otherwise a year of them would push the trades out.
  if(fee)label='Loan interest of '+dollars(fee)+' added to your debt';
 } else if(action.kind==='plan'){
  requireThat(Object.hasOwn(a.positions,symbol),'Choose an open position.');
  const p=a.positions[symbol],{stop,target}=action;
  for(const level of [stop,target])requireThat(level===undefined||(Number.isSafeInteger(level)&&level>0&&level<100000000),'Enter each level in positive dollars with up to two decimals.');
  requireThat(!stop||!target||stop<target,'Stop must be below target.');
  if(stop||target)p.plan={stop,target};else delete p.plan;
  label=stop||target?symbol+' plan: '+[stop&&'exit '+dollars(stop),target&&'goal '+dollars(target)].filter(Boolean).join(', '):symbol+' plan cleared';
 } else if(action.kind==='hold'){
  // Deciding not to sell at an exit or a goal. The level is spent, the rest of the plan stays.
  const p=a.positions[symbol],q=quotes.find(x=>x.symbol===symbol),level=q&&reached(p,q.cents);
  requireThat(level,'There is nothing to decide here.');
  const at=p.plan![level]!,rest={...p.plan};
  delete rest[level];
  if(rest.stop||rest.target)p.plan=rest;else delete p.plan;
  label=(level==='stop'?'Broke your word and held '+symbol+' past ':'Let '+symbol+' run past your goal of ')+dollars(at);
 } else if(action.kind==='buy'||action.kind==='sell'){
  const q=quotes.find(x=>x.symbol===symbol);
  requireThat(q,'That symbol does not have an available practice quote.');
  requireThat(action.quoteCents===q.cents,'The practice price changed. Review the new quote and try again.');
  requireThat(typeof action.quantity==='string'&&/^\d{1,5}(\.\d{1,3})?$/.test(action.quantity),'Enter shares with up to three decimals, e.g. 0.5.');
  const units=Math.round(Number(action.quantity)*1000);
  requireThat(units>=1&&units<=10000000,'Enter 0.001 to 10,000 shares.');
  const p=a.positions[symbol]??{units:0,cost:0};
  const value=action.kind==='buy'?Math.ceil(q.cents*units/1000):Math.floor(q.cents*units/1000);
  requireThat(value>=1,'Trade amount must be at least one cent.');
  if(action.kind==='buy'){
   requireThat(a.cash>=value,'Not enough virtual cash for this trade.');
   const {stop}=action;
   requireThat(stop===undefined||(Number.isSafeInteger(stop)&&stop>0&&stop<q.cents&&stop<(p.plan?.target??Infinity)),'Your exit must be below the price.');
   // Preserve only known executions for this open position. Never infer older fills from rounded cash.
   const buys=[{units,price:q.cents,date:q.date},...(p.buys??[])];
   a.positions[symbol]={...p,units:p.units+units,cost:p.cost+value,buys:buys.slice(0,50),
    incomplete:!!p.incomplete||(!p.buys&&p.units>0)||buys.length>50,...(stop?{plan:{...p.plan,stop}}:{})};
   a.cash-=value;amount=-value;label='Bought '+units/1000+' '+symbol+' at '+dollars(q.cents);
  } else {
   requireThat(p.units>=units,'You don’t own that many shares.');
   const basis=Math.round(p.cost*units/p.units);profit=value-basis;a.realized+=profit;
   if(units===p.units) delete a.positions[symbol]; else a.positions[symbol]={...p,units:p.units-units,cost:p.cost-basis};
   a.cash+=value;amount=value;label='Sold '+units/1000+' '+symbol+' at '+dollars(q.cents);
  }
 } else throw new Error('Unknown action.');
 a.ids=[...a.ids.slice(-255),action.id];
 if(label)a.log=[{id:action.id,label,amount,date,balance:a.cash,...(profit===undefined?{}:{profit})},...a.log].slice(0,150);
 return a;
}
