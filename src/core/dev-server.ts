/**
 * Development servers send large, unpacked files in hundreds of small pieces.
 * How long that takes says nothing about the finished site.
 */

import { isLocal } from './local.ts';
import type { Visit } from './types.ts';

/** Addresses that only exist while somebody is working on the site. */
const SIGNS: [RegExp, string][] = [
  [/\/@vite\/client|\/@react-refresh|\/@id\/__x00__/, 'Vite'],
  // The brackets matter: finished sites have a file called `turbopack-2x196ipvdy2gb.js`.
  [
    /\/_next\/(static\/development\/|webpack-hmr|static\/chunks\/.*(\[turbopack\]|%5Bturbopack%5D|hmr-client))/i,
    'Next.js',
  ],
  [/\/__webpack_hmr|\/webpack-dev-server|\/sockjs-node\/|\.hot-update\.js/, 'webpack'],
];
/** What webpack calls its file until the site is built. Elsewhere this can be a finished file. */
const UNBUILT = /\/(static\/js\/)?bundle\.js$/;

/** The development server behind a page, if it is one. */
export function devServerOf(visit: Visit): string | undefined {
  for (const { url, host } of visit.log.requests) {
    const [, name] = SIGNS.find(([sign]) => sign.test(url)) ?? [];
    if (name) return name;
    if (isLocal(host) && UNBUILT.test(url)) return 'webpack';
  }
  return undefined;
}
