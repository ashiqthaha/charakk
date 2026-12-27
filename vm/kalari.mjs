import {paperBasis} from '../lib/paper-basis.mjs';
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
// Never edit a published generation. The saved tape key pins every price,
// including the server marks used when an archived result is settled.
// Original offsets in cents at each checkpoint, in company order.
function scenarioV2(seed,steps,paths,gapMinute){
 const duration=steps.at(-1)*10;
 return companies.map(([symbol,name,base],index)=>{
  const path=paths[index], minutes=[];
  let noise=seed+index,close=base;
  function draw(limit){
   noise=(Math.imul(noise,1664525)+1013904223)>>>0;
   return (noise>>>8)%limit;
  }
  for(let k=1;k<steps.length;k++){
   const start=steps[k-1]*10,span=steps[k]*10-start;
   let drift=0;
   for(let j=1;j<=span;j++){
    const i=start+j-1,open=close;
    drift=Math.round(drift*0.89)+draw(13)-6;
    const offset=path[k-1]+(path[k]-path[k-1])*j/span;
    close=base+Math.round(offset+drift*Math.min(1,j/5,(span-j)/5));
    const high=Math.max(open,close)+1+draw(4),low=Math.min(open,close)-1-draw(4);
    const volume=100+draw(420)+Math.abs(close-open)*24;
    if(symbol==='LUME'&&i===gapMinute)continue;
    minutes.push({startMs:openMs+i*minute,open,close,high,low,volume});
   }
  }
  return {symbol,name,bars:sessionBars(minutes,duration)};
 });
}
const tapes={
 A:buildTape(false),B:buildTape(true),
 'V2-1':scenarioV2(37,[0,3,9,13,20,26,34,39],[
  [0,12,58,31,94,69,130,158],
  [0,0,99,55,240,186,416,500],
  [0,-8,10,35,18,65,49,80],
  [0,18,-22,45,118,93,183,166]
 ],35),
 'V2-2':scenarioV2(81,[0,3,6,9,12,15,18,21],[
  [0,-10,57,-76,54,-53,69,23],
  [0,21,-79,103,-75,131,-58,-34],
  [0,8,44,-35,48,-40,37,-12],
  [0,-7,-83,61,-66,72,-94,1]
 ],205),
 'V2-3':scenarioV2(96,[0,3,10,16,20,25,32,39],[
  [0,11,110,147,204,63,-24,-158],
  [0,-16,121,238,189,18,-193,-284],
  [0,0,-63,-74,-120,12,81,200],
  [0,-12,48,110,147,68,-45,-101]
 ])
};
const scenarios=['V2-1','V2-2','V2-3'];
const debrief={
 'V2-1':'Broad rally · All four rose from 10:00 ET. COVE gained the most in percentage terms.',
 'V2-2':'Sideways chop · Repeated swings left the three quoted stocks near their 10:00 ET prices. KITE led at the close.',
 'V2-3':'Reversal · MOSS fell early, then recovered to lead as the other three faded.'
};
function market(step,tape){
 return tapes[tape].map(({symbol,name,bars})=>{
  const seen=bars.slice(0,step);
  const current=seen.at(-1);
  return {symbol,name,cents:current.complete?current.candle.close:null,
   bars:seen.filter(b=>b.complete).map(({endMs,candle})=>({...candle,
    date:'Sample '+new Date(endMs-5*3600000).toISOString().slice(11,16)}))};
 });
}
function initial(receipt,tape){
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
function update(s,input,rotation){
 const {kind,symbol,shares}=input;
 const {quotes,length,tape}=snapshot(s);
 if(kind==='restart')return initial(s.receipt,tape);
 if(kind==='new')return initial(s.receipt,rotation[(rotation.indexOf(tape)+1)%rotation.length]);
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
  s.last={kind,symbol,shares,price,step:s.step,review:paperBasis(s.last,symbol,held/1000,kind,shares,price)};
 }
 s.rev++;
 return s;
}

function summary(view,round,legacy){
 const {run,tape,step,cash,positions,result,receipt}=view;
 const withdrawn=receipt?.run===run?receipt.amount:0;
 return {round,run,tape,step,cash,positions,result,withdrawn,
  ...(debrief[tape]?{debrief:debrief[tape]}:{}),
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

export function kalariStore(db,config={},clock=Date.now){
 // Allocation only. Reading, marking and retrying always use the persisted key.
 const rotation=config.CHARAKK_KALARI_V2==='on'?scenarios:['A','B'];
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
 const arena=enabled?arenaStore(db,finalMarks,config.CHARAKK_ARENA_CLOCK==='utc-v1'):null;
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
 function action(owner,input,now){
  let row=read.get(owner);
  if(!row){
   create.run(owner,JSON.stringify(initial(null,rotation[0])));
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
   if(!arena||!input.action||!arena.act(owner,current,input.action,now))return conflict;
   return [200,current];
  }
  if(state.run!==input.run||state.rev!==input.rev)return conflict;
  let next;
  try{next=update(state,input,rotation);}catch(e){return [422,{error:e.message}];}
  if(!write.run(JSON.stringify(next),owner,row.saved).changes)return conflict;
  return [200,finish(owner,snapshot(next),false)];
 }
 function store(owner,input){
  db.exec('BEGIN IMMEDIATE');
  try{
   const now=clock(),reply=action(owner,input,now);
   if(arena&&reply[0]===200)reply[1].arena=arena.view(owner,reply[1],now);
   // Keep scenario identity and debrief server-side until the close.
   if(reply[0]===200&&!reply[1].final&&debrief[reply[1].tape])delete reply[1].tape;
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
  return {rounds:items.slice(0,5),before:items.length>5?items[4].round:null};
 };
 return store;
}
