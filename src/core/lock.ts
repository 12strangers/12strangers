/**
 * While controls are being pressed, nothing may reach a server that could change
 * something there, and the page stays where it is. The kit stops what it can see
 * from inside the page. `guards.ts` asks here about everything that got past it.
 */

import { createHash } from 'node:crypto';
import type { Frame, Page, Worker } from 'playwright-core';

export interface Lock {
  /** Everything the page sent that can change something, and everything that was held back. */
  readonly writes: { sent: Set<string>; held: Set<string> };
  /** May this leave the computer now? The answer is kept in `writes`. */
  mayWrite(what: string): boolean;
  /** May the page go to another address now? */
  mayLeave(): boolean;
  /**
   * True when something was held back at an address that is `except`, because it said something else there.
   * It may come from a press, but maybe the page needs it to finish loading.
   */
  readonly isMixedUp: boolean;
  /** Locks or unlocks. `except` names what the page always sends by itself. */
  turn(on: boolean, except?: ReadonlySet<string>): Promise<void>;
  /** Opens the page again, and then tells the new document what the old one knew. */
  comeBack(open: () => Promise<void>): Promise<void>;
}

export interface LockSetup {
  page: Page;
  /** With `--allow-writes` the page may send what it wants, but it still stays where it is. */
  allowWrites: boolean;
  /** Without JavaScript there is no kit to tell, and nothing that could send. */
  scripted: boolean;
}

/**
 * The name of a write: where it goes and a short code for what it says. Many apps send everything to
 * one address, so the address alone does not tell a page that loads from a button that was pressed.
 */
export function writeTo(address: string, ...said: (string | Buffer | null | undefined)[]): string {
  const hash = createHash('sha256');
  for (const part of said) hash.update(part ?? '').update('\0');
  return `${address} ${hash.digest('hex').slice(0, 16)}`;
}

/** The same without what it said. */
export const addressOf = (what: string): string => what.slice(0, what.lastIndexOf(' '));

export function createLock({ page, allowWrites, scripted }: LockSetup): Lock {
  const writes: Lock['writes'] = { sent: new Set(), held: new Set() };
  let locked = false;
  let exempt: ReadonlySet<string> | undefined;
  /** What the page had sent on its own before the first lock. */
  let untouched: ReadonlySet<string> | undefined;
  /** We are opening the page again, and hands stay off meanwhile. */
  let isComingBack = false;
  let isMixedUp = false;

  const tell = (where: Page | Frame): Promise<void> =>
    where.evaluate(
      ([on, may]) => {
        window.__12strangers.handsOff = on;
        window.__12strangers.allowWrites = may;
      },
      [locked, allowWrites] as const,
    );
  /** Requests of a worker are guarded like all others. Its sockets are not, and a new one can be quicker than we are. */
  const hush = (worker: Worker): void => {
    if (allowWrites) return;
    worker
      .evaluate(() => {
        WebSocket.prototype.send = () => undefined;
        Reflect.deleteProperty(globalThis, 'WebSocketStream');
      })
      .catch(() => undefined);
  };
  page.on('worker', (worker) => {
    if (locked) hush(worker);
  });
  page.on('framenavigated', (frame) => {
    if (locked && scripted && frame !== page.mainFrame()) tell(frame).catch(() => undefined);
  });

  const lock: Lock = {
    writes,

    mayWrite(what) {
      const isUsual = isComingBack && untouched?.has(what) === true && !writes.held.has(what);
      const may = !locked || allowWrites || isUsual || exempt?.has(what) === true;
      writes[may ? 'sent' : 'held'].add(what);
      if (!may && exempt && [...exempt].some((usual) => addressOf(usual) === addressOf(what))) isMixedUp = true;
      return may;
    },

    get isMixedUp() {
      return isMixedUp;
    },

    mayLeave: () => !locked || isComingBack,

    async turn(on, except) {
      if (on && !locked) untouched ??= new Set(writes.sent);
      locked = on;
      exempt = except;
      if (!scripted) return;
      // Frames and workers may be busy or gone, and nobody waits for them.
      for (const frame of page.frames()) if (frame !== page.mainFrame()) tell(frame).catch(() => undefined);
      if (on) for (const worker of page.workers()) hush(worker);
      await tell(page);
    },

    async comeBack(open) {
      // Many pages keep what could not be sent and try again on their next start. So the lock stays on,
      // and only what the page sends without being touched gets through.
      isComingBack = true;
      try {
        await open();
      } finally {
        isComingBack = false;
      }
      if (locked) await lock.turn(true, exempt);
    },
  };
  return lock;
}
