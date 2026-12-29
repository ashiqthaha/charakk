import {paperBasis} from '../lib/paper-basis.mjs';
import {clock,crossed,known,lastPrice,resolve,status,timeline} from './arena-timeline.mjs';
import {syntheticArenaBank} from './arena-bank.mjs';

const symbols=['KITE','COVE','MOSS','LUME'];
// The first arena ran on a hand-cranked clock with no market behind it.
const start={KITE:1920,COVE:3200,MOSS:1300,LUME:2800};
const cranked=(symbol,tick)=>start[symbol]+Math.round(75*Math.sin(tick/4+symbol.length));
const money=cents=>'$'+(cents/100).toFixed(2);
function record(book,order,filledMs,price,auto){
 const {symbol,shares,side}=order,buy=side==='buy',prior=book.positions[symbol]??0;
 const held=prior+(buy?shares:-shares);
 book.cash+=(buy?-1:1)*shares*price;
 if(held)book.positions[symbol]=held;
 else{delete book.positions[symbol];delete book.exits?.[symbol];}
 book.last={...order,filledMs,price,review:paperBasis(book.last,symbol,prior,side,shares,price)};
 book.log=[{side,symbol,shares,price,atMs:filledMs,...(auto?{auto}:{}),
  ...(buy?{}:{profit:book.last.review.exit?.realized??null})},...(book.log??[])].slice(0,20);
}
function execute(book,filledMs,price){
 const order=book.order,{shares,symbol,side,exit}=order,buy=side==='buy';
 book.order=null;
 if(buy&&shares*price>book.cash){book.message='Order cancelled. The price moved and '+money(book.cash)+' was not enough.';return;}
 record(book,order,filledMs,price);
 if(buy&&exit)book.exits={...book.exits,[symbol]:{exit,from:filledMs}};
 book.message=(buy?'Bought ':'Sold ')+shares+' '+symbol+' at '+money(price)+'.';
}

