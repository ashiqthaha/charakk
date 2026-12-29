import {useEffect,useRef,useState} from 'react';
import type {Story} from '../lib/stories';
import {call} from './game';

type Picks={stories:Record<string,number>};
// Guesses are kept with the Academy. The first one stands.
export function useStories(){
 const [picks,set]=useState<Record<string,number>|null>(null),[failed,fail]=useState(false),pending=useRef(false);
 function load(){
  fail(false);
  call<Picks>('/api/academy').then(d=>set(d.stories)).catch(()=>fail(true));
 }
 useEffect(load,[]);
 async function guess(story:string,choice:number){
  if(pending.current)return;
  pending.current=true;fail(false);
  try{set((await call<Picks>('/api/academy',{action:'story',story,choice})).stories);}
  catch{fail(true);}finally{pending.current=false;}
 }
 return {picks,failed,guess,load};
}
export type Stories=ReturnType<typeof useStories>;

export default function StoryCard({story,stories,title='THIS REALLY HAPPENED'}:{story:Story;stories:Stories;title?:string}){
 const {picks,failed,guess,load}=stories,pick=picks?.[story.id],told=pick!==undefined;
 return <article className="panel story" aria-label={title}>
  <p className="eyebrow">{title}</p>
  <h2>{story.question}</h2>
  <div className="answers">{story.options.map((option,i)=><button key={option} disabled={!picks||told} aria-pressed={told?pick===i:undefined}
   data-right={told&&i===story.answer||undefined} onClick={()=>guess(story.id,i)}>{option}{told&&(i===story.answer?' ✓':pick===i?' ✕':'')}</button>)}</div>
  {told?<div role="status"><p>{story.reveal}</p><p><strong>{story.point}</strong></p>{story.source&&<small>Source: <a href={story.source[1]} target="_blank" rel="noreferrer">{story.source[0]}</a></small>}</div>:
   !picks&&failed?<p className="alert error" role="alert">The answers could not be loaded. <button onClick={load}>Try again</button></p>:<small role="status">{failed?'Your guess could not be saved. Try again.':'Take a guess. The answer comes right after.'}</small>}
 </article>;
}
