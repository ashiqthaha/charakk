import {arenaStore,entryDays} from './arena.mjs';
import {randomUUID} from 'node:crypto';
import {paperBasis} from '../lib/paper-basis.mjs';
import {qualification} from '../lib/qualification.mjs';
import {about,dayKey,dayNumber,dayTape,nextDay} from './kalari-days.mjs';
import {debrief,tapes} from './kalari-tapes.mjs';
export {yearNews} from './kalari-days.mjs';

const check=(ok,message)=>{if(!ok)throw Error(message);};
// Published prices for any saved key: an endless day, or one of the first five samples.
const source=key=>dayTape(key)?.quotes??(Object.hasOwn(tapes,key)?tapes[key]:null);
function market(step,tape){
 return source(tape).map(({symbol,name,bars})=>{
  const seen=bars.slice(0,step);
  const current=seen.at(-1);
  return {symbol,name,about:about[symbol],cents:current.complete?current.candle.close:null,
   bars:seen.filter(b=>b.complete).map(({endMs,candle})=>({...candle,
    date:'Sample '+new Date(endMs-5*3600000).toISOString().slice(11,16)}))};
 });
}
function initial(receipt,tape,practice=false){
 return {tape,run:randomUUID(),rev:0,step:3,cash:50000,positions:{},receipt,last:null,
  ...(dayNumber(tape)?{practice,trades:[],calls:[]}:{})};
}

// Four habits decide whether a day is clean. Profit never does.
const riskLimit=1000, reasons=['trend','news','dip','feeling'];
function habits(trades){
 const buys=trades.filter(t=>t.kind==='buy');
 return buys.length?{exit:buys.every(t=>t.exit),size:buys.every(t=>t.risk<=riskLimit),
  word:!trades.some(t=>t.kind==='hold'),why:buys.every(t=>t.why!=='feeling')}:null;
}
const atExit=(position,price)=>!!position?.exit&&!position.broken&&price<=position.exit;
// A guess about a headline is judged one simulated hour later.
function judge(day,{step,symbol},now){
 const until=Math.min(step+6,day.length);
 if(now<until)return {};
 const moves=day.quotes.filter(q=>!symbol||q.symbol===symbol)
  .map(({bars})=>bars[until-1].candle.close/bars[step-1].candle.close-1);
 const move=Math.round(moves.reduce((sum,m)=>sum+m,0)/moves.length*10000);
 return {move,result:move>100?'up':move<-100?'down':'flat'};
}
// Everything a player may know at this step, and nothing later.
function known(s,day,quotes){
 const price=symbol=>quotes.find(q=>q.symbol===symbol).cents;
 return {day:dayNumber(s.tape),brief:day.brief,
  news:day.events.filter(e=>e.step<=s.step).map(({step,symbol,text})=>({step,symbol,text})),
  calls:s.calls.map(c=>({...c,...judge(day,c,s.step)})),habits:habits(s.trades),
  hit:Object.keys(s.positions).filter(symbol=>atExit(s.positions[symbol],price(symbol))),
  // The same money split equally between all four at the first price, then left alone.
  hold:Math.round(day.quotes.reduce((sum,{symbol,bars})=>sum+price(symbol)/bars[2].candle.close-1,0)*2500)};
}
function snapshot(s){
 const tape=s.tape??'A',day=dayTape(tape),length=source(tape)[0].bars.length;
 const quotes=market(s.step,tape);
 const transferred=s.receipt?.run===s.run?s.receipt.amount:0;
 const marked=Object.keys(s.positions).every(symbol=>quotes.some(q=>q.symbol===symbol&&q.cents));
 const result=marked?qualification({cash:s.cash+transferred,deposits:50000,debt:0,positions:s.positions},quotes):null;
 return {...s,tape,length,quotes,result,...(day?known(s,day,quotes):{})};
}

