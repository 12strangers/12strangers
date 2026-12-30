import { listOf } from '../core/sentences.ts';
import { flag, list, number, path, record, target, text } from '../core/shape.ts';
import type { FindingInput, Shot, StrangerDefinition, TargetRef, Visit } from '../core/types.ts';
import { sleep } from '../core/visit.ts';
import { CAPTCHA_URL, FIREWALLED_HOSTS } from '../data/firewall.ts';

/** A dropped connection hangs for 20 seconds or more. We let it give up sooner, once the point is made. */
const HANG_MS = 6500;
const PATIENCE_MS = 5000;
/** Later requests only have to be slow enough to be noticed. */
const LATER_HANG_MS = 1500;

const isUnreachable = (hostname: string): boolean =>
  FIREWALLED_HOSTS.some((host) => hostname === host || hostname.endsWith(`.${host}`));

interface EmbeddedFrame {
  host: string;
  target: TargetRef;
}

interface Needs {
  forms: number;
  frames: EmbeddedFrame[];
}

/** The name of a host and nothing else, because it stands in a sentence of ours. */
const hostAs = (value: unknown): string => /^[\w.-]+$/.exec(text(253)(value))?.[0] ?? '';
const needsAs = record<Needs>({ forms: number, frames: list(record<EmbeddedFrame>({ host: hostAs, target }), 200) });

/** Nothing could be read after five seconds. */
interface Blank {
  /** Files from blocked services that had not arrived by then. */
  hanging: string[];
  /** The ones among them that held the page back. */
  guilty: string[];
  shot?: Shot;
}

export const firewalled: StrangerDefinition = {
  id: 'firewalled',
  name: 'The Firewalled',
  line: 'Is on a network that blocks Google, YouTube and social sites.',
  why: 'Some company, school and national networks block Google and YouTube. Google itself offers a second address for reCAPTCHA where google.com cannot be reached.',
  source: { label: 'Google, reCAPTCHA FAQ', url: 'https://developers.google.com/recaptcha/docs/faq' },
  welcome: 'Half the internet was blocked, and your page still opened.',
  takesLonger: true,
  rules: [
    {
      id: 'waits-on-blocked-host',
      severity: 'blocker',
      title: 'The page waits for something that never comes',
      means:
        'A style sheet or script from a blocked service holds back the whole page. The person looks at a white screen until the connection gives up, which can take a minute.',
      fix: 'Host fonts and libraries on your own domain. Give third-party scripts `async` or `defer`, and never put a third-party style sheet in the head without a fallback.',
      example: {
        lang: 'html',
        before: '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lora">',
        after: '<link rel="stylesheet" href="/fonts/lora.css">',
      },
      refs: [{ label: 'web.dev: best practices for fonts', url: 'https://web.dev/articles/font-best-practices' }],
    },
    {
      id: 'captcha-wall',
      severity: 'friction',
      title: 'The form needs a blocked service',
      means:
        'The form asks Google whether the visitor is human. On this network the answer never arrives, so the form cannot be sent.',
      fix: 'Use a check that runs on your own server, or load reCAPTCHA from `www.recaptcha.net`, which Google offers for this case.',
      refs: [{ label: 'reCAPTCHA FAQ: using it globally', url: 'https://developers.google.com/recaptcha/docs/faq' }],
    },
    {
      id: 'empty-frame',
      severity: 'note',
      title: 'A video or map stays empty',
      means: 'There is a hole in the page where the video or map should be, and no hint what was in it.',
      fix: 'Show a picture with a link and a line of text first, and load the player when somebody asks for it.',
    },
  ],

  async beforeLoad(visit) {
    const started = Date.now();
    await visit.context.route(
      (url) => url.hostname !== visit.url.hostname && isUnreachable(url.hostname),
      async (route) => {
        await sleep(Math.max(LATER_HANG_MS, HANG_MS - (Date.now() - started)));
        await route.abort('timedout').catch(() => undefined);
      },
    );
    visit.pending.push(watchBlank(visit));
  },

  async afterLoad(visit) {
    const blank = visit.notes['blank'] as Blank | undefined;
    if (blank) {
      const named = list(path, 1000)(await visit.page.evaluate(whatHeldThePage, blank.hanging));
      blank.guilty = blank.hanging.filter((url) => named.includes(url));
    }
    // Before the walk, because a player that only loads when somebody presses "Play" is the good way to do it.
    visit.notes['frames'] = needsAs(await visit.page.evaluate(lookForNeeds)).frames;
  },

  async check(visit, normal) {
    const findings: FindingInput[] = [];
    if (!visit.log.requests.some((r) => r.host !== visit.url.hostname && isUnreachable(r.host)))
      visit.welcome = 'Your page needs nothing from Google, YouTube or social sites.';
    const theirs = visit.log.firstTextAt;
    // Never, when the page has no text at all. Then nobody can tell a white screen from a finished one.
    const yours = visit.usualFirstText;
    const blank = visit.notes['blank'] as Blank | undefined;
    if (blank && blank.guilty.length > 0 && yours !== undefined) {
      const you = normal.first.shot;
      const hosts = new Set(blank.guilty.map((address) => new URL(address).hostname));
      findings.push({
        rule: 'waits-on-blocked-host',
        title: `They looked at a white screen while the page waited for ${listOf([...hosts])}.`,
        normally: `The first text shows after ${(yours / 1000).toFixed(1)} seconds.`,
        facts: [
          { label: 'Still empty after', value: `${PATIENCE_MS / 1000} seconds` },
          {
            label: 'Text appeared',
            value:
              theirs === undefined
                ? 'never'
                : `after ${(theirs / 1000).toFixed(1)} seconds, because we stopped the wait. Behind a real firewall it can take 20 seconds or more`,
          },
        ],
        exhibits:
          you && blank.shot
            ? [{ kind: 'compare', caption: `After ${PATIENCE_MS / 1000} seconds`, you, them: blank.shot }]
            : [],
      });
    }

    const { forms } = needsAs(await visit.page.evaluate(lookForNeeds));
    const frames = visit.notes['frames'] as Needs['frames'];
    if (forms > 0 && visit.log.requests.some((r) => CAPTCHA_URL.test(r.url)))
      findings.push({
        rule: 'captcha-wall',
        title: 'The form wants Google to confirm that they are human, and Google cannot be reached.',
      });
    const empty = frames.filter((frame) => isUnreachable(frame.host));
    if (empty.length > 0)
      findings.push({
        rule: 'empty-frame',
        title: `There is an empty box where ${listOf([...new Set(empty.map((frame) => frame.host))])} should be.`,
        targets: empty.map((frame) => frame.target),
      });
    return findings;
  },
};

