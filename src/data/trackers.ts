/**
 * A short, hand-written map of common third-party services. It is not a filter
 * list and does not copy one; it covers the services most sites use.
 */

export type TrackerKind =
  | 'analytics'
  | 'tags'
  | 'ads'
  | 'social'
  | 'replay'
  | 'experiments'
  | 'marketing'
  | 'cookieless'
  | 'errors'
  | 'chat'
  | 'consent';

export interface Tracker {
  name: string;
  kind: TrackerKind;
  /** Host suffixes, optionally followed by a path prefix. */
  at: string[];
  /**
   * What strict ad blockers let through: the whole service, or only these
   * addresses. Compared with EasyList and EasyPrivacy in December 2026.
   */
  passes?: true | string[];
}

export const TRACKERS: Tracker[] = [
  {
    name: 'Google Analytics',
    kind: 'analytics',
    at: ['google-analytics.com', 'analytics.google.com', 'www.google.com/g/collect'],
  },
  { name: 'Adobe Analytics', kind: 'analytics', at: ['omtrdc.net', '2o7.net', 'demdex.net', 'everesttech.net'] },
  { name: 'Mixpanel', kind: 'analytics', at: ['mxpnl.com', 'mixpanel.com'] },
  { name: 'Amplitude', kind: 'analytics', at: ['cdn.amplitude.com', 'api.amplitude.com', 'api2.amplitude.com'] },
  {
    name: 'Segment',
    kind: 'analytics',
    at: ['cdn.segment.com', 'api.segment.io', 'cdn.segment.io'],
    passes: ['cdn.segment.com/analytics-next/', 'cdn.segment.com/v1/projects/'],
  },
  { name: 'Heap', kind: 'analytics', at: ['heapanalytics.com', 'heap-api.com'] },
  { name: 'PostHog', kind: 'analytics', at: ['i.posthog.com', 'app.posthog.com'] },
  { name: 'Yandex Metrica', kind: 'analytics', at: ['mc.yandex.ru', 'mc.yandex.com'] },
  { name: 'Chartbeat', kind: 'analytics', at: ['chartbeat.com', 'chartbeat.net'] },
  { name: 'comScore', kind: 'analytics', at: ['scorecardresearch.com'] },
  { name: 'Quantcast', kind: 'analytics', at: ['quantserve.com', 'quantcount.com'] },
  { name: 'Statcounter', kind: 'analytics', at: ['statcounter.com'] },
  { name: 'Pendo', kind: 'analytics', at: ['cdn.pendo.io', 'app.pendo.io', 'data.pendo.io'], passes: true },
  { name: 'RudderStack', kind: 'analytics', at: ['cdn.rudderlabs.com', 'rudderstack.com'] },
  { name: 'Matomo Cloud', kind: 'analytics', at: ['matomo.cloud'] },
  { name: 'Google Tag Manager', kind: 'tags', at: ['googletagmanager.com'] },
  { name: 'Tealium', kind: 'tags', at: ['tiqcdn.com', 'tealiumiq.com'], passes: true },
  { name: 'Adobe Tags', kind: 'tags', at: ['assets.adobedtm.com'], passes: true },
  {
    name: 'Google Ads',
    kind: 'ads',
    at: [
      'doubleclick.net',
      'googlesyndication.com',
      'googleadservices.com',
      'adservice.google.com',
      'www.google.com/ads',
      'www.google.com/pagead',
    ],
  },
  { name: 'Amazon Ads', kind: 'ads', at: ['amazon-adsystem.com'] },
  { name: 'Criteo', kind: 'ads', at: ['criteo.com', 'criteo.net'] },
  { name: 'Taboola', kind: 'ads', at: ['taboola.com'] },
  { name: 'Outbrain', kind: 'ads', at: ['outbrain.com'] },
  { name: 'Xandr', kind: 'ads', at: ['adnxs.com'] },
  { name: 'The Trade Desk', kind: 'ads', at: ['adsrvr.org'] },
  { name: 'Rubicon', kind: 'ads', at: ['rubiconproject.com'] },
  { name: 'PubMatic', kind: 'ads', at: ['pubmatic.com'] },
  { name: 'AdRoll', kind: 'ads', at: ['adroll.com'] },
  { name: 'Microsoft Ads', kind: 'ads', at: ['bat.bing.com', 'bat.bing.net'] },
  { name: 'LinkedIn Insight', kind: 'ads', at: ['snap.licdn.com', 'px.ads.linkedin.com', 'px4.ads.linkedin.com'] },
  { name: 'TikTok Pixel', kind: 'ads', at: ['analytics.tiktok.com'] },
  { name: 'Snap Pixel', kind: 'ads', at: ['sc-static.net', 'tr.snapchat.com'] },
  { name: 'Pinterest Tag', kind: 'ads', at: ['ct.pinterest.com', 's.pinimg.com/ct'] },
  { name: 'X Ads', kind: 'ads', at: ['static.ads-twitter.com', 'analytics.twitter.com', 't.co/i/adsct'] },
  { name: 'Reddit Pixel', kind: 'ads', at: ['alb.reddit.com', 'www.redditstatic.com/ads', 'pixel-config.reddit.com'] },
  { name: 'Quora Pixel', kind: 'ads', at: ['a.quora.com', 'q.quora.com'] },
  { name: 'Facebook Pixel', kind: 'social', at: ['connect.facebook.net', 'www.facebook.com/tr'] },
  { name: 'Hotjar', kind: 'replay', at: ['hotjar.com', 'hotjar.io'] },
  { name: 'Microsoft Clarity', kind: 'replay', at: ['clarity.ms'] },
  { name: 'FullStory', kind: 'replay', at: ['fullstory.com'] },
  { name: 'LogRocket', kind: 'replay', at: ['lr-ingest.io', 'lr-ingest.com', 'logrocket.io', 'cdn.logrocket.com'] },
  { name: 'Mouseflow', kind: 'replay', at: ['mouseflow.com'] },
  { name: 'Contentsquare', kind: 'replay', at: ['contentsquare.net'] },
  { name: 'Crazy Egg', kind: 'replay', at: ['crazyegg.com'] },
  {
    name: 'Optimizely',
    kind: 'experiments',
    at: ['cdn.optimizely.com', 'logx.optimizely.com'],
    passes: ['cdn.optimizely.com/js/'],
  },
  { name: 'VWO', kind: 'experiments', at: ['visualwebsiteoptimizer.com'], passes: true },
  { name: 'AB Tasty', kind: 'experiments', at: ['abtasty.com'] },
  {
    name: 'HubSpot',
    kind: 'marketing',
    at: [
      'js.hs-scripts.com',
      'js.hs-analytics.net',
      'js.hsadspixel.net',
      'track.hubspot.com',
      'js.hscollectedforms.net',
    ],
    passes: ['js.hs-scripts.com', 'js.hscollectedforms.net'],
  },
  { name: 'Marketo', kind: 'marketing', at: ['munchkin.marketo.net', 'mktoresp.com'] },
  { name: 'Pardot', kind: 'marketing', at: ['pi.pardot.com'] },
  { name: 'Klaviyo', kind: 'marketing', at: ['static.klaviyo.com', 'static-tracking.klaviyo.com'], passes: true },
  { name: '6sense', kind: 'marketing', at: ['6sc.co'] },
  { name: 'ZoomInfo', kind: 'marketing', at: ['ws.zoominfo.com'] },
  { name: 'Plausible', kind: 'cookieless', at: ['plausible.io'] },
  { name: 'Fathom', kind: 'cookieless', at: ['cdn.usefathom.com'] },
  { name: 'Simple Analytics', kind: 'cookieless', at: ['simpleanalyticscdn.com'] },
  { name: 'Umami', kind: 'cookieless', at: ['cloud.umami.is'] },
  { name: 'Cloudflare Web Analytics', kind: 'cookieless', at: ['static.cloudflareinsights.com'] },
  { name: 'Vercel Analytics', kind: 'cookieless', at: ['va.vercel-scripts.com'], passes: true },
  {
    name: 'Sentry',
    kind: 'errors',
    at: [
      'browser.sentry-cdn.com',
      'js.sentry-cdn.com',
      'ingest.sentry.io',
      'ingest.us.sentry.io',
      'ingest.de.sentry.io',
    ],
  },
  {
    name: 'Datadog',
    kind: 'errors',
    at: ['datadoghq-browser-agent.com', 'browser-intake-datadoghq.com', 'browser-intake-datadoghq.eu'],
  },
  { name: 'New Relic', kind: 'errors', at: ['js-agent.newrelic.com', 'nr-data.net'] },
  { name: 'Intercom', kind: 'chat', at: ['widget.intercom.io', 'js.intercomcdn.com'], passes: true },
  { name: 'Crisp', kind: 'chat', at: ['client.crisp.chat'], passes: true },
  { name: 'Tawk', kind: 'chat', at: ['embed.tawk.to'], passes: true },
  { name: 'OneTrust', kind: 'consent', at: ['cdn.cookielaw.org', 'onetrust.com'], passes: true },
  { name: 'Cookiebot', kind: 'consent', at: ['consent.cookiebot.com', 'consentcdn.cookiebot.com'], passes: true },
  { name: 'Didomi', kind: 'consent', at: ['sdk.privacy-center.org'], passes: true },
  { name: 'Usercentrics', kind: 'consent', at: ['usercentrics.eu'], passes: true },
  { name: 'TrustArc', kind: 'consent', at: ['consent.trustarc.com'], passes: true },
];

