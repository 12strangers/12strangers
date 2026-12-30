import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { isStoppedByAdBlockers, TRACKERS, trackerFor } from '../../src/data/trackers.ts';

const HOME = new URL('https://www.bakery.example/');
const nameFor = (address: string): string | undefined => trackerFor(new URL(address))?.name;
const isStopped = (address: string, home = HOME): boolean => isStoppedByAdBlockers(new URL(address), home);

describe('trackerFor', () => {
  it('knows a service by its address', () => {
    for (const [name, address] of [
      ['Google Analytics', 'https://www.google-analytics.com/g/collect?v=2'],
      ['Google Analytics', 'https://region1.google-analytics.com/g/collect'],
      ['Google Analytics', 'https://www.google.com/g/collect?v=2'],
      ['Google Ads', 'https://www.google.com/pagead/1p-user-list/1/'],
      ['Google Ads', 'https://www.google.com/ads/ga-audiences?t=sr'],
      ['Google Ads', 'https://stats.g.doubleclick.net/dc.js'],
      ['Google Tag Manager', 'https://www.googletagmanager.com/gtm.js?id=GTM-1'],
      ['Facebook Pixel', 'https://www.facebook.com/tr/?id=1&ev=PageView'],
      ['Facebook Pixel', 'https://www.facebook.com/tr?id=1&ev=PageView'],
      ['Pinterest Tag', 'https://s.pinimg.com/ct/core.js'],
      ['X Ads', 'https://t.co/i/adsct?bci=3'],
      ['Reddit Pixel', 'https://www.redditstatic.com/ads/pixel.js'],
      ['Sentry', 'https://o123.ingest.us.sentry.io/api/1/envelope/'],
    ] as const)
      assert.equal(nameFor(address), name, address);
  });

  it('does not take a page of the same company for a tracker', () => {
    for (const address of [
      'https://www.facebook.com/tripadvisor',
      'https://www.facebook.com/trains',
      'https://www.google.com/adsense/start/',
      'https://www.google.com/maps/embed?pb=1',
      'https://www.google.com/recaptcha/api.js',
      'https://s.pinimg.com/ctx/logo.png',
      'https://www.redditstatic.com/adsfaq.html',
      'https://t.co/i/adsctest',
    ])
      assert.equal(nameFor(address), undefined, address);
  });

  it('is not fooled by a name that only ends the same way', () => {
    assert.equal(nameFor('https://notclarity.ms/tag.js'), undefined);
    assert.equal(nameFor('https://clarity.ms.bakery.example/tag.js'), undefined);
    assert.equal(nameFor('https://www.bakery.example/?u=clarity.ms'), undefined);
    assert.equal(nameFor('http://localhost:3000/analytics.js'), undefined);
  });
});

