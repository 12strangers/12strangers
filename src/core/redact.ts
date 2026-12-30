/** Keeps secrets and personal data out of reports, logs and terminals. */

const HIDDEN = '[hidden]';

const SECRET_PATTERNS: RegExp[] = [
  /\beyJ[\w-]{8,}(?:\.[\w-]*)*/g, // JSON web tokens, signed or encrypted
  // Keys have a number in them. Class names such as `skip-to-main-content` do not.
  /\b(?:(?:sk|pk|rk|npm|gh[opsur]|github_pat|glpat|xox[a-z])[-_](?=[\w-]{0,60}\d)|AKIA|ASIA|AIza)[\w-]{16,}/g,
  // "Basic membership" is no secret: there has to be a number, an equals sign or a wild mix of capitals.
  /\b(?:[Bb]earer|BEARER|[Bb]asic|BASIC)\s+(?=[\w.~+/-]{0,200}(?:[\d=]|[a-z][A-Z][\w.~+/-]{0,60}[a-z][A-Z]))[\w.~+/=-]{8,}/g,
  // Email addresses, except made-up ones. `react@18.2.0` and `logo@2x.png` are something else.
  /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+(?:@|%40)(?!example\.|\d+\.\d|\dx\.)(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}/gu,
];

/** Hides a part of an address when it looks like a token rather than like words. */
function hide(part: string): string {
  const isLong = /^(?=.*\d)(?=.*[a-z])[\w~-]{28,}$/i.test(part);
  // The title of an article may be as long and have a number in it: "10-tips-for-a-faster-website".
  if (isLong && !part.split(/[-_]/).every((word) => /^(?:[a-z]{0,24}|\d{1,8}|[a-z\d]{1,5})$/i.test(word))) return '…';
  return SECRET_PATTERNS.reduce((text, pattern) => text.replace(pattern, '…'), part);
}

/** The same for a whole path. Servers also put tokens behind a semicolon or a colon: `/cart;jsessionid=...`. */
const hideInPath = (path: string): string =>
  path
    .split(/([/;=:])/)
    .map(hide)
    .join('');

/** Hides what looks like a key and changes nothing else, for texts that have to stay exact. */
export const hideKeys = (text: string): string =>
  SECRET_PATTERNS.reduce((left, pattern) => left.replace(pattern, HIDDEN), text);

/** The address without credentials, query values, fragments that carry data, or token-like segments. */
export function cleanUrl(input: string | URL): string {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    return HIDDEN;
  }
  if (url.protocol === 'data:' || url.protocol === 'blob:' || url.protocol === 'javascript:') return `${url.protocol}…`;
  const path = hideInPath(url.pathname);
  const keys = [...new Set(url.searchParams.keys())].slice(0, 6);
  // Cutting a name can leave half an emoji, which cannot be encoded.
  const names = keys.map((key) =>
    hide(key) === key ? `${encodeURIComponent(key.slice(0, 40).toWellFormed())}=…` : '…',
  );
  const query = names.length > 0 ? `?${names.join('&')}` : '';
  const hash = /^#[\w/!.-]{1,80}$/.test(url.hash) ? `#${url.hash.slice(1).split('/').map(hide).join('/')}` : '';
  return `${url.protocol}//${url.host}${path}${query}${hash}`;
}

