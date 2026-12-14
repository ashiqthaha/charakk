import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {preview} from '../ops/daily-replay.mjs';

const file = 'tests/fixtures/synthetic-daily.csv';
const data = readFileSync(file, 'utf8');
const cutoff = '2024-02-29';
const run = (...args) => spawnSync(process.execPath, ['ops/daily-replay.mjs', ...args], {encoding:'utf8'});

test('CLI includes the cutoff session and no later prices or statistics', () => {
  const result = run(file, '--through', cutoff);
  assert.equal(result.status, 0, result.stderr);
  const output = JSON.parse(result.stdout);
  assert.deepEqual(output, {
    mode:'Simulation / daily replay', source:'synthetic-demo', asOf:'2024-03-01',
    symbol:'DEMO', cutoff, unit:'cents',
    bars:[
      {date:'2024-02-28', open:1000, high:1050, low:990, close:1030},
      {date:cutoff, open:1030, high:1040, low:980, close:990}
    ]
  });
  assert.deepEqual(preview(data.replace('1199', '981'), cutoff), output);
  assert.equal(preview(data.replaceAll('\n','\r\n'), '2024-03-01').bars.length, 3);
});

test('reject bad metadata, unordered sessions and invalid prices even beyond cutoff', () => {
  for (const [from, to] of [
    ['synthetic-demo',''], ['synthetic-demo','<script>'], ['DEMO','\x1b[31m'],
    ['asOf,2024-03-01','asOf,9999-12-31'], ['asOf,2024-03-01','asOf,2024-02-29'],
    [cutoff,'2024-02-30'], [cutoff,'2024-02-28'], [cutoff,'2024-02-27'],
    ['1199','1201'], ['1199','979'], ['995','1201'], ['995','979'],
    ...['0','-1','1.2','1e3','100000000','NaN','999,1'].map(x => ['1199',x])
  ]) assert.throws(() => preview(data.replace(from,to),cutoff), from + ' → ' + to);
  for (const day of ['2024-02-27','2024-03-02','2024-02-30','2024-2-9'])
    assert.throws(() => preview(data,day));
  assert.throws(() => preview(data + 'x\n'.repeat(364), cutoff), /366/);
});

test('CLI fails without a cutoff or with a directory or oversized file, without partial output', t => {
  const dir = mkdtempSync(join(tmpdir(),'daily-replay-'));
  t.after(() => rmSync(dir,{recursive:true}));
  const large = join(dir,'large.csv');
  writeFileSync(large, Buffer.alloc(65537));
  for (const args of [[file],[dir,'--through',cutoff],[large,'--through',cutoff]]) {
    const result = run(...args);
    assert.equal(result.status,1);
    assert.equal(result.stdout,'');
    assert.match(result.stderr, args.length === 1 ? /Usage/ : /64 KiB/);
  }
});
