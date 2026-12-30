/** Two normal visitors, and what they agree on. */

import { trackerFor } from '../data/trackers.ts';
import { cleanUrl } from './redact.ts';
import type { Effect, Normal, Snapshot, StepResult, TextLine, Visit } from './types.ts';
import { fileType } from './visit.ts';
import { didSomething } from './walk.ts';
import { commonLines, norm, overlap } from './words.ts';

/** A control only counts when it did the same kind of thing for both normal visitors. */
export function agree(first: Visit, second: Visit): Normal {
  const steps: StepResult[] = [];
  for (const a of first.steps) {
    const b = second.steps.find((s) => s.step.index === a.step.index);
    if (!b || a.outcome !== 'done' || b.outcome !== 'done') continue;
    const effect = shared(a.effect, b.effect);
    const isUnfinished = a.isUnfinished || b.isUnfinished;
    if (didSomething(effect)) steps.push({ ...a, effect, ...(isUnfinished ? { isUnfinished } : {}) });
  }
  return {
    first,
    second,
    others: [],
    agreement: agreementOf([first.arrival, second.arrival]),
    steps,
    errors: new Set([...first.log.errors, ...second.log.errors]),
    measured: new Map(),
  };
}

/** The same with more normal visitors, so only what all of them saw is left. */
export function joinedBy(normal: Normal, others: Snapshot[]): Normal {
  return { ...normal, others, agreement: agreementOf([normal.first.arrival, normal.second.arrival, ...others]) };
}

/** How much of the text two of them have in common, for the two that differ most. */
function agreementOf(seen: Snapshot[]): number {
  return Math.min(...seen.flatMap((a) => seen.map((b) => (a === b ? 1 : overlap(a.lines, b.lines)))));
}

function shared(a: Effect, b: Effect): Effect {
  const both = (x: string[], y: string[]): string[] => {
    const other = new Set(y.map(norm));
    return x.filter((line) => other.has(norm(line)));
  };
  const added = both(a.added, b.added);
  const removed = both(a.removed, b.removed);
  const kinds = a.kinds.filter((kind) => {
    if (!b.kinds.includes(kind)) return false;
    // Text that changed in a different way for each of them did not come from the click.
    return kind !== 'text' || added.length > 0 || removed.length > 0;
  });
  const afterMs = Math.max(a.afterMs ?? 0, b.afterMs ?? 0);
  return {
    kinds,
    added,
    removed,
    focusMoved: a.focusMoved && b.focusMoved,
    announced: a.announced && b.announced,
    ...(afterMs > 0 ? { afterMs } : {}),
  };
}

/** The label over an ad. Nobody misses that one. */
const AD_LABEL = /^(advertisements?|ads?|sponsored|anzeigen?|werbung|publicité|publicidade?|pubblicità|advertentie)$/i;

/** Lines that every normal visitor could read. This is what a stranger should get as well. */
export function expectedLines({ first, second, others }: Normal): TextLine[] {
  return commonLines(first.arrival, second.arrival, ...others).filter((line) => !AD_LABEL.test(line.text.trim()));
}

const BOT_CHECK =
  /just a moment|attention required|checking your browser|verify(ing)? (that )?you are (a )?human|are you a robot|access denied|security check|un instant|ddos-guard/i;

// The longest of these pages has about 120 words. An article can have such a title as well.
const isBotCheck = ({ arrival }: Visit): boolean =>
  (arrival.words < 200 && BOT_CHECK.test(arrival.title)) ||
  (arrival.words < 60 && BOT_CHECK.test(arrival.lines.map((l) => l.text).join(' ')));

const TOO_MANY =
  'the site answered "too many requests" (HTTP 429). Wait a few minutes and use --parallel 1, or test a local build.';

/** What a status means for somebody who wanted to test the page. */
const STATUS: Record<number, string> = {
  401: 'The page asks for a login (HTTP 401). Use --header or --storage-state to let everybody in.',
  403: 'The site does not let us in (HTTP 403). Test a staging or local address, or allow the tool there.',
  404: 'There is no page at this address (HTTP 404).',
  429: `T${TOO_MANY.slice(1)}`,
};

