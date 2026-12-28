// The first five sample sessions: A, B and V2-1 to V2-3. New days come from kalari-days.mjs.
// Never edit a published generation. The saved tape key pins every price, including the
// server marks used when an archived result is settled.
import {tenMinuteCandles} from './intraday-market.mjs';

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
export const tapes={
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
export const debrief={
 'V2-1':'Broad rally · All four rose from 10:00 ET. COVE gained the most in percentage terms.',
 'V2-2':'Sideways chop · Repeated swings left the three quoted stocks near their 10:00 ET prices. KITE led at the close.',
 'V2-3':'Reversal · MOSS fell early, then recovered to lead as the other three faded.'
};