/** Takes a picture if nothing can be read after a few seconds. */
async function watchBlank(visit: Visit): Promise<void> {
  const { page } = visit;
  const from = Date.now();
  while (Date.now() - from < PATIENCE_MS) {
    await sleep(200);
    const ready = await page.evaluate(() => window.__12strangers?.firstText !== undefined).then(flag, () => false);
    if (ready) return;
  }
  const hanging = visit.log.requests
    .filter((r) => (r.type === 'stylesheet' || r.type === 'script') && r.status === undefined && isUnreachable(r.host))
    .map((r) => r.url);
  const shot = await visit.takeShot('still-blank', `The page after ${PATIENCE_MS / 1000} seconds: still white`);
  const blank: Blank = { hanging, guilty: [], ...(shot ? { shot } : {}) };
  visit.notes['blank'] = blank;
}

/**
 * Runs in the page, once the hanging files have given up: which of them did the first
 * paint wait for? How long that took depends on how busy this computer is, but the
 * order of things does not.
 */
function whatHeldThePage(hanging: string[]): string[] {
  type File = PerformanceResourceTiming & { renderBlockingStatus?: 'blocking' | 'non-blocking' };
  const paint = performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? Number.POSITIVE_INFINITY;
  const late = (performance.getEntriesByType('resource') as File[]).filter(
    (file) => hanging.includes(file.name) && paint >= file.responseEnd,
  );
  const blocking = late.filter((file) => file.renderBlockingStatus === 'blocking');
  if (blocking.length > 0) return blocking.map((file) => file.name);
  // Chrome does not count what stands in the body, but the text below it has to wait as well.
  const inBody = new Set([
    ...[...document.querySelectorAll<HTMLLinkElement>('body link[rel~="stylesheet"]')].map((link) => link.href),
    ...[...document.querySelectorAll<HTMLScriptElement>('body script[src]')]
      .filter((script) => !script.async && !script.defer && script.type !== 'module')
      .map((script) => script.src),
  ]);
  return late.filter((file) => inBody.has(file.name) && paint - file.responseEnd < 1000).map((file) => file.name);
}

/** Runs in the page. */
function lookForNeeds(): Needs {
  const kit = window.__12strangers;
  // Nobody has to prove that they are human to search for something.
  const SEARCH = '[role="search"], [role="search"] *, [method="get" i], :has([type="search"], [name="q"], [name="s"])';
  const forms = kit
    .all('form')
    .filter(
      (form) =>
        kit.isVisible(form) && !form.matches(SEARCH) && form.querySelector('input:not([type="hidden"]), textarea'),
    ).length;
  const frames = kit.all('iframe[src]').flatMap((frame) => {
    const box = frame.getBoundingClientRect();
    if (box.width < 200 || box.height < 100 || !kit.isVisible(frame)) return [];
    const { hostname } = URL.parse((frame as HTMLIFrameElement).src, location.href) ?? { hostname: '' };
    return [
      {
        host: hostname,
        target: {
          selector: kit.pathOf(frame),
          role: 'frame',
          name: frame.getAttribute('title') ?? '',
          html: kit.tagOf(frame),
        },
      },
    ];
  });
  return { forms, frames };
}
