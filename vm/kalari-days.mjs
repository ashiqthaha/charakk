// Endless fictional trading days. Day n is the same for every player.
// The saved tape key V3-n pins every price, headline and lesson, so never edit a
// published day. To change the days, add a new generation beside this one.
import {companies,jumpOn,seeded} from '../lib/lab.ts';
export {companies};
const openMs=Date.UTC(2026,11,17,14,30), minute=60000;
export const about=Object.fromEntries(companies.map(([symbol,,,what])=>[symbol,what]));

const normal=r=>(r()+r()+r()+r()-2)*1.7320508;

export const news={
 good:{KITE:['Kite Works wins the city’s parcel contract','Kite Works doubles its drone orders','Kite Works’ new drone flies twice as far','Big supermarket picks Kite Works for home delivery'],
  COVE:['Cove Marine signs a ten-year harbour deal','Cove Marine’s ferries sell out for the season','Cove Marine wins the island ferry licence','Cove Marine’s new ship burns half the fuel'],
  MOSS:['Moss Labs’ burn cream passes its big trial','Moss Labs may start selling its burn cream','Hospitals order Moss Labs’ cream in bulk','Moss Labs finds a second use for its cream'],
  LUME:['Lume Glass will supply a big phone maker','Lume Glass finds a cheaper way to make solar glass','Lume Glass wins the new airport roof','Lume Glass’s panels break a power record']},
 bad:{KITE:['Kite Works grounds every drone after a crash','Kite Works loses its biggest customer','Night flights banned for Kite Works drones','Kite Works’ new drone is delayed a year'],
  COVE:['Storm damage shuts Cove Marine’s main harbour','Cove Marine must repair half its ferries','Cove Marine loses the island ferry licence','Dock workers at Cove Marine walk out'],
  MOSS:['Moss Labs’ burn cream fails its big trial','Moss Labs recalls its best-selling cream','Moss Labs loses its main patent','Moss Labs’ lead scientist quits'],
  LUME:['Lume Glass recalls cracked solar panels','Fire stops Lume Glass’s main furnace','Lume Glass’s biggest order is cancelled','Rival sells solar glass at half Lume Glass’s price']},
 scare:{KITE:['Kite Works drone falls into a swimming pool','Kite Works website goes down for an hour','Kite Works drone takes a pizza to the wrong house'],
  COVE:['Cove Marine ferry bumps into a pier','Passengers stuck on a Cove Marine ferry for two hours','Whale blocks a Cove Marine route'],
  MOSS:['Alarm empties the Moss Labs building','Moss Labs’ greenhouse loses power overnight','Blogger claims Moss Labs’ cream is “just moss”'],
  LUME:['Smoke seen above a Lume Glass factory','Window falls out of Lume Glass’s own office','Lume Glass’s boss slips on stage']},
 noise:{KITE:['Kite Works unveils a new logo','Kite Works’ boss runs a marathon','Kite Works paints a drone like a parrot','Kite Works drone photobombs a wedding','Kite Works changes its hold music','Kite Works wins a pub quiz','Kite Works sponsors a school kite day'],
  COVE:['Cove Marine names a ferry after a cat','Cove Marine paints its offices blue','Cove Marine ferry stars in a music video','Seagull steals a Cove Marine captain’s hat','Cove Marine’s captain writes a cookbook','Cove Marine turns 40 and eats cake','Cove Marine brings back its old uniforms'],
  MOSS:['Moss Labs wins “best office plants”','Moss Labs hires a famous chef for its canteen','Moss Labs adopts a three-legged cat','Moss Labs’ choir goes viral','Moss Labs renames its meeting rooms','Moss Labs’ boss appears on a cooking show','Moss Labs gives everyone a plant'],
  LUME:['Video of Lume Glass’s boss dancing goes viral','Lume Glass opens a small museum','Lume Glass makes the world’s largest marble','Lume Glass starts an office football team','Artist builds a glass whale at Lume Glass','Lume Glass’s lobby gets a fish tank','Lume Glass’s boss grows a moustache for charity']}
};
// The @ is the company in the story.
const talk={
 fade:['TV pundit calls @ “the one to watch”','Newsletter names @ its stock of the day','“I’m buying @,” says a famous footballer'],
 hype:['@ is the most talked-about stock online','Thousands post rocket emojis about @','Everyone at the gym is talking about @'],
 leak:['@ cuts its forecast for the year','@ admits orders have been slowing for months','@’s finance chief leaves without a reason'],
 late:['Rival offers to buy @ for much more than its price','Big investor wants to buy all of @']
};
const kinds=['trend','fade','rumour','gap','swap','chop','together','panic','hype','leak','late'];
// What the day turned out to be. Hidden until the close.
const lessons={
 trend:['The quiet climb','Big moves are often slow and boring. Many people sell long before the end.'],
 fade:['The morning star','The first hour’s winner often isn’t the day’s winner. “It’s going up” only describes the past.'],
 rumour:['Good news, falling price','Buyers had guessed this for hours. When the good news came, nobody was left to surprise.'],
 beat:['Even better than hoped','Prices move on surprises. Everyone expected good news, and this was better than the guess.'],
 relief:['Bad news, rising price','Everyone who was afraid had already sold. The news was bad, but not as bad as the fear.'],
 gap:['The trapdoor','The price jumped straight past any exit. Small size is the protection that always works.'],
 swap:['One headline, two prices','When one company wins a contract, another loses it. Ask who is on the other side of the news.'],
 chop:['Going nowhere','Some days have no trend to catch. Doing nothing is a real choice.'],
 fall:['One bet, four names','All four fell for the same reason. Owning more companies doesn’t help when one thing moves them all.'],
 rise:['The rising tide','Everything rose, so everyone looked clever. Compare yourself with simply holding all four.'],
 panic:['The false alarm','Scary and important are different things. The price fell on fear and came back when nothing had changed.'],
 hype:['The crowd','It rose because it was rising. When the last buyer arrived, nobody was left to sell to.'],
 leak:['The slow leak','It looked like a bargain all day and kept getting cheaper. Cheaper than this morning isn’t cheap.'],
 late:['The last hour','Hours of nothing, then most of the move in ten minutes. Nobody knew which ten.'],
 pop:['Too late to chase','The news was good and real, but the whole move took ten minutes. Buyers who came later paid full price.'],
 runner:['The favourite that won','Sometimes the early leader keeps leading. At eleven o’clock, nobody can tell which kind of day it is.'],
 worse:['Worse than feared','Everyone expected bad news and sold. It was even worse, so they sold again. Cheap can always get cheaper.'],
 windfall:['The lucky jump','Nobody saw it coming, and it could just as easily have gone down. Enjoy luck, but don’t plan on it.'],
 curse:['The winner’s curse','It won the contract by promising to do it cheaply. Winning isn’t the same as earning.'],
 smoke:['Where there’s smoke','The small headline came first and the big one later. An exit gets you out before you know the whole story.'],
 bargain:['Just a wobble','It slipped for no reason and came back for no reason. Most small moves mean nothing.']
};
const reasons={
 trend:['moved','Real change. The company will earn more, and buyers took all day to agree how much.'],
 fade:['noise','An opinion, not news. Nothing about the company changed.'],
 rumour:['known','Good news, but the price had already climbed on the guess.'],
 beat:['moved','Better than people had guessed, so the price had further to go.'],
 relief:['known','Bad news, but the price had already dropped on the fear.'],
 gap:['moved','Real change. The price jumped before anyone could act.'],
 swap:['moved','Real change. One contract, one winner, one loser.'],
 chop:['noise','Nice story. It changes nothing about what the company earns.'],
 together:['moved','This touches every company, so all four moved at once.'],
 panic:['noise','It sounded bad but cost the company almost nothing.'],
 hype:['noise','Talk, not news. The buying was the only reason to buy.'],
 leak:['moved','Real change, and the last to be told were those still holding.'],
 late:['moved','Real change. A buyer named a price, and the market jumped to meet it.'],
 pop:['moved','Real change, but the price moved in one jump. Later buyers paid for old news.'],
 runner:['noise','An opinion, not news. This time the crowd happened to be right.'],
 worse:['moved','Worse than people had feared, so the price had further to fall.'],
 windfall:['moved','Real change. The price jumped before anyone could buy.'],
 curse:['moved','Real change, but the winner had promised to do the work too cheaply.'],
 smoke:['moved','It sounded small. It was the first sign of something big.'],
 side:['noise','Nothing about the company’s money changed.']
};