function update(s,input){
 const {kind,symbol,shares}=input,view=snapshot(s),{length,tape}=view,day=dayNumber(tape);
 if(kind==='new'||kind==='restart'){
  // Going back over a day is practice. Only a first attempt counts.
  if(day&&kind==='restart')return initial(s.receipt,tape,s.practice||s.step>3||s.trades.length>0);
  check(!day||s.practice||s.step===length||!s.trades.length,'Finish this day first.');
  return initial(s.receipt,dayKey(day?nextDay(day):1));
 }
 check(s.step<length,'Replay complete.');
 check(kind!=='transfer','Transfers are paused while Ankathattu is locked.');
 if(kind==='next'){
  check(!view.hit?.length,'Your exit in '+view.hit?.[0]+' was reached. Sell, or choose to hold.');
  s.step++;
 }else if(day&&kind==='call'){
  const event=view.news.find(e=>e.step===s.step);
  check(event&&!s.calls.some(c=>c.step===s.step),'There is no new headline to judge.');
  check(['up','flat','down'].includes(input.call),'Choose up, flat or down.');
  s.calls.push({step:s.step,symbol:event.symbol,call:input.call});
 }else{
  check(kind==='buy'||kind==='sell'||day&&(kind==='exit'||kind==='hold'),'Unknown action.');
  const price=view.quotes.find(q=>q.symbol===symbol)?.cents;
  check(price,'Price unavailable.');
  if(kind==='exit'||kind==='hold')promise(s,input,price);
  else fill(s,input,price,day);
 }
 s.rev++;
 return s;
}
function promise(s,{kind,symbol,exit},price){
 const position=s.positions[symbol];
 check(position,'You do not own '+symbol+'.');
 if(kind==='hold'){
  check(atExit(position,price),'Your exit has not been reached.');
  position.broken=true;
  s.trades.push({kind,step:s.step,symbol,price,exit:position.exit});
  return;
 }
 check(Number.isSafeInteger(exit)&&exit>0&&exit<price,'An exit must be below the current price.');
 check(exit>(position.exit??0),'An exit may move up, never down.');
 position.exit=exit;
 delete position.broken;
}
function fill(s,{kind,symbol,shares,exit,why},price,day){
 check(Number.isSafeInteger(shares)&&shares>0&&shares<=10000,'Enter whole shares.');
 const prior=s.positions[symbol],units=shares*1000,held=prior?.units??0,total=shares*price;
 const buy=kind==='buy';
 check(buy?s.cash>=total:held>=units,buy?'Insufficient cash.':'Insufficient shares.');
 const remaining=held+(buy?units:-units);
 if(day){
  check(s.trades.length<150||remaining===0,'That is enough orders for one day.');
  const spent=prior?.cost??0,entry={kind,step:s.step,symbol,shares,price};
  if(buy){
   check(reasons.includes(why),'Pick a reason first.');
   check(exit===undefined||Number.isSafeInteger(exit)&&exit>0&&exit<price,'An exit must be below the current price.');
   check(!atExit(prior,price),'Your exit in '+symbol+' was reached. Sell, or choose to hold.');
   const line=Math.max(exit??0,prior?.exit??0),cost=spent+total;
   // What the whole position loses if it is sold exactly at its exit.
   s.trades.push({...entry,exit:line||null,why,risk:Math.max(0,cost-remaining/1000*line)});
   s.positions[symbol]={units:remaining,cost,exit:line||null,why};
  }else{
   const cost=Math.round(spent*units/held);
   s.trades.push({...entry,why:prior.why,profit:total-cost,...(atExit(prior,price)?{kept:true}:{})});
   s.positions[symbol]={...prior,units:remaining,cost:spent-cost};
  }
 }else{
  s.positions[symbol]={units:remaining};
  s.last={kind,symbol,shares,price,step:s.step,review:paperBasis(s.last,symbol,held/1000,kind,shares,price)};
 }
 if(!remaining)delete s.positions[symbol];
 s.cash+=buy?-total:total;
}

function summary(view,round,legacy){
 const {run,tape,step,cash,positions,result,receipt,day,practice,trades,calls,hold}=view;
 const withdrawn=receipt?.run===run?receipt.amount:0;
 return {round,run,tape,step,cash,positions,result,withdrawn,
  ...(debrief[tape]?{debrief:debrief[tape]}:{}),
  ...(day?{day,practice,trades,calls,hold,habits:view.habits,
   clean:!practice&&!!view.habits&&Object.values(view.habits).every(Boolean)}:{}),
  equity:result?result.netCents-withdrawn:null,
  missing:Object.keys(positions).filter(symbol=>!view.quotes.some(q=>q.symbol===symbol&&q.cents)),
  finishedAt:legacy?null:new Date().toISOString()};
}
// What a holding was worth when its day closed.
function closing(day,step,symbol,p){
 const price=day.quotes.find(q=>q.symbol===symbol).bars[step-1].candle.close;
 return {...p,price,profit:p.units/1000*price-p.cost};
}
// The archive keeps what the player did. The story comes from the published day.
function told(final){
 const day=dayTape(final.tape);
 return day?{...final,kind:day.kind,title:day.title,takeaway:day.takeaway,star:day.star,news:day.events,
  positions:Object.fromEntries(Object.entries(final.positions).map(([symbol,p])=>[symbol,closing(day,final.step,symbol,p)]))}:final;
}

