import { isLocal } from '../core/local.ts';
import { expectedLines } from '../core/normal.ts';
import { cleanText } from '../core/redact.ts';
import { percent } from '../core/sentences.ts';
import { list, text as textOf } from '../core/shape.ts';
import type { FindingInput, StrangerDefinition, Visit } from '../core/types.ts';
import { lossOf, wordsOf } from '../core/words.ts';

/**
 * Agents that answer people's questions and follow robots.txt. Crawlers that only
 * collect training data are not on this list. ChatGPT-User and Perplexity-User are
 * missing because they do not follow robots.txt when a person asked for the page.
 */
const READERS = ['OAI-SearchBot', 'PerplexityBot', 'Claude-User', 'Claude-SearchBot'];

/** With fewer words the page is probably a game, a map or a first draft, and there is little to retell. */
const ENOUGH_WORDS = 50;

/** Runs in the page: text that a style sheet hides until a script shows it. Whoever reads the HTML gets it anyway. */
function readHidden(): string[] {
  const kit = window.__12strangers;
  const walker = document.createTreeWalker(document.body ?? document, NodeFilter.SHOW_TEXT);
  const hidden: string[] = [];
  let room = 1_000_000;
  while (walker.nextNode() && hidden.length < 20_000 && room > 0) {
    const { data, parentElement: el } = walker.currentNode as Text;
    if (!el || !/\S/.test(data) || el.closest('script, style, template') || kit.isVisible(el)) continue;
    hidden.push(data.slice(0, 5000));
    room -= data.length;
  }
  return hidden;
}

export const assistant: StrangerDefinition = {
  id: 'assistant',
  name: 'The Assistant',
  line: "An AI assistant reading your page for someone. It doesn't run JavaScript.",
  why: 'In the US, 42% of adults use AI chatbots to search for information. When ChatGPT, Claude or Perplexity opens a page for someone, it reads the HTML and usually does not run scripts.',
  source: {
    label: 'Pew Research Center, 2026',
    url: 'https://www.pewresearch.org/internet/2026/06/17/americans-and-ai-2026-chatbots-smart-devices-and-views-on-impact/',
  },
  welcome: 'Read the page without running a single script and could tell people what it says.',
  context: { javaScriptEnabled: false },
  walk: 'look',
  needsText: true,
  // What is in a `<noscript>` often sounds like an error.
  skipCommon: ['blank-page', 'missing-content', 'error-message', 'page-error'],
  rules: [
    {
      id: 'ai-sees-nothing',
      severity: 'blocker',
      title: 'An assistant finds an empty page',
      means:
        'Your server sends an empty shell and JavaScript fills it. An assistant that does not run scripts has nothing to read, so it cannot recommend or explain your page.',
      fix: 'Send the main content in the HTML: render on the server, or build static pages. Next.js, Nuxt, SvelteKit, Remix and Astro do this by default. For a small page, writing the content into the HTML is enough.',
      refs: [{ label: 'web.dev: rendering on the web', url: 'https://web.dev/articles/rendering-on-the-web' }],
    },
    {
      id: 'ai-misses-content',
      severity: 'friction',
      title: 'An assistant misses part of the page',
      means:
        'Some of the text only exists after scripts have run. An assistant answers questions about your page without that part.',
      fix: 'Put the missing text into the HTML your server sends, and let JavaScript add behavior, not content.',
      refs: [{ label: 'web.dev: rendering on the web', url: 'https://web.dev/articles/rendering-on-the-web' }],
    },
    {
      id: 'ai-not-welcome',
      severity: 'note',
      title: 'robots.txt sends assistants away',
      means:
        "Your robots.txt tells assistants that answer people's questions to stay out. That can be a choice. It is worth checking that it is yours.",
      fix: 'If you want to be found in ChatGPT, Claude or Perplexity, allow their search and user agents. You can still keep training crawlers out; they use other names.',
      refs: [{ label: 'OpenAI: overview of crawlers', url: 'https://developers.openai.com/api/docs/bots' }],
    },
  ],

  async check(visit, normal) {
    const findings: FindingInput[] = [];
    const yours = normal.first.arrival.words;
    const hidden = list(textOf(5000), 20_000)(await visit.page.evaluate(readHidden));
    const theirs = visit.arrival.words + wordsOf(hidden.join('\n')).length;
    const seen = { ...visit.arrival, glimpsed: [...visit.arrival.glimpsed, ...hidden] };
    const loss = lossOf(expectedLines(normal), seen, { once: true });
    const lost = Math.max(0, normal.agreement - loss.kept);
    const text = [...visit.arrival.lines.map((line) => line.text), ...hidden].join('\n').trim();
    const exhibits: FindingInput['exhibits'] = [
      {
        kind: 'text',
        caption: 'Everything it could read',
        text: text ? `${text.slice(0, 700)}${text.length > 700 ? '…' : ''}` : '(nothing)',
      },
    ];
    const facts = [
      { label: 'Words you can read', value: String(yours) },
      { label: 'Words it can read', value: String(theirs) },
    ];
    // Some pages come in another language or with other examples than the ones we saw. An assistant can work with that.
    const isShorter = theirs < yours * 0.75;
    const isSmall = yours < ENOUGH_WORDS;
    if (isShorter && (isSmall ? yours >= 10 && loss.kept === 0 : loss.kept < 0.2)) {
      findings.push({
        rule: 'ai-sees-nothing',
        severity: isSmall ? 'friction' : 'blocker',
        title:
          theirs === 0 ? 'It asked for the page and got no text at all.' : `It got ${theirs} of about ${yours} words.`,
        facts,
        exhibits,
      });
    } else if (isShorter && !isSmall && lost > 0.25) {
      findings.push({
        rule: 'ai-misses-content',
        title: `${percent(lost)} of the text is not in the HTML your server sends.`,
        facts: [
          ...facts,
          ...loss.missing.slice(0, 4).map((line) => ({ label: 'Missing', value: cleanText(line.text, 100) })),
        ],
        exhibits,
      });
    } else if (isShorter && isSmall) {
      visit.doubt = `the page has only ${yours} words, too few to say what is missing.`;
    }
    const refused = await refusedReaders(visit);
    if (refused.length > 0)
      findings.push({
        rule: 'ai-not-welcome',
        title: `robots.txt asks ${refused.length === READERS.length ? 'all of them' : refused.join(', ')} to stay out of this page.`,
        facts: [{ label: 'File', value: `${visit.url.origin}/robots.txt` }],
      });
    return findings;
  },
};

