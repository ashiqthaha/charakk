import {percent,plural,rankFor,signedUsd,tone,type Habits,type Run} from './game';

// What a clean day asks for, and what to do differently next time.
const asks:Record<keyof Habits,[string,string]>={
 exit:['Exit planned','Choose where you’d get out before you buy.'],
 size:['$10 rule kept','Buy fewer shares, or set a closer exit.'],
 word:['Word kept','Sell when your exit is reached.'],
 why:['Real reason','“Just a feeling” isn’t one.']
};
export function HabitList({habits,tips=false}:{habits?:Habits|null;tips?:boolean}){
 return <ul className="habits" aria-label="Clean day habits">{(Object.keys(asks) as (keyof Habits)[]).map(k=>{
  const kept=habits?.[k];
  return <li key={k} data-kept={kept}><i role="img" aria-label={kept===undefined?'Not yet':kept?'Yes':'No'}>{kept===undefined?'○':kept?'✓':'✕'}</i>
   <span>{asks[k][0]}{tips&&kept===false&&<small>{asks[k][1]}</small>}</span></li>;
 })}</ul>;
}

// You against a rival who bought everything and did nothing at all. Real daily prices have no such rival.
// Big numbers lose their decimals, so both always fit.
const brief=(bp:number)=>percent(bp,Math.abs(bp)<1000?2:Math.abs(bp)<9995?1:0);
export function Duel({you,cents,hold,note}:{you:number;cents:number;hold:number|null;note:string}){
 const lead=hold===null||you===hold?'':you>hold?'you':'sleeper';
 return <dl className="duel">
  <div data-lead={lead==='you'}><dt>You</dt><dd className={tone(you)}>{brief(you)}</dd><dd>{signedUsd(cents)}</dd></div>
  {hold!==null&&<div data-lead={lead==='sleeper'}><dt><span>The </span>Sleeper</dt><dd className={tone(hold)}>{brief(hold)}</dd><dd>{note}</dd></div>}
 </dl>;
}

// The road ahead: first a seat in Ankathattu, then the next rank.
export function Path({v,explain=false}:{v:Run;explain?:boolean}){
 const {clean,entry}=v.path,rank=rankFor(clean),training=!!entry&&!v.arena?.receipt&&clean<entry;
 const goal=training?entry:rank.next?clean+rank.next.left:clean,shown=Math.min(goal,15);
 return <section className="panel path" aria-label="Your path">
  <div className="line"><h2>{rank.name} <small>{rank.meaning}</small></h2><b>{plural(clean,'clean day')}</b></div>
  <div className="steps" role="img" aria-label={clean+' of '+goal+' clean days'}>{Array.from({length:shown},(_,i)=><i key={i} data-done={i<clean}/>)}</div>
  <p>{training?plural(entry-clean,'more clean day')+' to enter Ankathattu, the live arena.':
   rank.next?plural(rank.next.left,'more clean day')+' to '+rank.next.name+'.':'The highest rank. Bare hands, clear head.'}</p>
  {explain&&<details><summary>What’s a clean day?</summary><p>Four habits. Profit isn’t one of them.</p><HabitList/></details>}
 </section>;
}