/** What was typed instead of an address. There can still be a password or a token in it. */
export function cleanTyped(typed: string): string {
  const [, address = '', mark] = /^([^?#]*)([?#])?/.exec(typed.replace(/^([a-z][a-z\d+.-]*:\/\/)?.*@/is, '$1…@')) ?? [];
  const safe = hideInPath(address).slice(0, 200).toWellFormed();
  return mark ? `${safe}${mark}…` : safe;
}

/** Removes secrets from free text such as an error message and shortens it. */
export function cleanText(input: string, max = 300): string {
  // A page can put megabytes into a title or an error. The beginning is enough, and searching it stays quick.
  let text = input.slice(0, 20_000).replace(/\b(?:https?|wss?):\/\/[^\s'"<>)]+/g, (match) => cleanUrl(match));
  // An error page can show how the server reaches its database: `postgres://app:password@db/shop`.
  text = text.replace(/\b([a-z][a-z\d+.-]{0,20}:\/\/)[^\s/@]{0,200}@/gi, '$1…@');
  text = hideKeys(text);
  // Values in an address without a host, such as `/api/me?token=...`.
  text = text.replace(/([?&#][\w.[\]%-]{1,60}=)[^\s&#"'<>)…]+/g, '$1…');
  text = text.replace(/\s+/g, ' ').trim();
  // Whoever cuts a text can cut an emoji in half, here and before it got here.
  return (text.length > max ? `${text.slice(0, max - 1)}…` : text).replace(/\p{Cs}/gu, '');
}

/** The parts of a saved login (Playwright calls it a storage state) that can be secret. */
export interface SavedLogin {
  cookies?: { value: string }[];
  origins?: { localStorage?: { value: string }[] }[];
}

/** Saved data also says "accepted" and "Switzerland". Only what looks like a key is worth hiding everywhere. */
const LIKE_A_KEY = /^(?=.*\d)\S{8,}$|^\S{20,}$/;

const ADDRESS = /^https?:\/\/[^\s@]*$/;

/** An address is no secret, and hiding it would make the report useless. A part behind the host can be one. */
const piecesOf = (value: string): string[] => (ADDRESS.test(value) ? value.split(/[/?#&=]+/).slice(2) : [value]);

/** "Basic" stands in front of a name and a password that everybody can decode. The name alone is no secret. */
function passwordsIn(header: string): string[] {
  const code = /^\s*basic\s+([\w+/=-]+)\s*$/i.exec(header)?.[1];
  if (code === undefined) return [];
  const pair = Buffer.from(code, 'base64').toString('utf8');
  return [pair, pair.slice(pair.indexOf(':') + 1)];
}

const IN_HTML: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** The same value the way it stands in an address, in a form that was sent, in HTML and in JSON. */
function spellingsOf(secret: string): string[] {
  const inAddress = encodeURIComponent(secret.toWellFormed());
  return [
    secret,
    inAddress,
    inAddress.replaceAll('%20', '+'),
    secret.replaceAll('&', '&amp;'),
    secret.replace(/[&<>"]/g, (char) => IN_HTML[char] ?? char),
    JSON.stringify(secret).slice(1, -1),
  ];
}

/** Everything a run was trusted with that a page could print. */
export function secretsIn(headers: Record<string, string>, login: SavedLogin, urls: URL[]): string[] {
  const values = [
    ...Object.values(headers).flatMap((value) => value.split(/[;,\s"']+|(?<=\w)=(?=[^=])/)),
    ...(login.cookies ?? []).map(({ value }) => value),
    ...(login.origins ?? [])
      .flatMap((o) => o.localStorage ?? [])
      .flatMap(({ value }) => value.split(/["{}[\],\s?&]+|(?<=\w)=(?=[^=])/)),
    ...urls.flatMap((url) => [...url.searchParams.values()]),
  ];
  const decoded = values.map((value) => new URLSearchParams(`v=${value.replaceAll('+', '%2B')}`).get('v') ?? '');
  const keys = [...values, ...decoded].flatMap(piecesOf).filter((value) => LIKE_A_KEY.test(value));
  // Headers hold passwords that people made up themselves. The first word is often just "Bearer".
  const typed = Object.values(headers)
    .flatMap((value) => [value, value.replace(/^\S+\s+/, ''), ...passwordsIn(value)])
    .filter((value) => value.length >= 6 && !ADDRESS.test(value));
  // Every report names the host of the page.
  const isHost = (value: string): boolean => urls.some((url) => url.origin.includes(value));
  const secrets = [...typed, ...keys].filter((value) => !isHost(value)).flatMap(spellingsOf);
  return [...new Set(secrets)].sort((a, b) => b.length - a.length);
}

/** Written by the tool and never by a page. Somebody may well send "X-Role: assistant". */
const OWN_WORDS = new Set(['id', 'rule', 'severity', 'verdict', 'kind', 'file']);

/**
 * Hides one value, also when a long text was cut in the middle of it. Servers like to print keys
 * in capitals. A password that is a word is only hidden the way it was typed.
 */
function hiderOf(secret: string): (text: string) => string {
  const isKey = /\d/.test(secret);
  const fold = (text: string): string => (isKey ? text.toLowerCase() : text);
  const pattern = new RegExp(secret.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&'), isKey ? 'giu' : 'gu');
  const hideStart = (text: string): string => {
    for (let length = Math.min(text.length, secret.length - 1); length >= 6; length--)
      if (fold(text.slice(-length)) === fold(secret.slice(0, length))) return text.slice(0, -length) + HIDDEN;
    return text;
  };
  return (text) => {
    const [end = '', ...cut] = text.replace(pattern, HIDDEN).split('…').reverse();
    return [...cut.reverse().map(hideStart), end].join('…');
  };
}

/** Hides these values in a part of the report. */
export function without<T>(secrets: readonly string[], part: T): T {
  const json = JSON.stringify(part);
  const folded = json.toLowerCase();
  // A saved login can hold thousands of values, and few of them are on the page.
  const startOf = (secret: string): string => secret.slice(0, 6).replace(/[\ud800-\udbff]$/, '');
  const present = secrets.filter((secret) =>
    folded.includes(JSON.stringify(startOf(secret)).slice(1, -1).toLowerCase()),
  );
  const hiders = present.map(hiderOf);
  return JSON.parse(json, (key, value) =>
    typeof value === 'string' && !OWN_WORDS.has(key) ? hiders.reduce((text, hide) => hide(text), value) : value,
  );
}

/** First line of an error, cleaned. */
export function cleanError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return cleanText(message.split('\n')[0] ?? '');
}
