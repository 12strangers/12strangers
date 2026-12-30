import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { describe, it } from 'node:test';
import type { Page } from 'playwright-core';
import { addressOf, createLock, writeTo } from '../../src/core/lock.ts';

const SAVE = 'POST http://shop.test/save 0123';
const COUNT = 'POST http://shop.test/count 4567';

/** A page that only remembers what it was told. */
function pretendPage() {
  const told: unknown[] = [];
  const hushed: string[] = [];
  const listen = (name: string) => ({
    evaluate: async (_: unknown, value?: unknown) => {
      if (value === undefined) hushed.push(name);
      else told.push(name, value);
    },
  });
  const frame = listen('frame');
  const workers = [listen('worker')];
  const page = Object.assign(new EventEmitter(), listen('page'), {
    mainFrame: () => page,
    frames: () => [page, frame],
    workers: () => workers,
  });
  return { page: page as unknown as Page, told, hushed, frame, newWorker: listen('new worker') };
}

describe('the lock', () => {
  it('lets everything through until it is closed, and remembers both', async () => {
    const { page, told, hushed } = pretendPage();
    const lock = createLock({ page, allowWrites: false, scripted: true });
    assert.equal(lock.mayWrite(COUNT), true);
    assert.equal(lock.mayLeave(), true);
    await lock.turn(true);
    assert.equal(lock.mayWrite(SAVE), false);
    assert.equal(lock.mayWrite(COUNT), false);
    assert.equal(lock.mayLeave(), false);
    assert.deepEqual([...lock.writes.sent], [COUNT]);
    assert.deepEqual([...lock.writes.held], [SAVE, COUNT]);
    assert.deepEqual(told, ['frame', [true, false], 'page', [true, false]]);
    assert.deepEqual(hushed, ['worker']);
    await lock.turn(false);
    assert.equal(lock.mayWrite(SAVE), true);
    assert.equal(lock.mayLeave(), true);
  });

  it('makes an exception for what the page always sends by itself', async () => {
    const lock = createLock({ page: pretendPage().page, allowWrites: false, scripted: true });
    await lock.turn(true, new Set([COUNT]));
    assert.equal(lock.mayWrite(COUNT), true);
    assert.equal(lock.mayWrite(SAVE), false);
  });

  it('looks at what is said, because many apps send everything to one address', async () => {
    const [menu, order] = ['query menu', 'mutation order'].map((said) =>
      writeTo('POST http://shop.test/graphql', said),
    );
    assert.ok(menu && order && menu !== order);
    assert.equal(addressOf(menu), 'POST http://shop.test/graphql');
    const lock = createLock({ page: pretendPage().page, allowWrites: false, scripted: true });
    lock.mayWrite(menu);
    await lock.turn(true);
    await lock.comeBack(async () => {
      assert.equal(lock.mayWrite(menu), true);
      assert.equal(lock.mayWrite(order), false);
    });
    assert.equal(lock.isMixedUp, false);
    await lock.turn(true, new Set([menu]));
    assert.equal(lock.mayWrite(order), false);
    assert.equal(lock.isMixedUp, true, 'the page may have needed this one to finish loading');
  });

  it('stays closed while the page comes back, except for what it sent before anybody touched it', async () => {
    const { page, told } = pretendPage();
    const lock = createLock({ page, allowWrites: false, scripted: true });
    lock.mayWrite(COUNT);
    await lock.turn(true);
    lock.mayWrite(SAVE);
    told.length = 0;
    await lock.comeBack(async () => {
      assert.equal(lock.mayLeave(), true);
      assert.equal(lock.mayWrite(COUNT), true);
      assert.equal(lock.mayWrite(SAVE), false, 'a page that tries again what could not be sent');
    });
    assert.equal(lock.mayLeave(), false);
    assert.equal(lock.mayWrite(COUNT), false);
    assert.deepEqual(told, ['frame', [true, false], 'page', [true, false]], 'the new document hears about the lock');
  });

  it('is closed again when the page does not come back', async () => {
    const lock = createLock({ page: pretendPage().page, allowWrites: false, scripted: true });
    await lock.turn(true);
    await assert.rejects(
      lock.comeBack(() => Promise.reject(new Error('gone'))),
      /gone/,
    );
    assert.equal(lock.mayLeave(), false);
  });

  it('lets the page write with allowWrites, but not leave', async () => {
    const { page, hushed } = pretendPage();
    const lock = createLock({ page, allowWrites: true, scripted: true });
    await lock.turn(true);
    assert.equal(lock.mayWrite(SAVE), true);
    assert.equal(lock.mayLeave(), false);
    assert.deepEqual(hushed, []);
  });

  it('reaches frames and workers that arrive later', async () => {
    const { page, told, hushed, frame, newWorker } = pretendPage();
    const lock = createLock({ page, allowWrites: false, scripted: true });
    const arrive = (): void => {
      (page as unknown as EventEmitter).emit('worker', newWorker);
      (page as unknown as EventEmitter).emit('framenavigated', frame);
    };
    arrive();
    assert.deepEqual([told, hushed], [[], []]);
    await lock.turn(true);
    told.length = 0;
    hushed.length = 0;
    arrive();
    assert.deepEqual(told, ['frame', [true, false]]);
    assert.deepEqual(hushed, ['new worker']);
  });

  it('has nobody to tell when the visitor has no JavaScript', async () => {
    const { page, told } = pretendPage();
    const lock = createLock({ page, allowWrites: false, scripted: false });
    await lock.turn(true);
    assert.deepEqual(told, []);
    assert.equal(lock.mayWrite(SAVE), false);
  });
});
