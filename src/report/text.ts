/**
 * Cleaning and escaping for every output format.
 *
 * Titles, button names, error messages and even headlines can contain text from the visited
 * page. That text is untrusted: it may hold terminal escapes, direction overrides that make
 * text read differently than it is, invisible letters meant for language models, markup, or
 * commands for the build server that prints our output. It has to come out as plain text.
 */

/** ANSI escape sequences: CSI, OSC and other strings, and the short two-byte ones. */
const ANSI =
  // biome-ignore lint/suspicious/noControlCharactersInRegex: finding control characters is the job
  /(?:\u001b\[|\u009b)[0-?]*[ -/]*[@-~]|(?:\u001b[\]PX^_]|[\u009d\u0090\u0098\u009e\u009f])[^\u0007\u001b\u009c]*(?:\u0007|\u001b\\|\u009c)?|\u001b[ -/]*[0-~]?/g;

// biome-ignore lint/suspicious/noControlCharactersInRegex: finding control characters is the job
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/g;

/**
 * Characters nobody can see but that change or hide text: direction marks and overrides,
 * zero-width spaces, tag characters, the extra variation selectors and code points that are not
 * characters at all. The joiners U+200C and U+200D stay, because Persian, Hindi and emoji need
 * them.
 */
const HIDDEN =
  /\u034f|\u17b4|\u17b5|[\u180b-\u180d]|[\u00ad\u061c\u115f\u1160\u180e\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\u3164\ufdd0-\ufdef\ufeff\uffa0\ufff0-\ufffb\ufffe\uffff]|[\u{1bca0}-\u{1bca3}\u{1d173}-\u{1d17a}\u{e0000}-\u{e0fff}]/gu;

/** Removes everything that is not honest, visible text. Line breaks and tabs stay. */
export function cleanText(text: string): string {
  return text
    .toWellFormed()
    .replace(/\r\n?|[\u2028\u2029\u0085]/g, '\n')
    .replace(ANSI, '')
    .replace(CONTROL, '')
    .replace(HIDDEN, '');
}

/** Clean text on a single line. */
export function oneLine(text: string): string {
  return cleanText(text).replace(/\s+/g, ' ').trim();
}

/** Clean text that keeps its lines, without trailing spaces and without piles of empty lines. */
export function manyLines(text: string): string {
  return cleanText(text)
    .replaceAll('\t', '  ')
    .split('\n')
    .map((line) => line.trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/^\n+|\n+$/g, '');
}

const graphemes = new Intl.Segmenter('en', { granularity: 'grapheme' });

/** Shortens text to at most `max` letters as people count them, never through the middle of one. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text;
  let out = '';
  let last = '';
  let count = 0;
  for (const { segment } of graphemes.segment(text)) {
    count++;
    if (count > max) return `${(out.length > last.length ? out.slice(0, -last.length) : out).trimEnd()}…`;
    out += segment;
    last = segment;
  }
  return text;
}

/** The apostrophe in "didn't" and "visitor's", but not the one in "O'Brien". */
const CONTRACTION = /(?<=\p{L})'(?=(?:t|s|re|ll|ve|d|m)(?![\p{L}\p{N}]))/gu;

/**
 * Straight quotes and apostrophes as the curly ones a book would have. For sentences only: code
 * has to stay as it is, and so do names, because a form may refuse one kind and not the other.
 */
