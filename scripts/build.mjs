/** Compiles src to dist. Nothing is bundled, so what you install is what you can read. */

import { execFileSync } from 'node:child_process';
import { chmodSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const require = createRequire(import.meta.url);
const typescript = dirname(require.resolve('typescript/package.json'));
const { bin } = JSON.parse(readFileSync(join(typescript, 'package.json'), 'utf8'));

rmSync(join(root, 'dist'), { recursive: true, force: true });
execFileSync(process.execPath, [join(typescript, bin.tsc), '-p', join(root, 'tsconfig.json')], {
  cwd: root,
  stdio: 'inherit',
});

const main = join(root, 'dist/cli/main.js');
if (!readFileSync(main, 'utf8').startsWith('#!/usr/bin/env node\n'))
  throw new Error('dist/cli/main.js lost its first line.');
chmodSync(main, 0o755);
console.log('Built dist.');
