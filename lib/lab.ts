export const replaySymbols = { JOLT:'Jolt Mobility', LUMA:'Luma Systems', ROOT:'Root Foods', BOND:'Birch Utilities', WIDE:'Wide Market Basket' };
export const dailySymbols = { SPY:'S&P 500 ETF', QQQ:'Nasdaq-100 ETF', AAPL:'Apple', MSFT:'Microsoft', NVDA:'NVIDIA' };
export type Mode = 'replay'|'daily';
export type Quote = { symbol:string; name:string; cents:number; history:number[]; date:string };
type Entry = {id:string; label:string; amount:number; date:string; balance:number};
export type Position={units:number;cost:number;buys?:{units:number;price:number;date:string}[];incomplete?:boolean;plan?:{stop?:number;target?:number}};
export type Account = { season?:number; cash:number; deposits:number; debt:number; interest:number; day:number; positions:Record<string,Position>; log:Entry[]; ids:string[]; realized:number; lastDeposit:string };
// A year without a season replays the first published prices. Every later year draws its own.
export const initial = (season=1):Account => ({season,cash:50000,deposits:50000,debt:0,interest:0,day:1,positions:{},log:[],ids:[],realized:0,lastDeposit:''});
export const limit=252;
const replayKeys=Object.keys(replaySymbols);
export const replayStart:Record<string,number>={JOLT:8875,LUMA:14245,ROOT:3840,BOND:5200,WIDE:10100};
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
// One session of a drawn year: a shared market mood, each company's own noise, rare shocks,
// and one slump that nobody announces. Yesterday says nothing about tomorrow.
function drawn(season:number,i:number,k:number){
 const mood=normal(seeded(211,season,k+100)),own=seeded(223,season,k+100,i),noise=normal(own),shock=own();
 const start=40+Math.floor(seeded(227,season)()*150),slump=k>=start&&k<start+14?-.011:0;
 const jump=shock<.014?(own()<.5?-1:1)*[.11,.09,.06,.03,.02][i]*(.6+own()):0;
 return 1+[.0014,.0012,.001,.0005,.001][i]+mood*[.009,.008,.006,.004,.007][i]+noise*[.022,.016,.011,.006,.003][i]+slump*[1.4,1.2,.8,.5,1][i]+jump;
}
export function replayQuotes(day:number,season=0):Quote[] {
 const step=(i:number,k:number)=>season?drawn(season,i,k):factor(i,k);
 return replayKeys.map((symbol,i)=>{
  // 30 sessions before the replay starts, worked backwards from the opening price, so session 1 already has a chart.
  let p=replayStart[symbol];
  const history=[p];
  for(let k=0;history.length<31;k--)history.unshift(Math.max(400,Math.round(history[0]/step(i,k))));
  for(let k=1;k<=day;k++){p=Math.max(400,Math.round(p*step(i,k)));history.push(p);}
  return {symbol,name:replaySymbols[symbol as keyof typeof replaySymbols],cents:p,history:history.slice(-32),date:'Session '+String(day).padStart(3,'0')};
 });
}
export type Action={kind:string;symbol?:string;quantity?:unknown;quoteCents?:unknown;stop?:number;target?:number;id:string};
function requireThat(ok:unknown,msg:string):asserts ok {if(!ok)throw new Error(msg);}
export function apply(account:Account, mode:Mode, action:Action, quotes:Quote[], today:string):Account {
 if(account.ids.includes(action.id))return account;
 if(action.kind==='restart'){
  requireThat(mode==='replay','Only the simulator can start over.');
  const fresh=initial((account.season??0)+1);
  return {...fresh,ids:[action.id],log:[{id:action.id,label:'Started a new year with new prices',amount:0,date:'Session 001',balance:fresh.cash}]};
 }
 const a=structuredClone(account);
 const symbol=String(action.symbol??'');
 let label='',amount=0;
 const date=mode==='replay'?'Session '+String(a.day).padStart(3,'0'):today;
 if(action.kind==='deposit'){
  requireThat(a.lastDeposit!==date,'You already added your virtual $50 for this '+(mode==='replay'?'session.':'day.'));
  a.lastDeposit=date; a.cash+=5000; a.deposits+=5000; amount=5000; label='Virtual contribution';
 } else if(action.kind==='borrow'){
  requireThat(mode==='replay','Virtual loans are available in replay only.');
  requireThat(a.debt===0,'Repay the current loan before borrowing again.');
  a.cash+=10000;a.debt=10000;amount=10000;label='Virtual loan opened';
 } else if(action.kind==='repay'){
  requireThat(mode==='replay'&&a.debt>0,'No loan to repay.');
  const payment=Math.min(a.debt,a.cash);
  requireThat(payment>0,'No practice cash available.');
  a.cash-=payment;a.debt-=payment;amount=-payment;label='Virtual loan repayment';
 } else if(action.kind==='next'){
  requireThat(mode==='replay'&&a.day<limit,'This replay has reached its final session.');
  a.day++;
  const fee=a.debt===0?0:Math.ceil(a.debt*0.002);
  a.debt+=fee;a.interest+=fee;amount=0;
  label='Advanced to session '+a.day+(fee?' · virtual interest $'+(fee/100).toFixed(2):'');
 } else if(action.kind==='plan'){
  requireThat(Object.hasOwn(a.positions,symbol),'Choose an open position.');
  const p=a.positions[symbol],{stop,target}=action;
  for(const level of [stop,target])requireThat(level===undefined||(Number.isSafeInteger(level)&&level>0&&level<100000000),'Enter each level in positive dollars with up to two decimals.');
  requireThat(!stop||!target||stop<target,'Stop must be below target.');
  if(stop||target)p.plan={stop,target};else delete p.plan;
  label=symbol+((stop||target)?' exit plan saved':' exit plan cleared');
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
   // Preserve only known executions for this open position. Never infer older fills from rounded cash.
   const buys=[{units,price:q.cents,date:q.date},...(p.buys??[])];
   a.positions[symbol]={...p,units:p.units+units,cost:p.cost+value,buys:buys.slice(0,50),
    incomplete:!!p.incomplete||(!p.buys&&p.units>0)||buys.length>50};
   a.cash-=value;amount=-value;label='Bought '+units/1000+' '+symbol;
  } else {
   requireThat(p.units>=units,'You don’t own that many shares.');
   const basis=Math.round(p.cost*units/p.units);a.realized+=value-basis;
   if(units===p.units) delete a.positions[symbol]; else a.positions[symbol]={...p,units:p.units-units,cost:p.cost-basis};
   a.cash+=value;amount=value;label='Sold '+units/1000+' '+symbol;
  }
 } else throw new Error('Unknown action.');
 a.ids=[...a.ids.slice(-255),action.id];
 a.log=[{id:action.id,label,amount,date,balance:a.cash},...a.log].slice(0,150);
 return a;
}