export function curly(sentence: string): string {
  return sentence.replace(CONTRACTION, '’').replace(/"/g, (_, at: number) => {
    const opens = /^$|[\s([{“‘–-]/.test(sentence.charAt(at - 1)) && /\S/.test(sentence.charAt(at + 1));
    return opens ? '“' : '”';
  });
}

// ---------------------------------------------------------------------------
// Terminal
// ---------------------------------------------------------------------------

/** Letters that take two columns: East Asian wide characters and emoji. */
const WIDE =
  /^(?:[\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\ua960-\ua97f\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1b000}-\u{1b2ff}\u{20000}-\u{3fffd}]|\p{Emoji_Presentation}|\p{Emoji}\ufe0f)/u;

const ZERO = /^[\p{Mn}\p{Me}\p{Cf}]+$/u;

/** How many terminal columns the text takes. */
export function columns(text: string): number {
  let width = 0;
  for (const { segment } of graphemes.segment(text)) {
    if (ZERO.test(segment)) continue;
    width += WIDE.test(segment) ? 2 : 1;
  }
  return width;
}

/** Shortens one line of text to at most `width` columns. `more` shows that something is missing. */
export function fit(text: string, width: number, more = '…'): string {
  if (columns(text) <= width) return text;
  const room = Math.max(0, width - columns(more));
  let line = '';
  let used = 0;
  for (const { segment } of graphemes.segment(text)) {
    used += columns(segment);
    if (used > room) break;
    line += segment;
  }
  return `${line.trimEnd()}${more}`;
}

export function padEnd(text: string, width: number): string {
  return text + ' '.repeat(Math.max(0, width - columns(text)));
}

/** Breaks one line of text into lines of at most `width` columns, at spaces where possible. */
export function wrap(text: string, width: number): string[] {
  const room = Math.max(8, width);
  const lines: string[] = [];
  let line = '';
  const push = (): void => {
    if (line !== '') lines.push(line);
    line = '';
  };
  for (const word of text.split(' ')) {
    if (word === '') continue;
    const joined = line === '' ? word : `${line} ${word}`;
    if (columns(joined) <= room) {
      line = joined;
      continue;
    }
    push();
    if (columns(word) <= room) {
      line = word;
      continue;
    }
    for (const { segment } of graphemes.segment(word)) {
      if (columns(line + segment) > room) push();
      line += segment;
    }
  }
  push();
  return lines.length > 0 ? lines : [''];
}

/**
 * Build servers read commands from what a program prints. GitHub Actions takes `::error::` at
 * the start of a line, even after spaces, and `##[error]` anywhere; Azure takes `##vso[`,
 * TeamCity `##teamcity[`. A visited page must not be able to give commands, so a space goes in
 * between.
 */
export function disarm(output: string): string {
  return output.replace(/^([^\S\n]*):(?=:)/gm, '$1: ').replace(/#(?=#(?:\[|vso\[|teamcity\[))/gi, '# ');
}

// ---------------------------------------------------------------------------
// HTML and XML
// ---------------------------------------------------------------------------

const ENTITY: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Page text as HTML, for content and for quoted attributes alike. */
export function escapeHtml(text: string): string {
  return cleanText(text).replace(/[&<>"']/g, (char) => ENTITY[char] ?? char);
}

/** Text inside a quoted HTML attribute: on one line, because no attribute of ours needs more. */
export function escapeAttribute(text: string): string {
  return escapeHtml(oneLine(text));
}

/** The address when it is safe to link to, otherwise undefined. */
export function safeUrl(address: string): string | undefined {
  try {
    const url = new URL(address);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    url.username = '';
    url.password = '';
    return url.href;
  } catch {
    return undefined;
  }
}

/** Page text as XML 1.0, which cannot hold every character even when it is escaped. */
export function escapeXml(text: string): string {
  return cleanText(text)
    .replace(/[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '')
    .replace(/[&<>"']/g, (char) => ENTITY[char] ?? char);
}

/** Text inside an XML attribute. Line breaks are kept as references, or parsers drop them. */
export function escapeXmlAttribute(text: string): string {
  return escapeXml(text).replaceAll('\n', '&#10;').replaceAll('\t', '&#9;');
}

// ---------------------------------------------------------------------------
// Markdown
// ---------------------------------------------------------------------------

/** Keeps a character as text where Git hosts would look for a mention, an issue or a formula. */
const loose = (char: string): string => `<span>${char}</span>`;

/**
 * Page text inside Markdown prose or a table cell. No links, pictures, HTML, mentions, issue
 * references, formulas or broken tables can come out of it.
 *
 * Mentions and issue numbers are found in the finished page, after escapes are gone. So the
 * character that starts them gets an element of its own.
 */
export function escapeMarkdown(text: string): string {
  return oneLine(text)
    .replace(/[&<>]/g, (char) => ENTITY[char] ?? char)
    .replace(/[\\`*_~[\]|]/g, '\\$&')
    .replace(/^(\d{1,9})([.)])(?=\s|$)/, '$1\\$2')
    .replace(/^[-+=]/, '\\$&')
    .replace(/[@#$]/g, loose)
    .replace(/\b(GH)-(?=\d)/gi, `$1${loose('-')}`)
    .replace(/\b(www)\./gi, `$1${loose('.')}`)
    .replace(/:(?=\/\/)|:(?=[\w+-]+:)/g, loose(':'));
}

/**
 * Page text inside HTML that stands in Markdown, such as a summary. Backslashes mean nothing
 * there, but mentions and issue numbers are still looked for.
 */
export function markdownHtml(text: string): string {
  return escapeHtml(oneLine(text))
    .replace(/&#39;/g, "'")
    .replace(/[@#$]/g, loose)
    .replace(/\b(GH)-(?=\d)/gi, `$1${loose('-')}`)
    .replace(/\b(www)\./gi, `$1${loose('.')}`)
    .replace(/:(?=\/\/)/g, loose(':'));
}

/** Page text as inline code. Inside a table the pipe needs an escape, elsewhere it must not have one. */
export function markdownCode(text: string, place: 'prose' | 'table' = 'prose'): string {
  const line = oneLine(text);
  if (line === '') return '';
  const fence = '`'.repeat(longestRun(line, '`') + 1);
  const pad = /^[` ]|[` ]$/.test(line) ? ' ' : '';
  const body = place === 'table' ? line.replaceAll('|', '\\|') : line;
  return `${fence}${pad}${body}${pad}${fence}`;
}

/** Page text as a code block that the text cannot close. */
export function markdownBlock(text: string, language = 'text'): string {
  const body = manyLines(text);
  const fence = '`'.repeat(Math.max(3, longestRun(body, '`') + 1));
  return `${fence}${language}\n${body}\n${fence}`;
}

function longestRun(text: string, char: string): number {
  let longest = 0;
  let run = 0;
  for (const one of text) {
    run = one === char ? run + 1 : 0;
    if (run > longest) longest = run;
  }
  return longest;
}

// ---------------------------------------------------------------------------
// Words
// ---------------------------------------------------------------------------

/** "The Blocker, The Tabber and The Listener" */
export function listOf(items: readonly string[]): string {
  if (items.length < 2) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')} and ${items.at(-1)}`;
}

/** The address the way people say it: without the protocol, and with letters instead of codes. */
export function shortAddress(address: string): string {
  try {
    const { host, pathname, search, hash } = new URL(address);
    const rest = `${pathname}${search}${hash}`;
    return oneLine(`${host}${rest === '/' ? '' : readable(rest)}`);
  } catch {
    return oneLine(address);
  }
}

function readable(path: string): string {
  try {
    // A path with spaces in it reads like a sentence of ours.
    return decodeURI(path).replace(/[\p{Z}\p{C}\u115f\u1160\u2800\u3164\uffa0]/gu, encodeURIComponent);
  } catch {
    return path;
  }
}

/** "4.2 seconds", "2 minutes" */
export function duration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return 'no time';
  const seconds = ms / 1000;
  if (seconds < 1) return 'less than a second';
  if (seconds < 90) {
    const value = seconds < 10 ? Math.round(seconds * 10) / 10 : Math.round(seconds);
    return `${value} ${value === 1 ? 'second' : 'seconds'}`;
  }
  const minutes = Math.round(seconds / 60);
  return `${minutes} minutes`;
}

/** "December 28, 2026". In UTC, so the same report always reads the same. */
export function day(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' }).format(date);
}
