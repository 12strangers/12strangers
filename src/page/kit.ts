/**
 * Runs inside the visited page.
 *
 * `installKit` is turned into source text and injected, so it must not use
 * anything from outside its own body. Every other in-page function can then use
 * the kit through `window.__12strangers`.
 */

import type { Effect, EffectKind, PlannedStep, Snapshot, TextLine } from '../core/types.ts';

/** What nobody presses. Both are the source of a regular expression. */
export interface OffLimits {
  /** For everything that is written on a control. */
  names: string;
  /** For the code of a control that shows nothing but an icon. */
  icons: string;
}

export interface PlanOptions {
  max: number;
  offLimits: OffLimits;
  /** CSS paths of areas to stay out of, such as a cookie banner. */
  avoid: string[];
}

export interface Located {
  found: boolean;
  x: number;
  y: number;
  covered: boolean;
  coveredBy?: string;
  /** Switched off for the moment, and the page shows that. */
  isOff: boolean;
  /** Pushed off the screen, to a place where no scrolling leads. */
  isOutside: boolean;
  box?: { x: number; y: number; w: number; h: number };
}

export interface WatchResult extends Effect {
  words: number;
  /** Not a word and not a picture is left. */
  isEmpty: boolean;
  /** Text that should have come and is nowhere to be seen. */
  missed: string[];
  /** Text that should have gone and is still there. */
  stale: string[];
}

/** Frozen, so a page cannot put functions of its own in place of these. */
export interface Kit {
  /** Milliseconds after navigation when a first piece of text could be read. */
  readonly firstText: number | undefined;
  /** Time of the last change to the document. */
  readonly lastChange: number;
  /** While true, the page cannot send anything that may change something. */
  handsOff: boolean;
  /** The user said that writing is fine, even while hands are off. */
  allowWrites: boolean;
  /** Text containers that change on their own, such as tickers and clocks. */
  readonly restless: Set<string>;
  norm(text: string): string;
  pathOf(el: Element): string;
  find(path: string): Element | null;
  nameOf(el: Element): string;
  roleOf(el: Element): string;
  tagOf(el: Element): string;
  isVisible(el: Element): boolean;
  isOffLimits(el: Element, offLimits: OffLimits): boolean;
  canFocus(el: Element): boolean;
  all(selector: string): Element[];
  topAt(x: number, y: number): Element | null;
  /** Like `Node.contains`, but it also looks through components and what was put into their slots. */
  contains(outer: Element, inner: Element): boolean;
  describe(el: Element | null): string;
  lines(): TextLine[];
  /** From now on, what is written in here does not belong to the page, unless there is nothing else to read. */
  leaveOut(path: string): void;
  countWords(text: string): number;
  snapshot(): Snapshot;
  scan(): Promise<void>;
  plan(options: PlanOptions): PlannedStep[];
  /** A control that has become dangerous since it was planned counts as gone. */
  locate(step: PlannedStep, offLimits: OffLimits): Located;
  noteRestless(ms: number): Promise<string[]>;
  watch(step: PlannedStep | undefined): void;
  changed(): boolean;
  /** Says what happened since `watch`, and what of the text that a normal visitor gets and loses. */
  stopWatch(added?: string[], removed?: string[]): WatchResult;
}

declare global {
  interface Window {
    __12strangers: Kit;
  }
}

