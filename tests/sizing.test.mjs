import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateRisk,sizingExample} from '../lib/sizing.ts';

const estimate=overrides=>estimateRisk({...sizingExample,...overrides});
test('compare both position sizes against total cash before buying',()=>{
 assert.deepEqual(estimate(),{perShare:4,dollars:10,percent:2});
 assert.deepEqual(estimate({quantity:'5'}),{perShare:4,dollars:20,percent:4});
 assert.deepEqual(estimate({cash:'1000',entry:'42',exit:'34'}),{perShare:8,dollars:20,percent:2});
});
test('allow exact cash, zero exit, fractional shares and sub-cent risk',()=>{
 assert.deepEqual(estimate({cash:'.30',entry:'.10',exit:'0',quantity:'3'}),{perShare:.1,dollars:.3,percent:100});
 assert.deepEqual(estimate({entry:'1',exit:'.99',quantity:'.01'}),{perShare:.01,dollars:.0001,percent:.00002});
 assert.equal(estimate({cash:'999999.99',quantity:'999999.99',entry:'1',exit:'0'}).percent,100);
});
test('reject malformed, unaffordable or non-loss examples',()=>{
 for(const key of Object.keys(sizingExample)){
  for(const value of ['',' ','-1','NaN','Infinity','1e5','1.111','1000000','1a'])
   assert.ok(estimate({[key]:value}).error);
 }
 for(const invalid of [{cash:'0'},{entry:'0'},{quantity:'0'},{exit:'40'},{exit:'41'},{cash:'99.99'},{quantity:'12.51'}])
  assert.ok(estimate(invalid).error);
});
