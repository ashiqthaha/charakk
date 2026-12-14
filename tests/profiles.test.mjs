import test from 'node:test';
import assert from 'node:assert/strict';
import {profileFields} from '../lib/profile.ts';
test('visibility is deliberate, Unicode nicknames work and profile input is bounded',()=>{
 assert.deepEqual(profileFields({displayName:'',visible:false}),{displayName:'',key:null,visible:false});
 assert.deepEqual(profileFields({displayName:'  കേരളം  7 ',visible:true}),{displayName:'കേരളം 7',key:'കേരളം 7',visible:true});
 assert.equal(profileFields({displayName:'Ｆｏｒｅｓｔ',visible:false}).key,'forest');
 assert.throws(()=>profileFields({displayName:'',visible:true}),/display name/);
 assert.throws(()=>profileFields({displayName:'Tester@example.test',visible:true}),/allowed/);
 assert.throws(()=>profileFields({displayName:'Name',visible:'true'}),/visibility/);
});
