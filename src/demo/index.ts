/** The bundled bakery: one version that turns people away, and the same shop repaired. */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { type StaticServer, serveFolder, type VirtualFile } from '../core/serve.ts';

export { demoInternet } from './internet.ts';

/** Two levels up, both from `src/demo` and from `dist/demo`. */
const DEMO = fileURLToPath(new URL('../../demo/', import.meta.url));

const SCRIPT_SIZE = 1_600_000;
const PICTURE_SIZE = 6_000_000;

/** Starts the bakery on a free port of this machine. */
export function startDemo(version: 'broken' | 'fixed'): Promise<StaticServer> {
  const folder = join(DEMO, version);
  return version === 'broken' ? serveFolder(folder, { virtual: HEAVY }) : serveFolder(folder);
}

/**
 * The two files that make the broken bakery slow. They would be most of the
 * package, so they are made here, and they come from this server because only
 * a real download can be slowed down by the browser.
 */
const HEAVY: Record<string, VirtualFile> = {
  // The small script from the folder, followed by a very long comment.
  '/polyfills.js': {
    contentType: 'text/javascript; charset=utf-8',
    body: once(() => {
      const code = readFileSync(join(DEMO, 'broken', 'polyfills.js'));
      const start = Buffer.from('\n/*\n');
      const end = Buffer.from('\n*/\n');
      const rest = SCRIPT_SIZE - code.length - start.length - end.length;
      return Buffer.concat([code, start, filler(rest), end]);
    }),
  },
  // The picture of the repaired version. Browsers ignore what follows its last byte.
  '/pictures/hero.jpg': {
    contentType: 'image/jpeg',
    body: once(() => {
      const picture = readFileSync(join(DEMO, 'fixed', 'pictures', 'hero.jpg'));
      return Buffer.concat([picture, filler(PICTURE_SIZE - picture.length)]);
    }),
  },
};

/** Letters and digits that look random, so they cannot be packed, and are the same every time. */
function filler(size: number): Buffer {
  const text = createHash('shake256', { outputLength: 96_000 }).update('crumb').digest('base64');
  return Buffer.alloc(size, text.replace(/.{100}/g, '$&\n'));
}

/** Nobody needs these files before the first visitor asks, and nobody needs them twice. */
function once(make: () => Buffer): () => Buffer {
  let made: Buffer | undefined;
  return () => {
    made ??= make();
    return made;
  };
}
