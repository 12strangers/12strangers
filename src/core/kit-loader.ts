/** Puts the in-page kit where it is needed. */

import type { BrowserContext, Frame, Page } from 'playwright-core';
import { installKit } from '../page/kit.ts';

const SOURCE = `(${installKit.toString()})();`;

/** Installs the kit in every page of the context, before the page's own scripts. */
export async function preloadKit(context: BrowserContext): Promise<void> {
  await context.addInitScript({ content: SOURCE });
}

/** Installs the kit now if it is missing, for example because the page runs without JavaScript. */
export async function ensureKit(target: Page | Frame): Promise<void> {
  // Asking for "own" matters: an element with this id would show up in the window as well.
  const ready = await target.evaluate(() => Object.hasOwn(window, '__12strangers'));
  if (!ready) await target.evaluate(SOURCE);
}
