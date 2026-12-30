import { type Banner, findBanner, pressInBanner } from '../core/consent.ts';
import { CannotTell } from '../core/judge.ts';
import { expectedLines } from '../core/normal.ts';
import { cleanText } from '../core/redact.ts';
import { listOf, quote } from '../core/sentences.ts';
import type { Exhibit, FindingInput, RequestRecord, StrangerDefinition } from '../core/types.ts';
import { sleep } from '../core/visit.ts';
import { lossOf, norm } from '../core/words.ts';
import { TOPIC } from '../data/consent.ts';
import { type TrackerKind, trackerFor } from '../data/trackers.ts';

const TRACKING: ReadonlySet<TrackerKind> = new Set([
  'analytics',
  'ads',
  'social',
  'replay',
  'experiments',
  'marketing',
]);
/** Some services store the "no" in a cookie of their own, such as `__hs_opt_out`. That is how it should be. */
const TRACKING_COOKIE =
  /^(_ga|_gid|_gcl_|_fbp|_fbc|_hj(?!OptOut)|_clck|_clsk|_ttp|_uet|_pin_|_scid|_rdt_uuid|hubspotutk|__hs(tc|sc|src)$|_mkto_trk|ajs_|amplitude_|mp_|IDE$|_ym_|_derived_epik|_vwo|optimizely(?!OptOut))/;

interface Answer {
  banner?: Pick<Banner, 'text' | 'accept' | 'reject' | 'settings' | 'covers'>;
  /** Milliseconds since the visit started when they said no. */
  noAt?: number;
  /** Something lies on top of the button, so they could not say no. */
  isCovered?: true;
  /** What the banner did after the "no", when it did not go away for good. */
  left?: 'stayed' | 'came back';
  exhibits: Exhibit[];
}