export function installKit(): void {
  if (Object.hasOwn(window, '__12strangers')) return;

  const LIVE = '[aria-live]:not([aria-live="off"]), [role="status"], [role="alert"], [role="log"], output';
  const DIALOG = 'dialog[open], [role="dialog"], [role="alertdialog"], [popover]';
  const SEMANTIC =
    'a[href], button, input, select, textarea, label, summary, audio, video, iframe, [role="button"], [role="link"], [role="tab"], [role="checkbox"], [role="radio"], [role="switch"], [role="menuitem"], [role="option"], [role="slider"], [contenteditable=""], [contenteditable="true"]';
  const STATE = [
    'aria-expanded',
    'aria-selected',
    'aria-pressed',
    'aria-checked',
    'aria-current',
    'open',
    'data-state',
  ];

  // Pseudo-translated text uses accents and a middle dot for padding. Removing
  // both makes it comparable with the original again.
  const norm = (text: string): string =>
    text
      .normalize('NFD')
      .replace(/[\u0300-\u036f\u00b7]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  const roots = (): (Document | ShadowRoot)[] => {
    const found: (Document | ShadowRoot)[] = [document];
    for (let i = 0; i < found.length && found.length < 200; i++) {
      const root = found[i];
      if (!root) break;
      for (const el of root.querySelectorAll('*')) if (el.shadowRoot) found.push(el.shadowRoot);
    }
    return found;
  };

  const all = (selector: string): Element[] => roots().flatMap((root) => [...root.querySelectorAll(selector)]);

  /** Where children stand among their twins. Kept while many paths are made at once, or a long list takes minutes. */
  let places: Map<Node, Map<Element, string>> | undefined;
  const placeOf = (node: Element): string => {
    const parent = node.parentNode as (ParentNode & Node) | null;
    if (!parent) return '';
    const known = places?.get(parent);
    if (known) return known.get(node) ?? '';
    const total = new Map<string, number>();
    for (const { localName } of parent.children) total.set(localName, (total.get(localName) ?? 0) + 1);
    const count = new Map<string, number>();
    const found = new Map<Element, string>();
    for (const child of parent.children) {
      const nth = (count.get(child.localName) ?? 0) + 1;
      count.set(child.localName, nth);
      if ((total.get(child.localName) ?? 0) > 1) found.set(child, `:nth-of-type(${nth})`);
    }
    places?.set(parent, found);
    return found.get(node) ?? '';
  };

  /** Starts at the body, at an id or at the root of a component, so that it fits this element and no other. */
  const pathOf = (el: Element): string => {
    const parts: string[] = [];
    for (let node = el; ; ) {
      if (node === document.body || node === document.documentElement) {
        parts.unshift(node.localName);
        break;
      }
      const root = node.getRootNode() as Document | ShadowRoot;
      const id = node.getAttribute('id') ?? '';
      const stable =
        /^[A-Za-z][\w-]{0,60}$/.test(id) &&
        !/\d{3,}|^(radix|headlessui|react-aria|mui)/.test(id) &&
        root.querySelectorAll(`#${CSS.escape(id)}`).length === 1;
      parts.unshift(stable ? `#${CSS.escape(id)}` : CSS.escape(node.localName) + placeOf(node));
      if (!stable && node.parentElement) {
        node = node.parentElement;
        continue;
      }
      if (!(root instanceof ShadowRoot)) break;
      if (!stable) parts.unshift(':host');
      return `${pathOf(root.host)} >>> ${parts.join(' > ')}`;
    }
    return parts.join(' > ');
  };

  const find = (path: string): Element | null => {
    let scope: Document | ShadowRoot | null = document;
    let el: Element | null = null;
    try {
      for (const part of path.split(' >>> ')) {
        el = scope?.querySelector(part) ?? null;
        scope = el?.shadowRoot ?? null;
      }
    } catch {
      return null;
    }
    return el;
  };

  const seen = new WeakMap<Element, { at: number; visible: boolean }>();
  const isVisible = (el: Element): boolean => {
    const now = performance.now();
    const known = seen.get(el);
    if (known && now - known.at < 50) return known.visible;
    let visible = el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    if (visible) {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      visible = style.display === 'contents' || (box.width > 1 && box.height > 1);
    }
    seen.set(el, { at: now, visible });
    return visible;
  };

  const shorten = (text: string, max: number): string => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

  /** What is inside of an element on the screen. A component shows its own parts, and a slot shows what it was given. */
  const insideOf = (el: Element): Iterable<Node> => {
    if (el.shadowRoot) return el.shadowRoot.childNodes;
    const given = el instanceof HTMLSlotElement ? el.assignedNodes({ flatten: true }) : [];
    return given.length > 0 ? given : el.childNodes;
  };

  const textOf = (el: Element): string => {
    let out = '';
    const visit = (node: Node): void => {
      if (out.length > 300) return;
      if (node.nodeType === Node.TEXT_NODE) {
        out += (node as Text).data;
      } else if (node instanceof Element) {
        if (/^(script|style|noscript|template)$/.test(node.localName)) return;
        if (node.getAttribute('aria-hidden') === 'true') return;
        if (node instanceof HTMLImageElement) out += ` ${node.alt} `;
        const label = node.getAttribute('aria-label');
        if (label && node !== el) out += ` ${label} `;
        else if (node.localName === 'svg') out += ` ${node.querySelector('title')?.textContent ?? ''} `;
        else {
          const display = getComputedStyle(node).display;
          if (display === 'none') return;
          for (const child of insideOf(node)) visit(child);
          if (!display.startsWith('inline') && display !== 'contents') out += ' ';
        }
      }
    };
    visit(el);
    return out.replace(/\s+/g, ' ').trim();
  };

  const nameOf = (el: Element): string => {
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const root = el.getRootNode() as Document | ShadowRoot;
      const text = by
        .split(/\s+/)
        .map((id) => root.querySelector(`#${CSS.escape(id)}`)?.textContent ?? '')
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();
      if (text) return shorten(text, 80);
    }
    const label = el.getAttribute('aria-label')?.trim();
    if (label) return shorten(label, 80);
    if (el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement) {
      const labels = [...(el.labels ?? [])].map(textOf).join(' ').trim();
      if (labels) return shorten(labels, 80);
      if (el instanceof HTMLInputElement && /^(button|submit|reset)$/.test(el.type) && el.value)
        return shorten(el.value, 80);
      return shorten(el.getAttribute('title') ?? el.getAttribute('placeholder') ?? '', 80);
    }
    if (el instanceof HTMLImageElement) return shorten(el.alt || el.title, 80);
    return shorten(textOf(el) || (el.getAttribute('title') ?? ''), 80);
  };

  /** What people read, without the invisible letters that take a word apart, and `deleteAll` as two words. */
  const readable = (text: string): string =>
    text
      .normalize('NFKC')
      .replace(/\p{Cf}/gu, '')
      .replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
      .replace(/\s+/g, ' ')
      .trim();
  const patterns = new Map<string, RegExp>();
  const isLike = (source: string, text: string): boolean => {
    const pattern = patterns.get(source) ?? new RegExp(source, 'iu');
    patterns.set(source, pattern);
    return pattern.test(text);
  };
  /** Asks for everything that is written on it, because the name alone can hide what people see. */
  const isOffLimits = (el: Element, { names, icons }: OffLimits): boolean => {
    const said = [nameOf(el), textOf(el).slice(0, 200), el.getAttribute('title') ?? ''].map(readable);
    if (said.some((text) => isLike(names, text))) return true;
    const isIcon = !said.some((text) => /[\p{L}\p{N}]/u.test(text));
    return isIcon && isLike(icons, readable(el.outerHTML.slice(0, 2000)));
  };

  const roleOf = (el: Element): string => {
    const role = el.getAttribute('role')?.trim().split(/\s+/)[0];
    if (role) return role;
    if (el instanceof HTMLInputElement) {
      if (/^(button|submit|reset|image)$/.test(el.type)) return 'button';
      if (/^(checkbox|radio)$/.test(el.type)) return el.type;
      return 'field';
    }
    switch (el.localName) {
      case 'button':
      case 'summary':
        return 'button';
      case 'a':
        return el.hasAttribute('href') ? 'link' : 'clickable';
      case 'select':
      case 'textarea':
        return 'field';
      case 'img':
        return 'image';
      default:
        return 'clickable';
    }
  };

  const tagOf = (el: Element): string => {
    const attributes = [...el.attributes]
      .filter((a) => !/^(style|d|srcset|sizes|data-astro|data-v-)/.test(a.name))
      .map((a) => (a.value === '' ? a.name : `${a.name}="${shorten(a.value.replace(/\?.*$/, ''), 40)}"`));
    return shorten(`<${[el.localName, ...attributes].join(' ')}>`, 160);
  };

  const canFocus = (el: Element): boolean =>
    el instanceof HTMLElement && el.tabIndex >= 0 && !(el as HTMLButtonElement).disabled;

  const topAt = (x: number, y: number): Element | null => {
    let el = document.elementFromPoint(x, y);
    while (el?.shadowRoot) {
      const inner = el.shadowRoot.elementFromPoint(x, y);
      if (!inner || inner === el) break;
      el = inner;
    }
    return el;
  };

  const contains = (outer: Element, inner: Element): boolean => {
    let node: Node | null = inner;
    while (node) {
      if (node === outer) return true;
      node = node instanceof ShadowRoot ? node.host : ((node as Element).assignedSlot ?? node.parentNode);
    }
    return false;
  };

  const describe = (el: Element | null): string => {
    if (!el) return 'something outside the page';
    let node: Element | null = el;
    while (node && node !== document.body) {
      const position: string = getComputedStyle(node).position;
      if (position === 'fixed' || position === 'sticky' || node.matches(DIALOG)) break;
      node = node.parentElement;
    }
    const target = node && node !== document.body ? node : el;
    return `${tagOf(target)} ${shorten(textOf(target), 60)}`.trim();
  };

  const countWords = (text: string): number => {
    let count = 0;
    for (const part of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(text.slice(0, 200_000)))
      if (part.isWordLike) count++;
    return count;
  };

  /** The closest element that starts its own line. Every control counts, even when it sits in a row. */
  const blockFor = (el: Element): Element => {
    let node = el;
    while (node.parentElement) {
      if (node.matches('button, summary, label, [role="button"], [role="tab"], [role="link"]')) break;
      const { display } = getComputedStyle(node);
      if (node.localName !== 'font' && !display.startsWith('inline')) break;
      if (node.localName === 'a' && display !== 'inline') break;
      node = node.parentElement;
    }
    return node;
  };

  /** Visible text, grouped by the block that holds it, so inline wrappers do not matter. */
  const lines = (except?: Element | null): TextLine[] => {
    const blocks = new Map<Element, string>();
    const blockOf = new Map<Element, Element>();
    const holder = (el: Element): Element => {
      const known = blockOf.get(el);
      if (known) return known;
      const node = blockFor(el);
      blockOf.set(el, node);
      return node;
    };
    let budget = 60_000;
    for (const root of roots()) {
      const walker = document.createTreeWalker(
        root === document ? (document.body ?? document) : root,
        NodeFilter.SHOW_TEXT,
      );
      while (walker.nextNode() && budget-- > 0) {
        const node = walker.currentNode as Text;
        if (!/\S/.test(node.data)) continue;
        const parent = node.parentElement;
        if (!parent || /^(script|style|noscript|template|textarea|title)$/.test(parent.localName)) {
          // Without JavaScript the browser renders noscript content as normal elements.
          if (parent?.localName !== 'noscript' || parent.childElementCount > 0) continue;
        }
        if (!parent || !isVisible(parent)) continue;
        const block = holder(parent);
        blocks.set(block, `${blocks.get(block) ?? ''}${node.data}`);
        if (blocks.size > 3000) break;
      }
    }
    const out: TextLine[] = [];
    places = new Map();
    for (const [block, raw] of blocks) {
      const text = raw.replace(/\s+/g, ' ').trim();
      if (!text || (except && contains(except, block))) continue;
      out.push({
        text: shorten(text, 400),
        at: pathOf(block),
        heading: block.closest('h1, h2, h3, h4, h5, h6, [role="heading"]') !== null,
      });
    }
    places = undefined;
    return out;
  };

  /** Where a cookie banner stands that nobody answers. */
  let aside: string | undefined;
  const leftOut = (): Element | null => (aside === undefined ? null : find(aside));
  const leaveOut = (path: string): void => {
    aside = lines(find(path)).length > 0 ? path : undefined;
  };

  /** What was on the page before the scan, when the scan made it longer. */
  let early: WeakSet<Element> | undefined;
  /** One more item of a list that never ends. How many of them people get depends on the moment, so nobody misses it. */
  const isMore = (path: string): boolean => {
    for (let el = early && find(path); el && !early?.has(el); el = el.parentElement) {
      const { parentElement: list, localName, className } = el;
      if (list && early?.has(list))
        return (
          [...list.children]
            .slice(0, 12)
            .filter((c) => early?.has(c) && c.matches(localName) && c.className === className).length > 1
        );
    }
    return false;
  };

  /** Text in slides that take turns with the one on the screen. Whoever waits a moment can read it as well. */
  const nextSlides = (): string[] => {
    const shows = (el: Element): boolean => el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const slides: Element[] = [];
    for (const parent of all('*')) {
      if (parent.childElementCount < 2 || !shows(parent)) continue;
      const kinds = new Map<string, Element[]>();
      for (const child of parent.children) {
        const kind = `${child.localName}.${child.classList[0]}`;
        const twins = kinds.get(kind);
        if (twins) twins.push(child);
        else kinds.set(kind, [child]);
      }
      for (const twins of kinds.values()) {
        if (twins.length < 2) continue;
        const [open, ...more] = twins.filter(shows);
        if (!open || more.length > 0) continue;
        const a = open.getBoundingClientRect();
        for (const twin of twins) {
          const b = twin.getBoundingClientRect();
          const isBehind = Math.abs(a.x - b.x) < b.width / 2 && Math.abs(a.y - b.y) < b.height / 2;
          if (twin !== open && (b.width === 0 || isBehind)) slides.push(twin);
        }
      }
    }
    return slides
      .flatMap((el) => [el, ...el.querySelectorAll('*')])
      .slice(0, 4000)
      .flatMap((el) =>
        [...el.childNodes].filter((node) => node instanceof Text).map((node) => shorten(node.data, 400)),
      );
  };

  /** Pictures, films and drawings that are large enough to be content. */
  const countMedia = (): number =>
    all('img, video, canvas, svg, iframe').filter((el) => {
      const box = el.getBoundingClientRect();
      return box.width >= 80 && box.height >= 80 && isVisible(el);
    }).length;

  const snapshot = (): Snapshot => {
    const banner = leftOut();
    const now = lines(banner);
    const here = new Set(now.map((line) => line.at));
    const earlier = [...lastSeen.values()].filter((line) => {
      const el = here.has(line.at) ? null : find(line.at);
      return el && !(banner && contains(banner, el));
    });
    const text = [...now, ...earlier].filter((line) => !isMore(line.at));
    for (const line of now) {
      const known = lastSeen.get(line.at);
      if (known && known.text !== line.text) glimpsed.add(known.text);
    }
    return {
      url: location.href.slice(0, 4000),
      title: document.title.slice(0, 1000),
      lang: document.documentElement.lang.slice(0, 40),
      lines: text,
      words: countWords(text.map((l) => l.text).join('\n')),
      media: countMedia(),
      glimpsed: [...glimpsed, ...nextSlides()],
    };
  };

  const frame = (): Promise<void> =>
    new Promise((done) => {
      const timer = setTimeout(done, 120);
      requestAnimationFrame(() => {
        clearTimeout(timer);
        setTimeout(done, 0);
      });
    });
  const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));

  // Some pages fade text in and out while people scroll. What counts is that they
  // could read it at some point, so the scan remembers everything that it saw.
  const lastSeen = new Map<string, TextLine>();
  const glimpsed = new Set<string>();
  const remember = (): void => {
    for (const line of lines()) {
      const known = lastSeen.get(line.at);
      if (known && known.text !== line.text && glimpsed.size < 2000) glimpsed.add(known.text);
      lastSeen.set(line.at, line);
    }
  };

  /** Scrolls through the page once, so content that appears on scroll gets its chance. */
  const scan = async (): Promise<void> => {
    lastSeen.clear();
    glimpsed.clear();
    const root = document.scrollingElement ?? document.documentElement;
    const height = root.scrollHeight;
    const before = new WeakSet(all('*'));
    const step = Math.max(200, innerHeight * 0.7);
    for (let y = 0, i = 0; y < root.scrollHeight && i < 40; y += step, i++) {
      scrollTo({ top: y, behavior: 'instant' });
      await frame();
      await wait(40);
      remember();
    }
    await wait(250);
    remember();
    early = root.scrollHeight > height * 1.1 ? before : undefined;
    scrollTo({ top: 0, behavior: 'instant' });
    await wait(150);
  };

  /** The open tab, or the choice that is already made. Pressing it again is not supposed to do anything. */
  const isChosen = (el: Element): boolean =>
    el.getAttribute('aria-selected') === 'true' ||
    el.getAttribute('aria-pressed') === 'true' ||
    !['false', ''].includes(el.getAttribute('aria-current') ?? '');

  const isOff = (el: Element): boolean => el.matches(':disabled, [aria-disabled="true"]');

  const plan = (options: PlanOptions): PlannedStep[] => {
    const avoid = options.avoid.map(find).filter((el) => el !== null);
    const found: { el: Element; semantic: boolean; score: number }[] = [];
    const usable = (el: Element): boolean => {
      if (!isVisible(el) || isOff(el)) return false;
      if (el.closest('[inert], [contenteditable=""], [contenteditable="true"]')) return false;
      return !avoid.some((area) => contains(area, el)) && !isChosen(el) && !isOffLimits(el, options.offLimits);
    };

    for (const el of all(
      'button, summary, [role="button"], [role="tab"], [role="switch"], [aria-expanded], [aria-haspopup], input[type="checkbox"]',
    )) {
      if (el instanceof HTMLButtonElement && el.form && el.type !== 'button') continue;
      if (el instanceof HTMLInputElement && (el.type !== 'checkbox' || el.form)) continue;
      if (el instanceof HTMLAnchorElement && el.href && !/^#/.test(el.getAttribute('href') ?? '')) continue;
      if (/^(select|textarea)$/.test(el.localName) || !usable(el)) continue;
      const opens = el.matches('summary, [role="tab"], [aria-expanded], [aria-haspopup], [aria-controls]');
      found.push({ el, semantic: true, score: opens ? 100 : 80 });
    }

    // Things that look clickable but are not real controls. The normal visitor
    // finds out whether they do anything; the keyboard visitor cannot reach them.
    for (const el of all('div, span, li, p, h2, h3, h4, img, svg, a:not([href]), td')) {
      if (el.matches(SEMANTIC) || el.closest(SEMANTIC) || el.querySelector(SEMANTIC)) continue;
      if (getComputedStyle(el).cursor !== 'pointer') continue;
      const parent = el.parentElement;
      if (parent && getComputedStyle(parent).cursor === 'pointer') continue;
      if (parent?.closest('[tabindex="0"]')) continue;
      const box = el.getBoundingClientRect();
      if (box.width < 16 || box.height < 16 || box.width * box.height > innerWidth * innerHeight * 0.5) continue;
      if (!usable(el)) continue;
      found.push({ el, semantic: el.hasAttribute('role'), score: 60 });
    }

    const perName = new Map<string, number>();
    const perKind = new Map<string, number>();
    const chosen = found
      .map((item) => {
        const box = item.el.getBoundingClientRect();
        return { ...item, score: item.score - Math.min(40, (box.top + scrollY) / 200) };
      })
      .sort((a, b) => b.score - a.score)
      .filter(({ el }) => {
        const name = `${roleOf(el)}|${norm(nameOf(el))}`;
        const kind = `${el.localName}|${el.className}|${el.parentElement?.className ?? ''}`;
        const sameName = perName.get(name) ?? 0;
        const sameKind = perKind.get(kind) ?? 0;
        if (sameName >= 1 || sameKind >= 3) return false;
        perName.set(name, sameName + 1);
        perKind.set(kind, sameKind + 1);
        return true;
      })
      .slice(0, options.max)
      .sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));

    return chosen.map(({ el, semantic }, index) => {
      const role = roleOf(el);
      const name = nameOf(el);
      const twins = all(el.localName).filter((t) => roleOf(t) === role && norm(nameOf(t)) === norm(name));
      return {
        index,
        target: { selector: pathOf(el), role, name, html: tagOf(el) },
        tag: el.localName,
        semantic,
        focusable: canFocus(el),
        occurrence: Math.max(0, twins.indexOf(el)),
      };
    });
  };

  const locateElement = (step: PlannedStep): Element | null => {
    const { selector, role, name } = step.target;
    const direct = find(selector);
    if (direct && roleOf(direct) === role && norm(nameOf(direct)) === norm(name)) return direct;
    const twins = all(step.tag).filter((el) => roleOf(el) === role && norm(nameOf(el)) === norm(name) && isVisible(el));
    // Same place and same kind of control, but the label changed, for example a counter.
    return twins[step.occurrence] ?? twins[0] ?? (direct && roleOf(direct) === role ? direct : null);
  };

  const locate = (step: PlannedStep, offLimits: OffLimits): Located => {
    const el = locateElement(step);
    if (!el || !isVisible(el) || isOffLimits(el, offLimits))
      return { found: false, x: 0, y: 0, covered: false, isOff: false, isOutside: false };
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const box = el.getBoundingClientRect();
    const about = {
      found: true,
      isOff: isOff(el),
      isOutside: box.right < 1 || box.bottom < 1 || box.left > innerWidth - 1 || box.top > innerHeight - 1,
      box: {
        x: box.left / innerWidth,
        y: box.top / innerHeight,
        w: box.width / innerWidth,
        h: box.height / innerHeight,
      },
    };
    const points: [number, number][] = [
      [0.5, 0.5],
      [0.25, 0.5],
      [0.75, 0.5],
      [0.5, 0.25],
      [0.5, 0.75],
    ];
    // The nearest place on the screen belongs to something else, for example to the bar around the button.
    if (about.isOutside) points.length = 0;
    const clamp = (value: number, max: number): number => Math.min(Math.max(value, 1), max - 1);
    let blocked: Element | null = null;
    for (const [fx, fy] of points) {
      const x = clamp(box.left + box.width * fx, innerWidth);
      const y = clamp(box.top + box.height * fy, innerHeight);
      const top = topAt(x, y);
      if (top && (contains(el, top) || (contains(top, el) && !top.matches('[inert]'))))
        return { ...about, x, y, covered: false };
      blocked ??= top;
    }
    return {
      ...about,
      x: clamp(box.left + box.width / 2, innerWidth),
      y: clamp(box.top + box.height / 2, innerHeight),
      covered: true,
      ...(about.isOutside ? {} : { coveredBy: describe(blocked) }),
    };
  };

  // -------------------------------------------------------------------------
  // Watching what a click does
  // -------------------------------------------------------------------------

  const blockPath = (node: Node): string | undefined => {
    const el = node instanceof Element ? node : node.parentElement;
    return el ? pathOf(blockFor(el)) : undefined;
  };

  const restless = new Set<string>();
  const isRestless = (path: string): boolean => {
    if (restless.has(path)) return true;
    // Every path starts with the body. A clock that stands directly in it does not make the whole page restless.
    for (const known of restless) if (known !== 'body' && path.startsWith(`${known} `)) return true;
    return false;
  };

  const noteRestless = async (ms: number): Promise<string[]> => {
    const observer = new MutationObserver((records) => {
      for (const record of records.slice(0, 200)) {
        if (record.type === 'attributes') continue;
        const path = blockPath(record.target);
        if (path && path !== 'body' && restless.size < 200) restless.add(path);
      }
    });
    observer.observe(document, { subtree: true, childList: true, characterData: true });
    const before = new Set(lines().map((l) => `${l.at}|${l.text}`));
    await wait(ms);
    observer.disconnect();
    for (const line of lines())
      if (!before.has(`${line.at}|${line.text}`) && restless.size < 200) restless.add(line.at);
    return [...restless];
  };

  const readState = (el: Element | null): string => {
    if (!el) return '';
    const own = STATE.map((name) => `${name}=${el.getAttribute(name)}`);
    const parent = el.parentElement;
    own.push(`checked=${(el as HTMLInputElement).checked}`);
    if (parent instanceof HTMLDetailsElement) own.push(`details=${parent.open}`);
    return own.join(';');
  };
  const readTheme = (): string => {
    const html = document.documentElement;
    const body = document.body;
    const tokens = [html.className, body?.className ?? '', html.dataset['theme'] ?? '', body?.dataset['theme'] ?? ''];
    return `${tokens.join('|')}|${getComputedStyle(html).backgroundColor}|${body ? getComputedStyle(body).backgroundColor : ''}`;
  };
  const openDialogs = (): number =>
    all(DIALOG).filter((el) => isVisible(el) && (!el.hasAttribute('popover') || el.matches(':popover-open'))).length;

  interface Watch {
    observer: MutationObserver;
    started: number;
    first: number | undefined;
    announced: boolean;
    /** What was held back and cannot be seen in the document. */
    held: Set<EffectKind>;
    target: Element | null;
    before: TextLine[];
    state: string;
    theme: string;
    dialogs: number;
    url: string;
    scroll: number;
    active: Element | null;
  }
  let current: Watch | undefined;

  const watch = (step: PlannedStep | undefined): void => {
    current?.observer.disconnect();
    const target = step ? locateElement(step) : null;
    const observer = new MutationObserver((records) => {
      if (!current) return;
      for (const record of records.slice(0, 500)) {
        const path = record.type === 'attributes' ? undefined : blockPath(record.target);
        if (path && isRestless(path)) continue;
        current.first ??= performance.now() - current.started;
        if (record.type === 'attributes') continue;
        const el = record.target instanceof Element ? record.target : record.target.parentElement;
        if (el?.closest(LIVE)) current.announced = true;
        for (const added of record.addedNodes)
          if (
            added instanceof Element &&
            (added.matches(LIVE) || added.querySelector(LIVE)) &&
            added.textContent?.trim()
          )
            current.announced = true;
      }
    });
    current = {
      observer,
      started: performance.now(),
      first: undefined,
      announced: false,
      held: new Set(),
      target,
      before: lines(),
      state: readState(target),
      theme: readTheme(),
      dialogs: openDialogs(),
      url: location.href,
      scroll: scrollY,
      active: document.activeElement,
    };
    current.started = performance.now();
    observer.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  };

  const changed = (): boolean => current?.first !== undefined;

  /** Longer lines are cut before other visits compare themselves with them. */
  const LONGEST = 160;
  const difference = (a: TextLine[], b: TextLine[]): string[] => {
    const counts = new Map<string, number>();
    for (const line of b) counts.set(norm(line.text), (counts.get(norm(line.text)) ?? 0) + 1);
    const out: string[] = [];
    for (const line of a) {
      const key = norm(line.text);
      const left = counts.get(key) ?? 0;
      if (left > 0) counts.set(key, left - 1);
      else if (!isRestless(line.at)) out.push(shorten(line.text, LONGEST));
    }
    return out.slice(0, 30);
  };

  /** Of a line that was cut, only the beginning is known. */
  const startOf = (line: string): string | undefined =>
    line.length === LONGEST && line.endsWith('…') ? norm(line.slice(0, -1)) : undefined;

  /** Can people read this somewhere, word for word? There is no "1" in "2021". */
  const isSaid = (line: string, everything: string): boolean => {
    const start = startOf(line);
    if (start !== undefined) return everything.includes(start);
    const text = norm(line);
    // These scripts put no spaces between their words.
    if (/[\p{sc=Han}\p{sc=Hira}\p{sc=Kana}\p{sc=Thai}\p{sc=Laoo}\p{sc=Khmr}\p{sc=Mymr}]/u.test(text))
      return everything.includes(text);
    const before = /^[\p{L}\p{N}]/u.test(text) ? '(?<![\\p{L}\\p{N}])' : '';
    const after = /[\p{L}\p{N}]$/u.test(text) ? '(?![\\p{L}\\p{N}])' : '';
    return new RegExp(before + text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&') + after, 'u').test(everything);
  };

  const stopWatch = (expected: string[] = [], gone: string[] = []): WatchResult => {
    const after = lines();
    const read = aside === undefined ? after : lines(leftOut());
    const words = countWords(read.map((l) => l.text).join('\n'));
    const isEmpty = words === 0 && countMedia() === 0;
    const shown = after.map((l) => norm(l.text));
    const everything = shown.join('\n');
    const missed = expected.filter((line) => !isSaid(line, everything));
    // An old line can be a part of the new one, as in "Read more". Only the whole line counts as left over.
    const stale = gone.filter((line) => {
      const start = startOf(line);
      return start === undefined ? shown.includes(norm(line)) : shown.some((text) => text.startsWith(start));
    });
    const left = { words, isEmpty, missed, stale };
    const w = current;
    current = undefined;
    if (!w) return { kinds: [], added: [], removed: [], focusMoved: false, announced: false, ...left };
    w.observer.disconnect();
    const added = difference(after, w.before);
    const removed = difference(w.before, after);
    const kinds: EffectKind[] = [];
    if (added.length || removed.length) kinds.push('text');
    if (readState(w.target) !== w.state) kinds.push('state');
    if (openDialogs() !== w.dialogs) kinds.push('dialog');
    if (location.href !== w.url) kinds.push('url');
    for (const kind of w.held) if (!kinds.includes(kind)) kinds.push(kind);
    if (readTheme() !== w.theme) kinds.push('style');
    if (Math.abs(scrollY - w.scroll) > 60) kinds.push('scroll');
    const active = document.activeElement;
    return {
      kinds,
      added,
      removed,
      focusMoved: active !== w.active && active !== w.target && active !== document.body,
      announced: w.announced,
      ...(w.first === undefined ? {} : { afterMs: Math.round(w.first) }),
      ...left,
    };
  };

  let firstText: number | undefined;
  let lastChange = 0;
  let handsOff = false;
  let allowWrites = false;
  try {
    // A frame that opens while hands are off starts that way, because the visit hears about it a moment too late.
    const above = window.parent === window ? undefined : window.parent.__12strangers;
    if (above) ({ handsOff, allowWrites } = above);
  } catch {
    // The page around it belongs to another site.
  }

  /** While hands are off, no form goes anywhere. The event never leaves a component, so every one of them needs an ear. */
  const guarded = new WeakSet<Node>();
  const guardForms = (root: Document | ShadowRoot): void => {
    if (guarded.has(root)) return;
    guarded.add(root);
    root.addEventListener(
      'submit',
      (event) => {
        if (isHeld()) event.preventDefault();
      },
      { capture: true },
    );
  };

  const kit: Kit = Object.freeze({
    get firstText() {
      return firstText;
    },
    get lastChange() {
      return lastChange;
    },
    get handsOff() {
      return handsOff;
    },
    set handsOff(on: boolean) {
      handsOff = on;
      if (on) for (const root of roots()) guardForms(root);
    },
    get allowWrites() {
      return allowWrites;
    },
    set allowWrites(on: boolean) {
      allowWrites = on;
    },
    restless,
    norm,
    pathOf,
    find,
    nameOf,
    roleOf,
    tagOf,
    isVisible,
    isOffLimits,
    canFocus,
    all,
    topAt,
    contains,
    describe,
    lines: () => lines(),
    leaveOut,
    countWords,
    snapshot,
    scan,
    plan,
    locate,
    noteRestless,
    watch,
    changed,
    stopWatch,
  });
  Object.defineProperty(window, '__12strangers', { value: kit, enumerable: false, configurable: false });

  // -------------------------------------------------------------------------
  // Background observers
  // -------------------------------------------------------------------------

  new MutationObserver(() => {
    lastChange = performance.now();
  }).observe(document, { subtree: true, childList: true, characterData: true });

  // Text counts as readable once the browser has painted and a short sentence is visible.
  const look = (): void => {
    if (firstText !== undefined || performance.now() > 120_000) return;
    const painted = performance.getEntriesByName('first-contentful-paint').length > 0;
    if (painted && document.body) {
      let length = 0;
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let i = 0; i < 4000 && walker.nextNode(); i++) {
        const node = walker.currentNode as Text;
        const text = node.data.trim();
        const parent = node.parentElement;
        if (!text || !parent || /^(script|style|noscript|template)$/.test(parent.localName)) continue;
        if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const box = parent.getBoundingClientRect();
        if (box.bottom < 0 || box.top > innerHeight) continue;
        length += text.length;
        if (length >= 20) {
          firstText = Math.round(performance.now());
          return;
        }
      }
    }
    setTimeout(() => requestAnimationFrame(look), 60);
  };
  requestAnimationFrame(look);

  // -------------------------------------------------------------------------
  // Hands off: nothing leaves the page while controls are being tried. The visit
  // stops requests, but it never sees what a page sends while it is being closed.
  // -------------------------------------------------------------------------

  const isHeld = (): boolean => handsOff && !allowWrites;
  let leaving = false;
  for (const type of ['beforeunload', 'pagehide', 'visibilitychange'])
    addEventListener(
      type,
      () => {
        leaving = true;
        // Somebody may have changed their mind.
        setTimeout(() => {
          leaving = false;
        });
      },
      { capture: true },
    );
  const isWrite = (method: string): boolean => !/^(get|head|options)$/i.test(method);
  type Send = (input: RequestInfo | URL, init?: RequestInit) => unknown;
  const page = window as unknown as Record<string, Send | undefined>;
  const hold = (name: string, late: boolean, refuse: () => unknown): void => {
    const real = page[name];
    if (!real) return;
    page[name] = (...args) => {
      const [input, init] = args as [Request | undefined, RequestInit | undefined];
      const outlives = late || leaving || (init?.keepalive ?? input?.keepalive);
      return isHeld() && outlives && isWrite(init?.method ?? input?.method ?? 'GET') ? refuse() : real(...args);
    };
  };
  hold('fetch', false, () => Promise.reject(new TypeError('Failed to fetch')));
  hold('fetchLater', true, () => ({ activated: false }));
  const xhr = window.XMLHttpRequest?.prototype;
  if (xhr) {
    const writing = new WeakMap<XMLHttpRequest, boolean>();
    const { open: prepare, send: ask } = xhr;
    xhr.open = function (this: XMLHttpRequest, ...args: unknown[]): void {
      writing.set(this, isWrite(String(args[0])));
      prepare.apply(this, args as Parameters<typeof prepare>);
    };
    xhr.send = function (this: XMLHttpRequest, body): void {
      if (!isHeld() || !leaving || !writing.get(this)) ask.call(this, body);
    };
  }
  const send = WebSocket.prototype.send;
  WebSocket.prototype.send = function (this: WebSocket, data): void {
    if (!isHeld()) send.call(this, data);
  };
  // A new kind of socket that nobody can guard yet. Pages have to do without it in most browsers.
  Reflect.deleteProperty(window, 'WebSocketStream');
  const { sendBeacon } = Navigator.prototype;
  Navigator.prototype.sendBeacon = function (this: Navigator, url, data): boolean {
    return isHeld() || sendBeacon.call(this, url, data);
  };
  const noteHeld = (kind: EffectKind): void => {
    if (!current) return;
    current.held.add(kind);
    current.first ??= performance.now() - current.started;
  };
  // Like in every browser that people use, a page may open one window for each click, and none without.
  // While hands are off it may open none, because a new window starts before anybody can guard what it sends.
  let clicked = false;
  for (const type of ['pointerdown', 'keydown'])
    addEventListener(
      type,
      (event) => {
        clicked ||= event.isTrusted;
      },
      { capture: true },
    );
  const open = window.open;
  window.open = (...args) => {
    if (!isHeld() && clicked) {
      clicked = false;
      return open.apply(window, args);
    }
    noteHeld('popup');
    return null;
  };
  // Addresses like mailto: open another program on this computer, and no request ever shows it.
  window.navigation?.addEventListener('navigate', (event) => {
    if (!handsOff || /^(https?|about|blob|data|javascript):/i.test(event.destination.url)) return;
    event.preventDefault();
    noteHeld('url');
  });
  // Nobody wants twelve printouts, or a print dialog that waits for an answer.
  window.print = () => undefined;
  const { submit, requestSubmit } = HTMLFormElement.prototype;
  HTMLFormElement.prototype.submit = function (this: HTMLFormElement): void {
    if (!isHeld()) submit.call(this);
  };
  HTMLFormElement.prototype.requestSubmit = function (this: HTMLFormElement, button): void {
    // The page still gets its event, because it may check the fields and answer on its own.
    if (isHeld()) guardForms(this.getRootNode() as Document | ShadowRoot);
    requestSubmit.call(this, button);
  };
  guardForms(document);
  // The events of a form never leave the shadow root around it.
  const { attachShadow } = Element.prototype;
  Element.prototype.attachShadow = function (this: Element, init): ShadowRoot {
    const root = attachShadow.call(this, init);
    guardForms(root);
    return root;
  };
}
