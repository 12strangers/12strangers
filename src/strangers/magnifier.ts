import { answerBanner } from '../core/consent.ts';
import { flag, list, number, oneOf, record, TARGET, target, text } from '../core/shape.ts';
import type { FindingInput, StrangerDefinition, TargetRef } from '../core/types.ts';

interface Culprit extends TargetRef {
  width: number;
  excused: boolean;
}

interface Width {
  /** How far the page can be scrolled sideways, in CSS pixels. */
  scrolls: number;
  /** Where things stick out when they do not fit. */
  side: 'left' | 'right';
  /** Text that ends beyond that edge and cannot be scrolled to. */
  cut: TargetRef[];
  culprits: Culprit[];
  zoomLocked: boolean;
}

const widthAs = record<Width>({
  scrolls: number,
  side: oneOf('right', 'left'),
  cut: list(target, 30),
  culprits: list(record<Culprit>({ ...TARGET, width: number, excused: flag }), 30),
  zoomLocked: flag,
});

/** Runs in the page. */
function measureWidth(): Width {
  const kit = window.__12strangers;
  const root = document.scrollingElement ?? document.documentElement;
  const limit = document.documentElement.clientWidth;
  const ref = (el: Element): TargetRef => ({
    selector: kit.pathOf(el),
    role: kit.roleOf(el).replace('clickable', 'element'),
    name: kit.nameOf(el),
    html: kit.tagOf(el),
  });
  const scrollsItself = (el: Element): boolean => /auto|scroll|hidden|clip/.test(getComputedStyle(el).overflowX);
  // A page that clips what sticks out cannot be scrolled there. That is fine for decoration, but not for text.
  const clips = [document.documentElement, document.body].some(
    (el) => el && /hidden|clip/.test(getComputedStyle(el).overflowX),
  );
  const scrolls = clips ? 0 : Math.max(0, root.scrollWidth - limit);
  const side = document.body && getComputedStyle(document.body).direction === 'rtl' ? 'left' : 'right';
  /** The box and the text right inside of it, because a long word can stick out of a box that fits. */
  const reach = (el: Element, box: DOMRect): { left: number; right: number } => {
    const boxes = [box];
    for (const node of scrollsItself(el) ? [] : el.childNodes) {
      if (!(node instanceof Text) || !/\S/.test(node.data)) continue;
      const range = document.createRange();
      range.selectNode(node);
      boxes.push(range.getBoundingClientRect());
    }
    return { left: Math.min(...boxes.map((b) => b.left)), right: Math.max(...boxes.map((b) => b.right)) };
  };
  const culprits: Width['culprits'] = [];
  const cut: TargetRef[] = [];
  const blamed = new Set<Element>();
  const blame = (el: Element, own: number, excused: boolean, box: DOMRect): void => {
    // A card that would fit on its own was put out there by the row or the grid around it.
    const parent = el.parentElement;
    const style = parent && getComputedStyle(parent);
    const isPlaced =
      own <= limit &&
      style !== null &&
      (/grid|flex/.test(style.display) || style.whiteSpace === 'nowrap') &&
      !/absolute|fixed/.test(getComputedStyle(el).position);
    const guilty = isPlaced && parent ? parent : el;
    if (blamed.has(guilty)) return;
    blamed.add(guilty);
    culprits.push({
      ...ref(guilty),
      width: isPlaced ? guilty.scrollWidth : own,
      // A closed drawer waits out there. Nobody has to go and read it.
      excused: excused || (!isPlaced && (box.left >= limit || box.right <= 0)),
    });
  };
  const walk = (el: Element): void => {
    if (culprits.length > 20 || cut.length > 20) return;
    const box = el.getBoundingClientRect();
    const { left, right } = reach(el, box);
    const beyond = side === 'left' ? -(left + scrollX) : right + scrollX - limit;
    if (box.width > 0 && beyond > 8 && kit.isVisible(el)) {
      // The outermost element that sticks out is the one to fix.
      const excused =
        el.matches('table, pre, code, video, iframe, canvas, svg, img, map') ||
        el.querySelector(':scope > table, :scope > pre') !== null;
      if (scrolls > 0) blame(el, Math.round(right - left), excused, box);
      else if (
        el.matches('p, h1, h2, h3, h4, li, a, button, label, span, td') &&
        box.left < limit &&
        box.right > 0 &&
        (el.textContent ?? '').trim().length > 3
      )
        cut.push(ref(el));
      if (scrolls > 0) return;
    }
    if (el !== document.body && scrollsItself(el) && box.right <= limit + 8 && box.left >= -8) {
      // A box that scrolls or clips on its own is a different design decision.
      return;
    }
    for (const child of el.children) walk(child);
  };
  if (document.body) walk(document.body);
  const viewport = document.querySelector('meta[name="viewport"]')?.getAttribute('content')?.toLowerCase() ?? '';
  const maximum = Number(/maximum-scale\s*=\s*([\d.]+)/.exec(viewport)?.[1] ?? '10');
  return { scrolls, side, cut, culprits, zoomLocked: /user-scalable\s*=\s*(no|0)/.test(viewport) || maximum < 2 };
}