async function refusedReaders(visit: Visit): Promise<string[]> {
  const robots = await fetchRobots(visit).catch(() => '');
  // Some servers answer every address with their start page.
  if (/^\s*</.test(robots)) return [];
  return READERS.filter((agent) => !isAllowed(robots, agent, visit.url.pathname + visit.url.search));
}

/** The standard wants at least 500 KiB to be read. A server that never stops sending gets no more than that either. */
const ROBOTS_LIMIT = 512 * 1024;

/**
 * Follows redirects by hand. Extra headers may hold secrets, and only the tested site may get them.
 * And a server must not be able to send us to any other place, such as a machine in the office.
 */
async function fetchRobots({ arrival, options, url, userAgent }: Visit): Promise<string> {
  const signal = AbortSignal.timeout(5000);
  const hosts = [url.host, URL.parse(arrival.url)?.host];
  let address = new URL('/robots.txt', url.origin);
  for (let hops = 0; hops <= 3; hops++) {
    if (!/^https?:$/.test(address.protocol) || !hosts.includes(address.host)) return '';
    if (options.fakeInternet && !isLocal(address.hostname)) return '';
    const headers = new Headers({ 'user-agent': userAgent });
    if (address.origin === url.origin)
      for (const [name, value] of Object.entries(options.headers)) headers.set(name, value);
    const response = await fetch(address, { redirect: 'manual', headers, signal });
    if (response.ok) return beginningOf(response);
    await response.body?.cancel();
    const next = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
    if (next === null) return '';
    address = new URL(next, address);
  }
  return '';
}

async function beginningOf(response: Response): Promise<string> {
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let text = '';
  while (reader && text.length < ROBOTS_LIMIT) {
    const { done, value } = await reader.read();
    if (done) break;
    text += decoder.decode(value, { stream: true });
  }
  await reader?.cancel();
  return text.slice(0, ROBOTS_LIMIT);
}

/** Two addresses are compared with everything encoded that needs it, and nothing else. */
const encoded = (path: string): string =>
  path
    .replace(/[^!-~]+/g, (text) => encodeURIComponent(text.toWellFormed()))
    .replace(/%[\da-f]{2}/gi, (code) => {
      const char = String.fromCharCode(Number.parseInt(code.slice(1), 16));
      return /[\w.~-]/.test(char) ? char : code.toUpperCase();
    });

/** The part of the robots.txt standard (RFC 9309) that decides about one address. */
export function isAllowed(robots: string, agent: string, path: string): boolean {
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let open = false;
  for (const raw of robots.split(/\r\n?|\n/)) {
    const line = (raw.split('#', 1)[0] ?? '').trim();
    const colon = line.indexOf(':');
    if (colon === -1) continue;
    const key = line.slice(0, colon).trim().toLowerCase();
    const value = line.slice(colon + 1).trim();
    if (key === 'user-agent') {
      if (!open) groups.push({ agents: [], rules: [] });
      groups.at(-1)?.agents.push(value.toLowerCase());
      open = true;
    } else if (key === 'allow' || key === 'disallow') {
      open = false;
      // A "$" is only special at the end.
      const rule = encoded(value).replace(/\$(?=.)/g, '%24');
      if (rule) groups.at(-1)?.rules.push({ allow: key === 'allow', path: rule });
    }
  }
  const own = groups.filter((group) => group.agents.includes(agent.toLowerCase()));
  const rules = (own.length > 0 ? own : groups.filter((group) => group.agents.includes('*'))).flatMap(
    (group) => group.rules,
  );
  const address = encoded(path).replaceAll('*', '%2A').replaceAll('$', '%24');
  let best: { allow: boolean; length: number } = { allow: true, length: -1 };
  for (const rule of rules) {
    const length = rule.path.length;
    if (!matches(rule.path, address)) continue;
    if (length > best.length || (length === best.length && rule.allow)) best = { allow: rule.allow, length };
  }
  return best.allow;
}

/** `*` matches anything and `$` ties the rule to the end. No regular expression, so a hostile file cannot slow us down. */
function matches(rule: string, path: string): boolean {
  const anchored = rule.endsWith('$');
  const parts = (anchored ? rule.slice(0, -1) : rule).split('*');
  let position = 0;
  for (const [index, part] of parts.entries()) {
    const last = index === parts.length - 1;
    if (last && anchored)
      return path.length - part.length >= position && path.endsWith(part) && (index > 0 || path === part);
    const at = index === 0 ? (path.startsWith(part) ? 0 : -1) : path.indexOf(part, position);
    if (at === -1) return false;
    position = at + part.length;
  }
  return true;
}
