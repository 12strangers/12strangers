import assert from 'node:assert/strict';
import { it } from 'node:test';
import type { OpenVisit } from '../../src/core/visit.ts';
import { walk } from '../../src/core/walk.ts';
import { stepOf, visitOf } from '../helpers/fakes.ts';

const OPTIONS = { expected: new Map(), photographAll: false };

it('a walk says so when there was no time left for a control', async () => {
  const visit = { ...visitOf(), timeLeft: () => 100 } as unknown as OpenVisit;
  assert.equal(await walk(visit, [stepOf(0, 'Menu').step], OPTIONS), false);
  assert.deepEqual(visit.steps, []);
  assert.equal(await walk(visit, [], OPTIONS), true);
});
