// hints[i] explains what is wrong with choice i; the correct choice has none.
type Mission={id:string;unit:string;title:string;brief:string;question:string;choices:string[];correct:number;hints:string[];why:string;practice:string};
const missions:Mission[]=[
 {id:'cash-flow',unit:'01 / Read your account',title:'The $50 illusion',brief:'You open with $500. At the next close, the dashboard reads $540. You added $50 that morning.',question:'What did your investments do in dollar terms?',choices:['Gained $40','Lost $10','Gained $50','Broke even'],correct:1,hints:['$540 − $500 counts your own $50 deposit as a gain. Compare with everything you put in.','','The $50 came from you, so it isn’t something your investments earned.','Compare $540 with the total you put in: $500 plus the $50 deposit.'],why:'Ending equity ($540) minus total contributions ($550) is −$10. Deposits increase the account, but they are not a trading gain.',practice:'In replay, add virtual $50 and watch contributions rise without an immediate gain.'},
 {id:'position-size',unit:'02 / Plan your risk',title:'Size it before you buy',brief:'Your account has $500. A share costs $40. You pick $36 as your planned exit and want the planned dollar loss at that exit to be at most $10.',question:'What is the largest position at that planned exit, before costs?',choices:['0.25 shares','5 shares','10 shares','2.5 shares'],correct:3,hints:['0.25 shares risks only $1 at the planned exit. Divide the $10 budget by the loss per share.','Each share loses $4 at the exit, so 5 shares risks $20, twice the budget.','10 shares risks $40 at the exit. Size from the loss per share, not the share price.',''],why:'The planned loss is $4 per share. $10 ÷ $4 is 2.5 shares. The actual loss could be larger if the price gaps below your exit or you incur costs.',practice:'Write a maximum planned loss in the journal before buying a fractional share.'},
 {id:'concentration',unit:'02 / Plan your risk',title:'Three tickers, one bet?',brief:'You hold three small chip companies. All sell primarily to the same two AI customers. The rest is cash.',question:'What’s the main risk those holdings share?',choices:['One industry or spending shock could hurt all three','There’s no concentration because there are three tickers','Holding cash cancels every loss','Different tickers automatically move in opposite directions'],correct:0,hints:['','Count what drives each holding, not the number of tickers. All three sell to the same two customers.','Cash doesn’t fall with the chips, but it doesn’t make up for their losses either.','Nothing makes stocks offset each other. Companies with the same customers tend to move together.'],why:'Diversification depends on what drives each holding, not the ticker count. Several companies can share the same industry, customers, or economic risk.',practice:'Use the desk’s concentration meter, then consider risks that a ticker count cannot capture.'},
 {id:'trade-costs',unit:'03 / Read execution',title:'A win that lost money',brief:'You simulate 10 shares. Your entry costs $20.10 per share and you sell at $20.25. Total fees are $2.',question:'What was the net result?',choices:['+$1.50','+$3.50','−$0.50','$0.00'],correct:2,hints:['$1.50 is the price gain before fees. The $2 in fees still has to come out.','Fees reduce a result. Subtract the $2 instead of adding it.','','Work out the gain on 10 shares first ($0.15 each), then subtract the $2 in fees.'],why:'The price move earned $1.50 before fees. Subtract $2 and the net is −$0.50. Charakk’s regular order ticket does not simulate spreads or fees.',practice:'Use this math on a paper trade in your journal before assuming the fill is realistic.'},
 {id:'loan-risk',unit:'04 / Understand leverage',title:'Borrowed cash is not profit',brief:'With $500 in equity, you borrow $100. Your cash increases by $100. Overnight, $0.20 of interest is added to the outstanding debt. Nothing else changes.',question:'What is your equity after the interest?',choices:['$600.00','$499.80','$500.20','$599.80'],correct:1,hints:['The $100 you borrowed must be paid back, so it adds to your debt as well as your cash.','','Interest is a cost you owe, so it lowers equity rather than raising it.','You took off the interest but counted the borrowed $100 as yours. The loan is debt.'],why:'The extra cash and $100 debt offset at first. The $0.20 added to debt lowers net equity to $499.80. The loan is simulated, but the accounting is the same.',practice:'Try the virtual loan in replay and compare cash, debt and equity before and after one session.'},
 {id:'process',unit:'05 / Review decisions',title:'The lucky trade',brief:'Two traders each made $20. One wrote an exit and stuck to their size limit. The other doubled down on a falling position and got lucky.',question:'What evidence is most useful for deciding what to repeat?',choices:['The larger position deserves repeating','The trades were equally good because the profit matched','Repeat whichever trade felt best','Compare their written plans, risk and execution over many trades'],correct:3,hints:['The bigger position won this time, but doubling down on a falling stock took risk the plan didn’t allow.','The same profit can come from very different risks. Judge how each trade was made, not one result.','How a trade felt is a weak guide. Look for evidence you can check across many trades.',''],why:'One outcome can be luck. A useful review compares planned risk, actual execution and net results across many trades, including losses.',practice:'Review one journal entry after the next session, even if you made no trade.'},
];
export type Attempt={tries:number;right:boolean;first:boolean;lastChoice:number};
export type Progress=Record<string,Attempt>;
export type JournalEntry={id:string;day:number;kind:'plan'|'review';title:string;note:string};
export type KeptSession={sha256:string;manifest:string;sourceId:string;symbol:string;exchange:string;openMs:number;closeMs:number};
export type AcademyState={stories?:Record<string,number>;keptSessions?:KeptSession[];progress:Progress;journal:JournalEntry[];observations?:Observation[];notebookRevision?:number};
export const blankAcademy=():AcademyState=>({progress:{},journal:[]});
export const curriculum=()=>missions.map(({correct,hints,why,...publicMission})=>publicMission);
export function academyView(state:AcademyState){
 const feedback=Object.fromEntries(missions.filter(m=>state.progress[m.id]).map(m=>{
  const attempt=state.progress[m.id];
  return [m.id,{...attempt,why:attempt.right?m.why:m.hints[attempt.lastChoice]||'Review the numbers and try again. You can still master this skill.'}];
 }));
 return {missions:curriculum(),progress:feedback,journal:state.journal,stories:state.stories??{},mastered:Object.values(state.progress).filter(x=>x.right).length,firstPass:Object.values(state.progress).filter(x=>x.first).length};
}
export function answer(state:AcademyState,id:unknown,choice:unknown):AcademyState{
 const mission=missions.find(m=>m.id===id);
 if(!mission||typeof choice!=='number'||!Number.isInteger(choice)||choice<0||choice>=mission.choices.length) throw Error('Pick a listed answer.');
 const old=state.progress[mission.id];
 if(old?.right)return state;
 if(old?.lastChoice===choice)return state;
 const right=mission.correct===choice;
 return {...state,progress:{...state.progress,[mission.id]:{tries:(old?.tries??0)+1,right,first:!old&&right,lastChoice:choice}}};
}
// The first guess for each true story stands. The stories themselves live in the browser bundle.
export function guess(state:AcademyState,id:unknown,choice:unknown):AcademyState{
 const stories=state.stories??{};
 if(typeof id!=='string'||!/^[a-z][a-z-]{1,23}$/.test(id)||typeof choice!=='number'||!Number.isInteger(choice)||choice<0||choice>3)
  throw Error('Pick a listed answer.');
 if(Object.hasOwn(stories,id))return state;
 if(Object.keys(stories).length>=100)throw Error('No room for another guess.');
 return {...state,stories:{...stories,[id]:choice}};
}
export function writeJournal(state:AcademyState,entry:{id:unknown;kind:unknown;title:unknown;note:unknown},day:number):AcademyState{
 if(typeof entry.id!=='string'||!/^[a-f\d-]{36}$/i.test(entry.id))throw Error('Invalid journal entry.');
 if(state.journal.some(x=>x.id===entry.id))return state;
 const title=typeof entry.title==='string'?entry.title.trim():'',note=typeof entry.note==='string'?entry.note.trim():'';
 if(entry.kind!=='plan'&&entry.kind!=='review')throw Error('Choose plan or review.');
 if(!title||title.length>80||note.length<8||note.length>600)throw Error('Add a title and 8–600 characters of notes.');
 if(state.journal.length>=200)throw Error('This practice journal has reached 200 entries.');
 return {...state,journal:[{id:entry.id,day,kind:entry.kind,title,note},...state.journal]};
}

