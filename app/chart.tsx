import {useLayoutEffect,useRef,useState} from 'react';
import {usd} from './game';

export type Point={at:number;label:string;open:number;high:number;low:number;close:number;live?:boolean};
export type Level={value:number;label:string;tone:'entry'|'exit'};
export type Mark={at:number;kind:'buy'|'sell'|'news';label:string};
const up='#087560',down='#b34a5c',ink='#245eaa';

// Draw at the real pixel width, so text never shrinks on a phone.
export function useWidth(){
 const box=useRef<HTMLDivElement>(null),[width,resize]=useState(320);
 useLayoutEffect(()=>{
  const observer=new ResizeObserver(([entry])=>resize(Math.max(260,Math.floor(entry.contentRect.width))));
  observer.observe(box.current!);
  return ()=>observer.disconnect();
 },[]);
 return {box,width};
}

// One price path over a fixed stretch of time. Empty space on the right is time still to come.
export default function DayChart({name,points,slots,ticks,levels=[],marks=[],candles}:{
 name:string;points:Point[];slots:number;ticks:{at:number;label:string}[];levels?:Level[];marks?:Mark[];candles:boolean;
}){
 const {box,width}=useWidth(),[picked,pick]=useState<Point|null>(null);
 const last=points.length-1,close=points[last].close;
 // A pick stays on its own moment while the chart rolls on. Once that moment leaves, follow the latest price.
 const found=points.findIndex(p=>p.label===picked?.label&&p.live===picked.live),index=found<0?null:found,shown=points[index??last];
 const height=Math.round(Math.min(300,Math.max(200,width*.5))),right=62,bottom=height-24;
 const all=[...points.flatMap(p=>candles?[p.high,p.low]:[p.close]),...levels.map(l=>l.value)];
 // Never zoom in so far that an ordinary wobble looks like a storm.
 const middle=(Math.max(...all)+Math.min(...all))/2,half=Math.max((Math.max(...all)-Math.min(...all))/2,middle*.012)*1.12;
 const slot=(width-right)/slots,x=(at:number)=>slot*(at+.5),y=(value:number)=>14+(bottom-22)*(middle+half-value)/(half*2);
 const color=close>=points[0].open?up:down;
 // Keep price labels from landing on top of each other, current price first.
 const taken=[y(close)];
 const labels=levels.map(level=>{
  let at=y(level.value);
  while(taken.some(t=>Math.abs(t-at)<17))at+=at<=taken[0]?-3:3;
  taken.push(at);
  return {...level,at};
 });
 // Leave out time labels that would run into each other.
 let free=0;
 const hours=ticks.flatMap(t=>{
  const half=t.label.length*3.3,at=Math.max(half,x(t.at));
  if(at-half<free)return [];
  free=at+half+9;
  return [{...t,x:at}];
 });
 const grid=[.75,0,-.75].map(k=>middle+half*k).filter(value=>taken.every(t=>Math.abs(t-y(value))>=15));
 function choose(e:{clientX:number;currentTarget:Element}){
  const at=(e.clientX-e.currentTarget.getBoundingClientRect().left)/slot-.5;
  pick(points.reduce((best,p)=>Math.abs(p.at-at)<Math.abs(best.at-at)?p:best));
 }
 const here=marks.filter(m=>m.at===shown.at);
 const move=(n:number)=>pick(points[Math.max(0,Math.min(last,(index??last)+n))]);
 return <figure className="dayChart">
  <figcaption><b>{shown.label}</b><span>{index===null?'Latest':candles?
   'Open '+usd(shown.open)+' · High '+usd(shown.high)+' · Low '+usd(shown.low):here.map(m=>m.label).join(' · ')}</span><b>{usd(shown.close)}</b></figcaption>
  <div ref={box} tabIndex={0} role="slider" aria-label={name+' price through the day'} aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={(index??last)+1}
   aria-valuetext={shown.label+', '+usd(shown.close)+here.map(m=>', '+m.label).join('')}
   onKeyDown={e=>{
    const step=({ArrowLeft:-1,ArrowDown:-1,ArrowRight:1,ArrowUp:1} as Record<string,number>)[e.key];
    if(step){e.preventDefault();move(step);}else if(e.key==='Escape')pick(null);
   }}
   onPointerDown={choose} onPointerMove={e=>{if(e.pointerType==='mouse'||e.buttons)choose(e);}} onPointerLeave={()=>pick(null)}>
   <svg viewBox={'0 0 '+width+' '+height} aria-hidden="true">
    {grid.map(value=><g key={value}><path d={'M0 '+y(value)+'H'+(width-right)} className="rule"/><text x={width-right+8} y={y(value)+4}>{usd(value)}</text></g>)}
    {hours.map(t=><text key={t.at} x={t.x} y={height-6} textAnchor="middle">{t.label}</text>)}
    {marks.filter(m=>m.kind==='news').map(m=><g key={'n'+m.at} className="newsMark"><path d={'M'+x(m.at)+' 14V'+bottom}/><circle cx={x(m.at)} cy={bottom} r="5"/></g>)}
    {labels.map(l=><g key={l.tone} className={l.tone+'Level'}>
     <path d={'M0 '+y(l.value)+'H'+(width-right)}/><text x="4" y={l.at-5}>{l.label}</text><text x={width-right+8} y={l.at+4}>{usd(l.value)}</text></g>)}
    {candles?points.map(p=>{
     const ink=p.close>=p.open?up:down,body=Math.min(12,slot*.62);
     return <g key={p.at} transform={'translate('+x(p.at)+' 0)'} fill={ink}><path d={'M0 '+y(p.high)+'V'+y(p.low)} stroke={ink} strokeWidth="1.5"/>
      <rect x={-body/2} width={body} y={y(Math.max(p.open,p.close))} height={Math.max(1.5,Math.abs(y(p.open)-y(p.close)))}/></g>;
    }):<polyline points={points.map(p=>x(p.at)+','+y(p.close)).join(' ')} fill="none" stroke={ink} strokeWidth="2.25" strokeLinejoin="round" strokeLinecap="round"/>}
    {marks.filter(m=>m.kind!=='news').map((m,i)=>{
     const p=points.find(p=>p.at===m.at);
     if(!p)return null;
     const buy=m.kind==='buy',at=buy?y(candles?p.low:p.close)+8:y(candles?p.high:p.close)-8;
     return <path key={i} className="tradeMark" fill={buy?up:down} d={'M'+x(m.at)+' '+at+(buy?'l6 10h-12z':'l6 -10h-12z')}/>;
    })}
    {index!==null&&<path d={'M'+x(shown.at)+' 8V'+bottom} className="crosshair"/>}
    <circle cx={x(shown.at)} cy={y(shown.close)} r="4.5" fill={index===null?color:ink} stroke="#fff" strokeWidth="2"/>
    <rect x={width-right+3} y={y(close)-10} width={right-3} height="20" rx="4" fill={color}/>
    <text x={width-right+8} y={y(close)+4} className="priceTag">{usd(close)}</text>
   </svg>
  </div>
 </figure>;
}
// A tiny trend for a company button. Shape only: the numbers sit beside it.
export function Spark({values}:{values:number[]}){
 if(values.length<2)return null;
 const low=Math.min(...values),span=Math.max(values[0]*.01,Math.max(...values)-low);
 return <svg className="spark" viewBox="0 0 60 20" preserveAspectRatio="none" aria-hidden="true">
  <polyline points={values.map((v,i)=>60*i/(values.length-1)+','+(18-16*(v-low)/span)).join(' ')} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/></svg>;
}
