/** Turns what a visitor went through into findings and a verdict. */

import { createHash } from 'node:crypto';
import { cleanText, hideKeys } from './redact.ts';
import { inQuotes, roleName } from './sentences.ts';
import type {
  Exhibit,
  Finding,
  FindingInput,
  Fingerprint,
  Rule,
  Severity,
  StrangerDefinition,
  TargetRef,
  Verdict,
  Visit,
} from './types.ts';

const WEIGHT: Record<Severity, number> = { blocker: 0, friction: 1, note: 2 };
const worstFirst = (a: Finding, b: Finding): number => WEIGHT[a.severity] - WEIGHT[b.severity];

export interface Judgement {
  verdict: Verdict;
  headline: string;
  findings: Finding[];
}

/** What to say when nothing went wrong. */
export interface Praise {
  welcome: string;
  /** See `Visit.doubt`. */
  doubt?: string;
}

/** `target` is what was typed for a folder. All folders are served at "/", so the address does not tell them apart. */
export function judge(visit: Visit, inputs: FindingInput[], rules: Map<string, Rule>, target?: string): Judgement {
  const { who, url } = visit;
  const place = target ?? url.pathname;
  const findings = inputs.map((input) => complete(who, place, input, rules.get(input.rule))).sort(worstFirst);
  const welcome = cleanText(visit.welcome ?? who.welcome, 240);
  return conclude(findings, { welcome, ...(visit.doubt ? { doubt: cleanText(visit.doubt, 240) } : {}) });
}

function conclude(findings: Finding[], { welcome, doubt }: Praise): Judgement {
  const worst = findings[0]?.severity;
  if (worst === 'blocker') return { verdict: 'turned-away', headline: findings[0]?.title ?? '', findings };
  if (worst === 'friction') return { verdict: 'struggled', headline: findings[0]?.title ?? '', findings };
  return doubt ? { ...undecided(doubt), findings } : { verdict: 'got-in', headline: welcome, findings };
}

/** Drops what the second visit could not confirm. A second visit that failed confirms nothing and denies nothing. */
export function confirm(first: Judgement, second: Judgement, suspects: ReadonlySet<string>, praise: Praise): Judgement {
  if (second.verdict === 'unsure' && praise.doubt === undefined) return first;
  const findings = first.findings.flatMap((finding) => {
    if (!suspects.has(finding.rule)) return [finding];
    const again = second.findings.find((other) => isSame(finding, other));
    if (!again) return [];
    // When it was not as bad the second time, only that much is certain.
    const isMilder = WEIGHT[again.severity] > WEIGHT[finding.severity];
    const isSmaller = again.targets.length > 0 && again.targets.length < finding.targets.length;
    return isMilder || isSmaller ? [again] : [finding];
  });
  return conclude(findings.sort(worstFirst), praise);
}

/** Takes back what could not be proven. When nothing else is left, nobody knows how the visit went. */
export function withdraw(judgement: Judgement, unproven: readonly Finding[], reason: string): Judgement {
  return conclude(
    judgement.findings.filter((finding) => !unproven.includes(finding)),
    { welcome: '', doubt: reason },
  );
}

function isSame(a: Finding, b: Finding): boolean {
  if (a.rule !== b.rule) return false;
  if (a.targets.length === 0 || b.targets.length === 0) return true;
  const known = new Set(b.targets.map((target) => target.selector));
  return a.targets.some((target) => known.has(target.selector));
}

function complete(who: StrangerDefinition, place: string, input: FindingInput, rule: Rule | undefined): Finding {
  const targets = (input.targets ?? []).map(cleanTarget);
  return {
    rule: input.rule,
    severity: input.severity ?? rule?.severity ?? 'friction',
    title: cleanText(input.title, 240),
    ...(input.normally ? { normally: cleanText(input.normally, 200) } : {}),
    facts: (input.facts ?? []).slice(0, 12).map(({ label, value }) => ({ label, value: cleanText(value, 300) })),
    targets: targets.slice(0, 12),
    exhibits: (input.exhibits ?? []).map(cleanExhibit),
    fix: rule?.fix ?? '',
    ...(rule?.example ? { example: rule.example } : {}),
    fingerprints: fingerprintsOf([who.id, input.rule, place], targets),
  };
}

/** A control as it may be shown to others. Its real name is only needed to find it again. */
export function cleanTarget(target: TargetRef): TargetRef {
  return {
    selector: hideKeys(target.selector.length > 300 ? `${target.selector.slice(0, 299)}…` : target.selector),
    role: roleName(target.role),
    name: cleanText(target.name, 80),
    ...(target.html ? { html: cleanText(target.html, 200) } : {}),
  };
}

