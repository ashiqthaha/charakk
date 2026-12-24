import {predictionRecap,confidenceRecap} from './history-practice.mjs';

// Explicit personal snapshots, in memory only. Do not retain raw predictions,
// candle values, session hashes, notes, credentials, balances or account IDs.
export const MAX_PRACTICE_RUNS=12;
export function practiceSnapshot({id,symbol,date,source,scores,verifiedStep,blind=false}) {
 if(!Number.isSafeInteger(id)||id<1||typeof symbol!=='string'||!/^[A-Z0-9.-]{1,16}$/.test(symbol)||
    typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date)||typeof source!=='string'||
    source.length>1000||/[\x00-\x1f]/.test(source)||typeof blind!=='boolean')return null;
 const recap=predictionRecap(scores,verifiedStep), confidence=confidenceRecap(scores,verifiedStep);
 if(!recap.attempts)return null;
 return {id,symbol,date,source,blind,attempts:recap.attempts,scored:recap.scored,correct:recap.correct,
  breakdown:recap.breakdown,confidence:confidence.tagged?confidence.breakdown:[]};
}
export function savePracticeSnapshot(rows,snapshot) {
 if(!snapshot)return rows;
 if(rows.some(row=>row.id===snapshot.id))return rows.map(row=>row.id===snapshot.id?snapshot:row);
 if(rows.length>=MAX_PRACTICE_RUNS)return rows;
 return [...rows,snapshot];
}
export function comparisonText(rows) {
 if(!rows.length)return null;
 const labels={up:'Up',down:'Down',flat:'Unchanged'};
 return ['CHARAKK · PERSONAL PRACTICE COMPARISON',
  'Historical paper-only pattern drills. Descriptive counts, not trading skill or investment results.',
  'Repeated runs may use familiar data; these are not independent forecasts.',
  'No prices, orders, accounts, balances or reflections.',...rows.flatMap((r,index)=>[
   '',`Run ${index+1}: ${r.symbol} · ${r.date} UTC · ${r.blind?'Blind':'Manual'}`,
   'Source: '+r.source,
   `${r.correct} correct out of ${r.scored} scored; ${r.attempts-r.scored} unscored.`,
   ...r.breakdown.map(b=>labels[b.guess]+': '+b.correct+' correct, '+b.incorrect+' incorrect, '+b.unscored+' unscored'),
   ...(r.confidence.length?['Confidence before reveal (self-rated):',...r.confidence.map(b=>b.label+': '+b.correct+' correct, '+b.incorrect+' incorrect, '+b.unscored+' unscored')]:[]),
  ]),''].join('\n');
}