interface Crowd {
  share: number;
  by: string[];
}

const crowdAs = record<Crowd>({ share: number, by: list(text(300), 10) });

/** Runs in the page: how much of the window is covered by things that do not scroll away? */
async function measureCrowd(leave: string): Promise<Crowd> {
  const kit = window.__12strangers;
  const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
  const root = document.scrollingElement ?? document.documentElement;
  const places = kit.lines().map((line) => kit.find(line.at));
  const holdMost = (parts: Element[]): boolean =>
    places.filter((place) => parts.some((part) => part.contains(place))).length > places.length / 2;
  // A game, a map or an app that fills the window is not in the way. It is the page.
  const left = leave ? kit.find(leave) : null;
  const isLeft = (el: Element): boolean => left !== null && (el.contains(left) || left.contains(el));
  const isPage = (el: Element): boolean =>
    el.matches('canvas, video, iframe') ||
    [...el.querySelectorAll('canvas, video, iframe')].some((part) => part.clientHeight > innerHeight / 2) ||
    holdMost([el]);
  const canReach = (el: Element): boolean => {
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    const box = el.getBoundingClientRect();
    const [x, y] = [box.left + box.width / 2, box.top + box.height / 2];
    const top = x > 0 && y > 0 && x < innerWidth && y < innerHeight ? kit.topAt(x, y) : null;
    return top !== null && (el.contains(top) || top.contains(el));
  };
  // A dialog wants an answer and then goes away. It is in the way when somebody cannot get to its buttons.
  const DIALOG = 'dialog, [role="dialog"], [role="alertdialog"]';
  const wantsAnswer = (el: Element): boolean => {
    const dialog = el.closest(DIALOG) ?? el.querySelector(DIALOG);
    const controls = [...(dialog?.querySelectorAll('button, a[href], input') ?? [])].filter(kit.isVisible);
    return controls.length > 0 && controls.slice(0, 50).every(canReach);
  };
  scrollTo({ top: Math.min(root.scrollHeight / 2, 1500), behavior: 'instant' });
  await wait(350);
  const steps = 10;
  const look = (): Map<Element, number> => {
    const owners = new Map<Element, number>();
    for (let i = 0; i < steps; i++)
      for (let j = 0; j < steps; j++) {
        let el = kit.topAt(((i + 0.5) / steps) * innerWidth, ((j + 0.5) / steps) * innerHeight);
        while (el && el !== document.body) {
          const position: string = getComputedStyle(el).position;
          if (position === 'fixed' || position === 'sticky') {
            owners.set(el, (owners.get(el) ?? 0) + 1);
            break;
          }
          el = el.parentElement;
        }
      }
    return owners;
  };
  const now = look();
  const from = root.scrollTop;
  // A bar is still there two screens later. The first column of a table and sections
  // that slide over each other are sticky as well, but they make room for the next one.
  scrollBy({ top: innerHeight * 2, behavior: 'instant' });
  if (root.scrollTop === from) scrollBy({ top: innerHeight * -2, behavior: 'instant' });
  await wait(100);
  const later = look();
  const bars = [...now]
    .filter(([el]) => !isPage(el) && !isLeft(el))
    .map(([el, n]): [Element, number] => [el, Math.min(n, later.get(el) ?? 0)])
    .filter(([el, n]) => n > 0 && !wantsAnswer(el));
  scrollTo({ top: from, behavior: 'instant' });
  await wait(100);
  // An app can consist of nothing but fixed parts. Together they are the page then.
  if (holdMost(bars.map(([el]) => el))) return { share: 0, by: [] };
  return {
    share: bars.reduce((sum, [, n]) => sum + n, 0) / (steps * steps),
    by: bars
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([el]) => kit.describe(el)),
  };
}

