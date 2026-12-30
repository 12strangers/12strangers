/** The README, the film and the pictures promise these numbers. They also show when a stranger goes blind. */

import assert from 'node:assert/strict';
import { it } from 'node:test';
import { run } from '../../src/core/run.ts';
import type { Report } from '../../src/core/types.ts';
import { demoInternet, startDemo } from '../../src/demo/index.ts';

async function visitBakery(version: 'broken' | 'fixed'): Promise<Report> {
  const demo = await startDemo(version);
  try {
    return await run({ urls: [demo.url], fakeInternet: demoInternet });
  } finally {
    await demo.close();
  }
}

const lines = ({ pages }: Report): string =>
  pages.flatMap(({ visits }) => visits.map((v) => `${v.id}: ${v.verdict}, ${v.headline}`)).join('\n');

it('nobody gets into the broken bakery', async () => {
  const report = await visitBakery('broken');
  const { turnedAway, struggled, gotIn } = report.totals;
  assert.deepEqual({ turnedAway, struggled, gotIn }, { turnedAway: 6, struggled: 6, gotIn: 0 }, lines(report));
});

it('everybody gets into the repaired bakery', async () => {
  const report = await visitBakery('fixed');
  assert.equal(report.totals.gotIn, 12, lines(report));
});
