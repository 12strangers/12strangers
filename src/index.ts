/**
 * The public API.
 *
 * ```js
 * import { run } from '12strangers';
 *
 * const report = await run({ urls: ['http://localhost:3000'] });
 * console.log(report.totals);
 * ```
 */

import type { Config } from './cli/config.ts';
import { problemWithId } from './core/options.ts';
import type { StrangerDefinition } from './core/types.ts';

export type { Config } from './cli/config.ts';
export { BrowserError } from './core/browser.ts';
export { CannotTell } from './core/judge.ts';
export { UsageError } from './core/options.ts';
export { run } from './core/run.ts';
export type * from './core/types.ts';
export { STRANGERS } from './strangers/index.ts';
export { VERSION } from './version.ts';

/** Checks the shape of your own stranger and gives you completion in the editor. */
export function defineStranger(definition: StrangerDefinition): StrangerDefinition {
  const problem = problemWithId(definition.id);
  if (problem) throw new TypeError(problem);
  return definition;
}

/** Gives you completion in `12strangers.config.js`. */
export function defineConfig(config: Config): Config {
  return config;
}