export const magnifier: StrangerDefinition = {
  id: 'magnifier',
  name: 'The Magnifier',
  line: 'Zooms in to 400% to read.',
  why: 'At 400%, a window 1280 pixels wide has room for 320 pixels, about the width of a small phone. A page that adapts to a phone adapts to this person as well.',
  source: { label: 'W3C, Understanding Reflow', url: 'https://www.w3.org/WAI/WCAG22/Understanding/reflow' },
  welcome: 'Zoomed in as far as it goes and read everything in one column.',
  // 1280 by 1024 at 400%, as in WCAG 1.4.10.
  context: { viewport: { width: 320, height: 256 }, deviceScaleFactor: 4 },
  walk: 'look',
  needsText: true,
  skipCommon: ['missing-content'],
  rules: [
    {
      id: 'sideways-scroll',
      severity: 'friction',
      title: 'The page is wider than the screen',
      means: 'To read a single line, the person has to scroll right and left again. Every line.',
      fix: 'Replace fixed widths with `max-width: 100%`, let grids and rows wrap, and give long words `overflow-wrap: anywhere`. Let wide tables scroll inside their own box.',
      example: { lang: 'css', before: '.offer { width: 860px; }', after: '.offer { width: min(860px, 100%); }' },
      refs: [{ label: 'WCAG 1.4.10 Reflow', url: 'https://www.w3.org/WAI/WCAG22/Understanding/reflow' }],
    },
    {
      id: 'crowded-screen',
      severity: 'friction',
      title: 'Fixed bars take the screen',
      means: 'Headers, banners and chat buttons that stay in place leave only a small gap to read through.',
      fix: 'Let bars scroll away on small and low windows, for example with `@media (max-height: 480px) { header { position: static; } }`.',
      refs: [{ label: 'WCAG 1.4.10 Reflow', url: 'https://www.w3.org/WAI/WCAG22/Understanding/reflow' }],
    },
    {
      id: 'zoom-locked',
      severity: 'friction',
      title: 'Zooming is switched off',
      means: 'The page tells phones not to zoom. People who need larger text cannot get it.',
      fix: 'Remove `user-scalable=no` and `maximum-scale` from the viewport tag.',
      example: {
        lang: 'html',
        before: '<meta name="viewport" content="width=device-width, user-scalable=no">',
        after: '<meta name="viewport" content="width=device-width, initial-scale=1">',
      },
      refs: [{ label: 'WCAG 1.4.4 Resize Text', url: 'https://www.w3.org/WAI/WCAG22/Understanding/resize-text' }],
    },
  ],

  async check(visit) {
    const findings: FindingInput[] = [];
    await visit.page.evaluate(() => scrollTo({ top: 0, left: 0, behavior: 'instant' }));
    const { scrolls, side, cut, culprits, zoomLocked } = widthAs(await visit.page.evaluate(measureWidth));
    const width = visit.page.viewportSize()?.width ?? 320;
    const guilty = culprits.filter((c) => !c.excused);

    if (scrolls > 12) {
      const [first] = guilty;
      if (first) {
        await visit.page.evaluate(
          (path) =>
            window.__12strangers.find(path)?.scrollIntoView({ block: 'center', inline: 'start', behavior: 'instant' }),
          first.selector,
        );
        await visit.page.evaluate(() => scrollTo({ left: 0, behavior: 'instant' }));
      }
      const shot = await visit.takeShot('sideways', `The page at 400% zoom, cut off on the ${side}`);
      findings.push({
        rule: 'sideways-scroll',
        severity: guilty.length > 0 ? 'friction' : 'note',
        title:
          guilty.length > 0
            ? `They had to scroll ${scrolls} pixels sideways to read, on a screen that is ${width} pixels wide.`
            : `The page can slip ${scrolls} pixels to the side, on a screen that is ${width} pixels wide.`,
        facts: guilty.slice(0, 3).map((c) => ({ label: 'Too wide', value: `${c.width}px: ${c.html ?? c.selector}` })),
        targets: guilty.map(({ width: _, excused: __, ...target }) => target),
        exhibits: shot ? [{ kind: 'shot', caption: 'What fits on their screen', shot }] : [],
      });
    } else if (cut.length > 0) {
      findings.push({
        rule: 'sideways-scroll',
        title: `Text runs off the ${side} edge, and the page does not let them scroll there.`,
        facts: cut.slice(0, 3).map((t) => ({ label: 'Cut off', value: t.name || t.selector })),
        targets: cut,
      });
    }

    // Whoever asked us not to answer the cookie banner knows that it is in the way.
    const { banner } = visit;
    const leave = visit.options.consent === 'ignore' && banner?.main ? banner.root : '';
    let crowd = crowdAs(await visit.page.evaluate(measureCrowd, leave));
    if (crowd.share > 0.5) {
      // A cookie banner can come after we have looked for it, and a person would answer it first.
      const { asked, left } = await answerBanner(visit.page, visit.options.consent);
      const late = visit.options.consent === 'ignore' && left?.frame === visit.page.mainFrame() ? left.root : leave;
      if (asked) crowd = crowdAs(await visit.page.evaluate(measureCrowd, late));
    }
    if (crowd.share > 0.5) {
      const shot = await visit.takeShot('crowded', 'The page at 400% zoom, mostly covered by fixed bars');
      findings.push({
        rule: 'crowded-screen',
        severity: crowd.share > 0.85 ? 'blocker' : 'friction',
        title: `Bars that never scroll away cover ${Math.round(crowd.share * 100)}% of their screen.`,
        facts: crowd.by.map((value) => ({ label: 'In the way', value })),
        exhibits: shot ? [{ kind: 'shot', caption: 'What is left to read', shot }] : [],
      });
    }

    if (zoomLocked) findings.push({ rule: 'zoom-locked', title: 'The page tells phones not to let anybody zoom in.' });
    return findings;
  },
};
