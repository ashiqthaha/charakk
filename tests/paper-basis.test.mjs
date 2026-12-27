import test from 'node:test';
import assert from 'node:assert/strict';
import {paperBasis} from '../lib/paper-basis.mjs';

test('partial sales conserve every cent and keep other symbols separate',()=>{
 let last=null;
 function fill(...args){
  last={review:paperBasis(last,...args)};
  return last.review;
 }
 fill('A',0,'buy',2,100);
 fill('B',0,'buy',1,500);
 fill('A',2,'buy',1,101);
 assert.deepEqual(fill('A',3,'sell',1,90).exit,{cost:100,proceeds:90,realized:-10});
 assert.deepEqual(fill('A',2,'sell',1,110).exit,{cost:101,proceeds:110,realized:9});
 assert.deepEqual(fill('A',1,'sell',1,100),{costs:{B:500},exit:{cost:100,proceeds:100,realized:0}});
 assert.deepEqual(fill('A',0,'buy',1,400).costs,{B:500,A:400});
});
test('a legacy open position stays unknown through repeat buys and sales until flat',()=>{
 const old={price:100,shares:1};
 const review=paperBasis(old,'A',2,'buy',1,99);
 assert.deepEqual(review.costs,{});
 assert.deepEqual(paperBasis({review},'A',3,'sell',2,95),{costs:{}});
 assert.deepEqual(paperBasis({review},'A',0,'buy',2,101).costs,{A:202});
});
