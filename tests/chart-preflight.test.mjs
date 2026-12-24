import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('read-only chart rollout preflight', () => {
  execFileSync('python3', ['-B', fileURLToPath(new URL('./chart-preflight.test.py', import.meta.url))]);
});
