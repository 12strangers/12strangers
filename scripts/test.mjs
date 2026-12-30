/**
 * Runs the tests: `node scripts/test.mjs [unit|e2e] [part of a file name] [--shard=1/4]`.
 * The unit tests need no browser. The e2e tests open real pages in Chrome or Edge.
 * With --shard, only a part of the files runs, so that several computers can share the work.
 */

import { spawnSync } from 'node:child_process';
import { globSync, mkdtempSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const typed = process.argv.slice(2);
const [kind, filter = ''] = typed.filter((word) => !word.startsWith('--'));
const shard = typed.find((word) => word.startsWith('--'));
if (shard && !/^--shard=\d+\/\d+$/.test(shard)) {
  console.error('The only option is --shard, for example --shard=1/4.');
  process.exit(2);
}
if (kind && kind !== 'unit' && kind !== 'e2e') {
  console.error('Use "unit", "e2e" or nothing.');
  process.exit(2);
}

for (const folder of kind ? [kind] : ['unit', 'e2e']) {
  const files = globSync(`test/${folder}/**/*.test.ts`, { cwd: root })
    .filter((file) => file.includes(filter))
    .sort();
  if (files.length === 0) {
    console.error(`No ${folder} tests found.`);
    process.exit(1);
  }
  // Every e2e file starts its own browser with several visitors. More than a few at once would slow them all down.
  const concurrency =
    folder === 'e2e' ? Math.max(1, Math.min(4, Math.floor(availableParallelism() / 4))) : availableParallelism();
  const options = [`--test-concurrency=${concurrency}`, ...(shard ? [shard.replace('--shard', '--test-shard')] : [])];
  if (process.env.GITHUB_ACTIONS === 'true') {
    for (const reporter of ['spec', './scripts/failed-tests.mjs'])
      options.push(`--test-reporter=${reporter}`, '--test-reporter-destination=stdout');
  }
  // Some unit tests ask for a browser that is not there, and Playwright leaves two empty folders each time.
  const place = folder === 'unit' ? mkdtempSync(join(tmpdir(), '12strangers-')) : undefined;
  const env = place ? { ...process.env, TEMP: place, TMP: place, TMPDIR: place } : process.env;
  const { status } = spawnSync(process.execPath, ['--test', ...options, ...files], {
    cwd: root,
    stdio: 'inherit',
    env,
  });
  if (place) rmSync(place, { recursive: true, force: true, maxRetries: 3 });
  if (status !== 0) process.exit(status ?? 1);
}
