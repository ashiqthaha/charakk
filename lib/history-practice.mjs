// Local educational feedback only. It never trusts a forecast as an order,
// stores balances, requests future tape intervals, or produces a leaderboard.
const DIRECTIONS = new Set(['up','down','flat']);
const CONFIDENCE = new Set(['low','medium','high']);
const validConfidence = value => value===undefined||CONFIDENCE.has(value);
export const confidenceLabel = value => value==='low'?'Low':value==='medium'?'Medium':value==='high'?'High':'Not set';
const observed = w => w?.coverage === 'traded' && w.candle !== null &&
  Number.isFinite(w.candle?.close) && w.candle.close > 0 &&
  Number.isSafeInteger(w.startMs) && Number.isSafeInteger(w.endMs) && w.endMs > w.startMs;
const validView = v => v?.kind === 'historical-chart-only' &&
  typeof v.identity?.sha256 === 'string' && Array.isArray(v.windows) &&
  Number.isSafeInteger(v.steps) && Number.isSafeInteger(v.maxSteps) &&
  v.steps >= 0 && v.steps <= v.maxSteps && v.windows.length === v.steps;

// Predict only from the most recent completed, actually observed interval.
export function forecastNext(view, direction, confidence) {
  if (!validView(view) || view.steps >= view.maxSteps || !DIRECTIONS.has(direction)||!validConfidence(confidence)) return null;
  const prior = view.windows.at(-1);
  if (!observed(prior)) return null;
  return Object.freeze({session:view.identity.sha256,step:view.steps+1,direction,
    priorEnd:prior.endMs,priorClose:prior.candle.close,...(confidence!==undefined?{confidence}:{})});
}

export function gradeForecast(forecast, view) {
  if (!forecast || !validView(view) || view.identity.sha256 !== forecast.session ||
      view.steps !== forecast.step || !DIRECTIONS.has(forecast.direction)||!validConfidence(forecast.confidence)) return null;
  const previous = view.windows.at(-2), next = view.windows.at(-1);
  if (!observed(previous) || previous.endMs !== forecast.priorEnd ||
      previous.candle.close !== forecast.priorClose || next?.startMs !== forecast.priorEnd ||
      !Number.isSafeInteger(next?.endMs) || next.endMs <= forecast.priorEnd) return null;
  const pick={step:forecast.step,guess:forecast.direction,...(forecast.confidence!==undefined?{confidence:forecast.confidence}:{})};
  if (!observed(next)) return {...pick,outcome:'unscored'};
  // Score at the same two-decimal precision shown in the practice chart.
  const priorPrice=Number(forecast.priorClose.toFixed(2)),nextPrice=Number(next.candle.close.toFixed(2));
  const actual=nextPrice>priorPrice?'up':nextPrice<priorPrice?'down':'flat';
  return {...pick,actual,outcome:actual===forecast.direction?'correct':'incorrect'};
}

// A review list contains only already-graded attempts from the active session.
// No tape, price, new data request or account write is needed to choose a row.
export function reviewPredictions(scores, verifiedStep, mistakesOnly=false) {
 if(!Array.isArray(scores)||!Number.isSafeInteger(verifiedStep)||verifiedStep<0)return [];
 const seen=new Set();
 return scores.filter(s=>{
  if(!Number.isSafeInteger(s?.step)||s.step<2||s.step>verifiedStep||seen.has(s.step)||
    !DIRECTIONS.has(s.guess)||!validConfidence(s.confidence)||!['correct','incorrect','unscored'].includes(s.outcome))return false;
  if(s.outcome!=='unscored'&&(!DIRECTIONS.has(s.actual)||(s.actual===s.guess)!==(s.outcome==='correct')))return false;
  if(s.outcome==='unscored'&&s.actual!==undefined)return false;
  seen.add(s.step);return !mistakesOnly||s.outcome==='incorrect';
 }).sort((a,b)=>a.step-b.step);
}

