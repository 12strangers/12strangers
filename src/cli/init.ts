/** Adds a GitHub workflow. Never overwrites anything. */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { REPOSITORY } from '../project.ts';
import { VERSION } from '../version.ts';
import { green, type Io } from './io.ts';

const FILE = '.github/workflows/12strangers.yml';

export function workflow(repository = REPOSITORY, version = VERSION): string {
  return `name: 12 Strangers

on:
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  visit:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      # Build your site and start it. Change these two lines to fit your project.
      - run: npm ci && npm run build
      - run: npm start &
      - uses: ${repository}@v${version}
        id: strangers
        with:
          url: http://localhost:3000
          wait: 60
      # The full report, with pictures. It can show what is behind a login, so mind who can download it.
      - uses: actions/upload-artifact@v7
        if: \${{ !cancelled() && steps.strangers.outputs.report }}
        with:
          name: 12strangers-report
          path: \${{ steps.strangers.outputs.report }}
          include-hidden-files: false
`;
}

export function initCommand(io: Io, folder = process.cwd()): number {
  const path = join(folder, FILE);
  if (existsSync(path)) {
    io.out(`${FILE} is already there. I left it alone.\n`);
    return 0;
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, workflow());
  io.out(
    `${green(io, io.unicode ? '✓' : '+')} Wrote ${FILE}\n\nIt visits your site on every pull request and puts the guest book in the job summary.\nOpen it and check how your site is built and started.\n`,
  );
  return 0;
}
