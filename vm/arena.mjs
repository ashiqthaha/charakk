import {paperBasis} from '../lib/paper-basis.mjs';
import {resolve,status,timeline,version} from './arena-timeline.mjs';
import {paperFill} from '../lib/arena-clock.mjs';
import {syntheticArenaBank} from './arena-bank.mjs';

// This clock belongs only to the disposable simulator. One step publishes one
// simulated event per symbol. A chart observation is never an execution source.
const session={openMs:0,closeMs:23400000};
const prices=new Map([['KITE',1920],['COVE',3200],['MOSS',1300],['LUME',2800]]);
const tickMs=10000;
function print(symbol,tick){
 const phase=tick%3;
 return {symbol,timeMs:tick*tickMs-(phase===2?5000:0),eligible:phase!==1,
  priceCents:prices.get(symbol)+Math.round(75*Math.sin(tick/4+symbol.length))};
}
function advance(book){
 book.tick++;
 const nowMs=book.tick*tickMs,order=book.order;
 if(!order)return;
 const trade=print(order.symbol,book.tick);
 const fill=paperFill({session,nowMs,venueStatus:'open',openSinceMs:0,
  feedStatus:'healthy-realtime',maxAgeMs:2000,trade,order});
 if(!fill.ok){
  book.message=trade.eligible?'Stale print ignored. Order pending.':'Ineligible print ignored. Order pending.';
  return;
 }
 execute(book,trade.timeMs,fill.priceCents);
}
function execute(book,filledMs,price){
 const order=book.order,{shares,symbol,side}=order,buy=side==='buy',cost=shares*price;
 book.order=null;
 if(buy&&cost>book.cash){book.message='Order cancelled. Insufficient cash at the new price.';return;}
 book.cash+=buy?-cost:cost;
 const prior=book.positions[symbol]??0;
 const held=prior+(buy?shares:-shares);
 if(held)book.positions[symbol]=held;
 else delete book.positions[symbol];
 book.last={...order,filledMs,price,review:paperBasis(book.last,symbol,prior,side,shares,price)};
 book.message='Filled on a later eligible synthetic print.';
}

export function arenaStore(db,verify,allocateClock){
 const bank=syntheticArenaBank(db,verify);
 db.exec('CREATE TABLE IF NOT EXISTS arena_sample_book(owner TEXT PRIMARY KEY REFERENCES arena_sample_balance(owner),saved TEXT NOT NULL)');
 const read=db.prepare('SELECT saved FROM arena_sample_book WHERE owner=?');
 const save=db.prepare('INSERT INTO arena_sample_book VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET saved=excluded.saved');
 const balance=db.prepare('UPDATE arena_sample_balance SET cash=? WHERE owner=?');
 const pending=db.prepare("SELECT owner FROM arena_sample_book WHERE json_extract(saved,'$.clock')=? AND json_type(saved,'$.order')='object'");
 function persist(owner,book){
  balance.run(book.cash,owner);
  save.run(owner,JSON.stringify({rev:book.rev,tick:book.tick,positions:book.positions,
   order:book.order,last:book.last,message:book.message,clock:book.clock}));
 }
 function load(owner,now){
  const book=JSON.parse(read.get(owner)?.saved??'null')??
   {rev:0,tick:0,positions:{},last:null,order:null,message:''};
  book.cash=bank.cash(owner);
  if(book.clock!==undefined&&book.clock!==version)throw Error('Unsupported simulation clock');
  if(book.clock&&book.order){
   const result=resolve(book.order,now);
   if(result){
    if(result.expired){
     book.order=null;
     book.message='Paper order expired at the simulated close.';
    }else execute(book,result.filledMs,result.price);
    book.rev++;
    persist(owner,book);
   }
  }
  return book;
 }
 function sweep(now){
  for(const {owner} of pending.all(version))load(owner,now);
 }
 function view(owner,v,now){
  const receipt=bank.last(owner);
  const marks=v.final&&verify(v.final);
  const offer=!receipt&&!v.receipt&&v.final?.result?.eligible&&marks?
   {cash:v.final.cash,marks,total:v.final.equity}:null;
  const book=load(owner,now);
  return {...book,receipt,offer,...(book.clock?{market:timeline(now)}:{})};
 }
 function act(owner,v,input,now){
  const book=view(owner,v,now);
  const {kind,rev,side,symbol,shares}=input;
  const fields=kind==='submit'?['side','symbol','shares']:kind==='claim'?['choice']:[];
  if(Object.keys(input).some(k=>!['kind','run','rev',...fields].includes(k)))return false;
  if(input.run!==v.run)return false;
  if(kind==='claim'){
   const liquidate=input.choice==='settle';
   if(!liquidate&&input.choice!=='cash')return false;
   if(book.receipt)return book.receipt.run===v.run&&!!book.receipt.settlement===liquidate;
   if(!book.offer||rev!==book.rev)return false;
   const amount=liquidate?book.offer.total:book.offer.cash;
   if(!bank.claim(owner,v.run,amount,{arenaReady:true,liquidate}).ok)return false;
   // Pin at first credit only. A prior receipt without a book is also manual.
   if(allocateClock&&!read.get(owner))persist(owner,{...book,cash:amount,clock:version});
   return true;
  }
  if(!book.receipt||rev!==book.rev)return false;
  if(kind==='submit'){
   if(book.order||!prices.has(symbol)||!['buy','sell'].includes(side)||
      !Number.isInteger(shares)||shares<1||shares>9999||
      (side==='sell'&&(book.positions[symbol]??0)<shares))return false;
   if(book.clock&&status(now)!=='open')return false;
   if(!book.clock&&(book.tick+3)*tickMs>=session.closeMs)book.tick=0;
   book.order={symbol,shares,side,submittedMs:book.clock?now:book.tick*tickMs};
   book.message='Waiting for a later eligible print.';
  }else if(kind==='print'&&!book.clock&&book.order){
   advance(book);
  }else if(kind==='cancel'&&book.order){
   book.order=null;
   book.message='Paper order cancelled.';
  }else return false;
  book.rev++;
  persist(owner,book);
  return true;
 }
 return {view,act,sweep};
}