// Aggregate the actual scored attempts, never the market tape or account data.
// Unknown intervals are counted separately from both correct and incorrect.
export function predictionRecap(scores, verifiedStep) {
 const rows=reviewPredictions(scores,verifiedStep);
 const breakdown=['up','down','flat'].map(guess=>{
  const picks=rows.filter(s=>s.guess===guess);
  return {guess,correct:picks.filter(s=>s.outcome==='correct').length,
   incorrect:picks.filter(s=>s.outcome==='incorrect').length,
   unscored:picks.filter(s=>s.outcome==='unscored').length};
 });
 return {breakdown,attempts:rows.length,correct:rows.filter(s=>s.outcome==='correct').length,
  scored:rows.filter(s=>s.outcome!=='unscored').length};
}
// Confidence is the person's own optional tag made before revealing the next
// observed candle. Counts are descriptive and never weighted scores, signals
// or claims of predictive skill. Keep unscored gaps distinctly unscored.
export function confidenceRecap(scores,verifiedStep){
 const rows=reviewPredictions(scores,verifiedStep);
 const tagged=rows.filter(s=>s.confidence!==undefined).length;
 const breakdown=['low','medium','high',undefined].map(confidence=>{
  const picks=rows.filter(s=>s.confidence===confidence);
  return {label:confidenceLabel(confidence),correct:picks.filter(s=>s.outcome==='correct').length,
   incorrect:picks.filter(s=>s.outcome==='incorrect').length,unscored:picks.filter(s=>s.outcome==='unscored').length};
 });
 return {tagged,breakdown};
}
export function predictionRecapText({symbol,date,source,scores,verifiedStep,note=''}) {
 if(typeof symbol!=='string'||!/^[A-Z0-9.-]{1,16}$/.test(symbol)||
   typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||
   typeof source!=='string'||source.length>1000||/[\x00-\x1f]/.test(source)||
   typeof note!=='string'||note.length>1000||note.includes('\0'))return null;
 const r=predictionRecap(scores,verifiedStep);
 if(!r.attempts)return null;
 const labels={up:'Up',down:'Down',flat:'Unchanged'};
 const confidence=confidenceRecap(scores,verifiedStep);
 return ['CHARAKK · PERSONAL PATTERN PRACTICE',symbol+' · '+date+' UTC',
  'Source: '+source,'Paper-only historical reference. No prices, trade or account records.',
  'Counts describe this run only, not trading skill or investment results.',
  r.correct+' correct out of '+r.scored+' scored; '+(r.attempts-r.scored)+' unscored.',
  '',...r.breakdown.map(b=>labels[b.guess]+': '+b.correct+' correct, '+b.incorrect+' incorrect, '+b.unscored+' unscored'),
  ...(confidence.tagged?['','Confidence before reveal (self-rated; counts only):',...confidence.breakdown.map(b=>b.label+': '+b.correct+' correct, '+b.incorrect+' incorrect, '+b.unscored+' unscored')]:[]),
  '', 'Reflection:',note.trim()||'(No reflection)', ''].join('\n');
}

// Even a resolved request must match the selected exact session and reveal
// boundary before rendering. A rejected read may be retried; it never grades
// a forecast, advances confirmed progress, or shows another session's prices.
export function validHistoricalResponse(view, session, steps, maxSteps) {
 if(!validView(view)||view.identity.sha256!==session?.sha256||
    view.steps!==steps||view.maxSteps!==maxSteps||
    view.identity.openMs!==session.openMs||view.identity.closeMs!==session.closeMs||
    view.identity.symbol!==session.symbol||view.identity.exchange!==session.exchange)return false;
 return view.windows.every((w,i)=>{
  if(!w||w.startMs!==session.openMs+i*600000||
     w.endMs!==Math.min(session.closeMs,session.openMs+(i+1)*600000)||
     !['traded','no-trades','unknown'].includes(w.coverage))return false;
  if(w.coverage!=='traded')return w.candle===null;
  if(!observed(w))return false;
  const c=w.candle;return ['open','high','low','close'].every(k=>Number.isFinite(c[k])&&c[k]>0)&&
    Number.isFinite(c.volume)&&c.volume>=0&&c.high>=Math.max(c.open,c.close)&&c.low<=Math.min(c.open,c.close);
 });
}
