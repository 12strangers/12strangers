/** Finds a cookie banner and answers it. */

import type { ElementHandle, Frame, Page } from 'playwright-core';
import { CLOSE } from '../data/close.ts';
import {
  ACCEPT,
  BANNER_NAME,
  CONSENT_FRAMES,
  COOKIE,
  COOKIE_WORDS,
  COOKIES,
  FOOD,
  GLUE,
  GOODS,
  KNOWN_BANNERS,
  MORE_THAN_NECESSARY,
  NECESSARY,
  PLAIN_NO,
  PLAIN_YES,
  POLICY,
  PRIVACY,
  REJECT,
  SETTINGS,
  TOPIC,
} from '../data/consent.ts';
import { OFF_LIMITS } from '../data/denied.ts';
import type { OffLimits } from '../page/kit.ts';
import { ensureKit } from './kit-loader.ts';
import { maybe, number, path, record, target, text } from './shape.ts';
import type { ConsentChoice, TargetRef } from './types.ts';

export interface Banner {
  /** CSS path of the banner in its frame. */
  root: string;
  text: string;
  accept?: TargetRef;
  reject?: TargetRef;
  settings?: TargetRef;
  /** A button that is none of these. It may well be a "no" in words that nobody taught us. */
  unclear?: TargetRef;
  /** Share of the window it covers, from 0 to 1. */
  covers: number;
  frame: Frame;
}

interface Words {
  reject: string[];
  accept: string[];
  settings: string[];
  no: string[];
  yes: string[];
  glue: string[];
  close: string;
  necessary: string;
  more: string;
  topic: string;
  cookies: string;
  cookie: string;
  cookieWords: string;
  privacy: string;
  goods: string;
  food: string;
  bannerName: string;
  policy: string;
  offLimits: OffLimits;
  known: string[];
}

const WORDS: Words = {
  reject: REJECT,
  accept: ACCEPT,
  settings: SETTINGS,
  no: PLAIN_NO,
  yes: PLAIN_YES,
  glue: GLUE,
  close: CLOSE,
  necessary: NECESSARY,
  more: MORE_THAN_NECESSARY,
  topic: TOPIC,
  cookies: COOKIES,
  cookie: COOKIE,
  cookieWords: COOKIE_WORDS,
  privacy: PRIVACY,
  goods: GOODS,
  food: FOOD,
  bannerName: BANNER_NAME,
  policy: POLICY,
  offLimits: OFF_LIMITS,
  known: KNOWN_BANNERS,
};

type Found = Omit<Banner, 'frame'>;

const foundAs = record<Found>({
  root: path,
  text: text(300),
  accept: maybe(target),
  reject: maybe(target),
  settings: maybe(target),
  unclear: maybe(target),
  covers: number,
});

/**
 * Runs in the page. A banner is answered for real, so a box that only looks like
 * one is left alone: "Accept" can also be about an order or about somebody's request.
 */
