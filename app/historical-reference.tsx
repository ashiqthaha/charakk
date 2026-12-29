import type {KeptSession} from '../lib/academy';
import HistoryWallet from './history-wallet';
import {currentClose} from '../lib/history-wallet.mjs';
import {PracticeNotebook,SaveObservation,usePracticeNotebook} from './practice-notebook';
import {objectives,observationPhase} from '../lib/history-objectives.mjs';
import {useEffect,useMemo,useRef,useState} from 'react';
import {grid,tall,useWidth} from './chart';
import {Dock,Player,faster,showRace} from './desk';
import {forecastNext,gradeForecast,reviewPredictions,predictionRecap,predictionRecapText,confidenceRecap,confidenceLabel,validHistoricalResponse} from '../lib/history-practice.mjs';
import {filterSessionDates,searchHistoricalSymbols,randomHistoricalSession} from '../lib/history-selection.mjs';
import {historicalClock,historicalWindow} from '../lib/history-clock.mjs';
import {revealedVolume,displayHistoricalVolume} from '../lib/history-volume.mjs';
import {addHistoricalLevel,visibleHistoricalLevels,historicalLevel} from '../lib/history-levels.mjs';
import {historicalAnatomy} from '../lib/history-anatomy.mjs';
import {historicalSpan} from '../lib/history-span.mjs';
import {practiceSnapshot,savePracticeSnapshot,comparisonText,MAX_PRACTICE_RUNS} from '../lib/history-comparison.mjs';
type Direction='up'|'down'|'flat';
type Confidence='low'|'medium'|'high';
type Score={step:number;guess:Direction;confidence?:Confidence;actual?:Direction;outcome:'correct'|'incorrect'|'unscored'};
type Source={sourceId:string;sourceLabel:string;attribution:string;kind:string};
type Session={sha256:string;symbol:string;exchange:string;openMs:number;closeMs:number};
type PracticeRun=NonNullable<ReturnType<typeof practiceSnapshot>>;
declare const __HISTORICAL_EXERCISE__:boolean;
type RunBoard={exercise:boolean;book:ReturnType<typeof usePracticeNotebook>;allocate:()=>number;save:(snapshot:PracticeRun)=>void;ids:number[];full:boolean;open:()=>void};
function sourceForRecap(source:Source){return source.sourceLabel+(source.sourceId==='hf-iex-raw'?' | Data provided for free by IEX. Terms: https://www.iex.io/legal/hist-data-terms; HF Data Library: https://hfdatalibrary.com/pages/terms':'');}
function saveText(text:string,filename:string){const href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'})),a=document.createElement('a');a.href=href;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(href),1000);}
type Draft={objective:keyof typeof objectives;mark?:{step:number;index:number}|null;levels?:{step:number;field:PriceField}[];reflection?:string;volume?:boolean};
type Catalog=Source&{resumable?:boolean;draft?:Draft;prefix?:View;high?:number;token?:string;durationMs?:number;symbols:{symbol:string;count:number}[];coverageStartMs:number;coverageEndMs:number};
type Candle={open:number;high:number;low:number;close:number;volume:number};
type Window={startMs:number;endMs:number;coverage:'traded'|'no-trades'|'unknown';candle:Candle|null};
type View=Source&{identity:Session;steps:number;maxSteps:number;windows:Window[]};
const date=(t:number)=>new Date(t).toISOString().slice(0,10);
type ClockZone='ET'|'UTC'|'elapsed';
type PriceField='open'|'high'|'low'|'close';
type Mark={id:string;step:number;field:PriceField;endMs:number;price:number};
const money=(n:number)=>n.toFixed(2);
function useRequest<T>(query:string|null,retry=0,manifest?:string){
 const [result,set]=useState<{key:string;attempt:number;manifest?:string;exercise?:boolean;value?:T;error?:boolean}>();
 useEffect(()=>{
  if(query===null)return;
  const abort=new AbortController();
  const headers:Record<string,string>={'X-Charakk-History':'2'};
  if(manifest){
   headers['X-Repeat-Manifest']=manifest;
   headers['X-Practice-Notebook']=document.getElementById('root')?.dataset.notebook??'';
  }
  const opaque=query.startsWith('{');
  if(opaque){
   headers['Content-Type']='application/json';
   headers['X-Practice-Notebook']=document.getElementById('root')?.dataset.notebook??'';
  }
  fetch(opaque?'/api/history-blind':'/api/history-reference'+query,{headers,signal:abort.signal,cache:'no-store',
   ...(opaque?{method:'POST',body:query}:{})}).then(async r=>{
   const pin=r.headers.get('X-Charakk-Manifest')??'';
   if(!r.ok||(manifest&&pin!==manifest))throw Error();
   const value=await r.json();if(value.kind!=='historical-chart-only')throw Error();
   if(!abort.signal.aborted)set({key:query,attempt:retry,value,manifest:pin,exercise:r.headers.get('X-Charakk-Exercise')==='1'});
  }).catch(()=>{if(!abort.signal.aborted)set({key:query,attempt:retry,error:true});});
  return ()=>abort.abort();
 },[query,retry,manifest]);
 return result?.key===query&&result.attempt===retry?result:undefined;
}
const dollars=(n:number)=>'$'+money(n),beat=4000;
// Clock labels under a drawing, leaving out the ones that would run into each other.
function clocks(windows:Window[],zone:ClockZone,slot:number,edge:number){
 let free=0;
 return windows.flatMap((w,i)=>{
  const label=historicalClock(w.endMs,zone),wide=label.length*3.4+2,x=Math.min(edge-wide,Math.max(wide,(i+.5)*slot));
  if(x-wide<free)return [];
  free=x+wide+9;
  return [{at:w.endMs,x,label}];
 });
}
const gap=(w:{coverage:string})=>w.coverage==='unknown'?'unknown':'untraded';
const covered=(w:Window)=>w.coverage==='unknown'?'Unknown':w.coverage==='no-trades'?'No trades':'Observed';
const ohlc=(c:Candle)=>'O '+money(c.open)+'  H '+money(c.high)+'  L '+money(c.low)+'  C '+money(c.close);
const spoken=(w:Window,zone:ClockZone)=>historicalClock(w.endMs,zone)+', '+(w.candle?ohlc(w.candle):covered(w));
// The game's chart with room for what a past session needs: gaps, your own levels and a measured move.
function Plot({windows,zone,levels,comparison,picked,pick}:{windows:Window[];zone:ClockZone;levels:Mark[];comparison:ReturnType<typeof historicalSpan>;picked:number|null;pick:(at:number|null)=>void}){
 const {box,width}=useWidth(),candles=windows.flatMap(w=>w.candle?[w.candle]:[]),last=candles.at(-1);
 if(!last)return <div ref={box} className="plot empty"><p>No verified candle revealed yet.</p>{!windows.length&&<p>Press +10 min to see how the day begins.</p>}</div>;
 const high=Math.max(...candles.map(c=>c.high)),low=Math.min(...candles.map(c=>c.low)),middle=(high+low)/2,half=Math.max((high-low)*.57,middle*.001,.01);
 const height=tall(width),lines=grid(middle-half,middle+half).filter((v,i,all)=>!i||money(v)!==money(all[i-1]));
 const right=Math.max(...[last.close,...lines].map(v=>dollars(v).length))*7+13,edge=width-right,slot=edge/Math.max(10,windows.length),body=Math.max(1.5,Math.min(20,slot*.6));
 const x=(i:number)=>slot*(i+.5),y=(p:number)=>12+(height-24)*(middle+half-p)/(half*2);
 const at=Math.min(picked??windows.length-1,windows.length-1),choose=(e:{clientX:number;currentTarget:Element})=>pick(Math.max(0,Math.min(windows.length-1,Math.floor((e.clientX-e.currentTarget.getBoundingClientRect().left)/slot))));
 return <div ref={box} className="plot" tabIndex={0} role="slider" aria-label="Revealed historical candles. Shaded columns represent missing or no-trade intervals." aria-valuemin={1} aria-valuemax={windows.length} aria-valuenow={at+1} aria-valuetext={spoken(windows[at],zone)}
  onKeyDown={e=>{
   const next=({ArrowLeft:at-1,ArrowDown:at-1,ArrowRight:at+1,ArrowUp:at+1,Home:0,End:windows.length-1} as Record<string,number>)[e.key];
   if(next!==undefined){e.preventDefault();pick(Math.max(0,Math.min(windows.length-1,next)));}else if(e.key==='Escape')pick(null);
  }}
  onPointerDown={choose} onPointerMove={e=>{if(e.pointerType==='mouse'||e.buttons)choose(e);}} onPointerLeave={()=>pick(null)}>
 <svg viewBox={'0 0 '+width+' '+(height+20)} aria-hidden="true">
  {windows.map((w,i)=>!w.candle&&<rect key={w.endMs} className={gap(w)} x={i*slot} width={slot-1} height={height}/>)}
  {lines.map(v=><g key={v}><path d={'M0 '+y(v)+'H'+edge} className="rule"/>{Math.abs(y(v)-y(last.close))>=15&&<text x={edge+8} y={y(v)+4}>{dollars(v)}</text>}</g>)}
  {clocks(windows,zone,slot,edge).map(t=><text key={t.at} x={t.x} y={height+15} textAnchor="middle">{t.label}</text>)}
  {levels.map(level=><g key={level.id}><title>{level.field} reference at {money(level.price)}</title><line data-testid={'reference-line-'+level.id} className="yourLevel" x1="0" x2={edge} y1={y(level.price)} y2={y(level.price)}/></g>)}
  {windows.map((w,i)=>w.candle&&<g key={w.endMs} className={w.candle.close>=w.candle.open?'up':'down'}><path d={'M'+x(i)+' '+y(w.candle.high)+'V'+y(w.candle.low)}/>
   <rect x={x(i)-body/2} width={body} y={y(Math.max(w.candle.open,w.candle.close))} height={Math.max(1.5,Math.abs(y(w.candle.open)-y(w.candle.close)))}/></g>)}
  {comparison&&<g aria-label="Measured close endpoints" className="measured">{([['A',comparison.a],['B',comparison.b]] as const).map(([label,n])=>
   <g key={label}><line data-testid={'span-marker-'+label} x1={x(n-1)} x2={x(n-1)} y1="14" y2={height}/><text x={x(n-1)} y="11" textAnchor="middle">{label}</text></g>)}</g>}
  {picked!==null&&<path d={'M'+x(at)+' 8V'+height} className="crosshair"/>}
  <g className={last.close>=last.open?'up':'down'}><rect x={edge+3} y={y(last.close)-10} width={right-3} height="20" rx="5"/><text x={edge+8} y={y(last.close)+4} className="priceTag">{dollars(last.close)}</text></g>
 </svg></div>;
}
function VolumePlot({windows,zone}:{windows:Window[];zone:ClockZone}) {
 const {box,width}=useWidth(),volume=revealedVolume(windows);
 if(!volume?.observed)return <div ref={box}><p>No observed volume revealed yet.</p></div>;
 // Scaled only by what is already revealed.
 const most=displayHistoricalVolume(volume.max),edge=width-Math.max(62,most.length*7+13),slot=edge/Math.max(10,windows.length),body=Math.max(1.5,Math.min(20,slot*.6)),floor=72;
 return <div ref={box} className="plot"><svg viewBox={'0 0 '+width+' '+(floor+20)} role="img" aria-label="Revealed historical observed volume, with gaps marked.">
  <path d={'M0 '+floor+'H'+edge} className="rule"/><text x={edge+8} y="12">{most}</text><text x={edge+8} y={floor+4}>0</text>
  {volume.rows.map((row,i)=>{
   const v=row.volume,h=v===null||volume.max<=0?0:Math.max(v?1:0,v/volume.max*(floor-4));
   return v===null?<rect key={row.endMs} className={gap(row)} x={i*slot} width={slot-1} height={floor}/>:<rect key={row.endMs} className="traded" x={slot*(i+.5)-body/2} width={body} y={floor-Math.max(h,2)} height={Math.max(h,2)}/>;
  })}
  {clocks(windows,zone,slot,edge).map(t=><text key={t.at} x={t.x} y={floor+15} textAnchor="middle">{t.label}</text>)}
 </svg></div>;
}
function CandleAnatomy({windows,zone,selected,setSelected,open,setOpen,playing}:{windows:Window[];zone:ClockZone;selected:number;setSelected:(step:number)=>void;open:boolean;setOpen:(value:boolean)=>void;playing:boolean}){
 const observed=windows.flatMap((w,i)=>historicalAnatomy(windows,i+1)?[i+1]:[]);
 const step=selected||observed.at(-1)||0,info=historicalAnatomy(windows,step),hidden=selected>0&&!observed.includes(selected);
 const usd=(cent:number)=>'$'+(cent/100).toFixed(2),pct=(fraction:number|null)=>fraction===null?'—':(fraction*100).toFixed(1)+'%';
 return <details className="panel" open={open} onToggle={event=>setOpen(event.currentTarget.open)}>
  <summary>Inspect candle anatomy</summary>
  <p className="quiet">See the body and upper/lower wicks of a revealed observed candle, at the same cent precision as the table. This describes its shape, not what the next candle will do.</p>
  <label htmlFor="history-anatomy-step">Candle to inspect</label>
  <select id="history-anatomy-step" value={selected} disabled={playing||(!observed.length&&!selected)} onChange={e=>setSelected(Number(e.target.value))}>
    <option value={0}>Latest observed candle</option>
    {hidden&&<option value={selected}>Interval {selected} (not currently revealed)</option>}
    {observed.map(n=><option key={n} value={n}>{n} · {historicalClock(windows[n-1].endMs,zone)}</option>)}
  </select>
  {info?<section aria-label="Selected candle anatomy">
   <p><strong>Interval {info.step} · {historicalClock(info.endMs,zone)} · {info.direction==='up'?'Up candle':info.direction==='down'?'Down candle':'Unchanged open and close'}</strong></p>
   <p>Open {usd(info.open)} · Close {usd(info.close)} · High {usd(info.high)} · Low {usd(info.low)}</p>
   <div className="tableWrap"><table aria-label="Candle measurements"><thead><tr><th>Component</th><th>Size</th><th>Share of range</th></tr></thead><tbody>
    <tr><th scope="row">Full range</th><td>{usd(info.range)}</td><td>{info.range?'100%':'—'}</td></tr>
    <tr><th scope="row">Upper wick</th><td>{usd(info.upper)}</td><td>{pct(info.upperShare)}</td></tr>
    <tr><th scope="row">Body</th><td>{usd(info.body)}</td><td>{pct(info.bodyShare)}</td></tr>
    <tr><th scope="row">Lower wick</th><td>{usd(info.lower)}</td><td>{pct(info.lowerShare)}</td></tr>
   </tbody></table></div>
   <p>Open-to-close change: {info.change<0?'−':info.change>0?'+':''}{usd(Math.abs(info.change))}.</p>
   {info.range===0&&<p className="quiet">No displayed price range; percentages are not defined.</p>}
  </section>:<p className="quiet">{hidden?'Selected candle is not currently revealed. Reveal it again to inspect, or choose a different candle.':'No observed candle to inspect yet.'}</p>}
 </details>;
}
function SpanComparison({windows,zone,a,b,setA,setB,open,setOpen,playing,info}:{windows:Window[];zone:ClockZone;a:number;b:number;setA:(n:number)=>void;setB:(n:number)=>void;open:boolean;setOpen:(v:boolean)=>void;playing:boolean;info:ReturnType<typeof historicalSpan>}){
 const observed=windows.flatMap((w,i)=>historicalAnatomy(windows,i+1)?[i+1]:[]);
 const hidden=(a>0&&!observed.includes(a))||(b>0&&!observed.includes(b));
 const usd=(c:number)=>'$'+(c/100).toFixed(2),signed=(c:number)=> (c<0?'−':c>0?'+':'')+usd(Math.abs(c));
 return <details className="panel" open={open} onToggle={e=>setOpen(e.currentTarget.open)}>
  <summary>Measure a revealed move</summary>
  <p className="quiet">Choose two already observed closes, A before B. Compare the change and elapsed time, and the high/low of the observed candles between them. This is a descriptive measurement, not a trade or forecast.</p>
  <div className="sourceBar" role="group" aria-label="Choose measurement endpoints">
  {([{label:'Start (A)',id:'history-span-a',value:a,set:setA},{label:'End (B)',id:'history-span-b',value:b,set:setB}]).map(({label,id,value,set})=><div key={id}>
   <label htmlFor={id}>{label}</label>
   <select id={id} value={value} disabled={playing||(!observed.length&&!value)} onChange={e=>set(Number(e.target.value))}>
    <option value={0}>Choose observed interval</option>
    {value>0&&!observed.includes(value)&&<option value={value}>Interval {value} (not currently revealed)</option>}
    {observed.map(n=><option key={n} value={n}>{n} · {historicalClock(windows[n-1].endMs,zone)}</option>)}
   </select></div>)}
   <button type="button" disabled={playing||(!a&&!b)} onClick={()=>{setA(0);setB(0);}}>Clear measurement</button>
  </div>
  {info?<section aria-label="Revealed move measurement">
   <p>A · interval {info.a} · {historicalClock(info.aEnd,zone)} · close {usd(info.aClose)}</p>
   <p>B · interval {info.b} · {historicalClock(info.bEnd,zone)} · close {usd(info.bClose)}</p>
   <dl>
    <dt>Close-to-close change</dt><dd data-testid="span-change">{signed(info.change)} {info.changeShare===null?'(percentage undefined)':'('+((info.changeShare>0?'+':'')+(info.changeShare*100).toFixed(2))+'%)'}</dd>
    <dt>Elapsed between closes</dt><dd data-testid="span-elapsed">{Number(info.elapsedMinutes.toFixed(2))} min</dd>
    <dt>Observed candle high / low (A through B)</dt><dd>{usd(info.high)} / {usd(info.low)}</dd>
    <dt>Observed range</dt><dd data-testid="span-range">{usd(info.range)}</dd>
    <dt>Coverage</dt><dd data-testid="span-coverage">{info.observed} observed · {info.unknown} unknown · {info.noTrades} no trades</dd>
   </dl>
   {(info.unknown>0||info.noTrades>0)&&<p className="quiet">Missing or no-trade windows are not estimated. The observed range is not a complete account of price movement.</p>}
  </section>:<p className="quiet">{hidden?'A selected endpoint is not currently revealed. Reveal it again or choose another.':a>0&&b>0&&a>=b?'Choose A earlier than B.':'Choose two observed intervals to measure.'}</p>}
 </details>;
}
function Replay({session,source,zone,setZone,board,blind=false,resetBlind,repeat,resumed}:{resumed?:Catalog;resetBlind?:()=>void;repeat?:KeptSession;session:Session;source:Source;zone:ClockZone;setZone:(zone:ClockZone)=>void;board:RunBoard;blind?:boolean}){
 const draft=blind&&resumed?.prefix?resumed.draft:undefined;
 const [objective,setObjective]=useState<keyof typeof objectives>(draft?.objective??'trend');
 const [mark,setMark]=useState<{step:number;choice:string}|null>(draft?.mark?{step:draft.mark.step,choice:objectives[draft.objective].choices[draft.mark.index]}:null);
 const focus=objectives[objective];
 const [showVolume,setShowVolume]=useState(draft?.volume??(objective==='volume'));
 const [saving,setSaving]=useState(false),[saveError,setSaveError]=useState(false);
 const [revealing,askReveal]=useState(false);
 const disclosure=useRequest<{identity:Session;manifest:string}>(blind&&revealing?JSON.stringify({action:'reveal',token:session.sha256}):null);
 const identified=disclosure?.value?.identity,pin=disclosure?.value?.manifest;
 const known=identified??session;
 const [anatomyStep,setAnatomyStep]=useState(0),[anatomyOpen,setAnatomyOpen]=useState(false);
 const [spanA,setSpanA]=useState(0),[spanB,setSpanB]=useState(0),[spanOpen,setSpanOpen]=useState(false);
 const [levels,setLevels]=useState<Mark[]>(()=>draft?.levels?.reduce((list,item)=>
  addHistoricalLevel(list,resumed!.prefix!.windows,item.step,item.field) as Mark[],[] as Mark[])??[]),[levelStep,setLevelStep]=useState(0),[levelField,setLevelField]=useState<PriceField>('close'),[levelPanelOpen,setLevelPanelOpen]=useState(false);
 const guided=blind||!!repeat;
 const concealed=blind&&!identified;
 const [prefix,setPrefix]=useState(resumed?.prefix);
 const [steps,move]=useState(prefix?.steps??0),[retry,setRetry]=useState(0);
 function setSteps(next:number|((step:number)=>number)){setPrefix(undefined);move(next);}
 const [playing,setPlaying]=useState(false),[speed,rate]=useState(2),[picked,pick]=useState<number|null>(null);
 const [guess,setGuess]=useState<Direction|null>(null),[scores,setScores]=useState<Score[]>([]);
 const [confidence,setConfidence]=useState<Confidence|undefined>(undefined);
 const pending=useRef<ReturnType<typeof forecastNext>>(null), furthest=useRef(resumed?.high??0),verified=useRef(resumed?.high??0);
 const [mistakesOnly,setMistakesOnly]=useState(false);
 const [feedback,setFeedback]=useState(''),[reflection,setReflection]=useState(draft?.reflection??'');
 const [runId,setRunId]=useState(0),[saveNotice,setSaveNotice]=useState('');
 const [observationId,setObservationId]=useState(()=>crypto.randomUUID());
 function restart(){if(resetBlind){resetBlind();return;}setObservationId(crypto.randomUUID());setMark(null);if(guided){setShowVolume(objective==='volume');}setRunId(0);setSaveNotice('');setSpanA(0);setSpanB(0);setAnatomyStep(0);setLevels([]);setLevelStep(0);setLevelField('close');setPlaying(false);pending.current=null;furthest.current=0;verified.current=0;setMistakesOnly(false);setGuess(null);setConfidence(undefined);setScores([]);setReflection('');setFeedback('');setSteps(0);}
 // Discard stale responses on session change or step change, including rapid navigation.
 const fetched=useRequest<View>(prefix?null:blind?JSON.stringify({action:'view',token:session.sha256,steps}):'?sha='+session.sha256+'&steps='+steps+(repeat?'&repeat=1':''),retry,repeat?.manifest);
 const result=useMemo(()=>prefix?{value:prefix,error:false,exercise:false}:fetched,[prefix,fetched]);
 // Only the selected exact session and requested completed intervals may render.
 const max=Math.ceil((session.closeMs-session.openMs)/600000);
 const raw=useMemo(()=>blind&&result?.value?{...result.value,identity:session}:result?.value,[blind,result,session]);
 const v=raw&&validHistoricalResponse(raw,session,steps,max)?raw:undefined;
 const failed=Boolean(result?.error||(raw&&!v));
 // The last verified view stays on screen while the next one loads, so nothing jumps.
 const kept=useRef<View|undefined>(undefined);
 if(v)kept.current=v;
 const shown=v??(failed?undefined:kept.current),seen=shown?.windows??[];
 const phase=guided&&shown?observationPhase(shown.windows,objective,mark,shown.steps===max):'waiting';
 const reflect=steps>=furthest.current&&(phase==='review'||phase==='insufficient');
 const firstLook=shown&&mark&&steps>=mark.step?'Interval '+mark.step+' · '+mark.choice:'';
 const observedSteps=seen.flatMap((w,i)=>w.coverage==='traded'&&w.candle?[i+1]:[]);
 const selectedLevelStep=observedSteps.includes(levelStep)?levelStep:(observedSteps.at(-1)??0);
 const candidateLevel=historicalLevel(v?.windows??[],selectedLevelStep,levelField) as Mark|null;
 const visibleLevels=visibleHistoricalLevels(levels,seen) as Mark[];
 const pauseRequest=useRef<AbortController|null>(null);
 useEffect(()=>()=>pauseRequest.current?.abort(),[]);
 async function pauseDraft(){
  if(!v||saving||playing||revealing||steps<furthest.current)return;
  const controller=pauseRequest.current=new AbortController();
  setSaving(true);setSaveError(false);
  try{
   const result=await fetch('/api/history-blind',{signal:controller.signal,method:'POST',cache:'no-store',headers:{
    'Content-Type':'application/json','X-Practice-Notebook':document.getElementById('root')?.dataset.notebook??''},
    body:JSON.stringify({action:'pause',token:session.sha256,steps,draft:{objective,volume:showVolume,
     reflection,mark:mark&&{step:mark.step,index:focus.choices.indexOf(mark.choice)},
     levels:visibleLevels.map(({step,field})=>({step,field}))}})});
   if(!result.ok||!(await result.json()).paused)throw Error();
   if(!controller.signal.aborted)window.location.replace('/');
  }catch{setSaving(false);setSaveError(true);}
 }
 const comparison=historicalSpan(seen,spanA,spanB);
 const eligible=Boolean(!playing&&v&&steps===v.steps&&steps>=furthest.current&&forecastNext(v,'up'));
 const directionLabel=(direction:Direction)=>direction==='up'?'Up':direction==='down'?'Down':'Unchanged';
 const graded=scores.filter(s=>s.outcome!=='unscored'),correct=graded.filter(s=>s.outcome==='correct').length;
 useEffect(()=>{
  if(!result)return;
  if(failed){setPlaying(false);pending.current=null;setGuess(null);setConfidence(undefined);setFeedback('Interval could not be verified; no prediction scored.');return;}
  if(!v||v.identity.sha256!==session.sha256||v.steps!==steps)return;
  furthest.current=Math.max(furthest.current,steps);verified.current=Math.max(verified.current,steps);
  const attempt=pending.current;
  if(!attempt)return;
  pending.current=null;
  const score=gradeForecast(attempt,v) as Score|null;
  if(!score){setFeedback('Interval could not be verified; no prediction scored.');return;}
  setScores(prior=>prior.some(s=>s.step===score.step)?prior:[...prior,score]);
  setFeedback(score.outcome==='unscored'?'No observed next close; prediction not scored.':
   (score.outcome==='correct'?'Correct. ':'Not quite. ')+'Next observed close: '+directionLabel(score.actual!)+'.');
 },[result,v,session.sha256,steps,failed]);
 // Playback advances only after the currently requested interval has arrived.
 // Pausing, changing speed, remounting a session, or a failed response cancels
 // the pending timer. Future intervals are never prefetched.
 useEffect(()=>{
  if(!playing)return;
  if(steps>=max||failed){setPlaying(false);return;}
  if(!v||v.steps!==steps||v.identity.sha256!==session.sha256)return;
  const timer=setTimeout(()=>{
   pending.current=null;
   setFeedback('');setSteps(steps+1);
  },beat/speed);
  return ()=>clearTimeout(timer);
 },[playing,speed,steps,max,failed,v,session.sha256]);
 function reveal(){
  if(!v||steps===max||v.steps!==steps)return;
  if(!steps)showRace();
  pending.current=eligible&&guess?forecastNext(v,guess,confidence):null;
  // The greatest revealed step advances only on a verified response. A failed read is not a revealed interval.
  setGuess(null);setConfidence(undefined);setFeedback('');setSteps(steps+1);
 }
 function back(){setPlaying(false);pending.current=null;setGuess(null);setConfidence(undefined);setFeedback('');setSteps(s=>Math.max(0,s-1));}
 function review(step:number){
  if(playing||!v||pending.current||!Number.isSafeInteger(step)||step<1||step>verified.current)return;
  setGuess(null);setConfidence(undefined);setFeedback('');setSteps(step);
 }
 const reviewed=reviewPredictions(scores,verified.current,mistakesOnly) as Score[];
 const recap=predictionRecap(scores,verified.current);
 const confidenceSummary=confidenceRecap(scores,verified.current);
 const volumePanel=showVolume&&shown&&<section aria-label="Historical volume">
    <h3>Observed volume</h3>
    <VolumePlot windows={shown.windows} zone={zone}/>
    <p className="quiet">{source.sourceId==='hf-iex-raw'?'IEX-only split-adjusted archive; not consolidated market volume.':'Source-specific historical volume, not a live market feed.'} Only revealed intervals are shown. A shaded gap has no assumed volume.</p>
   </section>;
 const reflectionField=<div className="predictionReview">
    <label htmlFor="practice-reflection">What did you notice? (optional)</label>
    <textarea id="practice-reflection" maxLength={1000} rows={3} value={reflection} onChange={event=>setReflection(event.target.value)} placeholder={blind?"Describe what you saw in your own words.":"What pattern did you expect, and what surprised you?"}/>
    <p className="quiet">{concealed&&resumed?.resumable!==false?'Use Pause and keep draft before leaving. Starting over clears the draft.':'Restarting or switching drills clears your draft.'} Leave out personal details.</p>
 </div>;
 function downloadRecap(){
  if(concealed)return;
  const text=predictionRecapText({symbol:known.symbol,date:date(known.openMs),source:sourceForRecap(source),scores,verifiedStep:verified.current,note:reflection});
  if(!text)return;
  saveText((blind?'Focus · '+focus.title+'\n'+firstLook+'\n':'')+text,'charakk-'+known.symbol+'-'+date(known.openMs)+'-recap.txt');
 }

 const saved=board.ids.includes(runId);
 function saveRun(){
  if(concealed||playing||guess||!v||pending.current||(!saved&&board.full))return;
  const id=runId||board.allocate();
  const snapshot=practiceSnapshot({id,symbol:known.symbol,date:date(known.openMs),source:sourceForRecap(source),scores,verifiedStep:verified.current,blind});
  if(!snapshot)return;
  setRunId(id);board.save(snapshot);setSaveNotice(saved?'Comparison run updated.':'Run added to practice comparison.');
 }

 const looked=seen[picked??seen.length-1]??seen.at(-1);
 if(saving)return <p role="status">Keeping draft…</p>;
 if(repeat&&failed)return <p role="alert">Kept session unavailable. The archive, session or sign-in may have changed. No other session was loaded.</p>;
 return <>
  {guided&&<div className="panel practiceFocus">
   {repeat&&<strong>Repeat practice · Known session · {repeat.symbol}</strong>}
   {steps===0&&furthest.current===0&&!playing?<label>Practice objective
    <select value={objective} onChange={event=>{
     const key=event.target.value as keyof typeof objectives;
     setObjective(key);setShowVolume(key==='volume');
    }}>{Object.entries(objectives).map(([key,item])=><option key={key} value={key}>{item.title}</option>)}</select>
   </label>:<strong>{focus.title}</strong>}
   <p>{focus.prompt}</p>
  </div>}
  <div className="board">
  <div className="floor">
  <figure className="chart">
   <figcaption><h2>{concealed?'A hidden day':known.symbol}</h2>{looked?.candle&&<strong>{dollars(looked.candle.close)}</strong>}
    <p>{concealed?'Instrument and date hidden · USD':(blind?known.symbol+' · ':'')+date(known.openMs)+' · '+known.exchange+' · USD'}</p>
    {looked&&<p>{historicalClock(looked.endMs,zone)}{blind?'':' '+zone}</p>}
    {looked&&<p className="ohlc">{looked.candle?ohlc(looked.candle):looked.coverage==='unknown'?'Unknown. Nothing is made up here.':'No trades in these ten minutes.'}</p>}</figcaption>
   {failed?<div className="plot empty" role="alert"><p>Historical interval unavailable. Retry the same interval or go back to an already verified interval. Prior scores are preserved.</p><button type="button" onClick={()=>{setPlaying(false);setFeedback('');setRetry(n=>n+1);}}>Retry this interval</button></div>:
    shown?<Plot windows={shown.windows} zone={zone} levels={visibleLevels} comparison={spanOpen?comparison:null} picked={picked} pick={pick}/>:<div className="plot empty"><p role="status">Loading selected interval…</p></div>}
   {volumePanel}
   <div className="chartTools">
    <label><input type="checkbox" checked={showVolume} onChange={e=>setShowVolume(e.target.checked)}/> Show observed volume</label>
    {blind?<small>Elapsed time from session open · 10-minute intervals</small>:<div className="sourceBar" role="group" aria-label="Historical clock">
     <label htmlFor="reference-time-zone">Chart clock</label>
     <select id="reference-time-zone" value={zone} onChange={event=>setZone(event.target.value as ClockZone)}>
      <option value="ET">New York (ET)</option><option value="UTC">UTC</option>
     </select>
     <small>Historical session: {historicalWindow(session.openMs,session.closeMs,zone)}</small>
    </div>}
   </div>
  </figure>
  <Attribution source={source}/>
  <div className="toolActions" role="group" aria-label="Replay controls">
   <span role="status">{failed?`Interval ${steps} could not be verified`:`${shown?.steps??steps} of ${max} intervals revealed`}</span>
   <button onClick={back} disabled={playing||steps===0||(!v&&!failed)}>Back</button>
   <button onClick={restart} disabled={steps===0&&!furthest.current}>Restart</button>
   {concealed&&!revealing&&resumed?.resumable!==false&&<button type="button" disabled={!v||playing||steps<furthest.current} onClick={pauseDraft}>Pause and keep draft</button>}
   {concealed&&<button type="button" disabled={!v||playing||revealing} onClick={()=>askReveal(true)}>Reveal instrument and date</button>}
   {blind&&identified&&shown&&pin&&(board.book.kept.some(k=>k.sha256===known.sha256&&k.manifest===pin)?
    <span role="status">Kept in your practice notebook.</span>:
    <button type="button" disabled={!v||playing||board.book.busy} onClick={()=>board.book.request('keep-session',{token:session.sha256,sha256:known.sha256,manifest:pin})}>Keep session for repeat practice</button>)}
  </div>
  {concealed&&disclosure?.error&&<p role="alert">Identity unavailable. Start a new blind drill.</p>}
  {blind&&identified&&board.book.error&&!board.book.open&&<p role="alert">{board.book.error}</p>}
  {concealed&&!revealing&&resumed?.resumable!==false&&<p className="quiet">Pausing keeps your focus, first impression, marked levels and reflection private for 20 minutes from the start. Predictions reset. Only saved notebook entries last longer.</p>}
  {saveError&&<p role="alert">Could not confirm pause. Keep this page open to review your notes.</p>}
  {__HISTORICAL_EXERCISE__&&!blind&&!repeat&&board.exercise&&(!result||result.exercise)&&<HistoryWallet key={observationId} quote={currentClose(v,furthest.current,playing)}
   reviewing={!v||steps<furthest.current} playing={playing} zone={zone}/>}
  </div>
  <aside>
  <section className="panel predictionDrill" aria-label="Prediction drill">
   {guided&&shown&&<section aria-label="Guided observation">
    {firstLook&&<p><strong>First impression</strong> · {firstLook}</p>}
    {steps<furthest.current?<p>Reviewing earlier intervals. Return to the latest interval to continue.</p>:
     phase==='observe'?<div className="sourceBar" role="group" aria-label="Record first impression">
      <p>First impression · choose once, unscored</p>
      {focus.choices.map(choice=><button key={choice} type="button" disabled={playing||!v} onClick={()=>setMark({step:steps,choice})}>{choice}</button>)}
     </div>:phase==='waiting'?<p>Reveal two observed intervals, then pause to record a first impression. Skip gaps.</p>:
     phase==='later'?<p>Reveal another observed interval to reflect.</p>:null}
    {reflect&&<>
     <h3>Reflect on {focus.title.toLowerCase()}</h3>
     <p>{phase==='insufficient'?'Too few observations for this comparison. What remains uncertain?':mark?focus.review:'What changed between the first and last observations?'}</p>
     {reflectionField}
     {mark&&phase==='review'&&<SaveObservation book={board.book} concealed={concealed} paused={!playing}
      entry={{id:observationId,date:date(known.openMs),objective,impression:mark.choice,reflection}}/>}
    </>}
   </section>}
   <h3>Predict the next close</h3>
   <p className="quiet">Optional pattern practice: compare the next observed close to the last one at the displayed cent precision. No money or trade is involved.</p>
   <div className="sourceBar" role="group" aria-label="Next interval prediction">
    {(['up','down','flat'] as const).map(direction=><button key={direction} aria-pressed={guess===direction} disabled={!eligible} onClick={()=>{setGuess(guess===direction?null:direction);setConfidence(undefined);}}>{directionLabel(direction)}</button>)}
   </div>
   <div className="sourceBar">
    <label htmlFor="history-confidence">Confidence before reveal (optional)</label>
    <select id="history-confidence" value={confidence??''} disabled={!eligible||!guess} onChange={e=>{
      const value=e.target.value;setConfidence(value==='low'||value==='medium'||value==='high'?value:undefined);
    }}>
     <option value="">Not set</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>
    </select>
   </div>
   {eligible?<p className="quiet">{guess?'Your prediction: '+directionLabel(guess)+'. Reveal the next interval to check.':'Choose a direction or just reveal.'}</p>:
    <p className="quiet">{playing?'Playback running; pause to make a prediction.':steps<furthest.current?'Already revealed. Return to the latest interval to make a new prediction.':steps===max?'Session complete. Restart for another practice run.':'Reveal an observed interval first. Gaps cannot be used as prediction prices.'}</p>}
   <p role="status">{correct} correct out of {graded.length} scored · {scores.length-graded.length} unscored</p>
   {feedback&&<p role="status">{feedback}</p>}
   {recap.attempts>0&&<details className="predictionReview">
    <summary>Practice recap</summary>
    <p className="quiet">Compare your own guesses by direction. This small sample is not a measure of trading returns or future results.</p>
    <div className="tableWrap"><table aria-label="Prediction recap"><thead><tr><th>Guessed</th><th>Correct</th><th>Incorrect</th><th>Unscored</th></tr></thead><tbody>
     {recap.breakdown.map(row=><tr key={row.guess}><th scope="row">{directionLabel(row.guess as Direction)}</th><td>{row.correct}</td><td>{row.incorrect}</td><td>{row.unscored}</td></tr>)}
    </tbody></table></div>
    {confidenceSummary.tagged>0&&<>
     <h4>Confidence recap</h4>
     <p className="quiet">Compare how certain you felt before revealing against the actual outcomes. Counts from this run only; gaps stay unscored.</p>
     <div className="tableWrap"><table aria-label="Confidence recap"><thead><tr><th>Confidence</th><th>Correct</th><th>Incorrect</th><th>Unscored</th></tr></thead><tbody>
      {confidenceSummary.breakdown.map(row=><tr key={row.label}><th scope="row">{row.label}</th><td>{row.correct}</td><td>{row.incorrect}</td><td>{row.unscored}</td></tr>)}
     </tbody></table></div>
    </>}
    {!reflect&&(!guided||steps>=furthest.current)&&reflectionField}
    {concealed&&<p className="quiet">Reveal the instrument and date before exporting this recap.</p>}
    {!repeat&&<><button type="button" disabled={concealed||playing||!!guess||!v||!!pending.current} onClick={downloadRecap}>Download practice recap</button>
    <button type="button" disabled={concealed||playing||!!guess||!v||!!pending.current||(!saved&&board.full)} onClick={saveRun}>{saved?'Update comparison run':'Keep run for comparison'}</button>
    {board.full&&!saved&&<p className="quiet">Comparison is full. Remove a saved run before adding another.</p>}
    {saveNotice&&saved&&!concealed&&<p role="status">{saveNotice}</p>}
    {!!board.ids.length&&<button type="button" onClick={board.open}>View comparison</button>}</>}
   </details>}
   {scores.length>0&&<details className="predictionReview">
    <summary>Review predictions ({scores.length})</summary>
    <p className="quiet">Revisit a completed interval from this run. Reviewing will not add another score or reveal future data.</p>
    <label><input type="checkbox" checked={mistakesOnly} onChange={e=>setMistakesOnly(e.target.checked)}/> Mistakes only</label>
    <div className="tableWrap"><table aria-label="Prediction review"><thead><tr><th>Interval</th><th>Guess</th><th>Confidence</th><th>Observed</th><th>Outcome</th></tr></thead><tbody>
     {reviewed.map(score=><tr key={score.step}>
      <th scope="row"><button type="button" aria-label={'Review interval '+score.step} disabled={playing||!v||steps===score.step||!!guess} onClick={()=>review(score.step)}>{score.step} · {historicalClock(Math.min(session.closeMs,session.openMs+score.step*600000),zone)}</button></th>
      <td>{directionLabel(score.guess)}</td><td>{confidenceLabel(score.confidence)}</td><td>{score.actual?directionLabel(score.actual):'—'}</td><td>{score.outcome==='correct'?'Correct':score.outcome==='incorrect'?'Incorrect':'Unscored'}</td>
     </tr>)}
    </tbody></table></div>
    {!reviewed.length&&<p>No incorrect predictions in this practice run.</p>}
    <button type="button" disabled={playing||!v||steps===verified.current||!!guess} onClick={()=>review(verified.current)}>Return to latest revealed interval</button>
   </details>}
  </section>
  </aside>
  {shown&&<div className="cards">
   <details className="panel" open={levelPanelOpen} onToggle={event=>setLevelPanelOpen(event.currentTarget.open)}>
    <summary>Mark reference levels</summary>
    <p className="quiet">Optional visual practice: mark up to three prices from observed candles. Dashed lines are your own notes, not trading signals. Levels disappear when you rewind before their original interval.</p>
    <div className="sourceBar" role="group" aria-label="Add a chart reference level">
     <label htmlFor="reference-level-step">Observed interval</label>
     <select id="reference-level-step" value={selectedLevelStep||''} disabled={playing||!observedSteps.length} onChange={e=>setLevelStep(Number(e.target.value))}>
      {!observedSteps.length&&<option value="">None revealed</option>}
      {observedSteps.map(step=><option key={step} value={step}>{step} · {historicalClock(seen[step-1].endMs,zone)}</option>)}
     </select>
     <label htmlFor="reference-level-field">Price</label>
     <select id="reference-level-field" value={levelField} disabled={playing||!observedSteps.length} onChange={e=>setLevelField(e.target.value as PriceField)}>
      <option value="open">Open</option><option value="high">High</option><option value="low">Low</option><option value="close">Close</option>
     </select>
     <button type="button" disabled={playing||!candidateLevel||levels.length>=3||levels.some(l=>l.id===candidateLevel.id||money(l.price)===money(candidateLevel.price))} onClick={()=>setLevels(prior=>addHistoricalLevel(prior,seen,selectedLevelStep,levelField) as Mark[])}>Mark level</button>
    </div>
    {visibleLevels.length?<ul aria-label="Visible reference levels">
    {visibleLevels.map(level=><li key={level.id}>{level.field[0].toUpperCase()+level.field.slice(1)} · {money(level.price)} · interval {level.step} <button type="button" aria-label={'Remove reference level '+level.id} onClick={()=>setLevels(prior=>prior.filter(l=>l.id!==level.id))}>Remove</button></li>)}
    </ul>:<p className="quiet">No reference levels visible yet.</p>}
    <button type="button" disabled={!levels.length} onClick={()=>setLevels([])}>Clear all reference levels</button>
   </details>
   <CandleAnatomy windows={shown.windows} zone={zone} selected={anatomyStep} setSelected={setAnatomyStep} open={anatomyOpen} setOpen={setAnatomyOpen} playing={playing}/>
   <SpanComparison windows={shown.windows} zone={zone} a={spanA} b={spanB} setA={setSpanA} setB={setSpanB} open={spanOpen} setOpen={setSpanOpen} info={comparison} playing={playing}/>
   <section className="panel"><p className="quiet">Unknown gaps (amber) and verified no-trade intervals (gray) have no fabricated candles.</p>
   <div className="tableWrap"><table aria-label="Revealed historical intervals"><thead><tr><th>{zone==='elapsed'?'Since open':'End '+zone}</th><th>Open</th><th>High</th><th>Low</th><th>Close</th>{showVolume&&<th>Volume</th>}<th>Coverage</th></tr></thead>
   <tbody>{shown.windows.map(w=><tr key={w.endMs}><th scope="row">{historicalClock(w.endMs,zone)}</th>{(['open','high','low','close'] as const).map(k=><td key={k}>{w.candle?money(w.candle[k]):'—'}</td>)}{showVolume&&<td>{w.coverage==='traded'?displayHistoricalVolume(w.candle?.volume??null):'—'}</td>}<td>{covered(w)}</td></tr>)}</tbody>
   </table></div></section>
  </div>}
  </div>
  <Dock trade={false} value={shown?.steps??steps} max={max} label="Session so far" text={(shown?.steps??steps)+' of '+max}>
   <Player halted={!v||steps===max} still={!!guess} hop="+10 min" step={reveal} player={{playing,speed,faster:()=>rate(faster(speed)),play:on=>{pending.current=null;setPlaying(on);}}}/>
  </Dock>
 </>;
}
function Dates({symbol,zone,setZone,board}:{symbol:string;zone:ClockZone;setZone:(zone:ClockZone)=>void;board:RunBoard}){
 const [selected,setSelected]=useState(''),[retry,setRetry]=useState(0);
 const [range,setRange]=useState(false),[query,setQuery]=useState('');
 const [from,setFrom]=useState(''),[through,setThrough]=useState('');
 function clear(){setQuery('');setFrom('');setThrough('');}
 const r=useRequest<Source&{sessions:Session[]}>('?symbol='+encodeURIComponent(symbol),retry);
 if(r?.error)return <div role="alert"><p>Could not load sessions for this symbol.</p><button type="button" onClick={()=>setRetry(n=>n+1)}>Retry dates</button></div>;
 if(!r?.value)return <p role="status">Loading historical dates…</p>;
 const sessions=r.value.sessions,session=sessions.find(s=>s.sha256===selected)??sessions[0];
 if(!session)return <p>No sessions available.</p>;
 const {matches,error}=filterSessionDates(sessions,{query,from,through});
 const outside=!matches.includes(session);
 return <><div className="panel picker" role="group" aria-label="Find sessions by UTC date">
  <div className="line">
   <div className="chips">
    <button type="button" aria-pressed={!range} onClick={()=>{if(range){clear();setRange(false);}}}>Find date</button>
    <button type="button" aria-pressed={range} onClick={()=>{if(!range){clear();setRange(true);}}}>Date range</button>
   </div>
   <button type="button" disabled={!query&&!from&&!through} onClick={clear}>Clear dates</button>
  </div>
  {range?<div className="dateBounds">
   <label>From (UTC)<input type="date" value={from} onChange={e=>setFrom(e.target.value)}/></label>
   <label>Through (UTC)<input type="date" value={through} onChange={e=>setThrough(e.target.value)}/></label>
  </div>:<div><label htmlFor="historical-when">Year, month or day (UTC)</label><input id="historical-when" type="search" placeholder="YYYY-MM-DD" value={query} onChange={e=>setQuery(e.target.value)}/></div>}
  <div><label htmlFor="historical-date">Session date</label>
  <select id="historical-date" value={session.sha256} onChange={e=>setSelected(e.target.value)}>
   {outside&&<option value={session.sha256}>{date(session.openMs)} · Current · Outside filter</option>}
   {matches.map(s=><option key={s.sha256} value={s.sha256}>{date(s.openMs)} · {s.exchange}</option>)}
  </select></div>
  <p className="quiet" role="status">{error||(!matches.length?'No matching sessions.':matches.length+' of '+sessions.length+' sessions match.')}
   {outside&&' Current session kept.'}</p>
  {outside&&matches.length===1?<button type="button" onClick={()=>setSelected(matches[0].sha256)}>Open {date(matches[0].openMs)}</button>:
  <button type="button" disabled={!matches.some(s=>s!==session)} onClick={()=>{const next=randomHistoricalSession(matches,session.sha256);if(next)setSelected(next);}}>Choose random session</button>}
  <p className="quiet">Selecting another date or a random match starts a fresh drill. Filtering keeps this run.</p>
 </div>
 <Replay key={session.sha256} session={session} source={r.value} zone={zone} setZone={setZone} board={board}/></>;
}
// Relative identity exists only to reuse the verified-prefix chart helpers.
// The token is a per-draw handle, never a tape pin or a URL parameter.
function BlindReplay({draw,board,reset}:{draw:Catalog;board:RunBoard;reset:()=>void}){
 const session=useMemo(()=>({sha256:draw.token!,symbol:'',exchange:'',openMs:0,closeMs:draw.durationMs!}),[draw]);
 return <Replay session={session} source={draw} zone="elapsed" setZone={()=>{}} board={board} blind resumed={draw} resetBlind={reset}/>;
}
function Attribution({source}:{source:Source}){
 if(source.sourceId!=='hf-iex-raw')return <p className="quiet">{source.attribution}</p>;
 const citation='Elkassabgi, A. (2026), HF Data Library, DOI: 10.5281/zenodo.19501604';
 const credit='Data provided for free by IEX. By accessing or using IEX Historical Data, you agree to the ';
 const terms='IEX Historical Data Terms of Use',url='https://www.iex.io/legal/hist-data-terms';
 const more=source.attribution.replace(citation+'. ','').replace(credit+terms+' ('+url+'). ','');
 return <div className="quiet credit" role="group" aria-label="Historical source and terms">
  <p>{credit}<a href={url} target="_blank" rel="noopener noreferrer">{terms}</a>.</p>
  <p><a href="https://doi.org/10.5281/zenodo.19501604" target="_blank" rel="noopener noreferrer">{citation}</a>.{' '}
   <a href="https://hfdatalibrary.com/pages/terms" target="_blank" rel="noopener noreferrer">HF Data Library Terms of Use</a></p>
  <p>IEX only · Single exchange · Split-adjusted historical data. {more}</p>
 </div>;
}
export default function HistoricalReference({exercise=false,guided=false,initialRepeat=null,resume}:{resume?:string;initialRepeat?:KeptSession|null;exercise?:boolean;guided?:boolean}){
 const [symbol,select]=useState(''),[search,setSearch]=useState(''),[zone,setZone]=useState<ClockZone>('ET'),[retry,setRetry]=useState(0);
 const [repeat,setRepeat]=useState(initialRepeat),[repeatRun,nextRepeat]=useState(0);
 const [blind,setBlind]=useState<{run:number;reset?:string;resume?:string}|null>(guided?{run:1,resume}:null);
 const [boardOpen,setBoardOpen]=useState(false);
 const [runs,setRuns]=useState<PracticeRun[]>([]),nextRun=useRef(0),boardRef=useRef<HTMLDetailsElement>(null);
 const book=usePracticeNotebook();
 const request=useRequest<Catalog>(blind?JSON.stringify(blind.resume?{action:'resume',ticket:blind.resume}:blind.reset?{action:'reset',token:blind.reset}:{action:'draw'}):'',blind?.run??retry);
 const r=useMemo(()=>{
  if(!blind||!request?.value)return request;
  const {token,durationMs,sourceId}=request.value;
  if(!token||!/^[-_a-zA-Z0-9]{43}$/.test(token)||!durationMs||!Number.isSafeInteger(durationMs)||durationMs<60000||durationMs>86400000)return {...request,error:true,value:undefined};
  const {prefix,high}=request.value;
  if(blind.resume&&(!prefix||high===undefined||!Number.isSafeInteger(high)||high<prefix.steps||high>Math.ceil(durationMs/600000)))return {...request,error:true,value:undefined};
  return {...request,value:{...request.value,symbols:[],sourceLabel:document.getElementById('root')?.dataset.historicalLabel??'Historical archive',
   attribution:sourceId==='hf-iex-raw'?'':'Historical practice · Educational use only'}};
 },[request,blind]);
 const board:RunBoard={exercise:exercise&&r?.exercise===true,book,allocate:()=>++nextRun.current,save:snapshot=>setRuns(prior=>savePracticeSnapshot(prior,snapshot)),ids:runs.map(r=>r.id),full:runs.length>=MAX_PRACTICE_RUNS,open:()=>{const node=boardRef.current;if(node){node.open=true;node.scrollIntoView({block:"start"});node.querySelector("summary")?.focus();}}};
 const selected=r?.value?.symbols.find(s=>s.symbol===symbol)?.symbol??r?.value?.symbols[0]?.symbol;
 const filtered=searchHistoricalSymbols(r?.value?.symbols??[],search,selected);
 function startBlind(){
  book.close();setRepeat(null);
  setBlind({run:(blind?.run??0)+1});
 }

 return <section className="tool historicalReference" aria-label="Historical practice">
 <div className="panel">
 <div className="line"><h2>Historical pattern practice</h2><span className="sourceTag">NOT LIVE</span></div>
 <p className="quiet">Practice reading earlier market movements one interval at a time. Educational use only. No real money, investment advice or trading signals.</p>
 {blind&&r?.error?<div role="alert"><p>{blind.resume?'This paused drill is unavailable or has changed. Reload to check for a current drill.':'Could not load the blind session.'}</p><button type="button" onClick={startBlind}>{blind.resume?'Start a new drill':'Retry blind session'}</button><button type="button" onClick={()=>setBlind(null)}>Choose instrument</button></div>:r?.error?<div role="alert"><p>Historical reference is unavailable.</p><button type="button" onClick={()=>setRetry(n=>n+1)}>Retry catalog</button></div>:!r?.value?<p role="status">Loading historical catalog…</p>:<>
  <p className="quiet"><strong>{r.value.sourceLabel}</strong> · Fixed historical archive, not a live feed</p>
  {!blind&&<p className="quiet">{Number.isFinite(r.value.coverageStartMs)&&Number.isFinite(r.value.coverageEndMs)?'Available session dates: '+date(r.value.coverageStartMs)+' to '+date(r.value.coverageEndMs)+'.':'Archive date range unavailable.'} Not every interval has an observed trade.</p>}
  <PracticeNotebook book={book} reopen={item=>{setBlind(null);setRepeat(item);nextRepeat(n=>n+1);}}/>
  <div className="sourceBar" role="group" aria-label="Practice session selection">
   <button type="button" aria-pressed={!blind&&!repeat} onClick={()=>{setRepeat(null);setBlind(null);}}>Choose instrument</button>
   <button type="button" aria-pressed={!!blind} onClick={startBlind} disabled={!blind&&!r.value.symbols.length}>{blind?'New blind drill':'Start blind drill'}</button>
  </div>
  <p className="quiet">{repeat?'Revisit your observations with the instrument and date visible.':blind?'Choose a focus, reveal two observed intervals and record your first impression. Revisit it after another observation.':'Start a random session with the instrument and date hidden, or select a session below.'} Predictions are optional. A new drill clears your score and unsaved reflection.</p>
  {!repeat&&!blind&&<div className="picker">
   <div><label htmlFor="historical-search">Find instrument</label><input id="historical-search" type="search" value={search} maxLength={32} placeholder="e.g. AAPL" onChange={e=>setSearch(e.target.value)}/></div>
   <div><label htmlFor="historical-symbol">US instrument</label><select id="historical-symbol" value={selected??''} onChange={e=>select(e.target.value)}>{filtered.options.map(s=><option key={s.symbol}>{s.symbol}</option>)}</select></div>
   <p role="status">{filtered.count} matching instruments{search?' · Select an instrument to switch.':''}</p>
   {search&&<button type="button" onClick={()=>setSearch('')}>Clear instrument search</button>}
  </div>}
 </>}
 </div>
 {r?.value&&!r.error&&<>
  {repeat?(r.manifest===repeat.manifest&&r.value.sourceId===repeat.sourceId?
   <Replay key={repeatRun} session={repeat} source={r.value} zone={zone} setZone={setZone} board={board} repeat={repeat}/>:
   <p role="alert">Kept session unavailable in this archive. No other session was loaded.</p>):blind?<BlindReplay key={blind.run} draw={r.value} board={board} reset={()=>setBlind({run:blind.run+1,reset:r.value?.token})}/>:
   selected&&<Dates key={selected} symbol={selected} zone={zone} setZone={setZone} board={board}/>}
  <details ref={boardRef} className="panel" open={boardOpen} onToggle={e=>setBoardOpen(e.currentTarget.open)}>
    <summary>Compare practice runs ({runs.length})</summary>
    <p className="quiet">Keep up to {MAX_PRACTICE_RUNS} run summaries across session changes. These counts stay only in this open Historical practice view, not in your account or browser storage. Download before leaving or refreshing.</p>
    <p className="quiet">Repeated sessions may be familiar. Compare your own observations, not trading results or independent forecasts. No prices or notes are kept here.</p>
    {runs.length?<><div className="tableWrap"><table aria-label="Practice run comparison"><thead><tr><th>Run</th><th>Instrument · date (UTC)</th><th>Mode</th><th>Correct / scored</th><th>Unscored</th><th>Remove</th></tr></thead><tbody>
     {runs.map((run,index)=><tr key={run.id}><th scope="row">{index+1}</th><td>{run.symbol} · {run.date}</td><td>{run.blind?'Blind':'Manual'}</td><td>{run.correct} / {run.scored}</td><td>{run.attempts-run.scored}</td><td><button type="button" aria-label={'Remove comparison run '+(index+1)} onClick={()=>setRuns(prior=>prior.filter(r=>r.id!==run.id))}>Remove</button></td></tr>)}
    </tbody></table></div>
     <button type="button" onClick={()=>{const text=comparisonText(runs);if(text)saveText(text,'charakk-practice-comparison.txt');}}>Download comparison</button>
     <button type="button" onClick={()=>setRuns([])}>Clear comparison runs</button>
    </>:<p>No runs kept for comparison yet. Open Practice recap after a prediction to keep a run.</p>}
  </details>
 </>}
 </section>;
}