// Entry is earned in the kalari: three clean days, or one +10% round under the first rules.
export const entryDays=3;
const low=25000;
export function arenaStore(db,verify){
 const bank=syntheticArenaBank(db,verify);
 db.exec('CREATE TABLE IF NOT EXISTS arena_sample_book(owner TEXT PRIMARY KEY REFERENCES arena_sample_balance(owner),saved TEXT NOT NULL)');
 const read=db.prepare('SELECT saved FROM arena_sample_book WHERE owner=?');
 const save=db.prepare('INSERT INTO arena_sample_book VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET saved=excluded.saved');
 const balance=db.prepare('UPDATE arena_sample_balance SET cash=? WHERE owner=?');
 const pending=db.prepare("SELECT owner FROM arena_sample_book WHERE json_type(saved,'$.clock')='text' AND json_type(saved,'$.order')='object'");
 const latest=db.prepare('SELECT coalesce(max(round),0) AS n FROM kalari_rounds WHERE owner=?');
 const clean=db.prepare("SELECT count(*) AS n FROM kalari_rounds WHERE owner=? AND json_extract(saved,'$.clean')=1");
 const earned=db.prepare(`SELECT saved FROM kalari_rounds WHERE owner=? AND round>? AND
  (json_extract(saved,'$.clean')=1 OR json_type(saved,'$.clean') IS NULL AND json_extract(saved,'$.result.eligible')=1)
  ORDER BY json_extract(saved,'$.equity') DESC, round LIMIT 20`);
 const watched=new Map();
 function persist(owner,book){
  const {cash,receipt,...saved}=book;
  balance.run(cash,owner);
  save.run(owner,JSON.stringify(saved));
 }
 // The earliest exit reached by `until`. Remember how far each one was checked.
 function reached(owner,book,until){
  let found=null;
  for(const [symbol,{exit,from}] of Object.entries(book.exits??{})){
   if(!book.positions[symbol])continue;
   const key=owner+' '+symbol,seen=watched.get(key);
   const since=seen?.exit===exit&&seen.from===from&&seen.through<=until?seen.through:from;
   const hit=crossed(symbol,exit,since,until,book.clock);
   if(!hit)watched.set(key,{exit,from,through:until});
   else if(!found||hit.filledMs<found.filledMs)found={symbol,...hit};
  }
  if(watched.size>5000)watched.clear();
  return found;
 }
 // Replay everything that happened since the last visit, in the order it happened.
 function settle(owner,book,now){
  let changed=false;
  for(;;){
   const fill=book.order&&resolve(book.order,now,book.clock);
   const hit=reached(owner,book,fill?fill.filledMs:now);
   if(hit){
    const {symbol,price,filledMs}=hit,shares=book.positions[symbol];
    record(book,{symbol,shares,side:'sell',submittedMs:filledMs},filledMs,price,true);
    if(book.order?.symbol===symbol&&book.order.side==='sell')book.order=null;
    book.message='Your exit sold '+shares+' '+symbol+' at '+money(price)+'.';
   }else if(!fill)return changed;
   else if(fill.expired){book.order=null;book.message='Order expired at the close. Nothing was bought or sold.';}
   else execute(book,fill.filledMs,fill.price);
   changed=true;
  }
 }
 const mark=(book,symbol,now)=>book.clock?lastPrice(symbol,now,book.clock):cranked(symbol,book.tick);
 function load(owner,now){
  const receipt=bank.last(owner);
  const book=JSON.parse(read.get(owner)?.saved??'null')??{rev:0,positions:{},last:null,order:null,message:''};
  book.cash=bank.cash(owner);
  if(book.clock!==undefined&&!known(book.clock))throw Error('Unsupported simulation clock');
  let changed=!!book.clock&&settle(owner,book,now);
  // An account from an older clock sells at that clock's last price, then joins the live one.
  if(receipt&&book.clock!==clock&&!(book.clock&&book.order)){
   const held=Object.entries(book.positions);
   for(const [symbol,shares] of held)record(book,{symbol,shares,side:'sell',submittedMs:now},now,mark(book,symbol,now),'moved');
   book.message=held.length?'The arena has new prices. Your shares were sold at their last old price.':
    book.order?'The arena has new prices. Your waiting order was cancelled.':'';
   book.order=null;book.clock=clock;changed=true;
   delete book.tick;
   book.stake={run:receipt.run,after:latest.get(owner).n,amount:book.cash,...book.stake,atMs:now};
  }
  if(changed){book.rev++;persist(owner,book);}
  return {...book,receipt};
 }
 function sweep(now){
  for(const {owner} of pending.all())load(owner,now);
 }
 function view(owner,v,now){
  const book=load(owner,now),{receipt}=book;
  const equity=Object.entries(book.positions).reduce((sum,[symbol,shares])=>sum+shares*mark(book,symbol,now),book.cash);
  // Knocked down: too little left to matter. One new clean day earns a fresh stake.
  const down=!!receipt&&!book.order&&equity<low;
  // The rival bought all four when this stake was entered, and has slept ever since.
  const from=book.stake?.atMs,hold=from===undefined?null:
   Math.round(symbols.reduce((sum,s)=>sum+lastPrice(s,now,clock)/lastPrice(s,from,clock)-1,0)/symbols.length*10000);
  return {...book,offer:offer(owner,v,receipt,down,down?book.stake.after:0),equity,down,hold,...(receipt?{market:timeline(now,clock)}:{})};
 }
 // An offer stays open until it is used, and more practice can only improve it: the best
 // qualifying day counts. It never depends on the round now being played. After a fall,
 // only days finished since the last entry count.
 function offer(owner,v,receipt,down,since){
  if(receipt&&!down)return null;
  const days=clean.get(owner).n;
  for(const row of earned.all(owner,since)){
   const final=JSON.parse(row.saved);
   if(final.clean?!receipt&&days<entryDays:receipt||v.receipt)continue;
   const marks=verify(final);
   if(marks)return {run:final.run,round:final.round,day:final.day??null,cash:final.cash,marks,total:final.equity};
  }
  return null;
 }
 function enter(owner,v,book,run,now){
  if(book.receipt&&run===(book.stake?.run??book.receipt.run))return true;
  if(!book.offer||run!==book.offer.run)return false;
  const {total,marks}=book.offer,stake={run,after:latest.get(owner).n,amount:total,atMs:now};
  if(!book.receipt&&!bank.claim(owner,run,total,{arenaReady:true,liquidate:marks.length>0}).ok)return false;
  persist(owner,{rev:book.rev+1,positions:{},last:null,order:null,message:'',cash:total,stake,
   falls:(book.falls??0)+(book.receipt?1:0),log:[],clock});
  return true;
 }
 const upward=(book,symbol,exit,now)=>Number.isSafeInteger(exit)&&exit>0&&exit<mark(book,symbol,now)&&
  exit>=(book.exits?.[symbol]?.exit??0);
 function act(owner,v,input,now){
  const book=view(owner,v,now);
  const {kind,rev,side,symbol,shares,exit}=input;
  const fields=kind==='submit'?['side','symbol','shares','exit']:kind==='claim'?['run']:kind==='exit'?['symbol','exit']:[];
  if(Object.keys(input).some(k=>!['kind','rev',...fields].includes(k)))return false;
  if(kind==='claim')return enter(owner,v,book,input.run,now);
  if(!book.receipt||rev!==book.rev)return false;
  const {offer,equity,down,hold,market,...next}=book;
  if(kind==='submit'){
   if(book.order||!symbols.includes(symbol)||!['buy','sell'].includes(side)||
      !Number.isInteger(shares)||shares<1||shares>9999||
      (side==='sell'&&(book.positions[symbol]??0)<shares))return false;
   if(status(now)!=='open')return false;
   if(exit!==undefined&&(side!=='buy'||!upward(book,symbol,exit,now)))return false;
   next.order={symbol,shares,side,submittedMs:now,...(exit?{exit}:{})};
   next.message='Waiting for the next trade in '+symbol+'.';
  }else if(kind==='exit'){
   if(!book.positions[symbol]||!upward(book,symbol,exit,now))return false;
   next.exits={...book.exits,[symbol]:{exit,from:now}};
   next.message=symbol+' sells by itself at '+money(exit)+' or lower.';
  }else if(kind==='cancel'&&book.order){
   next.order=null;
   next.message='Order cancelled.';
  }else return false;
  next.rev++;
  persist(owner,next);
  return true;
 }
 return {view,act,sweep};
}