function look(words: Words): Found | undefined {
  const kit = window.__12strangers;
  // A Persian half-space can be typed as a space, and Arabic keyboards give kaf and yeh different forms.
  const norm = (text: string): string =>
    kit.norm(text.replaceAll('\u200c', ' ').replaceAll('ك', 'ک').replaceAll('ي', 'ی'));
  const topic = new RegExp(words.topic, 'iu');
  const cookies = new RegExp(words.cookies, 'iu');
  const necessary = new RegExp(norm(words.necessary), 'u');
  const more = new RegExp(norm(words.more), 'u');
  const policy = new RegExp(words.policy, 'giu');
  const BUTTONS = 'button, a, [role="button"], input[type="button"], input[type="submit"], [tabindex="0"]';

  const buttonsIn = (root: Element): Element[] => {
    const scopes: (Element | ShadowRoot)[] = [root];
    if (root.shadowRoot) scopes.push(root.shadowRoot);
    return scopes
      .flatMap((scope) => [...scope.querySelectorAll(BUTTONS)])
      .filter((el) => kit.isVisible(el) && !kit.isOffLimits(el, words.offLimits));
  };
  // `<body class="cookies-open">` is not a banner.
  const parts = [...(document.body?.querySelectorAll('main, nav, [role="main"]') ?? [])];
  const isPage = (el: Element): boolean =>
    el === document.body || el === document.documentElement || parts.some((part) => el.contains(part));
  const textIn = (root: Element): string => {
    // innerText is what people can see. textContent would include hidden settings.
    // biome-ignore lint/performance/useDomNodeTextContent: the layout matters here
    const seen = (root as HTMLElement).innerText ?? '';
    return seen.trim() || (root.shadowRoot?.textContent ?? '').trim();
  };

  /** The boxes of widespread consent tools. Nothing else is ever in there. */
  const known = new Set(words.known.flatMap((selector) => kit.all(selector)));
  const isKnown = (el: Element): boolean => known.has(el) || [...known].some((box) => box.contains(el));

  const wordsIn = (label: string): string[] => label.match(/[\p{L}\p{M}]+/gu) ?? [];
  const everything = [words.reject, words.accept, words.settings, words.no, words.yes, words.glue].flat().map(norm);
  const vocabulary = new Set(everything.flatMap(wordsIn));
  const others = [new RegExp(norm(words.cookieWords), 'u'), necessary];
  // Some scripts write one word right after the other, so there we take out what we know, the longest first.
  const unspaced = /[\p{scx=Han}\p{scx=Hira}\p{scx=Kana}\p{scx=Hang}\p{scx=Thai}]/u;
  const pieces = everything.filter((piece) => unspaced.test(piece)).sort((a, b) => b.length - a.length);
  const isUnderstood = (label: string): boolean => {
    let rest = label;
    if (unspaced.test(label)) for (const piece of pieces) rest = rest.replaceAll(piece, ' ');
    return wordsIn(rest).every((word) => vocabulary.has(word) || others.some((known) => known.test(word)));
  };

  const matcher = (phrases: string[], alone: string[] = []) => {
    const whole = new Set(alone.map(norm));
    const exact = new Set(phrases.map(norm));
    // Longer phrases may sit inside a longer label: "Use necessary cookies only".
    const loose = [...exact].filter((p) => p.includes(' ') || /[\u0250-\uffff]/.test(p));
    return (el: Element, isSure: boolean): boolean => {
      const name = norm(kit.nameOf(el))
        .replaceAll('’', "'")
        .replace(/[.!›»→]+$/, '')
        .trim();
      if (!name || name.length > 70) return false;
      if (exact.has(name) || whole.has(name)) return true;
      // "Only necessary" can also start "Only necessary and analytics cookies".
      const fits = (phrase: string): boolean => !necessary.test(phrase) || !more.test(name);
      const isInside =
        loose.some((p) => name.includes(p) && fits(p)) ||
        // A single word counts wherever it stands: "Alle Cookies ablehnen".
        [...exact].some((p) => p.length > 3 && ` ${name} `.includes(` ${p} `) && fits(p));
      return isInside && (isSure || isUnderstood(name));
    };
  };
  const saysNo = matcher(words.reject, words.no);
  const isAccept = matcher(words.accept, words.yes);
  // "Accept necessary cookies" is a no.
  const isReject = (el: Element, isSure: boolean): boolean => {
    if (saysNo(el, isSure)) return true;
    const name = norm(kit.nameOf(el));
    return isAccept(el, isSure) && necessary.test(name) && !more.test(name);
  };
  const isSettings = matcher(words.settings);
  const close = new RegExp(words.close, 'i');
  /** A link leads to more text, and a cross closes the box. Every other button is something to choose. */
  const isChoice = (el: Element): boolean => {
    const name = kit.nameOf(el).trim();
    const leaves = el.localName === 'a' && !/^(#|javascript:|$)/i.test(el.getAttribute('href') ?? '');
    return el.matches('button, a, input, [role="button"]') && !leaves && /\p{L}{2}/u.test(name) && !close.test(name);
  };

  const candidates = new Set<Element>();
  for (const el of kit.all(
    'dialog[open], [role="dialog"], [role="alertdialog"], [id*="cookie" i], [class*="cookie" i], [id*="consent" i], [class*="consent" i], [aria-label*="cookie" i]',
  ))
    if (!isPage(el)) candidates.add(el);
  for (const el of document.body?.querySelectorAll(':scope > *, :scope > * > *, :scope > * > * > *') ?? []) {
    const position = getComputedStyle(el).position;
    if ((position === 'fixed' || position === 'sticky') && !isPage(el)) candidates.add(el);
  }
  for (const el of known) candidates.add(el);

  const cookie = new RegExp(words.cookie, 'iu');
  const privacy = new RegExp(words.privacy, 'iu');
  const goods = new RegExp(words.goods, 'iu');
  const food = new RegExp(words.food, 'iu');
  const bannerName = new RegExp(words.bannerName, 'i');
  const isInFront = (el: Element): boolean =>
    el.matches('dialog, [role="dialog"], [role="alertdialog"]') || /fixed|sticky/.test(getComputedStyle(el).position);
  /** A name alone proves little: `cookie-order` can be a row in the list of a bakery. */
  const isNamed = (el: Element): boolean => {
    const label = (el.getAttribute('aria-label') ?? '').trim();
    const names = [el.id, el.getAttribute('class') ?? '', label];
    return (/^cookies?$/i.test(label) || names.some((name) => bannerName.test(name))) && isInFront(el);
  };
  /** "Accept all cookies" says it all, wherever it stands. "Accept 24 cookies" is an order. */
  const saysCookies = (el: Element): boolean => {
    const name = kit.nameOf(el);
    return cookie.test(name) && !/\p{N}/u.test(name) && (isAccept(el, false) || isReject(el, false));
  };
  const isAboutData = (el: Element, about: string): boolean =>
    !goods.test(about) &&
    (cookies.test(about) ||
      (cookie.test(about) && (privacy.test(about) || (!food.test(about) && isInFront(el)))) ||
      isNamed(el) ||
      buttonsIn(el).some(saysCookies));

  let best: { el: Element; size: number } | undefined;
  for (const el of candidates) {
    const said = textIn(el);
    if (said.length < 10 || said.length > 6000) continue;
    const isSure = isKnown(el);
    const about = said.normalize('NFC').replace(policy, '');
    if (!(isSure ? topic.test(about) : isAboutData(el, about))) continue;
    if (!buttonsIn(el).some((b) => isAccept(b, isSure) || isReject(b, isSure))) continue;
    if (!best || said.length < best.size) best = { el, size: said.length };
  }
  if (!best) return undefined;

  // The smallest match may hold only one of the buttons. The others are in the same box, not anywhere on the page.
  let root = best.el;
  for (let el = root.parentElement; el && !isPage(el) && textIn(el).length <= best.size + 400; el = el.parentElement) {
    const isBox = candidates.has(el) || /fixed|sticky/.test(getComputedStyle(el).position);
    if (isBox && buttonsIn(el).length > buttonsIn(root).length) root = el;
  }

  const buttons = [...buttonsIn(best.el), ...buttonsIn(root)];
  const isSure = isKnown(best.el);
  const isNo = (el: Element): boolean => isReject(el, isSure);
  const isYes = (el: Element): boolean => isAccept(el, isSure) && !isNo(el);
  const isMore = (el: Element): boolean => isSettings(el, isSure) && !isNo(el) && !isYes(el);
  const pick = (test: (el: Element) => boolean): TargetRef | undefined => {
    const el = buttons.find(test);
    return el
      ? { selector: kit.pathOf(el), role: kit.roleOf(el), name: kit.nameOf(el), html: kit.tagOf(el) }
      : undefined;
  };
  const reject = pick(isNo);
  const accept = pick(isYes);
  const settings = pick(isMore);
  const unclear = pick((el) => isChoice(el) && !isNo(el) && !isYes(el) && !isMore(el));
  const box = root.getBoundingClientRect();
  const w = Math.max(0, Math.min(box.right, innerWidth) - Math.max(box.left, 0));
  const h = Math.max(0, Math.min(box.bottom, innerHeight) - Math.max(box.top, 0));
  return {
    root: kit.pathOf(root),
    text: textIn(root).replace(/\s+/g, ' ').slice(0, 2000),
    ...(accept ? { accept } : {}),
    ...(reject ? { reject } : {}),
    ...(settings ? { settings } : {}),
    ...(unclear ? { unclear } : {}),
    covers: (w * h) / (innerWidth * innerHeight),
  };
}

export async function findBanner(page: Page): Promise<Banner | undefined> {
  const frames = [
    page.mainFrame(),
    ...page.frames().filter((f) => f !== page.mainFrame() && CONSENT_FRAMES.test(f.url())),
  ];
  for (const frame of frames.slice(0, 6)) {
    try {
      await ensureKit(frame);
      const found = await frame.evaluate(look, WORDS);
      if (found) return { ...foundAs(found), frame };
    } catch {
      // A frame can disappear while we look at it.
    }
  }
  return undefined;
}

/** `covered`: something lies on top of the button. `lost`: it is gone, or it is not the same button any more. */
export type Pressed = 'pressed' | 'covered' | 'lost';

/**
 * Presses one of the banner's buttons with a real click. The page can still send
 * things at this moment, so nothing but this very button may ever get the click.
 */
export async function pressInBanner({ frame }: Banner, target: TargetRef): Promise<Pressed> {
  try {
    const found = await frame.evaluateHandle((wanted) => {
      const kit = window.__12strangers;
      const el = kit.find(wanted.selector);
      return el && kit.roleOf(el) === wanted.role && kit.nameOf(el) === wanted.name ? el : null;
    }, target);
    const button = found.asElement();
    if (!button) return 'lost';
    const isDone = await button.click({ timeout: 2500, noWaitAfter: true }).then(
      () => true,
      () => false,
    );
    return isDone ? 'pressed' : await pressAnyway(button);
  } catch {
    return 'lost';
  }
}

/** Some buttons never stand still, and a busy computer is slow to notice that they do. People press them anyway. */
async function pressAnyway(button: ElementHandle<Element>): Promise<Pressed> {
  const guard = await button.evaluateHandle((el) => {
    const state = { hit: false };
    const types = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click'];
    const check = (event: Event): void => {
      if (event.composedPath().includes(el)) state.hit ||= event.type === 'click';
      else {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    for (const type of types) addEventListener(type, check, { capture: true });
    const stop = (): boolean => {
      for (const type of types) removeEventListener(type, check, { capture: true });
      return state.hit;
    };
    return { stop };
  });
  await button.click({ force: true, timeout: 1500, noWaitAfter: true });
  // A page that starts again after the answer has got it.
  const isHit = await guard.evaluate(({ stop }) => stop()).catch(() => true);
  return isHit ? 'pressed' : 'covered';
}

/** Answers the banner the way normal visitors were told to. Returns what is still on the page. */
export async function answerBanner(page: Page, choice: ConsentChoice): Promise<{ asked: boolean; left?: Banner }> {
  const banner = await findBanner(page);
  if (!banner) return { asked: false };
  const target = choice === 'accept' ? banner.accept : choice === 'decline' ? banner.reject : undefined;
  if (!target || (await pressInBanner(banner, target)) !== 'pressed') return { asked: true, left: banner };
  await page.waitForTimeout(300);
  const left = await findBanner(page);
  return left ? { asked: true, left } : { asked: true };
}
