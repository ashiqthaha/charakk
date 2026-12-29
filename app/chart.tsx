import {useLayoutEffect,useRef,useState} from 'react';
import {percent,tone,usd} from './game';

export type Point={at:number;label:string;open:number;high:number;low:number;close:number;volume?:number;live?:boolean};
export type Level={value:number;label:string;tone:'entry'|'exit'|'goal'};
export type Mark={at:number;kind:'buy'|'sell'|'news';label:string};
// A stretch of time to look at. Gains count from the base price, or from the point before when there is none.
export type View={label:string;from:number;slots:number;points:Point[];ticks:{at:number;label:string}[];base?:number;marks?:Mark[]};
// The same prices from closer up, always ending now.
export function closer(all:View,spans:[string,number][]):View[]{
 const end=all.points.at(-1)!.at;
 return [...spans.map(([label,slots])=>{
  const from=Math.max(all.from,end-slots+1),points=all.points.filter(p=>p.at>=from);
  return {...all,label,from,slots:slots+.6,points,ticks:slots>8?all.ticks:points};
 }),all];
}

const styleKey='charakk.candles.v1';
function remembered(first:boolean){try{return (localStorage.getItem(styleKey)??(first?'1':'0'))==='1';}catch{return first;}}
// Draw at the real pixel width, so text never shrinks on a phone.
export function useWidth(){
 const box=useRef<HTMLDivElement>(null),[width,resize]=useState(320);
 useLayoutEffect(()=>{
  const observer=new ResizeObserver(([entry])=>resize(Math.max(240,Math.floor(entry.contentRect.width))));
  observer.observe(box.current!);
  return ()=>observer.disconnect();
 },[]);
 return {box,width};
}
// On a low window the chart gives up some height, so the clock below never hides it.
export const tall=(width:number)=>Math.round(Math.max(196,Math.min(300,width*.46,innerHeight*.3)));
// Round grid prices: 1, 2 or 5 times a power of ten apart.
export function grid(low:number,high:number){
 const rough=(high-low)/3,power=10**Math.floor(Math.log10(rough)),step=[1,2,5,10].map(k=>k*power).find(k=>k>=rough)!,list=[];
 for(let v=Math.ceil(low/step)*step;v<high;v+=step)list.push(v);
 return list;
}

