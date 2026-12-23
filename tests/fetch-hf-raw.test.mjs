import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
test('HF RAW fetcher follows official token flow without logging credentials (mock network)',()=>{
 const r=spawnSync('python3',[new URL('./fetch-hf-raw.test.py',import.meta.url).pathname],{encoding:'utf8'});
 assert.equal(r.status,0,r.stderr);
});
