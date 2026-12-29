import {useEffect,useState,type ReactNode} from 'react';
import Academy from './academy';
import {Segments} from './desk';
import {plural,useDiary,type Game} from './game';
import StoryCard,{type Stories} from './story';
import {dayKinds,stories as all,storyFor} from '../lib/stories';
import type {Go} from './practice';

export const shelves=[['learn','Kinds of days'],['stories','True stories'],['skills','Skills'],['basics','Basics'],['charts','Charts'],['journal','Journal']] as const;
export type Shelf=typeof shelves[number][0];

// An album of every kind of day. The blanks are the hook.
function Album({game,stories,go}:{game:Game;stories:Stories;go:Go}){
 const {diary,failed,again}=useDiary(game.v?.path.days??0);
 if(!diary)return failed?<p className="alert error" role="alert">Your collection could not be loaded. <button onClick={again}>Try again</button></p>:<p role="status">Opening your collection…</p>;
 const met=dayKinds.filter(k=>diary.kinds[k]);
 return <>
  <p>{met.length?'You’ve met '+met.length+' of '+dayKinds.length+' kinds of days. The others are waiting in the kalari.':'Markets have moods. Every day you finish in the kalari reveals one.'}</p>
  <ul className="album">{[...met,...dayKinds.filter(k=>!diary.kinds[k])].map(k=>{
   const card=diary.kinds[k],story=storyFor(k);
   return card?<li key={k} className="panel"><h2>{card.title}</h2><p>{card.takeaway}</p><small>Met {card.times===1?'once':plural(card.times,'time')}</small>
     {story&&stories.picks?.[story.id]!==undefined&&<details><summary>It happened for real</summary><p>{story.reveal}</p></details>}</li>:
    <li key={k} className="panel unmet"><b aria-hidden="true">?</b><small>Not met yet</small></li>;
  })}</ul>
  <button className="primary" onClick={()=>go('kalari')}>{met.length?'Meet another':'Meet your first'}</button>
 </>;
}
function Library({stories}:{stories:Stories}){
 const {picks}=stories,[at,move]=useState<string>();
 const told=all.filter(s=>picks?.[s.id]!==undefined),next=all.find(s=>picks&&picks[s.id]===undefined&&s.id!==at);
 useEffect(()=>{if(picks&&!at&&next)move(next.id);},[picks]);
 const open=all.find(s=>s.id===at),right=told.filter(s=>picks![s.id]===s.answer).length;
 return <>
  <p>{told.length?'You’ve guessed '+told.length+' of '+all.length+', and '+right+' right.':'Guess first. Everything here really happened.'}</p>
  {open&&<><StoryCard key={open.id} story={open} stories={stories}/>{picks?.[open.id]!==undefined&&next&&<button className="primary" onClick={()=>move(next.id)}>Next question</button>}</>}
  {!picks&&stories.failed&&<p className="alert error" role="alert">The stories could not be loaded. <button onClick={stories.load}>Try again</button></p>}
  {told.filter(s=>s.id!==at).map(s=><details key={s.id} className="panel"><summary>{s.question}</summary><p>{s.reveal}</p><p><strong>{s.point}</strong></p>
   {s.source&&<small>Source: <a href={s.source[1]} target="_blank" rel="noreferrer">{s.source[0]}</a></small>}</details>)}
 </>;
}
// children: the charts shelf, which brings its own tools.
export default function Learn({shelf,game,stories,go,children}:{shelf:Shelf;game:Game;stories:Stories;go:Go;children?:ReactNode}){
 return <section className="learn" aria-label="Learn">
  <h1 className="unseen">{shelves.find(([key])=>key===shelf)![1]}</h1>
  <Segments label="Learn about" items={shelves.map(([key,name])=>({key,name}))} value={shelf} go={go}/>
  {shelf==='learn'?<Album {...{game,stories,go}}/>:shelf==='stories'?<Library stories={stories}/>:shelf==='charts'?children:<Academy panel={shelf} go={go}/>}
 </section>;
}
