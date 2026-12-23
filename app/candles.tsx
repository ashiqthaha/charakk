import {useId,useLayoutEffect,useRef,useState} from 'react';
import {replayCandles} from '../lib/candles';
import type {Quote} from '../lib/lab';

type Bar={open:number;high:number;low:number;close:number;volume?:number;date?:string;endMs?:number};
const currency=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:6,useGrouping:false});
const price=currency.format;
const up='#087560',down='#b34a5c';

export function Change({value,previous}:{value:number;previous?:number}){
 if(!previous)return <span className="muted">First close</span>;
 const diff=value-previous,sign=diff>0?'+':diff<0?'−':'';
 return <span className={diff>0?'gain':diff<0?'loss':'muted'}>{sign}{price(Math.abs(diff))} ({sign}{Math.abs(diff/previous*100).toFixed(2)}%)</span>;
}

export default function Candles({quote,day}:{quote:Quote;day:number}){
 const bars=replayCandles(quote,day).map(b=>({open:b.open/100,high:b.high/100,low:b.low/100,close:b.close/100}));
 return <CandlePlot bars={bars} label={'Simulated · Session '+day+' of 252'}/>;
}

// The parent supplies only revealed observations. Session steps have no clock times or volume.
export function CandlePlot({bars,label,utcNow}:{bars:Bar[];label:string;utcNow?:number}){
 const box=useRef<HTMLDivElement>(null);
 const [width,setWidth]=useState(320),[range,setRange]=useState(16),[index,pick]=useState<number|null>(null);
 useLayoutEffect(()=>{
  const observer=new ResizeObserver(([entry])=>setWidth(Math.max(240,Math.floor(entry.contentRect.width))));
  observer.observe(box.current!);
  return ()=>observer.disconnect();
 },[]);
 const utc=utcNow!==undefined,description=useId();
 const [evicted,report]=useState(false);
 // A UTC pin follows its timestamp, even as the rolling buffer changes size.
 const pinned=utc&&index!==null?bars.findIndex(b=>b.endMs===index):-1;
 useLayoutEffect(()=>{
  if(utc&&index!==null&&pinned<0){pick(null);report(true);}
 },[utc,index,pinned]);
 const start=Math.max(0,Math.min(bars.length-range,pinned<0?bars.length:pinned));
 const shown=bars.slice(start,start+range),last=shown.length-1;
 const minute=bars[0].date?.includes(' '),daily=!!bars[0].date;
 const selected=utc?(pinned<0?last:pinned-start):index??last,bar=shown[selected],volume=bar.volume!==undefined;
 function select(i:number|null){
  report(false);
  pick(i===null?null:utc?shown[i].endMs!:i);
 }
 const caption=(i:number)=>shown[i].date??'Step '+(bars.length-last+i);
 const lo=Math.min(...shown.map(b=>b.low)),hi=Math.max(...shown.map(b=>b.high));
 const low=hi===lo?lo-Math.min(lo*.01,.5):lo,high=hi===lo?hi+Math.min(hi*.01,.5):hi;
 const digits=Math.max(...[low,high,shown[last].close].map(v=>price(v).length));
 const edge=width-Math.max(62,digits*7.6+12),height=Math.min(360,Math.max(248,width*.55));
 // Reserve a blank slot for an unavailable interval. Only real bars can be selected.
 const interval=600000,firstEnd=shown[0].endMs!;
 const slot=(i:number)=>utc?(shown[i].endMs!-firstEnd)/interval:i;
 const gaps:number[]=[];
 if(utc){
  for(let i=1;i<=last;i++)if(slot(i)>slot(i-1)+1)gaps.push(slot(i)-1);
  const end=shown[last].endMs!;
  if(utcNow>=end&&[720,1430].includes((end/60000)%1440))gaps.push(slot(last)+1);
 }
 const hhmm=(ms:number)=>new Date(ms).toISOString().slice(11,16);
 const gapText=gaps.map(g=>'Gap '+hhmm(firstEnd+(g-1)*interval)+'–'+hhmm(firstEnd+g*interval)+' UTC · No candle or trades.').join(' ');
 const step=edge/(Math.max(slot(last),...gaps)+1),body=Math.min(24,step*.63);
 function point(px:number){
  const at=Math.max(0,Math.min(slot(last),Math.floor(px/step)));
  if(gaps.includes(Math.floor(px/step)))return;
  const i=shown.findIndex((_,i)=>slot(i)===at);
  if(i>=0)select(i);
 }
 const x=(i:number)=>step*(slot(i)+.5),y=(v:number)=>18+(height-36)*(high-v)/(high-low);
 const maxVol=Math.max(1,...shown.map(b=>b.volume??0)),bottom=height+(volume?64:0);
 const close=shown[last].close,line=y(close),color=close>=shown[last].open?up:down;
 const ticks=Array.from({length:6},(_,i)=>high-(high-low)*i/5);
 const axis=(v:number)=>daily?price(v).slice(1):v.toFixed(2);
 const labels=Array.from({length:shown.length},(_,i)=>i).filter(i=>{
  if(i===0||i===last)return true;
  const spacing=Math.ceil((daily?90:64)/step);
  return i%spacing===0&&last-i>=spacing;
 });
 const fields=['open','high','low','close'] as const;
 const reading=caption(selected)+(utc?' UTC':'')+', '+fields.map(k=>k+' '+price(bar[k])).join(', ')+(volume?', volume '+bar.volume:'');
 return <figure className="candles">
  <figcaption><span>{label}</span><span>{caption(selected)}</span></figcaption>
  <div className="readout">{fields.map(k=><span key={k}>{k[0].toUpperCase()} <b>{price(bar[k]).slice(1)}</b></span>)}
   {volume&&<span>Vol <b>{bar.volume!.toLocaleString('en-US')}</b></span>}
  </div>
  {utc&&<div id={description} className="utcNote" role="status">
   {evicted?'Selected candle left the window. Following latest.':pinned>=0?'Pinned · Escape to follow latest.':'Following latest.'}
   {gapText&&<strong>{gapText}</strong>}
  </div>}
  <div aria-describedby={utc?description:undefined} ref={box} className="plot" role="slider" aria-label={label+' candle'} aria-valuemin={1} aria-valuemax={shown.length}
   aria-valuenow={selected+1} aria-valuetext={reading} tabIndex={0}
   onKeyDown={e=>{
    const next=({ArrowLeft:selected-1,ArrowDown:selected-1,ArrowRight:selected+1,ArrowUp:selected+1,Home:0,End:last,Escape:last} as Record<string,number>)[e.key];
    if(next!==undefined){e.preventDefault();select(utc&&e.key==='Escape'?null:Math.min(last,Math.max(0,next)));}
   }}
   onPointerDown={e=>{e.currentTarget.focus({preventScroll:true});point(e.clientX-e.currentTarget.getBoundingClientRect().left);}}
   onPointerMove={e=>{if(e.buttons===1)point(e.clientX-e.currentTarget.getBoundingClientRect().left);}}>
   <svg viewBox={'0 0 '+width+' '+(bottom+26)} aria-hidden="true">
    {ticks.map((v,i)=><g key={i}>
     <path d={'M0 '+y(v)+'H'+edge} stroke="#e5eaf0"/>
     {Math.abs(y(v)-line)>18&&axis(v)!==axis(close)&&(!i||axis(v)!==axis(ticks[i-1]))&&<text x={width-6} y={y(v)+4} textAnchor="end">{axis(v)}</text>}
    </g>)}
    {gaps.map(g=><g key={g} className="gap">
     <rect x={g*step} width={step} height={height} fill="#f7e6c8"/>
     <path d={'M'+(g+.5)*step+' 0V'+height} stroke="#865013" strokeDasharray="4 4"/>
    </g>)}
    {utc&&<text x={width-6} y={bottom+17} textAnchor="end">UTC</text>}
    {labels.map(i=><g key={i}>
     <path d={'M'+x(i)+' 0V'+bottom} stroke="#eef1f6"/>
     <text x={Math.min(edge-21,Math.max(25,x(i)))} y={bottom+17} textAnchor="middle">{minute?caption(i).slice(-5):daily?caption(i).slice(5):caption(i)}</text>
    </g>)}
    {volume&&<path d={'M0 '+height+'H'+edge} stroke="#dce3ec"/>}
    {shown.map((b,i)=>{
     const ink=b.close>=b.open?up:down;
     return <g key={i} transform={'translate('+x(i)+' 0)'} fill={ink}>
      <line y1={y(b.high)} y2={y(b.low)} stroke={ink} strokeWidth="1.5"/>
      <rect className="body" x={-body/2} width={body} y={y(Math.max(b.open,b.close))} height={Math.max(1,Math.abs(y(b.open)-y(b.close)))}/>
      {volume&&<rect opacity=".68" x={-body/2} width={body} y={bottom-54*b.volume!/maxVol} height={54*b.volume!/maxVol}/>}
     </g>;
    })}
    <path d={'M'+x(selected)+' 0V'+bottom} stroke="#76869a" strokeDasharray="3 4"/>
    <path d={'M0 '+line+'H'+edge} stroke={color} strokeDasharray="3 3"/>
    <rect x={edge} y={line-10} width={width-edge} height="20" rx="3" fill={color}/>
    <text x={width-6} y={line+4} textAnchor="end" className="marker">{price(close).slice(1)}</text>
    <circle cx={x(selected)} cy={y(bar.close)} r="4" stroke="#ffffff" fill="#18365d" strokeWidth="2"/>
   </svg>
  </div>
  <div className="ranges" role="group" aria-label="Visible candles">
   {[4,8,16].filter(n=>n<bars.length).concat(bars.length).map(n=><button key={n} aria-pressed={Math.min(range,bars.length)===n} onClick={()=>{setRange(utc&&n===bars.length?Infinity:n);if(!utc)pick(null)}}>{n} {minute?'bars':daily?(n===1?'day':'days'):'steps'}</button>)}
   {utc?<button disabled={pinned<0} onClick={()=>select(null)}>Latest</button>:<span>{volume?'Volume below':'No volume data'}</span>}
  </div>
  <details><summary>Chart guide &amp; prices</summary>
   <p>Tap or use arrow keys to inspect a candle. O, H, L and C show open, high, low and close in USD. Teal means close ≥ open. Red means close &lt; open. The dotted price line marks the {utc?'last visible':'latest'} close.</p>
   <p>{utc?'Times mark the end of completed ten-minute intervals in UTC. Shaded gaps have no candle. Orders use simulated prints only. Select Latest or press Escape to resume following.':daily?'Each candle is one supplied observation in New York time. Gaps are skipped.':'Steps illustrate a completed fictional session. They have no real time scale. Paper orders use the session close.'}</p>
   <div className="tableWrap" tabIndex={0}><table aria-label="Visible prices in USD"><thead><tr>{[utc?'End (UTC)':daily?'Date':'Step','Open','High','Low','Close'].map(h=><th key={h}>{h}</th>)}</tr></thead>
   <tbody>{shown.map((b,i)=><tr key={i}><th scope="row">{caption(i)}</th>{fields.map(k=><td key={k}>{price(b[k])}</td>)}</tr>)}</tbody></table></div>
  </details>
 </figure>;
}
