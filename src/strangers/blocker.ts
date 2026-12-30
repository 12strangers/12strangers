import { compare } from '../core/common.ts';
import type { FindingInput, StrangerDefinition } from '../core/types.ts';
import { isStoppedByAdBlockers, trackerFor } from '../data/trackers.ts';

/**
 * Some of the class names that EasyList hides on every site, whatever is inside.
 * Ad blockers switch this off on localhost, so developers do not see it.
 */
const HIDDEN = [
  '.ad-slot',
  '.ad-unit',
  '.ad-wrapper',
  '.ad-space',
  '.ad-header',
  '.ad-label',
  '.ad-card',
  '.ad-content',
  '.ads-banner',
  '.google-ad',
  '.sponsored-post',
  'ins.adsbygoogle[data-ad-client]',
];

export const blocker: StrangerDefinition = {
  id: 'blocker',
  name: 'The Blocker',
  line: 'Runs a strict ad blocker, so analytics and ad scripts never load.',
  why: 'Ad blockers have an estimated 1.1 billion users, about 3 in 10 people online. You never see them in your analytics, so you never hear that something is broken for them.',
  source: {
    label: 'eyeo, Ad-blocking report 2026',
    url: 'https://eyeo.com/wp-content/uploads/2026/05/eyeo_2026-ad-blocking-report.pdf',
  },
  welcome: 'Blocked every tracker, and the page did not miss them.',
  rules: [
    {
      id: 'held-back-page',
      severity: 'friction',
      needsSecondVisit: true,
      title: 'The page waits for a blocked script',
      means:
        'The page hides itself until a testing or tag script answers. With some ad blockers the answer never comes, so people look at an empty page until a timer runs out.',
      fix: 'Remove the anti-flicker snippet, or give it a timeout of a few hundred milliseconds. Load experiments on the server where you can.',
      refs: [
        {
          label: 'Chrome: render-blocking requests',
          url: 'https://developer.chrome.com/docs/performance/insights/render-blocking',
        },
      ],
    },
  ],

  async beforeLoad(visit) {
    await visit.context.route(
      (url) => isStoppedByAdBlockers(url, visit.url),
      (route) => route.abort('blockedbyclient').catch(() => undefined),
    );
    await visit.context.addInitScript((selectors: string) => {
      const hide = (): void => {
        const sheet = new CSSStyleSheet();
        sheet.replaceSync(`${selectors} { display: none !important; }`);
        document.adoptedStyleSheets.push(sheet);
      };
      if (document.documentElement) hide();
      else addEventListener('DOMContentLoaded', hide, { once: true });
    }, HIDDEN.join(', '));
  },

  async check(visit, normal) {
    const findings: FindingInput[] = [];
    const isBlocked = (failure = ''): boolean => failure.includes('BLOCKED_BY_CLIENT');
    if (!visit.log.requests.some((r) => isBlocked(r.failed)))
      visit.welcome = 'There was nothing to block, and nothing was missing.';
    const theirs = visit.log.firstTextAt;
    const yours = Math.max(normal.first.log.firstTextAt ?? 0, normal.second.log.firstTextAt ?? 0);
    const late = theirs !== undefined && yours > 0 && theirs > 2500 && theirs - yours > 2000;
    if (late && theirs - ((await visit.firstTextForYou()) ?? theirs) > 2000) {
      const blocked = [
        ...new Set(
          visit.log.requests.filter((r) => isBlocked(r.failed)).map((r) => trackerFor(new URL(r.url))?.name ?? r.host),
        ),
      ];
      findings.push({
        rule: 'held-back-page',
        severity: theirs > 8000 ? 'blocker' : 'friction',
        title: `They looked at an empty page for ${(theirs / 1000).toFixed(1)} seconds.`,
        normally: `The first text shows after ${(yours / 1000).toFixed(1)} seconds.`,
        facts: [{ label: 'Blocked', value: blocked.slice(0, 6).join(', ') || 'third-party scripts' }],
        exhibits: compare('The same address, at the same moment', normal, visit),
      });
    }
    return findings;
  },
};
