import test from 'node:test';
import assert from 'node:assert/strict';
import {forecastNext,gradeForecast,reviewPredictions,predictionRecap,predictionRecapText,confidenceRecap,validHistoricalResponse} from '../lib/history-practice.mjs';
const window=(start,close,coverage='traded')=>({startMs:start,endMs:start+600000,coverage,candle:coverage==='traded'?{close}:null});
const view=(windows,sha='fixture')=>({kind:'historical-chart-only',identity:{sha256:sha},windows,steps:windows.length,maxSteps:5});
test('grades only the next adjacent observed close, not its opening price or future windows',()=>{
 const before=view([window(0,100)]);
 const forecast=forecastNext(before,'up');
 assert.deepEqual(forecast,{session:'fixture',step:2,direction:'up',priorEnd:600000,priorClose:100});
 assert.deepEqual(gradeForecast(forecast,view([window(0,100),window(600000,101)])),{step:2,guess:'up',actual:'up',outcome:'correct'});
 assert.equal(gradeForecast(forecast,view([window(0,100),window(600000,99)])).outcome,'incorrect');
 assert.equal(gradeForecast(forecast,view([window(0,100),window(600000,100)])).actual,'flat');
 assert.equal(gradeForecast(forecast,view([window(0,100),window(600000,101),window(1200000,102)])),null);
});
test('market gaps never create an observed price, nor grade a guess as wrong',()=>{
 const before=view([window(0,100)]);
 const forecast=forecastNext(before,'down');
 for(const gap of ['unknown','no-trades']){
  const after=view([window(0,100),window(600000,0,gap)]);
  assert.equal(gradeForecast(forecast,after).outcome,'unscored');
  assert.equal(forecastNext(after,'up'),null);
 }
 assert.equal(forecastNext(view([]),'up'),null);
 assert.equal(forecastNext(before,'buy'),null);
 assert.equal(forecastNext({...before,maxSteps:1},'up'),null);
});
test('mismatched identity, prior data, and range are not scored',()=>{
 const forecast=forecastNext(view([window(0,100)]),'flat');
 for(const bad of [view([window(0,100),window(600000,100)],'other'),view([window(0,99),window(600000,100)]),
   view([window(0,100),window(1200000,100)]),{...view([window(0,100)]),steps:2},view([window(0,100)])]){
  assert.equal(gradeForecast(forecast,bad),null);
 }
});

test('direction uses the cents shown on-screen; sub-cent differences cannot falsely mark a visible tie wrong',()=>{
 const before=view([window(0,100.001)]);
 const forecast=forecastNext(before,'flat');
 assert.equal(gradeForecast(forecast,view([window(0,100.001),window(600000,100.004)])).outcome,'correct');
});

test('review includes only consistent already-revealed attempts, never uncovers future intervals',()=>{
 const good={step:2,guess:'up',actual:'up',outcome:'correct'};
 const mistake={step:3,guess:'down',actual:'up',outcome:'incorrect'};
 const gap={step:4,guess:'flat',outcome:'unscored'};
 const future={step:5,guess:'up',actual:'down',outcome:'incorrect'};
 const invalid={step:1,guess:'up',actual:'up',outcome:'correct'};
 const rows=[gap,mistake,good,future,invalid,good,{...mistake,step:6,actual:'down'}];
 assert.deepEqual(reviewPredictions(rows,4),[good,mistake,gap]);
 assert.deepEqual(reviewPredictions(rows,4,true),[mistake]);
 assert.deepEqual(reviewPredictions(rows,0),[]);
});


test('recap separates unknown observations and counts only valid revealed attempts',()=>{
 const scores=[
  {step:2,guess:'up',actual:'up',outcome:'correct'},
  {step:3,guess:'down',actual:'up',outcome:'incorrect'},
  {step:4,guess:'flat',outcome:'unscored'},
  {step:5,guess:'up',actual:'up',outcome:'correct'},
 ];
 assert.deepEqual(predictionRecap(scores,4),{attempts:3,correct:1,scored:2,breakdown:[
  {guess:'up',correct:1,incorrect:0,unscored:0},
  {guess:'down',correct:0,incorrect:1,unscored:0},
  {guess:'flat',correct:0,incorrect:0,unscored:1},
 ]});
 const result=predictionRecapText({symbol:'AAPL',date:'2026-12-11',source:'IEX historical',scores,verifiedStep:4,note:'Momentum faded'});
 assert.match(result,/1 correct out of 2 scored; 1 unscored/);assert.match(result,/Momentum faded/);
 assert.match(result,/Unchanged: 0 correct, 0 incorrect, 1 unscored/);
 assert.doesNotMatch(result,/future interval|sha256|priorClose/);
 assert.equal(predictionRecapText({symbol:'../unsafe',date:'2026-12-11',source:'IEX historical',scores,verifiedStep:4}),null);
 assert.equal(predictionRecapText({symbol:'AAPL',date:'2026-12-11',source:'IEX historical',scores,verifiedStep:0}),null);
});


