import {test} from 'node:test';
import assert from 'node:assert/strict';
import {googleAuth,googleSubject} from '../vm/google.mjs';
test('Google is opt-in and incompatible with private modes, missing credentials or HTTP',()=>{
 assert.equal(googleAuth({config:{}}),null);
 const config={CHARAKK_GOOGLE:'on',CHARAKK_GOOGLE_CLIENT_ID:'fixture',CHARAKK_GOOGLE_CLIENT_SECRET:'fixture',CHARAKK_SIGNUPS:'open'};
 for(const extra of [{CHARAKK_ACCESS_OWNER:'set'},{CHARAKK_NATIVE_AUTH:'on'},{CHARAKK_SIGNUPS:'closed'},{CHARAKK_GOOGLE_CLIENT_SECRET:''}])
  assert.throws(()=>googleAuth({config:{...config,...extra},origin:'https://example.invalid'}),/unavailable/);
 assert.throws(()=>googleAuth({config,origin:'http://localhost'}),/unavailable/);
});
test('Google requires the expected issuer, subject, single audience and matching authorized party',()=>{
 const claims={iss:'https://accounts.google.com',sub:'one',aud:'client',email:'one@example.invalid'};
 assert.equal(googleSubject(claims,'client'),'one');
 assert.equal(googleSubject({...claims,aud:['client'],azp:'client',sub:'two'},'client'),'two');
 for(const extra of [{iss:'other'},{sub:''},{sub:null},{aud:'other'},{aud:['client','other']},{azp:'other'}])
  assert.throws(()=>googleSubject({...claims,...extra},'client'));
});