// Headlines of a simulator year: one for every shock, and a few that change nothing. Only for days that have happened.
export function yearNews(season,day){
 if(!season)return [];
 const list=[],told={};
 for(let k=-29;k<=day;k++)companies.forEach(([symbol],i)=>{
  const jump=jumpOn(season,i,k),tone=jump?jump>0?'good':'bad':seeded(229,season,k+100,i)()<.015?'noise':'';
  if(!tone)return;
  // Go through a company's lines in turn, so none comes back before the others were told.
  const lines=news[tone][symbol],key=tone+symbol,turn=told[key]=(told[key]??Math.floor(seeded(233,season,i)()*lines.length))+1;
  if(k>day-31)list.push({day:k,symbol,text:lines[turn%lines.length]});
 });
 return list;
}

// The first eleven days are taught in order. After that every block of eleven is shuffled.
function shuffled(block){
 const list=[...kinds],r=seeded(7,block);
 if(block)for(let i=list.length-1;i>0;i--){const j=Math.floor(r()*(i+1));[list[i],list[j]]=[list[j],list[i]];}
 return list;
}
function order(block){
 const list=shuffled(block);
 // Never the same kind of day twice in a row.
 if(block&&list[0]===shuffled(block-1).at(-1))[list[0],list[1]]=[list[1],list[0]];
 return list;
}
const clock=step=>{const m=570+step*10;return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');};

// The shape of day n, in basis points from its opening price: control points by step,
// plus jumps that happen before a step's first trade.
// After the first block, the same morning can end more than one way. Otherwise a few weeks
// of play would turn mornings into a code to crack, and no market works like that.
function plan(n){
 const block=Math.floor((n-1)/kinds.length),kind=order(block)[(n-1)%kinds.length],r=seeded(17802,n);
 const between=(a,b)=>a+Math.floor(r()*(b-a+1)),twist=chance=>r()<chance&&block>0;
 const length=kind==='chop'?21:39,star=between(0,3),other=(star+between(1,3))%4;
 // Rotate the wording by block, and small stories by day, so a line rarely comes back soon.
 const name=i=>companies[i][1],line=(list,k=block)=>list[k%list.length];
 const text=(tone,i,later=0)=>line(news[tone][companies[i][0]],tone==='noise'?n:block+later);
 // A company without a story just drifts, and its morning says nothing about its afternoon.
 const tracks=companies.map(()=>{
  const half=between(-70,90);
  return {points:[[0,0],[length>>1,half],[length,half+between(-70,90)]],jumps:[]};
 });
 const lead=tracks[star],events=[],calm=between(-50,60);
 let brief='Quiet morning. Nothing big on the calendar.',lesson=kind,wiggle=28,at=0;
 const say=(step,symbol,words,reason=lesson)=>events.push({step,symbol:symbol===null?null:companies[symbol][0],text:words,reason});
 if(kind==='trend'){
  const m=between(650,950);at=between(7,10);
  if(twist(.45)){
   lesson='pop';
   lead.points=[[0,0],[at-1,40],[at+4,-.02*m],[at+11,-.2*m],[39,-between(5,50)/100*m]];lead.jumps=[[at,between(220,420)]];
  }else{
   lead.points=[[0,0],[at-1,40],[at+6,.33*m],[at+10,.28*m],[27,.68*m],[31,.6*m],[39,m-150]];lead.jumps=[[at,between(120,260)]];
  }
  say(at,star,text('good',star));
 }else if(kind==='fade'){
  const m=between(500,750);at=between(6,8);
  brief=name(star)+' is the early favourite. Everyone is watching it.';
  if(twist(.5))lesson='runner';
  lead.points=[[0,0],[3,.45*m],[9,m],...(lesson==='runner'?[[14,.75*m],[22,1.3*m],[30,1.5*m],[39,between(170,240)/100*m]]:
   [[13,.92*m],[20,.35*m],[28,0],[39,-.35*m]])];
  say(at,star,line(talk.fade).replace('@',name(star)));
 }else if(kind==='rumour'){
  // Expected news usually disappoints, but sometimes it beats the guess.
  const m=between(500,750),roll=block?r():0;at=between(16,20);
  lesson=roll<.35?'rumour':roll<.6?'beat':roll<.8?'relief':'worse';
  const side=roll<.6?1:-1,after=lesson==='beat'||lesson==='worse'?[1.25,1.5,1.7]:[.55,.1,-.3];
  brief=name(star)+' has big news at '+clock(at)+'. Many people already expect it to be '+(side>0?'good.':'bad.');
  lead.points=[[0,0],[3,side*.15*m],[at-1,side*m],[at,side*(m+90)],[at+3,side*after[0]*m],[at+8,side*after[1]*m],[39,side*after[2]*m]];
  say(at,star,text(side>0?'good':'bad',star,2));
 }else if(kind==='gap'){
  const jump=between(900,1300);at=between(15,22);
  if(twist(.4))lesson='windfall';
  brief='Quiet morning. '+name(star)+' has been steady for weeks.';
  lead.points=[[0,0],[at-1,calm],[at+6,calm+between(-160,160)],[39,calm+between(-200,200)]];lead.jumps=[[at,lesson==='windfall'?jump:-jump]];
  say(at,star,text(lesson==='windfall'?'good':'bad',star));
 }else if(kind==='swap'){
  const m=between(450,700),rival=tracks[other],near=between(-50,50),pair=r()<.5?[star,other]:[other,star];at=between(10,15);
  if(twist(.4))lesson='curse';
  brief=name(pair[0])+' and '+name(pair[1])+' want the same big contract. The winner is named today.';
  lead.points=[[0,0],[at-1,calm],...(lesson==='curse'?[[at+3,-.2*m],[at+10,.2*m],[39,.6*m]]:[[at+8,-.6*m],[39,-m]])];lead.jumps=[[at,-200]];
  rival.points=[[0,0],[at-1,near],...(lesson==='curse'?[[at+3,.2*m],[at+10,-.4*m],[39,-1.1*m]]:[[at+8,.6*m],[39,.95*m]])];rival.jumps=[[at,200]];
  say(at,star,name(other)+' wins the contract. '+name(star)+' misses out');
 }else if(kind==='chop'){
  brief='Short day. The market closes at '+clock(length)+'.';wiggle=24;at=between(8,11);
  for(const track of tracks){
   let level=0;
   track.points=[[0,0],...[3,6,9,12,15,18,21].map(step=>[step,level+=between(-130,130)])];
  }
  say(at,star,text('noise',star));
 }else if(kind==='together'){
  const side=twist(.5)?1:-1,rates=block%2===0,rest=between(10,110)/100;at=between(11,16);
  brief=(rates?'The central bank speaks at ':'Inflation numbers arrive at ')+clock(at)+'. Nobody knows what to expect.';
  lesson=side>0?'rise':'fall';
  for(const track of tracks){
   const m=between(450,800);
   track.points=[[0,0],[at-1,between(-60,60)],[at+8,side*.45*m],[39,side*rest*m]];track.jumps=[[at,Math.round(side*.3*m)]];
  }
  say(at,null,rates?'Central bank '+(side>0?'cuts':'raises')+' interest rates':'Inflation '+(side>0?'falls':'jumps')+' more than anyone expected','together');
 }else if(kind==='panic'){
  at=between(10,14);
  if(twist(.45))lesson='smoke';
  lead.points=[[0,0],[at-1,30],[at+2,-380],[at+5,-300],...(lesson==='smoke'?[[at+8,-260],[at+12,-420],[39,between(-800,-500)]]:[[at+14,250],[39,between(420,560)]])];
  lead.jumps=[[at,-350]];
  say(at,star,text('scare',star));
  if(lesson==='smoke'){lead.jumps.push([at+9,-200]);say(at+9,star,text('bad',star),'gap');}
 }else if(kind==='hype'){
  const peak=block?between(7,24):between(16,21),m=Math.min(1900,peak*between(70,100));at=between(5,peak-1);wiggle=45;
  brief=name(star)+' is trending online this morning.';
  lead.points=[[0,0],[3,.15*m],[Math.max(4,Math.round(peak*.6)),.4*m],[peak-1,.9*m],[peak,m],[peak+3,.7*m],[peak+8,.3*m],[39,between(-100,60)]];
  say(at,star,line(talk.hype).replace('@',name(star)));
 }else if(kind==='leak'){
  const m=between(600,850);at=33;
  if(twist(.5))lesson='bargain';
  brief=name(star)+' opened a little lower. Nobody says why.';
  lead.points=[[0,0],[3,-60],[9,-.22*m],[12,-.16*m],...(lesson==='bargain'?[[18,-.32*m],[27,.15*m],[39,between(40,90)/100*m]]:[[20,-.5*m],[23,-.42*m],[32,-.78*m],[39,-m]])];
  if(lesson==='leak'){lead.jumps=[[at,-120]];say(at,star,line(talk.leak).replace('@',name(star)));}
 }else{
  const side=twist(.45)?-1:1;at=between(30,33);
  brief='Slow news day so far.';
  lead.points=[[0,0],[at-1,calm],[39,calm+side*between(0,100)]];lead.jumps=[[at,side*between(600,900)]];
  say(at,star,side>0?line(talk.late).replace('@',name(star)):text('bad',star),side>0?'late':'gap');
 }
 // One small, harmless story, well away from the main one.
 if(kind!=='chop'&&lesson!=='smoke'){
  const step=at>17?between(6,at-7):between(at+8,32),company=(star+between(1,3))%4;
  say(step,company,text('noise',company),'side');
 }
 events.sort((a,b)=>a.step-b.step);
 return {kind,length,brief,lesson,tracks,events,wiggle,star:companies[star][0]};
}
// Noise that adds up over the day, so an early dip is not owed a recovery.
const drift=(n,i,{wiggle,length})=>normal(seeded(19,n,i))*wiggle*Math.sqrt(length);
const net=({points,jumps})=>points.at(-1)[1]+jumps.reduce((sum,[,bp])=>sum+bp,0);

// Yesterday's close leads to today's open, with a small overnight change. A gentle pull
// towards the usual price keeps hundreds of days in a sensible range.
const opens=[companies.map(([,,base])=>base)];
function opening(n){
 for(let k=opens.length;k<n;k++){
  const day=plan(k),r=seeded(13,k);
  opens.push(opens[k-1].map((open,i)=>{
   const close=Math.round(open*(1+(net(day.tracks[i])+drift(k,i,day))/10000)),base=companies[i][2];
   return Math.max(200,Math.round(close*(1+.12*(base/close-1)+(r()-.5)*.012)));
  }));
 }
 return opens[n-1];
}

function build(n){
 const day=plan(n),{length,tracks,wiggle,events}=day,open=opening(n);
 const quotes=companies.map(([symbol,name],i)=>{
  const {points,jumps}=tracks[i],r=seeded(17,n,i),total=length*10,end=drift(n,i,day),walk=[0];
  for(let m=1;m<=total;m++)walk.push(walk[m-1]+normal(r)*wiggle/3.1622776);
  const jumped=m=>jumps.reduce((sum,[step,bp])=>m>(step-1)*10?sum+bp:sum,0);
  const planned=m=>{
   const step=m/10,k=Math.max(1,points.findIndex(([at])=>at>=step)),[a,from]=points[k-1],[b,to]=points[k];
   return from+(to-from)*(step-a)/(b-a);
  };
  const price=(m,jump)=>Math.max(1,Math.round(open[i]*(1+(planned(m)+walk[m]+(end-walk[total])*m/total+jump)/10000)));
  const bars=[];
  for(let step=1;step<=length;step++){
   const start=(step-1)*10,first=price(start,jumped(start+1)),closes=[];
   for(let m=start+1;m<=start+10;m++)closes.push(price(m,jumped(m)));
   const busy=events.some(e=>e.step===step&&(e.symbol===symbol||!e.symbol))?3:1;
   const close=closes.at(-1),wick=Math.max(1,Math.round(open[i]*.0006));
   bars.push({endMs:openMs+step*10*minute,complete:true,candle:{open:first,close,
    high:Math.max(first,...closes)+Math.floor(r()*(wick+1)),low:Math.max(1,Math.min(first,...closes)-Math.floor(r()*(wick+1))),
    volume:Math.round((1400+r()*4200+Math.abs(close-first)*60)*busy)}});
  }
  return {symbol,name,bars};
 });
 const [title,takeaway]=lessons[day.lesson];
 return {quotes,length,kind:day.lesson,title,takeaway,brief:day.brief,star:day.star,
  events:events.map(({reason,...e})=>({...e,verdict:reasons[reason][0],why:reasons[reason][1]}))};
}

const cache=new Map();
export const dayKey=n=>'V3-'+n;
export const nextDay=n=>n>=9999?1:n+1;
export function dayNumber(key){
 const n=/^V3-([1-9]\d{0,3})$/.exec(key??'')?.[1];
 return n?Number(n):0;
}
export function dayTape(key){
 const n=dayNumber(key);
 if(!n)return null;
 let day=cache.get(n);
 if(day)cache.delete(n);else day=build(n);
 cache.set(n,day);
 if(cache.size>64)cache.delete(cache.keys().next().value);
 return day;
}
