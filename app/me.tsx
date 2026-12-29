import {useState} from 'react';
import {useWidth} from './chart';
import {call,percent,signedUsd,tone,usd,useDiary,whyText,type Diary,type Final,type Game,type Why} from './game';
import Profiles from './profiles';
import {DayDeeds,verdict} from './report';
import {HabitList,Path} from './score';

const share=(part:number,whole:number)=>whole?part+' of '+whole:'None yet';
function Numbers({d}:{d:Diary}){
 return <dl className="numbers">{[['Clean days',share(d.clean,d.days)],['Beat the Sleeper',share(d.ahead,d.traded)],
  ['Guesses right',share(d.right,d.calls)],['Exits honoured',share(d.kept,d.kept+d.broken)]].map(([k,n])=><div key={k}><dt>{k}</dt><dd>{n}</dd></div>)}</dl>;
}
// Which reasons actually pay. This is the page's most useful table.
function Reasons({d}:{d:Diary}){
 const rows=(Object.keys(whyText) as Why[]).map(k=>({k,...d.why[k]})).filter(r=>r.trades).sort((a,b)=>b.profit-a.profit),best=rows[0],worst=rows.at(-1);
 return <section className="panel"><h2>Which reasons pay?</h2>
  <p>{!rows.length?'Finish a few trades and you’ll see which of your reasons make money.':d.wins[0]+d.losses[0]<8?'Early days. A few more trades will make this clearer.':
   best.profit>0&&worst!==best&&worst!.profit<0?'“'+whyText[best.k]+'” makes you money. “'+whyText[worst!.k]+'” costs you.':best.profit>0?'“'+whyText[best.k]+'” works best for you so far.':'None of them pay yet. Smaller losses come first.'}</p>
  {!!rows.length&&<table><thead><tr><th scope="col">Reason</th><th scope="col">Won</th><th scope="col">Result</th></tr></thead><tbody>{rows.map(r=>
   <tr key={r.k}><th scope="row">{whyText[r.k]}</th><td>{r.wins} of {r.trades}</td><td className={tone(r.profit)}>{signedUsd(r.profit)}</td></tr>)}</tbody></table>}
 </section>;
}
function RightOrRich({d}:{d:Diary}){
 const [won,gains]=d.wins,[lost,costs]=d.losses;
 if(!won||!lost)return null;
 const win=Math.round(gains/won),loss=Math.round(-costs/lost);
 return <section className="panel"><h2>Right, or rich?</h2>
  <p>You win {won} of {won+lost} trades. A win makes <b>{usd(win)}</b>, a loss costs <b>{usd(loss)}</b>.</p>
  <p>{win>loss?'That’s the good way round. With small losses, you can be wrong often and still come out ahead.':'Your losses are bigger than your wins. Try closer exits, or let the winners run longer.'}</p></section>;
}
// Two running totals on one scale. The list of finished days below holds the same numbers.
function Versus({d}:{d:Diary}){
 const {box,width}=useWidth(),[at,pick]=useState<number|null>(null);
 let you=0,hold=0;
 const totals=[{day:0,you,hold},...d.recent.map(r=>({day:r.day,you:you+=r.result,hold:hold+=r.hold}))],last=totals.length-1;
 const values=totals.flatMap(t=>[t.you,t.hold]),low=Math.min(0,...values),span=Math.max(200,Math.max(0,...values)-low);
 const right=width-62,x=(i:number)=>8+i*((right-8)/last),y=(v:number)=>150-(v-low)/span*130,line=(key:'you'|'hold')=>totals.map((t,i)=>x(i)+','+y(t[key])).join(' ');
 const end=totals[last],near=Math.abs(y(end.you)-y(end.hold))<16,shown=totals[at??last];
 return <section className="panel"><h2>You and the Sleeper</h2>
  <figure className="versus"><figcaption><b>{at?'After day '+shown.day:'So far'}</b><span>You {percent(shown.you)}</span><span>Sleeper {percent(shown.hold)}</span></figcaption>
   <div ref={box}><svg viewBox={'0 0 '+width+' 164'} role="img" aria-label={'Daily results added up. You '+percent(end.you)+', the Sleeper '+percent(end.hold)+'.'} onPointerLeave={()=>pick(null)}
    onPointerMove={e=>pick(Math.max(0,Math.min(last,Math.round((e.clientX-e.currentTarget.getBoundingClientRect().left-8)/(right-8)*last))))}>
    <path d={'M8 '+y(0)+'H'+right} className="rule"/>
    <polyline points={line('hold')} className="holdLine"/><polyline points={line('you')} className="youLine"/>
    {at!==null&&<path d={'M'+x(at)+' 12V154'} className="crosshair"/>}
    <circle cx={x(at??last)} cy={y(shown.hold)} r="4" className="holdDot"/><circle cx={x(at??last)} cy={y(shown.you)} r="4" className="youDot"/>
    <text x={right+8} y={y(end.hold)+4+(near?(end.hold>end.you?-8:8):0)}>Sleeper</text><text x={right+8} y={y(end.you)+4+(near?(end.hold>end.you?8:-8):0)}>You</text>
   </svg></div></figure></section>;
}