export const decliner: StrangerDefinition = {
  id: 'decliner',
  name: 'The Decliner',
  line: 'Says no to cookies.',
  why: 'Saying no should be as easy as saying yes, and it should be true. On 42% of the sites where "Reject all" worked, well-known trackers kept loading anyway.',
  source: { label: 'OpenDingo, 2026', url: 'https://opendingo.com/research/2026-11-popular-websites' },
  welcome: 'Said no, and the page respected it.',
  consent: 'ignore',
  rules: [
    {
      id: 'trackers-after-no',
      severity: 'friction',
      title: 'Trackers load after "no"',
      means: 'The person pressed "Reject". The page thanked them and tracked them anyway.',
      fix: 'Load tracking scripts only after consent, not next to the banner. In a tag manager, give every tag a consent requirement and test it by pressing "Reject" on a fresh profile and reloading.',
      refs: [
        {
          label: 'Google: set up consent mode',
          url: 'https://developers.google.com/tag-platform/security/guides/consent',
        },
      ],
    },
    {
      id: 'no-way-to-say-no',
      severity: 'friction',
      title: 'There is no way to say no',
      means: 'The banner offers "Accept", but declining takes extra steps or is not possible at all.',
      fix: 'Put "Reject all" next to "Accept all", in the same size and on the same layer.',
      refs: [
        {
          label: 'EDPB cookie banner taskforce report',
          url: 'https://www.edpb.europa.eu/documents/task-force-report/report-of-the-work-undertaken-by-the-cookie-banner-taskforce_en',
        },
      ],
    },
    {
      id: 'banner-stays',
      severity: 'friction',
      title: 'The banner does not go away',
      means: 'They declined, and the banner is still there or comes back on the next page.',
      fix: 'Store the "no" like you store the "yes", and close the banner in both cases.',
    },
    {
      id: 'never-asked',
      severity: 'note',
      title: 'Trackers load without asking',
      means:
        'There is no banner, but tracking services load and store data. Depending on where your visitors live, you may need to ask first.',
      fix: 'Check whether you need these services. If you do, ask before they load.',
    },
  ],

  async beforeLoad(visit) {
    // A saved login often brings the cookies of the browser it was saved in.
    visit.notes['saved'] = new Set((await visit.context.cookies()).map(({ name, value }) => `${name}=${value}`));
  },

  async afterLoad(visit) {
    const answer: Answer = { exhibits: [] };
    visit.notes['answer'] = answer;
    const banner = await findBanner(visit.page);
    if (!banner) return;
    const { text, accept, reject, settings, unclear, covers } = banner;
    answer.banner = {
      text,
      covers,
      ...(accept ? { accept } : {}),
      ...(reject ? { reject } : {}),
      ...(settings ? { settings } : {}),
    };
    await visit.page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
    const asked = await visit.takeShot('banner', 'The page with its cookie banner');
    if (asked) answer.exhibits.push({ kind: 'shot', caption: 'What the page asks', shot: asked });
    if (!reject) {
      if (unclear)
        throw new CannotTell(`the banner has a button that this tool does not understand: ${quote(unclear)}.`);
      return;
    }

    // Answering the banner and coming back later is something every visitor does.
    await visit.handsOff(false);
    answer.noAt = lastRequest(visit.log.requests) + 1;
    const pressed = await pressInBanner(banner, reject);
    if (pressed !== 'pressed') {
      await visit.handsOff(true);
      if (pressed === 'lost') throw new CannotTell(`${quote(reject)} was gone before they could press it.`);
      answer.isCovered = true;
      return;
    }
    await sleep(1200);
    // A heavy page can miss the first press. People press again.
    let still = await findBanner(visit.page);
    const again = lastRequest(visit.log.requests) + 1;
    if (still?.reject && (await pressInBanner(still, still.reject)) === 'pressed') {
      answer.noAt = again;
      await sleep(1200);
      still = await findBanner(visit.page);
    }
    await visit.reload();
    await sleep(800);
    if (await findBanner(visit.page)) answer.left = still ? 'stayed' : 'came back';
    await visit.page.evaluate(() => window.__12strangers.scan());
    visit.arrival = await visit.snapshot();
    const shot = await visit.takeShot('after-no', 'The page after saying no and coming back');
    if (shot) visit.shot = shot;
    await visit.handsOff(true);
  },

  async check(visit, normal) {
    const { banner, noAt, isCovered, left, exhibits } = visit.notes['answer'] as Answer;
    const saved = visit.notes['saved'] as Set<string>;
    const cookies = (await visit.context.cookies())
      .filter(({ name, value }) => TRACKING_COOKIE.test(name) && !saved.has(`${name}=${value}`))
      .map((cookie) => cookie.name);
    const since = noAt ?? 0;
    const services = new Set<string>();
    for (const request of visit.log.requests) {
      if (request.at < since) continue;
      const tracker = trackerFor(new URL(request.url));
      if (tracker && TRACKING.has(tracker.kind) && !isCookielessPing(request.url)) services.add(tracker.name);
    }
    const names = [...services];
    const facts = [
      ...(names.length > 0 ? [{ label: 'Loaded', value: names.slice(0, 8).join(', ') }] : []),
      ...(cookies.length > 0 ? [{ label: 'Cookies', value: [...new Set(cookies)].slice(0, 8).join(', ') }] : []),
    ];

    if (!banner) {
      if (await findBanner(visit.page)) {
        visit.welcome = 'The question about cookies came so late that they never got to answer it.';
        return [];
      }
      if (names.length === 0) {
        visit.welcome = 'Nobody asked about cookies, and no tracker showed up.';
        return [];
      }
      visit.welcome = 'Nobody asked about cookies.';
      return [{ rule: 'never-asked', title: `Nobody asked, and ${listOf(names)} loaded anyway.`, facts }];
    }

    const findings: FindingInput[] = [];
    if (!banner.reject) {
      findings.push({
        rule: 'no-way-to-say-no',
        severity: banner.covers > 0.7 ? 'blocker' : 'friction',
        title: banner.settings
          ? `The banner has ${banner.accept ? quote(banner.accept) : 'a yes'} but no "no", only ${quote(banner.settings)}.`
          : `The banner has ${banner.accept ? quote(banner.accept) : 'a yes'} and no way to say no.`,
        facts: [{ label: 'Banner', value: cleanText(banner.text, 200) }],
        targets: [banner.accept, banner.settings].filter((target) => target !== undefined),
        exhibits,
      });
      return findings;
    }
    if (isCovered)
      return [
        {
          rule: 'covered-control',
          title: `They could not press ${quote(banner.reject)}, because something lies on top of it.`,
          targets: [banner.reject],
          exhibits,
        },
      ];
    // "This video needs your consent" is the honest answer to a no, and then it is fine that something is missing.
    const yours = new Set(normal.first.arrival.lines.map((line) => norm(line.text)));
    const topic = new RegExp(TOPIC, 'iu');
    if (!left && visit.arrival.lines.some(({ text }) => topic.test(text) && !yours.has(norm(text)))) {
      visit.skip.add('error-message');
      // It explains a film or a map. When half of the page is gone, it explains nothing.
      if (lossOf(expectedLines(normal), visit.arrival).kept > 0.5) visit.skip.add('missing-content');
    }
    if (names.length > 0 || cookies.length > 0)
      findings.push({
        rule: 'trackers-after-no',
        title:
          names.length > 0
            ? `They pressed ${quote(banner.reject)}, and ${listOf(names)} loaded anyway.`
            : `They pressed ${quote(banner.reject)}, and tracking cookies were stored anyway.`,
        normally: 'After "no", nothing that follows people around should load.',
        facts,
        targets: [banner.reject],
        exhibits,
      });
    if (left)
      findings.push({
        rule: 'banner-stays',
        title:
          left === 'stayed'
            ? `They pressed ${quote(banner.reject)}, and the banner is still there.`
            : `They pressed ${quote(banner.reject)}, and the page asked again when they came back.`,
        targets: [banner.reject],
        exhibits,
      });
    return findings;
  },
};

const lastRequest = (requests: RequestRecord[]): number => requests.at(-1)?.at ?? 0;

/** With consent mode, Google's tags report that consent was denied instead of tracking. */
function isCookielessPing(address: string): boolean {
  return /[?&]gcs=G100\b/.test(address);
}