test('replay display accepts only the requested pinned session and completed prefix',()=>{
 const session={sha256:'fixture',symbol:'AAPL',exchange:'IEX',openMs:0,closeMs:900000};
 const bar={startMs:0,endMs:600000,coverage:'traded',candle:{open:100,high:101,low:99,close:100,volume:10}};
 const partial={startMs:600000,endMs:900000,coverage:'unknown',candle:null};
 const v={kind:'historical-chart-only',identity:session,steps:1,maxSteps:2,windows:[bar]};
 assert.equal(validHistoricalResponse(v,session,1,2),true);
 assert.equal(validHistoricalResponse({...v,steps:0,windows:[]},session,0,2),true);
 assert.equal(validHistoricalResponse({...v,steps:2,windows:[bar,partial]},session,2,2),true);
 for(const bad of [{...v,windows:[bar,partial]},{...v,identity:{...session,sha256:'other'}},
  {...v,identity:{...session,symbol:'MSFT'}},{...v,windows:[{...bar,endMs:900000}]},
  {...v,windows:[{...bar,coverage:'unknown'}]},{...v,windows:[{...bar,candle:{...bar.candle,volume:-1}}]}])
  assert.equal(validHistoricalResponse(bad,session,1,2),false);
});

test('confidence is optional, captured before reveal and retained only on admitted first attempt',()=>{
 const before=view([window(0,100)]),after=view([window(0,100),window(600000,101)]);
 const low=forecastNext(before,'up','low'),high=forecastNext(before,'down','high');
 assert.equal(Object.isFrozen(low),true);
 assert.deepEqual(gradeForecast(low,after),{step:2,guess:'up',confidence:'low',actual:'up',outcome:'correct'});
 assert.deepEqual(gradeForecast(high,after),{step:2,guess:'down',confidence:'high',actual:'up',outcome:'incorrect'});
 assert.deepEqual(gradeForecast(high,view([window(0,100),window(600000,0,'unknown')])),{step:2,guess:'down',confidence:'high',outcome:'unscored'});
 assert.equal(forecastNext(before,'up','certain'),null);
 assert.equal(gradeForecast({...low,confidence:'certain'},after),null);
});
test('confidence recap excludes invalid, duplicate and unrevealed attempts and separates gaps',()=>{
 const rows=[
  {step:2,guess:'up',confidence:'low',actual:'up',outcome:'correct'},
  {step:3,guess:'down',confidence:'high',actual:'up',outcome:'incorrect'},
  {step:4,guess:'flat',confidence:'medium',outcome:'unscored'},
  {step:5,guess:'up',actual:'up',outcome:'correct'},
  {step:6,guess:'up',confidence:'invalid',actual:'up',outcome:'correct'},
  {step:7,guess:'up',confidence:'high',actual:'up',outcome:'correct'},
 ];
 assert.deepEqual(confidenceRecap([...rows,rows[0]],6),{tagged:3,breakdown:[
  {label:'Low',correct:1,incorrect:0,unscored:0},
  {label:'Medium',correct:0,incorrect:0,unscored:1},
  {label:'High',correct:0,incorrect:1,unscored:0},
  {label:'Not set',correct:1,incorrect:0,unscored:0},
 ]});
 const txt=predictionRecapText({symbol:'TEST',date:'2026-12-11',source:'Fixture',scores:rows,verifiedStep:6});
 assert.match(txt,/Confidence before reveal/);assert.match(txt,/High: 0 correct, 1 incorrect, 0 unscored/);
 assert.doesNotMatch(txt,/priorClose|invalid|sha256/);
 const legacy=predictionRecapText({symbol:'TEST',date:'2026-12-11',source:'Fixture',scores:[rows[3]],verifiedStep:6});
 assert.doesNotMatch(legacy,/Confidence before reveal/);
});