// The plain facts of a finished day. Older sessions have little else.
function Facts({f}:{f:Final}){
 const rows=[f.finishedAt&&['Finished',new Date(f.finishedAt).toLocaleString([],{dateStyle:'medium',timeStyle:'short'})],f.equity!==null&&['Ended with',usd(f.equity)],['Cash',usd(f.cash)],
  ...Object.entries(f.positions).map(([symbol,p])=>['Still held',p.units/1000+' '+symbol+(p.price?' at '+usd(p.price):'')]),f.withdrawn>0&&['Taken to Ankathattu',usd(f.withdrawn)]].filter(r=>!!r);
 return <><dl className="facts">{rows.map(([k,n])=><div key={k+n}><dt>{k}</dt><dd>{n}</dd></div>)}</dl>
  {f.missing.length>0&&<p>{f.missing.join(' and ')} had no closing price, so this session has no result.</p>}</>;
}
function Finished({days}:{days:number}){
 const [rows,show]=useState<Final[]>([]),[before,more]=useState<number|null>(null),[state,mark]=useState<'idle'|'loading'|'failed'>('idle');
 async function load(cursor:number|null){
  mark('loading');
  try{
   const data=await call<{rounds:Final[];before:number|null}>('/api/kalari/rounds'+(cursor?'?before='+cursor:''));
   show(old=>cursor?[...old,...data.rounds]:data.rounds);more(data.before);mark('idle');
  }catch{mark('failed');}
 }
 return <details key={days} className="panel finished" onToggle={e=>{if(e.currentTarget.open&&e.target===e.currentTarget&&!rows.length)load(null);}}>
  <summary>Finished days</summary>
  {rows.map(f=><details key={f.run}><summary><span>{f.day?'Day '+f.day+' · '+f.title:'Older session'}{f.practice?' · Practice':f.clean?' · Clean':''}</span>
    <b className={tone(f.result?.returnBasisPoints)}>{f.result?percent(f.result.returnBasisPoints):'Incomplete'}</b></summary>
   {f.day?<><p>{verdict(f)[0]}. The Sleeper: {percent(f.hold!)}.</p>{f.habits&&<HabitList habits={f.habits}/>}<DayDeeds f={f}/><p><strong>{f.takeaway}</strong></p></>:<p>{f.debrief??'Finished before the training days began.'}</p>}<Facts f={f}/>
  </details>)}
  {state==='failed'?<p role="alert">Could not load your days. <button onClick={()=>load(before)}>Try again</button></p>:state==='loading'?<p role="status">Loading…</p>:
   before?<button onClick={()=>load(before)}>Older days</button>:!rows.length&&<p>No finished days yet.</p>}
 </details>;
}
export default function Me({game}:{game:Game}){
 const {v}=game,days=v?.path.days??0,{diary,failed,again}=useDiary(days);
 return <section className="me" aria-label="Me">
  <h1>How you trade</h1>
  {diary?<Numbers d={diary}/>:failed?<p className="alert error" role="alert">Your numbers could not be loaded. <button onClick={again}>Try again</button></p>:<p role="status">Adding up your days…</p>}
  <div className="reportGrid">
   {diary&&diary.recent.length>1&&<Versus d={diary}/>}
   {diary&&<Reasons d={diary}/>}
   {diary&&<RightOrRich d={diary}/>}
   {v&&<Path v={v} explain/>}
  </div>
  <Finished key={days} days={days}/>
  <Profiles/>
  <form className="leave" method="post" action="/logout"><button>Sign out</button></form>
 </section>;
}
