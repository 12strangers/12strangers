/**
 * The internet as the bundled bakery sees it.
 *
 * The bakery mentions Google, Facebook and Hotjar like many real sites do, but
 * the demo must work on a train, and nobody should be tracked by a demo. So
 * these answers stand in for the real services: tiny scripts of our own that
 * leave the same cookies and send the same kind of requests, and nothing else.
 */

import { isLocal } from '../core/local.ts';
import type { FakeInternet } from '../core/types.ts';

type Answer = NonNullable<ReturnType<FakeInternet>>;

const script = (body: string): Answer => ({ status: 200, contentType: 'text/javascript; charset=utf-8', body });

/** The smallest picture there is: one transparent pixel. */
const PIXEL: Answer = {
  status: 200,
  contentType: 'image/gif',
  body: Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64'),
};

const NOTHING_HERE: Answer = { status: 404, contentType: 'text/plain; charset=utf-8', body: 'Not found\n' };

const remember = (name: string, value: string): string =>
  `document.cookie = '${name}=${value}; path=/; max-age=31536000; SameSite=Lax';`;

/** Google Analytics counts the visit as soon as it is loaded. */
const GTAG = `${remember('_ga', 'GA1.1.1212121212.1212121212')}
new Image().src = 'https://www.google-analytics.com/g/collect?v=2&tid=G-CRUMB00000&en=page_view';
`;

/** The Facebook pixel does nothing before "init", like the real one. */
const FBEVENTS = `(() => {
  let id = '';
  window.fbq = (command, name) => {
    if (command === 'init') {
      id = name;
      ${remember('_fbp', 'fb.0.1212121212121.1212121212')}
    } else if (command === 'track' && id) {
      new Image().src = 'https://www.facebook.com/tr/?id=' + id + '&ev=' + encodeURIComponent(name);
    }
  };
})();
`;

const HOTJAR = `${remember('_hjSessionUser_1', 'crumb')}
`;

/**
 * The style sheet of a font without the font itself. The page then uses the
 * next font in its list, which is the one that the repaired version uses.
 */
const FONT_STYLES: Answer = {
  status: 200,
  contentType: 'text/css; charset=utf-8',
  body: '/* No font file comes with the demo. */\n',
};

const ANSWERS: Record<string, Answer> = {
  'fonts.googleapis.com': FONT_STYLES,
  'www.googletagmanager.com': script(GTAG),
  'www.google-analytics.com': PIXEL,
  'connect.facebook.net': script(FBEVENTS),
  'www.facebook.com': PIXEL,
  'static.hotjar.com': script(HOTJAR),
};

/**
 * Answers for every host outside this machine. A host that the bakery does not
 * mention gets a 404, so nothing real is ever contacted by accident.
 */
export const demoInternet: FakeInternet = (url) => {
  if (isLocal(url.hostname)) return undefined;
  return Object.hasOwn(ANSWERS, url.hostname) ? ANSWERS[url.hostname] : NOTHING_HERE;
};
