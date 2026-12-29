import {useEffect,useRef,useState} from 'react';
import {companies} from '../lib/lab';
import type {Book} from './arena';

// Shapes returned by /api/kalari. Prices are whole cents.
export type Why='trend'|'news'|'dip'|'feeling';
export type Move='up'|'flat'|'down';
export type Bar={date:string;open:number;high:number;low:number;close:number;volume:number};
export type Quote={symbol:string;name:string;about:string;cents:number|null;bars:Bar[]};
export type Trade={kind:'buy'|'sell'|'hold';step:number;symbol:string;price:number;shares?:number;exit?:number|null;why?:Why;risk?:number;profit?:number;kept?:boolean};
export type Call={step:number;symbol:string|null;call:Move;result?:Move;move?:number};
export type News={step:number;symbol:string|null;text:string;verdict?:'moved'|'known'|'noise';why?:string};
export type Habits=Record<'exit'|'size'|'word'|'why',boolean>;
export type Position={units:number;cost?:number;exit?:number|null;why?:Why;broken?:boolean;price?:number;profit?:number};
type Result={eligible:boolean;returnBasisPoints:number;profitCents:number;netCents:number};
export type Final={
 round:number;run:string;tape:string;step:number;cash:number;equity:number|null;missing:string[];withdrawn:number;finishedAt:string|null;
 positions:Record<string,Position>;result:Result|null;debrief?:string;
 // Training days only. The first five sample sessions have none of these.
 day?:number;practice?:boolean;clean?:boolean;habits?:Habits|null;trades?:Trade[];calls?:Call[];hold?:number;
 kind?:string;title?:string;takeaway?:string;star?:string;news?:News[];
};
export type Run={
 run:string;rev:number;step:number;length:number;cash:number;positions:Record<string,Position>;
 quotes:Quote[];result:Result|null;final?:Final;path:{days:number;clean:number;entry?:number};arena?:Book;
 day?:number;practice?:boolean;brief?:string;news?:News[];calls?:Call[];trades?:Trade[];habits?:Habits|null;hit?:string[];hold?:number;
 tomorrow?:{day:number;brief:string};
};
export type Reason={trades:number;wins:number;profit:number};
// Shape returned by /api/kalari/record.
export type Diary={
 days:number;clean:number;traded:number;ahead:number;kept:number;broken:number;calls:number;right:number;wins:[number,number];losses:[number,number];
 why:Record<Why,Reason>;kinds:Record<string,{title:string;takeaway:string;times:number}>;
 recent:{day:number;clean:boolean;result:number;hold:number}[];
};

const dollars=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
export const usd=(cents:number)=>dollars.format(cents/100);
export const signedUsd=(cents:number)=>(cents>0?'+':cents<0?'−':'')+usd(Math.abs(cents));
export const percent=(bp:number,digits=2)=>{const text=Math.abs(bp/100).toFixed(digits);return (Number(text)?bp>0?'+':'−':'')+text+'%';};
// Gains green, losses red, zero neutral. The sign always says it too.
export const tone=(n:number|null|undefined)=>!n?'':n>0?'gain':'loss';
export const clockAt=(step:number)=>{
 const minutes=570+step*10;
 return String(Math.floor(minutes/60)).padStart(2,'0')+':'+String(minutes%60).padStart(2,'0');
};
export const plural=(n:number,word:string)=>n+' '+word+(n===1?'':'s');
// What each company does. The basket holds the same money in all four.
export const about:Record<string,string>={...Object.fromEntries(companies.map(([symbol,,,what])=>[symbol,what])),WIDE:'All four in one'};

export const whyText:Record<Why,string>={trend:'It’s climbing',news:'The news',dip:'It dropped and looks cheap',feeling:'Just a feeling'};
export const callText:Record<Move,string>={up:'Up',flat:'Not much',down:'Down'};

// The four stages of kalaripayattu training, earned with clean days.
const ranks:[number,string,string][]=[[0,'Meithari','body training'],[3,'Kolthari','wooden weapons'],[8,'Ankathari','metal weapons'],[15,'Verumkai','bare hands']];
export function rankFor(clean:number){
 const i=ranks.findLastIndex(([needed])=>clean>=needed),next=ranks[i+1];
 return {name:ranks[i][1],meaning:ranks[i][2],level:i+1,next:next?{name:next[1],left:next[0]-clean}:null};
}

// Move the page only as far as needed, and gently.
export const reveal=(el:Element|null,block:ScrollLogicalPosition)=>
 el?.scrollIntoView({block,behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'auto':'smooth'});

// One shared copy of the game, so every screen agrees and only one request runs at a time.
export function useGame(){
 const [v,set]=useState<Run|null>(null),[error,fail]=useState(''),[busy,wait]=useState(false);
 const job=useRef<Promise<unknown>|null>(null),step=useRef(false),turn=useRef(0),latest=useRef<Run|null>(null);
 function show(next:Run){latest.current=next;set(next);}
 async function read(signal?:AbortSignal){
  const r=await fetch('/api/kalari',{cache:'no-store',signal});
  if(r.status===401){location.assign('/login');throw Error('Sign in again.');}
  if(!r.ok)throw Error('Could not load your training. Check your connection.');
  return await r.json() as Run;
 }
 async function request(kind:string,extra:object):Promise<Run|null>{
  try{
   let next:Run;
   if(!kind)next=await read();
   else{
    const {run,rev}=latest.current!;
    const r=await fetch('/api/kalari',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind,run,rev,...extra})});
    if(r.status===401){location.assign('/login');return null;}
    const reply=await r.json();
    if(!r.ok){
     // Another tab, or a filled order, moved things on. Show where things stand now.
     if(r.status===409)show(await read());
     throw Error(reply.error);
    }
    next=reply;
   }
   show(next);return next;
  }catch(e){fail(e instanceof TypeError?'No connection. Nothing was changed.':(e as Error).message);return null;}
 }
 async function send(kind='',extra:object={}):Promise<Run|null>{
  // A tap while the clock ticks waits for that one step. Two taps never become two orders.
  if(job.current&&step.current&&kind!=='next')await job.current;
  if(job.current)return null;
  turn.current++;step.current=kind==='next';fail('');
  if(!step.current)wait(true);
  const reply=request(kind,extra);
  job.current=reply;
  const next=await reply;
  job.current=null;wait(false);
  return next;
 }
 // Quiet refresh for live prices. Never interrupts an action, and never undoes one.
 async function refresh(signal:AbortSignal){
  const at=turn.current;
  if(job.current)return;
  const next=await read(signal);
  if(turn.current===at&&!signal.aborted)show(next);
  return next;
 }
 return {v,error,busy,send,refresh};
}
export type Game=ReturnType<typeof useGame>;
export function useDiary(days:number){
 const [diary,set]=useState<Diary|null>(null),[failed,fail]=useState(false);
 useEffect(()=>{
  const abort=new AbortController();
  fetch('/api/kalari/record',{cache:'no-store',signal:abort.signal}).then(async r=>{if(!r.ok)throw Error();set(await r.json());fail(false);})
   .catch(()=>{if(!abort.signal.aborted)fail(true);});
  return ()=>abort.abort();
 },[days]);
 return {diary,failed};
}