const byHost = new Map<string, { path: string; tracker: Tracker }[]>();
for (const tracker of TRACKERS) {
  for (const at of tracker.at) {
    const slash = at.indexOf('/');
    const host = slash === -1 ? at : at.slice(0, slash);
    const path = slash === -1 ? '' : at.slice(slash);
    byHost.set(host, [...(byHost.get(host) ?? []), { path, tracker }]);
  }
}

/** The known service behind an address, if any. */
export function trackerFor(url: URL): Tracker | undefined {
  const labels = url.hostname.toLowerCase().split('.');
  for (let i = 0; i < labels.length - 1; i++) {
    // "facebook.com/tr" is the pixel, and "facebook.com/tripadvisor" is a page.
    for (const { path, tracker } of byHost.get(labels.slice(i).join('.')) ?? [])
      if (`${url.pathname}/`.startsWith(`${path}/`)) return tracker;
  }
  return undefined;
}

/** Analytics that ad blockers stop even when it comes from the site's own address. */
const OWN_ADDRESS = ['/_vercel/insights/script.js', '/_vercel/speed-insights/script.js', '/gtag/js'];

/** Would a strict ad blocker (EasyList and EasyPrivacy) stop this request? */
export function isStoppedByAdBlockers(url: URL, home: URL): boolean {
  if (url.origin === home.origin) return OWN_ADDRESS.includes(url.pathname);
  const { passes, name } = trackerFor(url) ?? {};
  if (!name || passes === true) return false;
  // Facebook serves its login and share buttons from the same host in every language.
  if (/^\/[a-z]{2}_[A-Z]{2}\/sdk/.test(url.pathname) && url.hostname === 'connect.facebook.net') return false;
  return !passes?.some((address) => `${url.hostname}${url.pathname}`.startsWith(address));
}
