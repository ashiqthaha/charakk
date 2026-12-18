import {randomUUID} from 'node:crypto';
import {tenMinuteCandles} from './intraday-market.mjs';
import {qualification} from '../lib/qualification.mjs';

const minute=60000, openMs=Date.UTC(2026,11,17,14,30);
const companies=[['KITE','Kite Works',2000],['COVE','Cove Marine',3575],['MOSS','Moss Labs',1250],['LUME','Lume Glass',2680]];
const check=(ok,message)=>{if(!ok)throw Error(message);};

// Fixed fictional minute tape in cents, generated exclusively on the server.
// LUME has a deliberate reporting gap to exercise unavailable prices.
function sample([symbol,name,base],index){
 let close=base;
 const minutes=[];
 for(let i=0;i<390;i++){
  const open=close;
  close+=Math.round(4*Math.sin(i/14+index*2)+2*Math.cos(i/4+index)+(index===0?1:0));
  if(symbol==='LUME'&&i===35)continue;
  minutes.push({startMs:openMs+i*minute,open,close,high:Math.max(open,close)+3,
   low:Math.min(open,close)-2,volume:140+(i*67+index*89)%480});
 }
 return {symbol,name,minutes};
}
const tape=companies.map(sample);
export function sessionBars(minutes,duration){
 check([0,210,390].includes(duration),'Invalid sample session.');
 const closeMs=openMs+duration*minute;
 return duration?tenMinuteCandles(minutes,{openMs,closeMs},closeMs):[];
}
const frames=tape.map(({minutes,...company})=>({...company,bars:sessionBars(minutes,390)}));
const length=39;
function market(step){
 return frames.map(({symbol,name,bars})=>{
  const seen=bars.slice(0,step);
  const current=seen.at(-1);
  return {symbol,name,cents:current.complete?current.candle.close:null,
   bars:seen.filter(b=>b.complete).map(({endMs,candle})=>({...candle,
    date:'Sample '+new Date(endMs-5*3600000).toISOString().slice(11,16)}))};
 });
}
function initial(receipt=null){
 return {run:randomUUID(),rev:0,step:3,cash:50000,positions:{},receipt,last:null};
}
function snapshot(s){
 const quotes=market(s.step);
 const transferred=s.receipt?.run===s.run?s.receipt.amount:0;
 const marked=Object.keys(s.positions).every(symbol=>quotes.some(q=>q.symbol===symbol&&q.cents));
 const result=marked?qualification({cash:s.cash+transferred,deposits:50000,debt:0,positions:s.positions},quotes):null;
 return {...s,length,quotes,result};
}
function update(s,input){
 const {kind,symbol,shares}=input;
 const {quotes,result}=snapshot(s);
 if(kind==='restart')return initial(s.receipt);
 if(kind==='next'){
  check(s.step<length,'Replay complete.');
  s.step++;
 }else if(kind==='transfer'){
  check(!s.receipt&&result?.eligible,'Transfer unavailable.');
  check(Number.isSafeInteger(input.amount)&&input.amount>0&&input.amount<=s.cash,'Check settled cash.');
  // Both sides live in one owner row. A restart cannot mint a second credit.
  s.cash-=input.amount;
  s.receipt={run:s.run,amount:input.amount,request:input.id};
 }else{
  check(kind==='buy'||kind==='sell','Unknown action.');
  const price=quotes.find(q=>q.symbol===symbol)?.cents;
  check(price&&input.cents===price,'Price unavailable or changed.');
  check(Number.isSafeInteger(shares)&&shares>0&&shares<=10000,'Enter whole shares.');
  const units=shares*1000,held=s.positions[symbol]?.units??0,total=shares*price;
  const buy=kind==='buy';
  check(buy?s.cash>=total:held>=units,buy?'Insufficient cash.':'Insufficient shares.');
  s.cash+=buy?-total:total;
  const remaining=held+(buy?units:-units);
  if(remaining)s.positions[symbol]={units:remaining};
  else delete s.positions[symbol];
  s.last={kind,symbol,shares,price,step:s.step};
 }
 s.rev++;
 return s;
}

export function kalariStore(db){
 db.exec('CREATE TABLE IF NOT EXISTS kalari_sample_v1(owner TEXT PRIMARY KEY REFERENCES users(id), saved TEXT NOT NULL)');
 const read=db.prepare('SELECT saved FROM kalari_sample_v1 WHERE owner=?');
 const write=db.prepare('UPDATE kalari_sample_v1 SET saved=? WHERE owner=? AND saved=?');
 const create=db.prepare('INSERT OR IGNORE INTO kalari_sample_v1 VALUES(?,?)');
 return (owner,input=undefined)=>{
  let row=read.get(owner);
  if(!row){
   create.run(owner,JSON.stringify(initial()));
   row=read.get(owner);
  }
  const state=JSON.parse(row.saved);
  if(input===undefined)return [200,snapshot(state)];
  if(!input||typeof input!=='object')return [400,{error:'Expected an action.'}];
  const conflict=[409,{error:'Replay changed. Review the current price before trying again.'}];
  if(input.kind==='transfer'){
   if(typeof input.id!=='string'||!/^([a-f0-9-]{36})$/.test(input.id))return [400,{error:'Invalid transfer reference.'}];
   if(state.receipt?.request===input.id)
    return state.receipt.run===input.run&&state.receipt.amount===input.amount?[200,snapshot(state)]:conflict;
  }
  if(state.run!==input.run||state.rev!==input.rev)return conflict;
  let next;
  try{next=update(state,input);}catch(e){return [422,{error:e.message}];}
  if(!write.run(JSON.stringify(next),owner,row.saved).changes)return conflict;
  return [200,snapshot(next)];
 };
}
