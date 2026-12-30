/**
 * A small static file server, for the demo and for `12strangers ./dist`.
 *
 * It hands a folder on your disk to a browser, so it trusts nobody: it listens on
 * 127.0.0.1 only, answers only to its own name and never leaves the folder.
 */

import { once } from 'node:events';
import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, isAbsolute, join, relative, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';

export interface StaticServer {
  /** Address of the folder. Ends with a slash. */
  url: string;
  /** Files that were there and that the page asked for in vain. See `page` below. */
  kept: ReadonlySet<string>;
  /** Stops listening and ends every open connection. Safe to call twice. */
  close(): Promise<void>;
}

export interface ServeOptions {
  port?: number;
  /** Maps a path such as `/big.js` to a file made in memory. */
  virtual?: Record<string, VirtualFile>;
  /**
   * Hands out only this file and what pages are made of, such as styles and pictures. The folder
   * around a single page is often "Downloads", and a page can pass on whatever it can read.
   */
  page?: string;
}

/** A file that exists only in memory. It wins over a file on disk with the same path. */
export interface VirtualFile {
  contentType: string;
  body(): Buffer;
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.vtt': 'text/vtt; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.pdf': 'application/pdf',
  '.wasm': 'application/wasm',
};

/** What a page may have from the folder around it when somebody only gave us the page. */
const PART_OF_A_PAGE = /^(text\/(css|javascript|vtt)|(image|font|audio|video)\/|application\/(wasm|manifest))/;

/** Nearly every host sends these smaller than they are, and the weight of a page should not depend on us. */
const SHRINKS = /^(text\/|image\/svg|application\/(json|xml|manifest\+json|wasm))/;

/** Serves `root` on 127.0.0.1, on a free port unless you ask for one. */
export async function serveFolder(root: string, options: ServeOptions = {}): Promise<StaticServer> {
  const base = await realpath(root).catch(() => undefined);
  if (base === undefined || !(await stat(base)).isDirectory()) {
    throw new Error(`There is no folder at ${root}`);
  }
  const virtual = new Map(Object.entries(options.virtual ?? {}));
  const page = options.page === undefined ? undefined : join(base, options.page);
  const ownNames = new Set<string>();
  const kept = new Set<string>();

  const server = createServer((request, response) => {
    answer(request, response, { base, virtual, page, ownNames, kept }).catch(() => response.destroy());
  });
  server.listen(options.port ?? 0, '127.0.0.1');
  await once(server, 'listening');

  const { port } = server.address() as AddressInfo;
  for (const name of ['127.0.0.1', 'localhost']) {
    ownNames.add(`${name}:${port}`);
    // Browsers leave the port out when it is the usual one.
    if (port === 80) ownNames.add(name);
  }

  let closing: Promise<void> | undefined;
  return {
    url: `http://127.0.0.1:${port}/`,
    kept,
    close() {
      closing ??= new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      });
      return closing;
    },
  };
}

interface Shop {
  base: string;
  virtual: Map<string, VirtualFile>;
  page: string | undefined;
  ownNames: Set<string>;
  kept: Set<string>;
}

async function answer(request: IncomingMessage, response: ServerResponse, shop: Shop): Promise<void> {
  const { base, virtual, page, ownNames, kept } = shop;
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Cache-Control', 'no-store');

  // A site elsewhere can point its own name at 127.0.0.1 to read local files through
  // your browser (DNS rebinding). The browser still sends that name along, so we look.
  if (!ownNames.has(request.headers.host?.toLowerCase() ?? '')) {
    return refuse(response, 403, 'This server only answers to its own address.');
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    response.setHeader('Allow', 'GET, HEAD');
    return refuse(response, 405, 'This server only hands out files.');
  }

  const [path = '', query] = splitOnce(request.url ?? '', '?');
  const names = readNames(path);
  if (!names) return refuse(response, 404, 'Not found.');

  const made = virtual.get(`/${names.join('/')}`);
  if (made) {
    const body = made.body();
    response.writeHead(200, { 'Content-Type': made.contentType, 'Content-Length': body.length });
    response.end(request.method === 'HEAD' ? undefined : body);
    return;
  }

  const place = join(base, ...names);
  const isFolderAddress = path.endsWith('/');
  const file = isFolderAddress
    ? await findFile(base, join(place, 'index.html'))
    : ((await findFile(base, place)) ?? (await findFile(base, `${place}.html`)));
  if (file && page !== undefined && file !== page && !PART_OF_A_PAGE.test(typeOf(file))) {
    if (kept.size < 100) kept.add(relative(base, file).replaceAll('\\', '/'));
    // The same words as for a file that is not there, so that nobody can find out what else is.
    return refuse(response, 404, 'Not found.');
  }
  if (file) return send(request, response, file);

  // Relative links inside a folder's page only work when its address ends with a slash.
  if (!isFolderAddress && page === undefined && (await findFile(base, join(place, 'index.html')))) {
    const address = `/${names.map(encodeURIComponent).join('/')}/`;
    response.setHeader('Location', query === undefined ? address : `${address}?${query}`);
    return refuse(response, 302, 'Moved to the folder.');
  }
  return refuse(response, 404, 'Not found.');
}

/**
 * Splits a path into names, or returns undefined when it asks for something it should not.
 * It decodes once and only once, so a double-encoded `..` stays an ordinary, missing name.
 */
function readNames(path: string): string[] | undefined {
  if (!path.startsWith('/')) return undefined;
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return undefined;
  }
  // Backslash and colon mean something in Windows paths: `..\`, `C:` and `file.txt::$DATA`.
  if (['\0', '\\', ':'].some((character) => decoded.includes(character))) return undefined;
  const names = decoded.split('/').filter((name) => name !== '');
  // One rule for `.`, `..`, `.env` and `.git`.
  return names.some((name) => name.startsWith('.')) ? undefined : names;
}

/** The real path of a file, or undefined when there is none or a link leads out of the folder. */
async function findFile(base: string, place: string): Promise<string | undefined> {
  try {
    const real = await realpath(place);
    const inside = relative(base, real);
    // Outside the folder this starts with `..`, or is absolute when it is on another drive.
    // Looking at the real path also catches links to dotfiles and short names like ENV~1.
    if (isAbsolute(inside) || inside.split(sep).some((name) => name.startsWith('.'))) {
      return undefined;
    }
    return (await stat(real)).isFile() ? real : undefined;
  } catch {
    return undefined;
  }
}

const typeOf = (file: string): string => TYPES[extname(file).toLowerCase()] ?? 'application/octet-stream';

async function send(request: IncomingMessage, response: ServerResponse, file: string): Promise<void> {
  const { size } = await stat(file);
  const type = typeOf(file);
  const shrink = size > 1000 && SHRINKS.test(type) && /\bgzip\b/.test(String(request.headers['accept-encoding']));
  response.writeHead(200, {
    'Content-Type': type,
    Vary: 'Accept-Encoding',
    ...(shrink ? { 'Content-Encoding': 'gzip' } : { 'Content-Length': size }),
  });
  if (request.method === 'HEAD') {
    response.end();
    return;
  }
  if (shrink) await pipeline(createReadStream(file), createGzip(), response);
  else await pipeline(createReadStream(file), response);
}

function refuse(response: ServerResponse, status: number, reason: string): void {
  const body = Buffer.from(`${reason}\n`);
  response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Length': body.length });
  response.end(body);
}

function splitOnce(text: string, separator: string): [string, string?] {
  const at = text.indexOf(separator);
  return at < 0 ? [text] : [text.slice(0, at), text.slice(at + separator.length)];
}