// Rebuild each final mark from the server tape, including coverage checks.
// Missing marks block both settlement and a cash-only claim.
function finalMarks(v){
 const earned=v.clean===undefined?v.result?.eligible&&v.equity>=55000:v.clean===true&&v.practice===false;
 if(!earned||v.step!==source(v.tape)?.[0].bars.length||
    v.withdrawn!==0||v.missing.length||!Number.isSafeInteger(v.cash)||v.cash<0)return null;
 const quotes=market(v.step,v.tape),marks=[];
 let equity=v.cash;
 for(const [symbol,{units}] of Object.entries(v.positions)){
  const price=quotes.find(q=>q.symbol===symbol)?.cents;
  if(!price||!Number.isSafeInteger(units)||units<=0||units%1000)return null;
  marks.push({symbol,price,shares:units/1000});
  equity+=price*(units/1000);
 }
 return Number.isSafeInteger(equity)&&equity===v.equity&&equity===v.result?.netCents?marks:null;
}

const fields=new Map([['arena',['action']],['buy',['symbol','shares','exit','why']],['sell',['symbol','shares']],
 ['exit',['symbol','exit']],['hold',['symbol']],['call',['call']]]);
export function kalariStore(db,config={},clock=Date.now){
 db.exec(`
  CREATE TABLE IF NOT EXISTS kalari_sample_v1(owner TEXT PRIMARY KEY REFERENCES users(id), saved TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS kalari_rounds(
   owner TEXT NOT NULL REFERENCES users(id), round INTEGER NOT NULL, run TEXT NOT NULL, saved TEXT NOT NULL,
   PRIMARY KEY(owner,round), UNIQUE(owner,run));
  CREATE TRIGGER IF NOT EXISTS kalari_no_edit BEFORE UPDATE ON kalari_rounds
   BEGIN SELECT RAISE(ABORT,'Completed round'); END;
  CREATE TRIGGER IF NOT EXISTS kalari_no_delete BEFORE DELETE ON kalari_rounds
   BEGIN SELECT RAISE(ABORT,'Completed round'); END;
 `);
 const enabled=config.CHARAKK_SYNTHETIC_ARENA==='paper'&&config.CHARAKK_MARKET_ENABLED!=='true'&&
  config.CHARAKK_IEX_ENABLED!=='true'&&!config.CHARAKK_HISTORY_OWNER&&!config.CHARAKK_ACCESS_OWNER&&!config.CHARAKK_NATIVE_AUTH;
 const arena=enabled?arenaStore(db,finalMarks):null;
 const read=db.prepare('SELECT saved FROM kalari_sample_v1 WHERE owner=?');
 const write=db.prepare('UPDATE kalari_sample_v1 SET saved=? WHERE owner=? AND saved=?');
 const create=db.prepare('INSERT INTO kalari_sample_v1 VALUES(?,?)');
 const find=db.prepare('SELECT saved FROM kalari_rounds WHERE owner=? AND run=?');
 const number=db.prepare('SELECT coalesce(max(round),0)+1 AS n FROM kalari_rounds WHERE owner=?');
 const archive=db.prepare('INSERT INTO kalari_rounds(owner,round,run,saved) VALUES(?,?,?,?)');
 const page=db.prepare('SELECT saved FROM kalari_rounds WHERE owner=? AND round<? ORDER BY round DESC LIMIT 6');
 const every=db.prepare("SELECT saved FROM kalari_rounds WHERE owner=? AND json_extract(saved,'$.practice')=0 ORDER BY round");
 const tally=db.prepare(`SELECT count(*) AS days,coalesce(sum(json_extract(saved,'$.clean')),0) AS clean
  FROM kalari_rounds WHERE owner=? AND json_extract(saved,'$.practice')=0`);
 function finish(owner,v,legacy){
  if(v.step!==v.length)return v;
  // A pre-upgrade run may already be on the final step. Preserve its last
  // saved portfolio without guessing the original completion time.
  const stored=legacy&&find.get(owner,v.run);
  const final=stored?JSON.parse(stored.saved):summary(v,number.get(owner).n,legacy);
  if(!stored)archive.run(owner,final.round,v.run,JSON.stringify(final));
  const tomorrow=v.day&&nextDay(v.day);
  return {...v,result:final.result,final:told(final),
   ...(tomorrow?{tomorrow:{day:tomorrow,brief:dayTape(dayKey(tomorrow)).brief}}:{})};
 }
 function action(owner,input,now){
  let row=read.get(owner);
  if(!row){
   create.run(owner,JSON.stringify(initial(null,dayKey(1))));
   row=read.get(owner);
  }
  let state=JSON.parse(row.saved);
  // An untouched first-generation session gives way to the training days.
  if(!dayNumber(state.tape)&&state.rev===0&&state.step===3){
   state=initial(state.receipt,dayKey(1));
   write.run(JSON.stringify(state),owner,row.saved);
   row=read.get(owner);
  }
  const current=finish(owner,snapshot(state),true);
  if(input===undefined)return [200,current];
  if(!input||typeof input!=='object')return [400,{error:'Expected an action.'}];
  const conflict=[409,{error:'Something changed. Check the current price, then try again.'}];
  // The reviewed run and revision pin a server-owned price and cursor.
  if(Object.keys(input).some(k=>!['kind','run','rev',...(fields.get(input.kind)??[])].includes(k)))
   return [422,{error:'Unexpected practice field.'}];
  if(input.kind==='arena'){
   if(!arena||!input.action||!arena.act(owner,current,input.action,now))return conflict;
   return [200,current];
  }
  if(state.run!==input.run||state.rev!==input.rev)return conflict;
  let next;
  try{next=update(state,input);}catch(e){return [422,{error:e.message}];}
  if(!write.run(JSON.stringify(next),owner,row.saved).changes)return conflict;
  return [200,finish(owner,snapshot(next),false)];
 }
 function store(owner,input){
  db.exec('BEGIN IMMEDIATE');
  try{
   const now=clock(),reply=action(owner,input,now),[status,v]=reply;
   if(status===200){
    v.path={...tally.get(owner),...(arena?{entry:entryDays}:{})};
    if(arena)v.arena=arena.view(owner,v,now);
    // Keep scenario identity and debrief server-side until the close.
    if(!v.final&&(v.day||debrief[v.tape]))delete v.tape;
   }
   db.exec('COMMIT');
   return reply;
  }catch(e){db.exec('ROLLBACK');throw e;}
 }
 if(arena)store.sweep=()=>{
  db.exec('BEGIN IMMEDIATE');
  try{arena.sweep(clock());db.exec('COMMIT');}
  catch(e){db.exec('ROLLBACK');throw e;}
 };
 store.rounds=(owner,before=Number.MAX_SAFE_INTEGER)=>{
  const items=page.all(owner,before).map(row=>JSON.parse(row.saved));
  return {rounds:items.slice(0,5).map(told),before:items.length>5?items[4].round:null};
 };
 // What a player's own days say about them. Practice never counts.
 store.record=owner=>{
  const rounds=every.all(owner).map(row=>JSON.parse(row.saved));
  const why=Object.fromEntries(reasons.map(r=>[r,{trades:0,wins:0,profit:0}]));
  const total={days:rounds.length,clean:0,traded:0,ahead:0,kept:0,broken:0,calls:0,right:0,wins:[0,0],losses:[0,0]},kinds={};
  for(const v of rounds){
   const day=dayTape(v.tape);
   total.clean+=Number(v.clean);
   if(v.habits){total.traded++;total.ahead+=Number(v.result.returnBasisPoints>v.hold);}
   total.calls+=v.calls.length;
   total.right+=v.calls.filter(c=>c.call===c.result).length;
   total.broken+=v.trades.filter(t=>t.kind==='hold').length;
   total.kept+=v.trades.filter(t=>t.kept).length;
   kinds[day.kind]={title:day.title,takeaway:day.takeaway,times:(kinds[day.kind]?.times??0)+1};
   const ends=[...v.trades.filter(t=>t.kind==='sell'),...Object.entries(v.positions).map(([symbol,p])=>closing(day,v.step,symbol,p))];
   for(const t of ends){
    const row=why[t.why],side=t.profit>0?total.wins:total.losses;
    row.trades++;row.profit+=t.profit;row.wins+=Number(t.profit>0);
    side[0]++;side[1]+=t.profit;
   }
  }
  return {...total,why,kinds,recent:rounds.slice(-30).map(v=>
   ({day:v.day,clean:v.clean,result:v.result.returnBasisPoints,hold:v.hold}))};
 };
 return store;
}
