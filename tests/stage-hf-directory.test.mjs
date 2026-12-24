import {test} from 'node:test';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('private HF directory verification, refusal, interruption and atomic resume', () => {
  execFileSync('python3', ['-B', fileURLToPath(new URL('./stage-hf-directory.test.py', import.meta.url))]);
});