// The one chart of the whole game. Empty space on the right is time still to come. bare: only closing prices are known, so no candles.
export default function Chart({title,about,views,levels=[],marks:every=[],money=usd,unit,candlesFirst=false,bare=false}:{
 title:string;about?:string;views:View[];levels?:Level[];marks?:Mark[];money?:(value:number)=>string;unit:string;candlesFirst?:boolean;bare?:boolean;
}){
 const {box,width}=useWidth(),[picked,pick]=useState<Point|null>(null),[span,look]=useState<string>(),[wanted,draw]=useState(()=>remembered(candlesFirst)),candles=wanted&&!bare;
 const widest=views.at(-1)!,view=views.find(v=>v.label===span)??widest,{points,from,slots,ticks,base,marks=every}=view;
 const last=points.length-1,close=points[last].close,plain=(v:number)=>money(v).replace('$','');
 // A pick stays on its own moment while the chart rolls on. Once that moment leaves, follow the latest price.
 const found=points.findIndex(p=>p.label===picked?.label&&p.live===picked.live),index=found<0?null:found,at=index??last,shown=points[at];
 const since=(i:number)=>base??points[i-1]?.close??widest.points[widest.points.indexOf(points[i])-1]?.close;
 const change=(i:number)=>since(i)?Math.round((points[i].close/since(i)!-1)*10000):null,moved=change(at),rose=(change(last)??0)>=0;
 const volume=points.some(p=>p.volume!==undefined),most=Math.max(1,...points.map(p=>p.volume??0));
 // Keep the exit in sight on the wide view. From close up, a far level waits at the edge instead of flattening the prices.
 const seen=points.flatMap(p=>candles?[p.high,p.low]:[p.close]),top=Math.max(...seen),low=Math.min(...seen);
 const reach=Math.max((top-low)*(view===widest?1:.6),close*(view===widest?.1:.006)),near=levels.filter(l=>l.value<=top+reach&&l.value>=low-reach);
 const all=[...seen,...near.map(l=>l.value)],middle=(Math.max(...all)+Math.min(...all))/2;
 // Never zoom in so far that an ordinary wobble looks like a storm.
 const half=Math.max((Math.max(...all)-Math.min(...all))/2,middle*.006)*1.14;
 const height=tall(width),floor=height+(volume?34:0),lines=grid(middle-half,middle+half);
 const right=Math.max(...[close,...lines,...levels.map(l=>l.value)].map(v=>money(v).length))*7+13,edge=width-right;
 const slot=edge/slots,x=(i:number)=>slot*(i-from+.5),y=(value:number)=>12+(height-24)*(middle+half-value)/(half*2),body=Math.max(1.5,Math.min(14,slot*.64));
 // Every label takes the nearest free spot, so none covers another. The current price comes first.
 const settle=(taken:number[],want:number,room:number)=>{
  const fits=(spot:number)=>spot>=8&&spot<=height-4&&taken.every(t=>Math.abs(t-spot)>=room);
  let off=0;
  while(off<height&&!fits(want-off)&&!fits(want+off))off++;
  const spot=fits(want-off)?want-off:want+off;
  taken.push(spot);
  return spot;
 };
 const tags=[y(close)],names:number[]=[],below=(l:Level)=>l.value<=close;
 const labels=[...levels.filter(below).sort((a,b)=>a.value-b.value),...levels.filter(l=>!below(l)).sort((a,b)=>b.value-a.value)].map(level=>{
  const far=!near.includes(level),line=far?below(level)?height-6:12:y(level.value);
  return {...level,far:far?below(level)?' ↓':' ↑':'',tag:settle(tags,line,17),name:settle(names,far?line:line<24?line+12:line-9,16)};
 });
 // Leave out time labels that would run into each other.
 let free=0;
 const times=ticks.filter(t=>t.at>=from).flatMap(t=>{
  const wide=t.label.length*3.4,spot=Math.min(width-wide,Math.max(wide,x(t.at)));
  if(spot-wide<free)return [];
  free=spot+wide+9;
  return [{...t,x:spot}];
 });
 // Names sit at the left, unless the price runs through them there and the right side is free.
 const runs=(a:number,b:number)=>labels.some(l=>points.some((p,i)=>{
  const n=points[i+1]??p,high=(q:Point)=>y(candles?q.high:q.close),low=(q:Point)=>y(candles?q.low:q.close);
  return x(n.at)>=a&&x(p.at)<=b&&Math.min(high(p),high(n))<l.name+9&&Math.max(low(p),low(n))>l.name-9;
 }));
 const beside=runs(0,72)&&!runs(edge-72,edge);
 const here=index===null?[]:marks.filter(m=>m.at===shown.at),note=here.map(m=>m.label).join(' · ')||about;
 const ohlc=['O '+plain(shown.open),'H '+plain(shown.high),'L '+plain(shown.low),...(shown.volume===undefined?[]:['Vol '+shown.volume.toLocaleString('en-US')])];
 const line=points.map(p=>x(p.at)+' '+y(p.close)).join('L');
 function choose(e:{clientX:number;currentTarget:Element}){
  const spot=from+(e.clientX-e.currentTarget.getBoundingClientRect().left)/slot-.5;
  pick(points.reduce((best,p)=>Math.abs(p.at-spot)<Math.abs(best.at-spot)?p:best));
 }
 const style=(on:boolean)=>{draw(on);try{localStorage.setItem(styleKey,on?'1':'0');}catch{}};
 return <figure className="chart">
  <figcaption><h2>{title}</h2><strong>{money(shown.close)}</strong><p>{note}</p><p><span>{shown.label}</span> {moved!==null&&<b className={tone(moved)}>{percent(moved)}</b>}</p>{candles&&<p className="ohlc">{ohlc.join('  ')}</p>}</figcaption>
  <div ref={box} className="plot" tabIndex={0} role="slider" aria-label={title+' price chart'} aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={at+1}
   aria-valuetext={shown.label+', '+money(shown.close)+(candles?', open '+money(shown.open)+', high '+money(shown.high)+', low '+money(shown.low):'')+here.map(m=>', '+m.label).join('')}
   onKeyDown={e=>{
    const next=({ArrowLeft:at-1,ArrowDown:at-1,ArrowRight:at+1,ArrowUp:at+1,Home:0,End:last} as Record<string,number>)[e.key];
    if(next!==undefined){e.preventDefault();pick(points[Math.max(0,Math.min(last,next))]);}else if(e.key==='Escape')pick(null);
   }}
   onPointerDown={choose} onPointerMove={e=>{if(e.pointerType==='mouse'||e.buttons)choose(e);}} onPointerLeave={()=>pick(null)}>
   <svg viewBox={'0 0 '+width+' '+(floor+20)} aria-hidden="true">
    {lines.map(v=><g key={v}><path d={'M0 '+y(v)+'H'+edge} className="rule"/>{tags.every(t=>Math.abs(t-y(v))>=15)&&<text x={edge+8} y={y(v)+4}>{money(v)}</text>}</g>)}
    {times.map(t=><text key={t.at} x={t.x} y={floor+15} textAnchor="middle">{t.label}</text>)}
    {volume&&points.map(p=><rect key={p.at} className="traded" x={x(p.at)-body/2} width={body} y={floor-28*(p.volume??0)/most} height={28*(p.volume??0)/most}/>)}
    {marks.filter(m=>m.kind==='news'&&m.at>=from).map((m,i)=><g key={i} className="newsMark"><path d={'M'+x(m.at)+' 12V'+floor}/><circle cx={x(m.at)} cy={floor} r="5"/></g>)}
    {labels.filter(l=>!l.far).map(l=><path key={l.tone} className={l.tone+'Line'} d={'M0 '+y(l.value)+'H'+edge}/>)}
    {candles?points.map(p=><g key={p.at} className={p.close>=p.open?'up':'down'}><path d={'M'+x(p.at)+' '+y(p.high)+'V'+y(p.low)}/>
      <rect className="body" x={x(p.at)-body/2} width={body} y={y(Math.max(p.open,p.close))} height={Math.max(1.5,Math.abs(y(p.open)-y(p.close)))}/></g>):
     <g className="price"><path d={'M'+line+'L'+x(points[last].at)+' '+height+'L'+x(points[0].at)+' '+height+'Z'}/><path d={'M'+line}/></g>}
    {marks.filter(m=>m.kind!=='news').map((m,i)=>{
     const p=points.find(p=>p.at===m.at);
     if(!p)return null;
     const buy=m.kind==='buy',tip=buy?y(candles?p.low:p.close)+8:y(candles?p.high:p.close)-8;
     return <path key={i} className={'tradeMark '+(buy?'up':'down')} d={'M'+x(m.at)+' '+tip+(buy?'l6 10h-12z':'l6 -10h-12z')}/>;
    })}
    {labels.map(l=><g key={l.tone} className="level"><text x={beside?edge-4:4} y={l.name+4} textAnchor={beside?'end':'start'}>{l.label}{l.far}</text><text x={edge+8} y={l.tag+4}>{money(l.value)}</text></g>)}
    {index!==null&&<path d={'M'+x(shown.at)+' 8V'+floor} className="crosshair"/>}
    {!candles&&<circle cx={x(shown.at)} cy={y(shown.close)} r="4.5" className={index===null?rose?'up dot':'down dot':'dot'}/>}
    <g className={rose?'up':'down'}><rect x={edge+3} y={y(close)-10} width={right-3} height="20" rx="5"/><text x={edge+8} y={y(close)+4} className="priceTag">{money(close)}</text></g>
   </svg>
  </div>
  {!bare&&<div className="chartTools">
   {views.length>1&&<div className="picks" role="group" aria-label="How far back">{views.map(v=><button key={v.label} aria-pressed={v===view} onClick={()=>{look(v.label);pick(null);}}>{v.label}</button>)}</div>}
   <div className="picks" role="group" aria-label="Chart style"><button aria-pressed={!candles} onClick={()=>style(false)}>Line</button><button aria-pressed={candles} onClick={()=>style(true)}>Candles</button></div>
  </div>}
  <details className="reading"><summary>Prices, and how to read them</summary>
   <p>{bare?'Every point is '+unit+'.':'A candle is '+unit+' in one shape. The thick part runs from the first price to the last: green rose, red fell. The thin line shows the highest and lowest.'}{volume?' The pale bars below show how many shares changed hands.':''} Drag across the chart, or use the arrow keys, to look at one moment.</p>
   <div className="tableWrap" tabIndex={0}><table aria-label={title+' prices'}><thead><tr>{['When',...(bare?[]:['Open','High','Low']),'Close',...(volume?['Volume']:[])].map(h=><th key={h} scope="col">{h}</th>)}</tr></thead>
   <tbody>{points.map(p=><tr key={p.at}><th scope="row">{p.label}</th>{(bare?[p.close]:[p.open,p.high,p.low,p.close]).map((v,i)=><td key={i}>{plain(v)}</td>)}{volume&&<td>{p.volume?.toLocaleString('en-US')??'—'}</td>}</tr>)}</tbody></table></div>
  </details>
 </figure>;
}
// A tiny trend for a company button. Shape only: the numbers sit beside it.
export function Spark({values}:{values:number[]}){
 if(values.length<2)return null;
 const low=Math.min(...values),span=Math.max(values[0]*.01,Math.max(...values)-low);
 return <svg className="spark" viewBox="0 0 60 20" preserveAspectRatio="none" aria-hidden="true">
  <polyline points={values.map((v,i)=>60*i/(values.length-1)+','+(18-16*(v-low)/span)).join(' ')} fill="none" stroke="currentColor" strokeWidth="1.5" vectorEffect="non-scaling-stroke"/></svg>;
}