// Private qualitative notes only. Never include them in academyView or scores.
export type Observation={id:string;date:string;objective:string;impression:string;reflection:string};
const choices:Record<string,string[]>={
 trend:['Trending','Ranging','Unclear'],volume:['Busier','Quieter','Similar','Unclear'],
 volatility:['Wider','Narrower','Similar','Unclear']
};
export function notebookAction(state:AcademyState,input:Record<string,unknown>):AcademyState{
 const entries=state.observations??[];
 const {action,id,date,objective,impression,reflection}=input;
 if(action==='notebook-list')return state;
 const notebookRevision=(state.notebookRevision??0)+1;
 if(!Number.isSafeInteger(notebookRevision)||notebookRevision<1)throw Error('Invalid notebook revision.');
 if(typeof id!=='string'||!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(id))throw Error('Invalid observation ID.');
 const existing=entries.find(entry=>entry.id===id);
 if(action==='notebook-remove')return existing?{...state,notebookRevision,observations:entries.filter(entry=>entry.id!==id)}:state;
 if(action!=='notebook-save'||typeof date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(date)||
    !Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||
    typeof objective!=='string'||!Object.hasOwn(choices,objective)||typeof impression!=='string'||
    !choices[objective].includes(impression)||typeof reflection!=='string'||!reflection.trim()||
    reflection.length>1000||reflection.includes('\0'))throw Error('Invalid observation or empty reflection.');
 if(existing){
  if(existing.date===date&&existing.objective===objective&&existing.impression===impression&&existing.reflection===reflection.trim())return state;
  throw Error('This observation is already saved. Remove the saved copy before replacing it.');
 }
 if(entries.length>=100)throw Error('Notebook full. Remove an observation before saving another.');
 return {...state,notebookRevision,observations:[{id,date,objective,impression,reflection:reflection.trim()},...entries]};
}

// Only pass a server-verified reference here. The notebook API supplies no prices.
export function changeKeptSession(state:AcademyState,sha256:string,manifest:string,verified?:KeptSession):AcademyState{
 const list=state.keptSessions??[];
 const remaining=list.filter(item=>item.sha256!==sha256||item.manifest!==manifest);
 if(verified){
  if(verified.sha256!==sha256||verified.manifest!==manifest)throw Error('Session mismatch.');
  if(remaining.length!==list.length)return state;
  if(list.length>=50)throw Error('Remove a kept session before adding another.');
 }else if(remaining.length===list.length)return state;
 const notebookRevision=(state.notebookRevision??0)+1;
 if(!Number.isSafeInteger(notebookRevision))throw Error('Invalid notebook revision.');
 return {...state,notebookRevision,keptSessions:verified?[verified,...list]:remaining};
}
