/** `DEBUG=12strangers` shows what every visitor is doing and how long it takes. */

import { without } from './redact.ts';

const ON = /(^|,)12strangers(,|$)/.test(process.env['DEBUG'] ?? '');

export type Trace = (step: string) => void;

/** Names of buttons come from the page. They stay on one line, and a build server finds no command in them. */
export const plain = (step: string): string => step.replace(/[\p{C}\p{Z}]+/gu, ' ').replace(/#(?=#)|:(?=:)/g, '$& ');

export function createTrace(who: string, secrets: readonly string[] = []): Trace {
  if (!ON) return () => undefined;
  const started = Date.now();
  let last = started;
  return (step) => {
    const now = Date.now();
    const text = plain(without(secrets, step));
    process.stderr.write(`[${who}] ${String(now - started).padStart(6)} ms (+${now - last}) ${text}\n`);
    last = now;
  };
}