/** Where somebody ended up, when it is another page than the one they asked for. */
export function landedAt(asked: URL, final: string): string | undefined {
  const at = URL.parse(final);
  const place = ({ host, pathname }: URL): string =>
    host.replace(/^www\./, '') + pathname.replace(/\/(index\.html?)?$/i, '');
  return at && /^https?:$/.test(at.protocol) && place(at) !== place(asked) ? cleanUrl(at) : undefined;
}

/** Part of an address where people have to say who they are. */
const LOGIN =
  /(^|[/._-])(log[-_]?in|log[-_]?on|sign[-_]?in|sign[-_]?on|sso|saml2?|oauth2?|authorize|auth|authenticate|connexion|anmelden|einloggen|iniciar-sesion|entrar|accedi|inloggen)(?=[/._-]|$)/i;

/** Some apps keep the page behind a hash, such as `#/orders`. Any other hash is a place on the same page. */
const routeOf = ({ hash }: URL): string => (/^#!?\//.test(hash) ? hash : '');

/** The login page itself can be tested. But nobody who asked for another page has seen that one. */
function sentToLogin({ url, arrival }: Visit): string | undefined {
  const at = URL.parse(arrival.url);
  if (!at || (landedAt(url, arrival.url) === undefined && routeOf(at) === routeOf(url))) return undefined;
  const isLogin = (one: URL): boolean => LOGIN.test(one.hostname + one.pathname + routeOf(one).split('?')[0]);
  return isLogin(at) && !isLogin(url) ? cleanUrl(at) : undefined;
}

/** Why a normal visitor could not be used as the yardstick, if so. */
export function problemWith(visit: Visit): string | undefined {
  const { arrival, status } = visit;
  if (isBotCheck(visit))
    return 'The site answered with a bot check instead of the page. Test a staging or local address, or allow the tool there.';
  if (status !== undefined && status >= 400) return STATUS[status] ?? `The page answered with HTTP ${status}.`;
  const file = fileType(visit);
  if (file) return `There is a file at this address (${file}), not a page.`;
  const login = sentToLogin(visit);
  if (login)
    return `The page sends everybody to its login, ${login}. Use --storage-state or --header to let them in, or test the login itself.`;
  if (arrival.words < 3 && arrival.media === 0)
    return visit.innerFrame === undefined
      ? 'The page was empty, even for a normal visitor.'
      : `There is nothing on this page but a frame. Send everybody to ${cleanUrl(visit.innerFrame)} instead.`;
  return undefined;
}

export interface Refusal {
  reason: string;
  /** The page itself was refused, and not just something that it loads. */
  whole: boolean;
}

/** Without these a page lacks something that its visitors would see. */
const CONTENT = new Set(['document', 'script', 'stylesheet', 'fetch', 'xhr']);

/**
 * Twelve visits within a minute are more than some sites accept from one address.
 * What a visitor misses for that reason says nothing about their situation.
 */
export function refusalOf(visit: Visit, normal: Normal): Refusal | undefined {
  const { status } = visit;
  if (status === 429) return { reason: TOO_MANY, whole: true };
  if (isBotCheck(visit)) return { reason: 'the site answered with a bot check instead of the page.', whole: true };
  if (status === 401 || sentToLogin(visit))
    return { reason: 'the site asked this visit for a login, although it let others in.', whole: true };
  if (status === 403 || status === 503)
    return { reason: `the site refused this visit (HTTP ${status}), although it let others in.`, whole: true };
  const refused = (one: Visit): string[] =>
    one.log.requests.filter((r) => r.status === 429 && CONTENT.has(r.type)).map((r) => r.url);
  const usual = new Set([...refused(normal.first), ...refused(normal.second)]);
  const isNew = refused(visit).some((url) => !usual.has(url) && !trackerFor(new URL(url)));
  return isNew ? { reason: TOO_MANY, whole: false } : undefined;
}