describe('isStoppedByAdBlockers', () => {
  // Compared with EasyList and EasyPrivacy of December 28, 2026.
  it('stops what the lists stop', () => {
    for (const address of [
      'https://www.googletagmanager.com/gtag/js?id=G-1',
      'https://www.google-analytics.com/analytics.js',
      'https://connect.facebook.net/en_US/fbevents.js',
      'https://static.hotjar.com/c/hotjar-1.js?sv=6',
      'https://www.clarity.ms/tag/abc',
      'https://cdn.segment.com/analytics.js/v1/abc/analytics.min.js',
      'https://js.sentry-cdn.com/abc.min.js',
      'https://browser.sentry-cdn.com/8.0.0/bundle.min.js',
      'https://us.i.posthog.com/static/array.js',
      'https://cdn.mxpnl.com/libs/mixpanel-2-latest.min.js',
      'https://js.hs-analytics.net/analytics/1/2.js',
      'https://cdn.optimizely.com/public/1/s/snippet.js',
      'https://logx.optimizely.com/v1/events',
      'https://static.cloudflareinsights.com/beacon.min.js',
      'https://plausible.io/js/script.js',
      'https://cdn.usefathom.com/script.js',
      'https://cdn.amplitude.com/libs/analytics-browser-2.0.0-min.js.gz',
      'https://snap.licdn.com/li.lms-analytics/insight.min.js',
      'https://analytics.tiktok.com/i18n/pixel/events.js?sdkid=1',
      'https://bat.bing.com/bat.js',
      'https://munchkin.marketo.net/munchkin.js',
      'https://cdn.logrocket.com/LogRocket.min.js',
      'https://cdn.heapanalytics.com/js/heap-1.js',
      'https://bam.nr-data.net/1/abc',
      'https://cloud.umami.is/script.js',
      'https://mc.yandex.ru/metrika/tag.js',
      'https://securepubads.g.doubleclick.net/tag/js/gpt.js',
    ])
      assert.equal(isStopped(address), true, address);
  });

  it('lets through what the lists let through', () => {
    for (const address of [
      'https://connect.facebook.net/en_US/sdk.js',
      'https://connect.facebook.net/de_DE/sdk.js#xfbml=1',
      'https://cdn.segment.com/analytics-next/bundles/a.js',
      'https://cdn.segment.com/v1/projects/abc/settings',
      'https://js.hs-scripts.com/1.js',
      'https://widget.intercom.io/widget/abc',
      'https://cdn.optimizely.com/js/1.js',
      'https://js.stripe.com/v3/',
      'https://challenges.cloudflare.com/turnstile/v0/api.js',
      'https://va.vercel-scripts.com/v1/script.js',
      'https://cdn.cookielaw.org/scripttemplates/otSDKStub.js',
      'https://consent.cookiebot.com/uc.js',
      'https://tags.tiqcdn.com/utag/acme/main/prod/utag.js',
      'https://assets.adobedtm.com/abc/launch-1.min.js',
      'https://cdn.pendo.io/agent/static/abc/pendo.js',
      'https://dev.visualwebsiteoptimizer.com/j.php?a=1',
      'https://static.klaviyo.com/onsite/js/klaviyo.js',
      'https://client.crisp.chat/l.js',
      'https://embed.tawk.to/abc/default',
    ])
      assert.equal(isStopped(address), false, address);
  });

  it("only stops the best known files on the site's own address", () => {
    for (const path of ['/_vercel/insights/script.js', '/_vercel/speed-insights/script.js', '/gtag/js?id=G-1'])
      assert.equal(isStopped(`https://www.bakery.example${path}`), true, path);
    for (const path of ['/ads.js', '/analytics.js', '/js/tracking.js', '/_vercel/image?url=a', '/gtag/jsx'])
      assert.equal(isStopped(`https://www.bakery.example${path}`), false, path);
    // Somebody else's address with the same path is something else.
    assert.equal(isStopped('https://cdn.example/_vercel/insights/script.js'), false);
  });

  it('does not stop a site from loading its own files, whoever owns it', () => {
    const plausible = new URL('https://plausible.io/');
    assert.equal(isStopped('https://plausible.io/js/app.js', plausible), false);
  });
});

describe('the map of trackers', () => {
  it('has every service and every address once', () => {
    const names = TRACKERS.map((tracker) => tracker.name);
    assert.deepEqual(names, [...new Set(names)]);
    const all = TRACKERS.flatMap((tracker) => tracker.at);
    assert.deepEqual(all, [...new Set(all)]);
    // "cdn.heap.com" says nothing new next to "heap.com".
    const hosts = all.filter((at) => !at.includes('/'));
    assert.deepEqual(
      all.filter((at) => hosts.some((host) => at !== host && (at.split('/')[0] ?? '').endsWith(`.${host}`))),
      [],
    );
  });

  it('has addresses that can match, and exceptions that belong to their service', () => {
    for (const { name, at, passes } of TRACKERS) {
      assert.ok(name.trim() && at.length > 0, name);
      for (const address of at) {
        assert.match(address, /^[a-z\d-]+(\.[a-z\d-]+)+(\/[\w/-]*[\w-])?$/, address);
        assert.equal(nameFor(`https://${address}`), name, address);
      }
      if (Array.isArray(passes))
        for (const address of passes) assert.equal(nameFor(`https://${address}`), name, address);
    }
  });
});
