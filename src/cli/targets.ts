/** Turns what people type into addresses a browser can open. */

import { existsSync, realpathSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, relative, resolve } from 'node:path';
import { closest } from '../core/closest.ts';
import { parseAddress, UsageError } from '../core/options.ts';
import { cleanUrl } from '../core/redact.ts';
import { listOf } from '../core/sentences.ts';
import { type StaticServer, serveFolder } from '../core/serve.ts';
import { sleep } from '../core/visit.ts';
import { FORMATS } from '../report/formats.ts';
import { STRANGERS } from '../strangers/index.ts';
import { allRules } from './guide.ts';
import { VERBS } from './options.ts';

/** The server that somebody wanted to wait for never came up. */
export class NobodyThere extends Error {
  override name = 'NobodyThere';
}

export interface Targets {
  urls: string[];
  /** For folders and files: how to call them on the command line. */
  names: (string | undefined)[];
  /** What single pages asked for and did not get, because it is none of their business. */
  kept(): string[];
  close(): Promise<void>;
}

/** Folders and HTML files are served on 127.0.0.1 for as long as the visit takes. */
export async function openTargets(inputs: string[], folder: string): Promise<Targets> {
  const servers: StaticServer[] = [];
  const close = async (): Promise<void> => {
    await Promise.all(servers.map((server) => server.close()));
  };
  const urls: string[] = [];
  const names: (string | undefined)[] = [];
  try {
    for (const input of inputs) {
      const path = resolve(folder, input);
      if (/^https?:/i.test(input) || !existsSync(path)) {
        if (/^\.{0,2}[\\/]/.test(input) || isAbsolute(input)) throw new UsageError(`There is nothing at ${path}.`);
        // Without the host, "3000/shop" would be a very strange address.
        const port = /^:?(\d{2,5}(\/.*)?)$/.exec(input)?.[1];
        if (port) throw new UsageError(`"${input}" is not a web address. Did you mean localhost:${port}?`);
        // "12strangers dist" before the site is built should not open https://dist/.
        if (!/[.:/]|^localhost$/i.test(input)) throw new UsageError(`${aboutWord(input)}`);
        urls.push(parseAddress(input).href);
        names.push(undefined);
        continue;
      }
      const isFolder = statSync(path).isDirectory();
      if (!isFolder && !/\.html?$/i.test(path))
        throw new UsageError(`${input} is not a folder, an HTML file or an address.`);
      if (isFolder && !existsSync(resolve(path, 'index.html')))
        throw new UsageError(`There is no index.html in ${path}. Build the site first, or give me its address.`);
      // A link to a page lies next to other things than the page itself.
      const real = realpathSync.native(path);
      const page = isFolder ? '' : basename(real);
      const server = await (isFolder ? serveFolder(real) : serveFolder(dirname(real), { page }));
      servers.push(server);
      urls.push(new URL(encodeURIComponent(page), server.url).href);
      names.push(shortPath(folder, input));
    }
  } catch (error) {
    await close();
    throw error;
  }
  return { urls, names, kept: () => servers.flatMap((server) => [...server.kept]), close };
}

/** Words that belong to a list. After a space, they look like one more page to visit. */
const LISTS: [words: string[], example: string][] = [
  [STRANGERS.map((who) => who.id), '--only blocker,tabber'],
  [allRules().map(({ rule }) => rule.id), '--ignore low-contrast,tiny-text'],
  [Object.keys(FORMATS), '--format markdown,junit'],
];

/** What a single word that is no folder was probably meant to be. */
function aboutWord(word: string): string {
  const example = LISTS.find(([words]) => words.includes(word))?.[1];
  if (example) return `"${word}" is not a page. A list needs commas and no spaces, like ${example}.`;
  // The most common name for a folder with a finished site is one letter away from "list".
  const command = word === 'dist' || VERBS.includes(word) ? undefined : closest(word, VERBS);
  if (command) return `There is no command and no folder called "${word}". Did you mean ${command}?`;
  return `There is no folder called "${word}" here. If it is an address, put http:// in front.`;
}

/** Seen from the current folder. A home folder has somebody's name, so of a path through it only the end is kept. */
export function shortPath(folder: string, typed: string): string {
  const short = relative(folder, resolve(folder, typed)).replaceAll('\\', '/');
  if (short === '') return '.';
  if (isAbsolute(short) || short.split('/').includes(basename(homedir()))) return basename(typed);
  return short.startsWith('.') ? short : `./${short}`;
}

/**
 * Asks again and again until something answers, so `npm start & 12strangers ...` works. When only some of the
 * addresses answer, those are worth a visit, and the report says that nobody could open the others.
 */
export async function waitForServer(urls: string[], seconds: number): Promise<void> {
  const until = Date.now() + seconds * 1000;
  const wait = async (url: string): Promise<boolean> => {
    for (let left = seconds * 1000; left > 0; left = until - Date.now()) {
      if (await answers(url, Math.min(5000, left))) return true;
      await sleep(Math.min(500, Math.max(0, until - Date.now())));
    }
    return false;
  };
  const there = await Promise.all(urls.map(wait));
  if (there.includes(true)) return;
  throw new NobodyThere(
    `I waited ${seconds} ${seconds === 1 ? 'second' : 'seconds'}, and ${listOf(urls.map(cleanUrl))} did not answer.`,
  );
}

async function answers(url: string, patience: number): Promise<boolean> {
  try {
    const response = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(Math.ceil(patience)) });
    await response.body?.cancel();
    return true;
  } catch (error) {
    const code = (error as { cause?: { code?: string } }).cause?.code ?? '';
    // A certificate problem means that somebody is there.
    return /CERT|SSL|SELF_SIGNED|UNABLE_TO/.test(code);
  }
}
