import test from 'node:test';
import assert from 'node:assert/strict';
import {parseDaily,visibleDays,maxBytes} from '../lib/imported.ts';

// Invented rows for validation only.
const header='symbol,date,open,high,low,close';
const row='TEST.X,2024-02-29,10,12,9,11';
const now=new Date('2024-03-02T03:59:59Z');
const parse=rows=>parseDaily(header+'\n'+rows,now);
test('daily CSV preserves raw values, optional volume and session dates across New York midnight',()=>{
 assert.deepEqual(parse(row),[{symbol:'TEST.X',date:'2024-02-29',open:10,high:12,low:9,close:11,volume:undefined}]);
 const csv='\ufeffVolume,Symbol,Date,High,Low,Close,Open\r\n0,TEST,2024-03-01,1.000001,1,1.000001,1';
 assert.throws(()=>parseDaily(csv,now));
 const [bar]=parseDaily(csv,new Date('2024-03-02T05:00:00Z'));
 assert.equal(bar.close,1.000001);
 assert.equal(bar.volume,0);

 for(const v of ['-1','3.5','','9007199254740992'])assert.throws(()=>parseDaily(csv.replace('0,TEST',v+',TEST'),new Date('2024-03-05')),/Volume/);
});
test('reject malformed, mixed, future, duplicated or impossible bars before display',()=>{
 for(const bad of ['','2024-02-30','2024-02-25','2024-02-29T00:00:00Z','2024-03-02','2025-03-03'])assert.throws(()=>parse(row.replace('2024-02-29',bad)));
 for(const bad of ['=ABC','<img>','test','A B','ABC.',''])assert.throws(()=>parse(row.replace('TEST.X',bad)));
 for(const bad of ['0','-1','12.1','8','9.0000001','+9','1e1','NaN','Infinity',''])assert.throws(()=>parse(row.replace(',10,',','+bad+',')));
 for(const bad of [row,row.replace('29','28'),row.replace('TEST.X','OTHER').replace('29','28')])assert.throws(()=>parse(row+'\n'+bad));
 assert.throws(()=>parse(row.replace('29','28')+'\n'+row.replace('TEST.X','OTHER')),/ticker/);
 assert.throws(()=>parse(row.replace('11','13')));
 assert.throws(()=>parse(row.replace('11','8')));
 assert.throws(()=>parse(row+','));
 assert.throws(()=>parseDaily(header+',date\n'+row+',2024-02-29'));
 assert.throws(()=>parseDaily(' '.repeat(maxBytes+1)));
 assert.throws(()=>parse((row+'\n').repeat(10001)));
});
test('only the last 16 revealed rows reach the plot, even with extreme later prices',()=>{
 const bars=parse(row);
 const next={...bars[0],date:'2024-03-01',high:999999};
 assert.deepEqual(visibleDays([...bars,next],1),bars);
 assert.deepEqual(visibleDays([...bars,next],2),[...bars,next]);
 const days=Array.from({length:20},(_,i)=>({...next,high:100+i}));
 assert.deepEqual(visibleDays(days,19),days.slice(3,19));
 for(const count of [0,-1,1.5,21])assert.throws(()=>visibleDays(days,count));
});