/** Captions, descriptions and everything that was read or heard can hold words from the page as well. */
function cleanExhibit(exhibit: Exhibit): Exhibit {
  const clean = (text: string): string =>
    text
      .split('\n')
      .map((line) => cleanText(line, 1000))
      .join('\n');
  return JSON.parse(JSON.stringify(exhibit), (key, value) =>
    typeof value === 'string' && key !== 'file' ? clean(value) : value,
  );
}

/** Things with the same name share a fingerprint, because twenty buttons in a list are one mistake in the code. */
function fingerprintsOf(place: string[], targets: TargetRef[]): Fingerprint[] {
  const found = new Map<string, Fingerprint>();
  for (const about of targets.length > 0 ? targets.map(({ name, selector }) => name || selector) : ['']) {
    const stable = about.replace(/\d+(?:[.,:'’ ]\d+)*/g, '#').toLowerCase();
    const id = createHash('sha256')
      .update([...place, stable].join('\n'))
      .digest('hex')
      .slice(0, 12);
    if (!found.has(id)) found.set(id, { id, about: hideKeys(about) });
  }
  return [...found.values()];
}

/** Compares with what was there before. A finding is news when one of its elements is, or when it got worse. */
export function recognize(finding: Finding, before: ReadonlyMap<string, Severity>): Finding {
  if (before.size === 0) return finding;
  const fresh = finding.fingerprints.filter(({ id }) => {
    const severity = before.get(id);
    return severity === undefined || WEIGHT[finding.severity] < WEIGHT[severity];
  });
  if (fresh.length === 0) return { ...finding, known: true };
  if (fresh.length === finding.fingerprints.length) return finding;
  const names = fresh.map(({ about }) => inQuotes(about));
  return { ...finding, facts: [{ label: 'New', value: cleanText(names.join(', '), 300) }, ...finding.facts] };
}

/** Thrown by a stranger whose visit proves nothing. The reason comes after "We couldn't tell:". */
export class CannotTell extends Error {
  override name = 'CannotTell';
}

/** Used when a visit could not be finished. Not knowing is not the same as failing. */
export function undecided(reason: string): Judgement {
  return { verdict: 'unsure', headline: `We couldn't tell: ${reason}`, findings: [] };
}

/** What Chrome says when a page does not open, and what that means. */
const NETWORK: Record<string, string> = {
  ERR_CONNECTION_REFUSED: 'nobody answers there. Is the server running?',
  ERR_NAME_NOT_RESOLVED: 'there is no such address. Is it spelled right?',
  ERR_INTERNET_DISCONNECTED: 'this computer is offline.',
  ERR_CONNECTION_RESET: 'the server hung up.',
  ERR_CONNECTION_CLOSED: 'the server hung up.',
  ERR_EMPTY_RESPONSE: 'the server hung up without an answer.',
  ERR_CONNECTION_TIMED_OUT: 'the server did not answer in time.',
  ERR_ADDRESS_UNREACHABLE: 'the server could not be reached.',
  ERR_TOO_MANY_REDIRECTS: 'it redirects in circles.',
  ERR_SSL_PROTOCOL_ERROR: 'the server does not speak https. Try http:// instead.',
  ERR_UNSAFE_PORT: 'browsers refuse to open this port.',
  ERR_ABORTED: 'the server answered without a page.',
  ERR_INVALID_AUTH_CREDENTIALS: 'it asks for a user name and a password. Use --header to let everybody in.',
  ERR_INVALID_HTTP_RESPONSE: 'what answers there is not a web server.',
};

export function reasonFor(error: unknown, visit: Visit | undefined): string {
  if (error instanceof CannotTell) return cleanText(error.message, 240);
  const text = String(error instanceof Error ? error.message : error);
  if (visit && visit.timeLeft() === 0) return 'the visit ran out of time.';
  const code = /net::(ERR_\w+)/.exec(text)?.[1] ?? '';
  if (Object.hasOwn(NETWORK, code)) return `${NETWORK[code]}`;
  if (/download is starting/i.test(text)) return 'it is a download, not a page.';
  if (code.startsWith('ERR_CERT_')) return `browsers do not trust its certificate (${code}).`;
  if (/closed|crash/i.test(text)) return 'the browser closed the page.';
  if (/context was destroyed|interrupted by another navigation/i.test(text)) return 'it keeps going to another page.';
  if (/timeout/i.test(text)) return 'the page took too long to answer.';
  // These may be words of the page. An error can say anything.
  const said = cleanText(text.split('\n')[0] ?? '', 160);
  return said ? `the browser said ${inQuotes(said)}.` : 'something went wrong.';
}
