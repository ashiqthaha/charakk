'use client';
import {estimateRisk,sizingExample} from '../lib/sizing';
import {useEffect,useRef,useState,type FormEvent} from 'react';
import type {missionRecord,missionView} from '../lib/mission';
type Mission=ReturnType<typeof missionView>&ReturnType<typeof missionRecord>;
const lossFormat=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:4});
function SizingLesson({sameCase}:{sameCase:boolean}){
 const [values,setValues]=useState(sizingExample);
 const result=estimateRisk(values);
 const fields={cash:'Cash ($)',quantity:'Shares',entry:'Entry ($)',exit:'Planned exit ($)'};
 return <details className="sizing">
  <summary>Try position sizing · Optional</summary>
  <p>{sameCase?'Explore this trade.':'Separate example with a $10 loss budget.'} Your fictional account starts entirely in cash. Try changing 2.5 shares to 5. What happens to your risk?</p>
  <div className="sizingFields">
   {(Object.keys(fields) as Array<keyof typeof fields>).map(key=><label key={key}>{fields[key]}
    <input inputMode="decimal" value={values[key]} onChange={e=>setValues({...values,[key]:e.target.value})}/>
   </label>)}
  </div>
  <div role="status" aria-atomic="true">
   {'error' in result?<span className="sizingError">{result.error}</span>:<>
    <strong>Estimated loss: {lossFormat.format(result.dollars)} · {result.percent<.01?'under 0.01':result.percent.toFixed(2)}% of your account</strong>
    <br/>${result.perShare.toFixed(2)} per share × {values.quantity} shares
    <br/>{result.dollars>10?'Over':'Within'} the $10 budget before costs.
   </>}
  </div>
  <p>A stop can’t guarantee your exit price. The price could drop past it and you could lose more.</p>
  <button type="button" onClick={()=>setValues(sizingExample)}>Reset example</button>
  <p className="quiet">These edits stay here. Your mission choices and balance stay the same.</p>
 </details>;
}
function MiniChart({before,after}:{before:number[];after?:number[]}){
 const points=after?[...before,...after.slice(1)]:before;
 const min=Math.min(...points),spread=Math.max(.01,Math.max(...points)-min);
 const path=points.map((n,i)=>[12+476*i/Math.max(1,points.length-1),105-((n-min)/spread)*72].join(','));
 return <figure className="missionChart"><svg viewBox="0 0 500 126" role="img" aria-label={after?'Synthetic sequence before and after your decision':'Synthetic sequence available at the decision point'}><path d="M12 33H488M12 69H488M12 105H488" stroke="#40594a" strokeDasharray="4 6"/><polyline points={path.slice(0,before.length).join(' ')} stroke="#a2e57f" strokeWidth="3" fill="none" vectorEffect="non-scaling-stroke"/>{after&&<polyline points={path.slice(before.length-1).join(' ')} stroke="#f4ce79" strokeWidth="3" fill="none" vectorEffect="non-scaling-stroke"/>}</svg><figcaption>Fictional sequence <span>{after?'Green: before · Gold: what happened next':'Only what you know now'}</span></figcaption></figure>;
}
function MissionDebrief({before,done,onDesk}:{before:number[];done:NonNullable<Mission['reveal']>;onDesk:()=>void}){
 const [step,setStep]=useState<number|null>(null);
 const last=done.after.length-1;
 const showOutcome=step===null||step===last;
 return <section className="debrief" aria-label="Decision debrief">
  <p className="eyebrow">DECISION LOCKED</p>
  <h3>{step===null?'Decision debrief':'Decision replay'}</h3>
  <dl><dt>Your original plan</dt><dd>{done.choice}</dd><dt>Your reason at the time</dt><dd>{done.reason}</dd></dl>
  <MiniChart before={before} after={step===null?done.after:step===0?undefined:done.after.slice(0,step+1)}/>
  {step!==null&&<p role="status" aria-atomic="true">
   Step {step+1} of {last+1} · {step===0?'Decision point':step===last?'Final observation':'Next observation'}
   <br/>{done.seriesLabel}: ${done.after[step].toFixed(2)}
  </p>}
  <div className="replayControls">
   {step===null?<button onClick={()=>setStep(0)}>Replay step by step</button>:<>
    <button disabled={step===0} onClick={()=>setStep(step-1)}>Previous step</button>
    {step<last?<button onClick={()=>setStep(step+1)}>Next step</button>:<button onClick={()=>setStep(0)}>Replay again</button>}
   </>}
  </div>
  {showOutcome&&<><dl><dt>Outcome of your choice</dt><dd>{done.result}</dd>
   <dt>The other choices</dt><dd><ul className="otherChoices">{done.others.map(o=><li key={o.label}><strong>{o.label}:</strong> {o.result}</li>)}</ul></dd>
   <dt>Benchmark</dt><dd>{done.benchmark}</dd>
   <dt>Risk lesson</dt><dd>{done.lesson}</dd></dl><p>{done.feedback}</p>
   <button className="primary" onClick={onDesk}>Open free practice</button></>}
 </section>;
}
export default function MissionRoom({onDesk}:{onDesk:()=>void}){
 const [mission,setMission]=useState<Mission|null>(null),[option,setOption]=useState(''),[reason,setReason]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[refresh,reload]=useState(0);
 const pending=useRef(false);
 useEffect(()=>{const c=new AbortController();fetch('/api/mission',{signal:c.signal,cache:'no-store'}).then(async r=>{const d=await r.json();if(!r.ok)throw Error(d.error);setMission(d);}).catch(e=>{if(!c.signal.aborted)setError(e.message);});return()=>c.abort();},[refresh]);
 async function reveal(e:FormEvent){
  e.preventDefault();if(!mission||pending.current)return;
  pending.current=true;setBusy(true);setError('');
  try{const r=await fetch('/api/mission',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({day:mission.day,choice:option,reason})});const d=await r.json();if(!r.ok)throw Error(d.error);setMission(d);}
  catch(e){setError((e as Error).message||'Could not save your decision.');}
  finally{pending.current=false;setBusy(false);}
 }
 function refreshMission(){setError('');setMission(null);setOption('');setReason('');reload(n=>n+1);}
 if(!mission)return <section className="panel"><p role={error?'alert':'status'}>{error||'Loading today’s mission…'}</p>{error&&<button onClick={refreshMission}>Retry</button>}</section>;
 const done=mission.reveal;
 return <section className="dailyMission"><article className="panel dailyBrief"><div className="bar"><p className="eyebrow">TODAY’S MISSION</p><span className="quiet dailyTime">{mission.streak>0&&<strong className="streak">{mission.streak}-day streak · </strong>}{mission.day} UTC · about 3 minutes</span></div>
  <p className="dailySkill">{mission.skill}</p><h2>{mission.title}</h2><p className="dailyLead">{mission.brief}</p>
  <ul className="dailyFacts">{mission.facts.map(f=><li key={f}>{f}</li>)}</ul>
  {done?<MissionDebrief key={mission.day} before={mission.before} done={done} onDesk={onDesk}/>:<>
  <MiniChart before={mission.before}/>
  <SizingLesson sameCase={mission.id==="position-size"}/>
  <form onSubmit={reveal}>
   <fieldset disabled={busy}><legend>What would you do?</legend><div className="choices">{mission.choices.map(c=><label key={c.id} data-picked={option===c.id}><input type="radio" name="daily-choice" checked={option===c.id} onChange={()=>setOption(c.id)}/><span>{c.label}</span></label>)}</div></fieldset>
   <label htmlFor="mission-reason">Why? <small>One sentence is enough.</small></label><textarea rows={2} id="mission-reason" minLength={8} maxLength={360} value={reason} onChange={e=>setReason(e.target.value)} placeholder="I’d choose this because…" required/>
   {error&&<div className="alert error" role="alert">{error} {error.includes('new mission')&&<button type="button" onClick={refreshMission}>Refresh mission</button>}</div>}
   <button className="primary" disabled={busy||!option||reason.trim().length<8}>Lock decision and reveal</button>
   <p className="quiet">One recorded decision each day. This never places an order or changes your practice balance.</p>
  </form></>}
 </article>
 {mission.history.length>0&&<details className="panel pastDecisions"><summary>Past decisions <small>({mission.history.length})</small></summary>{mission.history.map(h=><article className="journalEntry" key={h.day}><small>{h.day} · {h.skill}</small><h3>{h.title}</h3><p><strong>You chose:</strong> {h.choice}</p><p className="quiet">{h.result}</p><p className="quiet">Your reason: “{h.reason}”</p></article>)}</details>}
 </section>;
}
