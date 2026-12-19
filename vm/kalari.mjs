import {arenaStore} from './arena.mjs';
import {randomUUID} from 'node:crypto';
import {tenMinuteCandles} from './intraday-market.mjs';
import {qualification} from '../lib/qualification.mjs';

const minute=60000, openMs=Date.UTC(2026,11,17,14,30);
const companies=[['KITE','Kite Works',2000],['COVE','Cove Marine',3575],['MOSS','Moss Labs',1250],['LUME','Lume Glass',2680]];
const check=(ok,message)=>{if(!ok)throw Error(message);};

// Fixed fictional minute tape in cents, generated exclusively on the server.
// LUME has a deliberate reporting gap to exercise unavailable prices.
function sample([symbol,name,base],index,early){
 let close=base;
 const minutes=[];
 for(let i=0;i<(early?210:390);i++){
  const open=close;
  close+=Math.round(4*Math.sin(i/14+index*2+(early?2:0))+2*Math.cos(i/4+index)+(index===0?1:0));
  if(symbol==='LUME'&&(early?i===205:i===35))continue;
  minutes.push({startMs:openMs+i*minute,open,close,high:Math.max(open,close)+3,
   low:Math.min(open,close)-2,volume:140+(i*67+index*89)%480});
 }
 return {symbol,name,minutes};
}

export function sessionBars(minutes,duration){
 check([0,210,390].includes(duration),'Invalid sample session.');
 const closeMs=openMs+duration*minute;
 return duration?tenMinuteCandles(minutes,{openMs,closeMs},closeMs):[];
}
function buildTape(early){
 return companies.map((company,index)=>{
  const {minutes,...info}=sample(company,index,early);
  return {...info,bars:sessionBars(minutes,early?210:390)};
 });
}
const tapes={A:buildTape(false),B:buildTape(true)};
function market(step,tape){
 return tapes[tape].map(({symbol,name,bars})=>{
  const seen=bars.slice(0,step);
  const current=seen.at(-1);
  return {symbol,name,cents:current.complete?current.candle.close:null,
   bars:seen.filter(b=>b.complete).map(({endMs,candle})=>({...candle,
    date:'Sample '+new Date(endMs-5*3600000).toISOString().slice(11,16)}))};
 });
}
function initial(receipt=null,tape='A'){
 return {tape,run:randomUUID(),rev:0,step:3,cash:50000,positions:{},receipt,last:null};
}
function snapshot(s){
 const tape=s.tape??'A',length=tapes[tape][0].bars.length;
 const quotes=market(s.step,tape);
 const transferred=s.receipt?.run===s.run?s.receipt.amount:0;
 const marked=Object.keys(s.positions).every(symbol=>quotes.some(q=>q.symbol===symbol&&q.cents));
 const result=marked?qualification({cash:s.cash+transferred,deposits:50000,debt:0,positions:s.positions},quotes):null;
 return {...s,tape,length,quotes,result};
}
function update(s,input){
 const {kind,symbol,shares}=input;
 const {quotes,length,tape}=snapshot(s);
 if(kind==='restart')return initial(s.receipt,tape);
 if(kind==='new')return initial(s.receipt,tape==='A'?'B':'A');
 check(s.step<length,'Replay complete.');
 check(kind!=='transfer','Transfers are paused while Ankathattu is locked.');
 if(kind==='next'){
  s.step++;
 }else{
  check(kind==='buy'||kind==='sell','Unknown action.');
  const price=quotes.find(q=>q.symbol===symbol)?.cents;
  check(price,'Price unavailable.');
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

function summary(view,round,legacy){
 const {run,tape,step,cash,positions,result,receipt}=view;
 const withdrawn=receipt?.run===run?receipt.amount:0;
 return {round,run,tape,step,cash,positions,result,withdrawn,
  equity:result?result.netCents-withdrawn:null,
  missing:Object.keys(positions).filter(symbol=>!view.quotes.some(q=>q.symbol===symbol&&q.cents)),
  finishedAt:legacy?null:new Date().toISOString()};
}

// Rebuild each final mark from the server tape, including coverage checks.
// Missing marks block both settlement and a cash-only claim.
function finalMarks(v){
 if(!Object.hasOwn(tapes,v.tape)||v.step!==tapes[v.tape][0].bars.length||
    !v.result?.eligible||v.withdrawn!==0||v.missing.length||!Number.isSafeInteger(v.cash)||v.cash<0)return null;
 const quotes=market(v.step,v.tape),marks=[];
 let equity=v.cash;
 for(const [symbol,{units}] of Object.entries(v.positions)){
  const price=quotes.find(q=>q.symbol===symbol)?.cents;
  if(!price||!Number.isSafeInteger(units)||units<=0||units%1000)return null;
  marks.push({symbol,price,shares:units/1000});
  equity+=price*(units/1000);
 }
 return Number.isSafeInteger(equity)&&equity>=55000&&equity===v.equity&&equity===v.result.netCents?marks:null;
}

export function kalariStore(db,config={}){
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
 function finish(owner,v,legacy){
  if(v.step!==v.length)return v;
  // A pre-upgrade run may already be on the final step. Preserve its last
  // saved portfolio without guessing the original completion time.
  const stored=legacy&&find.get(owner,v.run);
  const final=stored?JSON.parse(stored.saved):summary(v,number.get(owner).n,legacy);
  if(!stored)archive.run(owner,final.round,v.run,JSON.stringify(final));
  return {...v,result:final.result,final};
 }
 function action(owner,input){
  let row=read.get(owner);
  if(!row){
   create.run(owner,JSON.stringify(initial()));
   row=read.get(owner);
  }
  const state=JSON.parse(row.saved);
  const current=finish(owner,snapshot(state),true);
  if(input===undefined)return [200,current];
  if(!input||typeof input!=='object')return [400,{error:'Expected an action.'}];
  const conflict=[409,{error:'Replay changed. Review the current price before trying again.'}];
  // The reviewed run and revision pin a server-owned price and cursor.
  const fields=input.kind==='arena'?['action']:['buy','sell'].includes(input.kind)?['symbol','shares']:[];
  if(Object.keys(input).some(k=>!['kind','run','rev',...fields].includes(k)))
   return [422,{error:'Unexpected practice field.'}];
  if(input.kind==='arena'){
   if(!arena||!input.action||!arena.act(owner,current,input.action))return conflict;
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
   const reply=action(owner,input);
   if(arena&&reply[0]===200)reply[1].arena=arena.view(owner,reply[1]);
   db.exec('COMMIT');
   return reply;
  }catch(e){db.exec('ROLLBACK');throw e;}
 }
 store.rounds=(owner,before=Number.MAX_SAFE_INTEGER)=>{
  const items=page.all(owner,before).map(row=>JSON.parse(row.saved));
  return {rounds:items.slice(0,5),before:items.length>5?items[4].round:null};
 };
 return store;
}
