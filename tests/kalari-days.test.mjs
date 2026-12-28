import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {about,companies,dayKey,dayNumber,dayTape,nextDay} from '../vm/kalari-days.mjs';
import {dayKinds} from '../lib/stories.ts';

const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0,16);
const symbols=companies.map(([symbol])=>symbol);
const days=Array.from({length:1000},(_,i)=>dayTape(dayKey(i+1)));

test('published days never change, whatever order they are opened in',()=>{
 // Finished days are stored without prices and revalued from here. Add a new
 // generation with its own key instead of editing this one.
 const pins={1:'a1505a7f56d1b0e5',2:'ae106b2769119fc9',3:'3b151084a98b9dce',14:'f89c5afa3be16be8',60:'da82ab9cd297c759',365:'54ee10006ccfc065',1500:'da9a7f3055ed4acc'};
 for(const [n,expected] of Object.entries(pins).reverse())assert.equal(hash(dayTape(dayKey(n))),expected,'day '+n);
});
test('only well-formed keys open a day, and the road never ends',()=>{
 for(const key of ['V3-0','V3-01','V3-10000','V3--1','V3-1.5','V2-1','A','','V3-',undefined,null])
  assert.equal(dayTape(key),null,String(key));
 assert.equal(dayNumber('V3-9999'),9999);
 assert.deepEqual([nextDay(1),nextDay(9998),nextDay(9999)],[2,9999,1]);
});
test('every day is complete, playable and fairly priced',()=>{
 for(const [i,day] of days.entries()){
  const label='day '+(i+1);
  assert.ok([21,39].includes(day.length),label);
  assert.deepEqual(day.quotes.map(q=>q.symbol),symbols);
  assert.ok(day.brief&&day.title&&day.takeaway&&dayKinds.includes(day.kind),label);
  assert.ok(!day.star||symbols.includes(day.star),label);
  for(const {bars} of day.quotes){
   assert.equal(bars.length,day.length,label);
   for(const {candle:{open,high,low,close,volume}} of bars){
    assert.ok([open,high,low,close,volume].every(Number.isSafeInteger),label);
    assert.ok(low>0&&low<=Math.min(open,close)&&high>=Math.max(open,close)&&volume>0,label);
    // $500 always buys at least a few shares.
    assert.ok(high<15000,label);
   }
  }
  // Headlines break after the player can act, and leave an hour to be judged.
  assert.deepEqual(day.events.map(e=>e.step),day.events.map(e=>e.step).toSorted((a,b)=>a-b),label);
  assert.equal(new Set(day.events.map(e=>e.step)).size,day.events.length,label);
  for(const e of day.events){
   assert.ok(e.step>3&&e.step<=day.length-3,label+' at '+e.step);
   assert.ok(e.text&&e.why&&(e.symbol===null||symbols.includes(e.symbol)),label);
  }
 }
});
test('no kind of day repeats at once, and every kind turns up within six weeks',()=>{
 for(let i=1;i<days.length;i++)assert.notEqual(days[i].kind,days[i-1].kind,'day '+(i+1));
 assert.deepEqual([...new Set(days.slice(0,42).map(d=>d.kind))],dayKinds);
});
test('there is no free lunch: the market itself goes nowhere on average',()=>{
 const hold=days.map(d=>d.quotes.reduce((sum,{bars})=>sum+bars.at(-1).candle.close/bars[2].candle.close-1,0)/4);
 const mean=hold.reduce((a,b)=>a+b,0)/hold.length,up=hold.filter(h=>h>0).length/hold.length;
 assert.ok(Math.abs(mean)<.004,'mean '+mean);
 assert.ok(up>.43&&up<.58,'up '+up);
});
test('there is no code to crack: how a morning looks does not give the ending away',()=>{
 // Both of these were once near-certain rules, which taught the opposite of every lesson.
 const later=(from,wanted)=>{
  let won=0,all=0;
  for(const {length,quotes} of days)for(const {bars} of quotes){
   if(length<=from)continue;
   const price=step=>bars[step-1].candle.close,early=price(from)/price(3)-1,late=price(length)/price(from)-1;
   if(wanted(early)){all++;won+=Number(late>0);}
  }
  return won/all;
 };
 for(const from of [6,9,12,18]){
  const fallen=later(from,e=>e<-.01),risen=later(from,e=>e>.01);
  assert.ok(fallen>.35&&fallen<.6,'bought the morning loser at '+from+': '+fallen);
  assert.ok(risen>.35&&risen<.65,'bought the morning winner at '+from+': '+risen);
 }
 // The same first sentence leads to different days. Only a short day and an online craze are what they seem.
 const names=new RegExp(companies.map(([,name])=>name).join('|'),'g'),endings={};
 for(const {brief,kind} of days){
  const words=brief.replace(names,'@').replace(/\d\d:\d\d/,'#');
  (endings[words]??=new Set()).add(kind);
 }
 assert.deepEqual(Object.keys(endings).filter(words=>endings[words].size<2).sort(),
  ['@ is trending online this morning.','Short day. The market closes at #.','Slow news day so far.']);
 // Nor does the order of the names in the contract story.
 const first=days.filter(d=>/want the same/.test(d.brief)).map(d=>d.brief.startsWith(companies.find(([s])=>s===d.star)[1]));
 assert.ok(first.includes(true)&&first.includes(false));
});
test('every company has a plain description',()=>{
 for(const symbol of symbols)assert.ok(about[symbol].length>5);
});
