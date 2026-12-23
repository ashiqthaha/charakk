// Local educational feedback only. It never trusts a forecast as an order,
// stores balances, requests future tape intervals, or produces a leaderboard.
const DIRECTIONS = new Set(['up','down','flat']);
const observed = w => w?.coverage === 'traded' && w.candle !== null &&
  Number.isFinite(w.candle?.close) && w.candle.close > 0 &&
  Number.isSafeInteger(w.startMs) && Number.isSafeInteger(w.endMs) && w.endMs > w.startMs;
const validView = v => v?.kind === 'historical-chart-only' &&
  typeof v.identity?.sha256 === 'string' && Array.isArray(v.windows) &&
  Number.isSafeInteger(v.steps) && Number.isSafeInteger(v.maxSteps) &&
  v.steps >= 0 && v.steps <= v.maxSteps && v.windows.length === v.steps;

// Predict only from the most recent completed, actually observed interval.
export function forecastNext(view, direction) {
  if (!validView(view) || view.steps >= view.maxSteps || !DIRECTIONS.has(direction)) return null;
  const prior = view.windows.at(-1);
  if (!observed(prior)) return null;
  return Object.freeze({session:view.identity.sha256,step:view.steps+1,direction,
    priorEnd:prior.endMs,priorClose:prior.candle.close});
}

export function gradeForecast(forecast, view) {
  if (!forecast || !validView(view) || view.identity.sha256 !== forecast.session ||
      view.steps !== forecast.step || !DIRECTIONS.has(forecast.direction)) return null;
  const previous = view.windows.at(-2), next = view.windows.at(-1);
  if (!observed(previous) || previous.endMs !== forecast.priorEnd ||
      previous.candle.close !== forecast.priorClose || next?.startMs !== forecast.priorEnd ||
      !Number.isSafeInteger(next?.endMs) || next.endMs <= forecast.priorEnd) return null;
  if (!observed(next)) return {step:forecast.step,guess:forecast.direction,outcome:'unscored'};
  // Score at the same two-decimal precision shown in the practice chart.
  const priorPrice=Number(forecast.priorClose.toFixed(2)),nextPrice=Number(next.candle.close.toFixed(2));
  const actual=nextPrice>priorPrice?'up':nextPrice<priorPrice?'down':'flat';
  return {step:forecast.step,guess:forecast.direction,actual,outcome:actual===forecast.direction?'correct':'incorrect'};
}

// A review list contains only already-graded attempts from the active session.
// No tape, price, new data request or account write is needed to choose a row.
export function reviewPredictions(scores, verifiedStep, mistakesOnly=false) {
 if(!Array.isArray(scores)||!Number.isSafeInteger(verifiedStep)||verifiedStep<0)return [];
 const seen=new Set();
 return scores.filter(s=>{
  if(!Number.isSafeInteger(s?.step)||s.step<2||s.step>verifiedStep||seen.has(s.step)||
    !DIRECTIONS.has(s.guess)||!['correct','incorrect','unscored'].includes(s.outcome))return false;
  if(s.outcome!=='unscored'&&(!DIRECTIONS.has(s.actual)||(s.actual===s.guess)!==(s.outcome==='correct')))return false;
  if(s.outcome==='unscored'&&s.actual!==undefined)return false;
  seen.add(s.step);return !mistakesOnly||s.outcome==='incorrect';
 }).sort((a,b)=>a.step-b.step);
}
