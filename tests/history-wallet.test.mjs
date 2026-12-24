import test from 'node:test';
import assert from 'node:assert/strict';
import {currentClose,newWallet,exerciseOrder,walletValue} from '../lib/history-wallet.mjs';
const bar={coverage:'traded',endMs:600000,candle:{close:10.01}};
const quote=currentClose({steps:1,windows:[bar]},1,false);
test('only the latest paused observed close, never a prior price or gap',()=>{
 for(const gap of [{coverage:'unknown'},{coverage:'no-trades'},{...bar,candle:{close:Infinity}},{...bar,candle:{close:0}}])
  assert.equal(currentClose({steps:2,windows:[bar,gap]},2,false),null);
 assert.equal(currentClose({steps:1,windows:[bar]},2,false),null);
 assert.equal(currentClose({steps:1,windows:[bar]},1,true),null);
 assert.equal(currentClose({steps:0,windows:[]},0,false),null);
 assert.equal(currentClose(undefined,1,false),null);
 assert.equal(currentClose({steps:1,windows:[bar,bar]},1,false),null);
 assert.equal(quote.price,10.01);
});
test('decimal close precision, no round trip gain, no implicit liquidation',()=>{
 const start=newWallet();
 const first=exerciseOrder(start,{...quote,price:1.1},'buy','1');
 assert.equal(first.total,110);
 const precise={...quote,price:10.0001};
 const buy=exerciseOrder(start,precise,'buy','1');
 assert.equal(buy.total,1001);
 assert.equal(walletValue(buy.next,null),null);
 assert.equal(walletValue(buy.next,precise),4999);
 const sell=exerciseOrder(buy.next,precise,'sell','1');
 assert.equal(sell.total,1000);
 assert.equal(sell.next.cash,4999);
 assert.equal(sell.next.units,0);
 assert.deepEqual(start,newWallet());
 const half=exerciseOrder(start,quote,'buy','0.5');
 assert.equal(half.total,501);
 assert.equal(exerciseOrder(half.next,quote,'sell','0.1').total,100);
 assert.equal(exerciseOrder(half.next,{...quote,price:0.01},'sell','0.001').next,undefined);
});
test('reject excess precision, shorting, overdrafts and retroactive fills',()=>{
 const start=newWallet();
 for(const qty of ['-1','0','1e0','0.0001','',' 1','5','10001','0.1x'])
  assert.ok(exerciseOrder(start,quote,'buy',qty).error);
 assert.ok(exerciseOrder(start,quote,'sell','1').error);
 assert.ok(exerciseOrder(start,null,'buy','1').error);
 const exact=exerciseOrder(start,{...quote,step:2,price:100},'buy','0.5').next;
 assert.equal(exact.cash,0);
 assert.ok(exerciseOrder(exact,quote,'sell','0.5').error);
});
