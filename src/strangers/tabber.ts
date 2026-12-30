import type { Page } from 'playwright-core';
import { stopWatch } from '../core/ask.ts';
import { listOf, quote } from '../core/sentences.ts';
import {
  type Box,
  box,
  flag,
  list,
  maybe,
  number,
  path as pathAs,
  place,
  record,
  target,
  text,
} from '../core/shape.ts';
import type {
  Exhibit,
  FindingInput,
  FocusStop,
  Mark,
  Normal,
  PlannedStep,
  StrangerDefinition,
  TargetRef,
  Visit,
} from '../core/types.ts';
import { sleep } from '../core/visit.ts';
import { didSomething } from '../core/walk.ts';
import { OFF_LIMITS } from '../data/denied.ts';

const MAX_PRESSES = 60;
const MAX_PICTURES = 16;
/** Reached with the arrow keys once their group has focus, so Tab may skip them. */
const ARROW_KEY_ROLES = new Set([
  'tab',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'radio',
  'treeitem',
  'gridcell',
]);

interface Stop {
  target: TargetRef;
  box: Box;
  /** Position on the page, not in the window. */
  top: number;
  left: number;
  shows: boolean;
  coveredBy?: string;
  /** Tab also moves around inside of it, and we cannot see where it is. */
  frame: boolean;
  /** People write in it, so a blinking caret shows the focus. */
  caret: boolean;
  /** A button in a dialog. It can close the dialog, so focus is not trapped there. */
  wayOut: boolean;
}

const stopAs = maybe(
  record<Stop>({
    target,
    box,
    top: number,
    left: number,
    shows: flag,
    coveredBy: maybe(text(300)),
    frame: flag,
    caret: flag,
    wayOut: flag,
  }),
);

interface Boxes {
  top: number;
  left: number;
  marks: Mark[];
}

const boxesAs = record<Boxes>({ top: number, left: number, marks: list(place, 200) });

/** Runs in the page: what has focus now, and can a person see it? */
function whereAmI(): Stop | undefined {
  const kit = window.__12strangers;
  let el = document.activeElement;
  while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
  if (!el || el === document.body || el === document.documentElement) return undefined;
  // A visually hidden checkbox shows its focus on its label.
  let shown: Element = el;
  if (el instanceof HTMLInputElement && !kit.isVisible(el))
    shown = [...(el.labels ?? [])].find((l) => kit.isVisible(l)) ?? el;
  const box = shown.getBoundingClientRect();
  const inWindow = box.right > 2 && box.left < innerWidth - 2 && box.bottom > 2 && box.top < innerHeight - 2;
  const visible = kit.isVisible(shown) && inWindow;
  /** Some layers only catch clicks, or make the page a little darker. */
  const hides = (layer: Element): boolean => {
    const style = getComputedStyle(layer);
    if (Number(style.opacity) < 0.5) return false;
    if (layer.matches('img, video, iframe') || style.backgroundImage !== 'none') return true;
    if ((style.backdropFilter || 'none') !== 'none') return true;
    const color = style.backgroundColor;
    const alpha = /^rgba|\//.test(color) ? Number.parseFloat(color.split(/[,/]/).at(-1) ?? '') : 1;
    return alpha >= 0.5;
  };
  /** What lies between them and this place. */
  const layerOver = (x: number, y: number): Element | undefined => {
    const root = kit.topAt(x, y)?.getRootNode();
    const inside = root instanceof ShadowRoot ? root.elementsFromPoint(x, y) : [];
    for (const layer of [...inside, ...document.elementsFromPoint(x, y)]) {
      if (kit.contains(shown, layer) || kit.contains(layer, shown) || kit.contains(el, layer)) return undefined;
      if (hides(layer)) return layer;
    }
    return undefined;
  };
  let coveredBy: string | undefined;
  if (visible) {
    const points: [number, number][] = [
      [0.5, 0.5],
      [0.1, 0.5],
      [0.9, 0.5],
      [0.5, 0.1],
      [0.5, 0.9],
    ];
    const layers = points.map(([fx, fy]) =>
      layerOver(
        Math.min(Math.max(box.left + box.width * fx, 1), innerWidth - 1),
        Math.min(Math.max(box.top + box.height * fy, 1), innerHeight - 1),
      ),
    );
    if (layers.every((layer) => layer !== undefined)) coveredBy = kit.describe(layers[0] ?? null);
  }
  return {
    target: { selector: kit.pathOf(el), role: kit.roleOf(el), name: kit.nameOf(el), html: kit.tagOf(el) },
    box: { x: box.x, y: box.y, width: box.width, height: box.height },
    top: box.top + scrollY,
    left: box.left + scrollX,
    shows: visible && !coveredBy,
    ...(coveredBy ? { coveredBy } : {}),
    frame:
      el.matches('iframe, object, embed, audio, video, [type="date"], [type="time"], [type="month"], [type="week"]') ||
      el.matches('[type="datetime-local"]') ||
      (el.localName.includes('-') && !el.shadowRoot),
    caret: el.matches(
      'textarea, [contenteditable=""], [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="reset"], [type="image"], [type="range"], [type="color"], [type="file"])',
    ),
    wayOut: el.closest('dialog, [role="dialog"], [role="alertdialog"]') !== null && kit.roleOf(el) === 'button',
  };
}

/** Runs in the page: which of these does Tab skip on purpose, because the arrow keys do their job? */
function reachedByArrows(paths: string[]): string[] {
  const kit = window.__12strangers;
  return paths.filter((path) => {
    const el = kit.find(path);
    if (el?.getAttribute('tabindex') !== '-1') return false;
    // The button next to a combo box opens the same list as the arrow keys in the field.
    const field = el.parentElement?.parentElement?.querySelector('[role="combobox"], [aria-autocomplete]');
    const group = el.closest('[role="toolbar"], [role="menubar"], [role="group"], [role="radiogroup"], [role="grid"]');
    return [field, group, group?.querySelector('[tabindex="0"]')].some((other) => other && kit.canFocus(other));
  });
}

export const tabber: StrangerDefinition = {
  id: 'tabber',
  name: 'The Tabber',
  line: 'Gets around with the Tab key and never touches a mouse.',
  why: "Some people cannot use a mouse, and some have a broken arm this month. They need to see where they are, and 67% of websites remove the browser's own focus outline.",
  source: { label: 'HTTP Archive, Web Almanac 2025', url: 'https://almanac.httparchive.org/en/2025/accessibility' },
  welcome: 'Reached every control with the keyboard and always knew where they were.',
  walk: 'look',
  rules: [
    {
      id: 'keyboard-trap',
      severity: 'blocker',
      title: 'Focus gets stuck',
      means:
        'After some presses of Tab, focus stays in one place and nothing gets it out again. The rest of the page is out of reach.',
      fix: 'Let Tab leave every widget. Only a dialog may keep focus inside, and Escape must close it.',
      refs: [
        { label: 'WCAG 2.1.2 No Keyboard Trap', url: 'https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap' },
      ],
    },
    {
      id: 'unreachable-control',
      severity: 'blocker',
      title: 'A control only works with a mouse',
      means:
        'It reacts to a click, but the Tab key skips it because it is not a real button. For this person it does not exist.',
      fix: 'Use a `<button type="button">` instead of a `<div>` or `<span>` with a click handler. You get focus, Enter, Space and the right name for free.',
      example: {
        lang: 'html',
        before: '<div class="question" onclick="toggle()">Do you ship abroad?</div>',
        after: '<button type="button" class="question" aria-expanded="false">Do you ship abroad?</button>',
      },
      refs: [{ label: 'WCAG 2.1.1 Keyboard', url: 'https://www.w3.org/WAI/WCAG22/Understanding/keyboard' }],
    },
    {
      id: 'click-only-control',
      severity: 'blocker',
      needsSecondVisit: true,
      title: 'A control ignores the Enter key',
      means: 'It can receive focus, but pressing Enter or Space does nothing.',
      fix: 'Use a real `<button>`. If you cannot, listen for Enter and Space as well as for clicks.',
      refs: [{ label: 'WCAG 2.1.1 Keyboard', url: 'https://www.w3.org/WAI/WCAG22/Understanding/keyboard' }],
    },
    {
      id: 'invisible-focus',
      severity: 'friction',
      title: 'Nothing shows where the focus is',
      means:
        'The focused element looks exactly like it did before. The person has to guess where they are, like a mouse pointer that you cannot see.',
      fix: 'Do not remove outlines without a replacement. Style `:focus-visible` with a clear outline that stands out from the background.',
      example: {
        lang: 'css',
        before: ':focus { outline: none; }',
        after: ':focus-visible {\n  outline: 3px solid currentColor;\n  outline-offset: 3px;\n}',
      },
      refs: [{ label: 'WCAG 2.4.7 Focus Visible', url: 'https://www.w3.org/WAI/WCAG22/Understanding/focus-visible' }],
    },
    {
      id: 'focus-goes-missing',
      severity: 'friction',
      needsSecondVisit: true,
      title: 'Focus disappears for a while',
      means:
        'Focus walks through things that are not on the screen, such as a closed menu, or hides under a fixed bar.',
      fix: 'Hide closed menus with `display: none`, `visibility: hidden` or the `inert` attribute, not only by moving them off the screen. Give the page `scroll-padding` as tall as your fixed header.',
      refs: [
        {
          label: 'WCAG 2.4.11 Focus Not Obscured (Minimum)',
          url: 'https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum',
        },
      ],
    },
  ],

  async check(visit, normal) {
    const trip = await tabThrough(visit);
    const findings: FindingInput[] = [];
    if (trip.stops.length === 0) visit.welcome = 'There is nothing on this page that needs a keyboard.';
    const path = await pictureOf(visit, trip);

    if (trip.trappedAt)
      findings.push({
        rule: 'keyboard-trap',
        title: `Focus got stuck at ${quote(trip.trappedAt.target)} after ${trip.stops.length} presses of Tab.`,
        facts: [{ label: 'Out of reach', value: `${trip.unreached} more controls` }],
        targets: [trip.trappedAt.target],
        exhibits: path,
      });

    const skipped = normal.steps
      .map((s) => s.step)
      .filter(
        ({ focusable, target }) =>
          !focusable &&
          !ARROW_KEY_ROLES.has(target.role) &&
          isInDoubt(visit, target) &&
          // Some pages move the focus themselves. Where Tab has been, Tab can go.
          !trip.stops.some((stop) => stop.target.selector === target.selector),
      );
    const suspects = skipped.map((step) => step.target.selector);
    const byArrows = list(pathAs, suspects.length)(await visit.page.evaluate(reachedByArrows, suspects));
    const unreachable = skipped.filter((step) => !byArrows.includes(step.target.selector));
    if (unreachable.length > 0)
      findings.push({
        rule: 'unreachable-control',
        // One forgotten control is annoying. When it is a pattern, the page is closed for them.
        severity: isPattern(unreachable.length, normal.steps.length) ? 'blocker' : 'friction',
        title: `They could not reach ${listOf(unreachable.map((s) => quote(s.target)))} with the keyboard.`,
        normally: 'A click with the mouse works.',
        targets: unreachable.map((s) => s.target),
        exhibits: await pictureOf(
          visit,
          trip,
          unreachable.map((s) => s.target),
        ),
      });

    const deaf = await ignoresKeys(visit, normal);
    if (deaf.length > 0)
      findings.push({
        rule: 'click-only-control',
        severity: isPattern(deaf.length, normal.steps.length) ? 'blocker' : 'friction',
        title: `They pressed Enter on ${listOf(deaf.map((s) => quote(s.target)))} and nothing happened.`,
        normally: 'A click with the mouse works.',
        targets: deaf.map((s) => s.target),
      });

    const { invisible, pictured } = trip;
    if (invisible.length >= 3 && invisible.length >= pictured / 3)
      findings.push({
        rule: 'invisible-focus',
        title:
          invisible.length === pictured
            ? 'Nothing on the page showed them where they were.'
            : `At ${invisible.length} of ${pictured} stops nothing showed them where they were.`,
        targets: invisible.map((stop) => stop.target),
        exhibits: path,
      });

    const lost = longestRun(trip.stops, (stop) => !stop.shows && !stop.frame);
    if (lost.length >= 3) {
      const under = lost.find((stop) => stop.coveredBy)?.coveredBy;
      findings.push({
        rule: 'focus-goes-missing',
        title: `For ${lost.length} presses of Tab in a row, the focus was somewhere they could not see.`,
        facts: under ? [{ label: 'Hidden under', value: under }] : [],
        targets: lost.map((stop) => stop.target),
      });
    }
    return findings;
  },
};

const isInDoubt = ({ doubted }: Visit, { selector }: TargetRef): boolean => doubted?.has(selector) ?? true;

const isPattern = (count: number, all: number): boolean => count >= 2 && count >= all / 3;

interface Trip {
  stops: Stop[];
  invisible: Stop[];
  /** Stops where we could tell whether something shows. */
  pictured: number;
  trappedAt?: Stop;
  unreached: number;
}

async function tabThrough(visit: Visit): Promise<Trip> {
  const { page } = visit;
  await page.evaluate(() => {
    // Smooth scrolling would still be on its way when we look. People end up in the same place without it.
    const jump = new CSSStyleSheet();
    jump.replaceSync('* { scroll-behavior: auto !important; }');
    document.adoptedStyleSheets.push(jump);
    // Start at the very top, wherever the last click was.
    scrollTo({ top: 0, behavior: 'instant' });
    const had = document.body.getAttribute('tabindex');
    document.body.tabIndex = -1;
    document.body.focus({ preventScroll: true });
    if (had === null) document.body.removeAttribute('tabindex');
    else document.body.setAttribute('tabindex', had);
  });
  const trip: Trip = { stops: [], invisible: [], pictured: 0, unreached: 0 };
  let nowhere = 0;
  for (let press = 0; press < MAX_PRESSES && visit.timeLeft() > 12_000; press++) {
    await page.keyboard.press('Tab');
    let stop = stopAs(await page.evaluate(whereAmI));
    if (stop && !stop.shows) {
      // Some pages bring it into view themselves, a moment later.
      await sleep(250);
      stop = stopAs(await page.evaluate(whereAmI));
    }
    if (!stop) {
      if (trip.stops.length > 0 || ++nowhere > 2) break;
      continue;
    }
    const places = new Set(trip.stops.map((s) => s.target.selector));
    // With one or two places it can also be a trap right at the start, and `isStuck` finds out.
    const cameAround = places.size > 2 && stop.target.selector === trip.stops[0]?.target.selector;
    if (cameAround) break;
    trip.stops.push(stop);
    const isNew = !places.has(stop.target.selector);
    if (isNew && stop.shows && !stop.frame && !stop.caret && trip.pictured < MAX_PICTURES) {
      const shows = await showsFocus(page, stop);
      if (shows !== undefined) trip.pictured++;
      if (shows === false) trip.invisible.push(stop);
    }
    if (await isStuck(page, trip.stops)) {
      const reached = new Set(trip.stops.map((s) => s.target.selector));
      const others = await page.evaluate(
        (known) =>
          window.__12strangers
            .all('a[href], button, input:not([type="radio"]), select, textarea, summary, [tabindex="0"]')
            .filter(
              (el) =>
                !el.closest('[inert]') &&
                window.__12strangers.isVisible(el) &&
                window.__12strangers.canFocus(el) &&
                !known.includes(window.__12strangers.pathOf(el)),
            ).length,
        [...reached],
      );
      trip.unreached = number(others);
      // A small page comes back to its one or two controls all the time, and nothing is out of reach.
      if (trip.unreached > 0 || places.size > 2) trip.trappedAt = stop;
      break;
    }
  }
  return trip;
}

/** Focus keeps coming back to the same one or two elements, and Escape does not help. */
async function isStuck(page: Page, stops: Stop[]): Promise<boolean> {
  const recent = stops.slice(-8);
  if (recent.length < 8 || recent.some((stop) => stop.frame || stop.wayOut)) return false;
  const places = new Set(recent.map((stop) => stop.target.selector));
  if (places.size > 2) return false;
  await page.keyboard.press('Escape');
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press('Tab');
    const now = stopAs(await page.evaluate(whereAmI));
    if (!now || !places.has(now.target.selector)) return false;
  }
  return true;
}

/**
 * Compares pictures of the element with and without focus. Identical pictures mean that nothing
 * shows. Undefined when the place does not hold still, or when no picture could be taken.
 */
async function showsFocus(page: Page, stop: Stop): Promise<boolean | undefined> {
  const size = page.viewportSize() ?? { width: 1280, height: 800 };
  // When a link fills a whole card, the ring is drawn around the card and not around the link.
  const margin = 100;
  const x = Math.max(0, Math.floor(stop.box.x - margin));
  const y = Math.max(0, Math.floor(stop.box.y - margin));
  const clip = {
    x,
    y,
    width: Math.min(size.width - x, Math.ceil(stop.box.width + margin * 2)),
    height: Math.min(size.height - y, Math.ceil(stop.box.height + margin * 2)),
  };
  if (clip.width < 4 || clip.height < 4) return undefined;
  const look = async (): Promise<Buffer> => {
    await sleep(60);
    return page.screenshot({ clip, type: 'png', timeout: 5000 });
  };
  const el = await page.evaluateHandle(() => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    return el as HTMLElement | null;
  });
  try {
    const before = await look();
    await el.evaluate((node) => node?.blur());
    const without = await look();
    await el.evaluate((node) => node?.focus({ preventScroll: true, focusVisible: true } as FocusOptions));
    if (before.equals(without)) return false;
    // A picture that arrives late or a banner that moves makes a difference as well. Focus makes the same one twice.
    const again = await look();
    if (again.equals(before)) return true;
    return again.equals(without) ? false : undefined;
  } catch {
    return undefined;
  } finally {
    await el.dispose();
  }
}

async function ignoresKeys(visit: Visit, normal: Normal): Promise<PlannedStep[]> {
  const { page } = visit;
  const suspects = normal.steps
    .map((s) => s.step)
    .filter(
      (step) =>
        step.focusable &&
        isInDoubt(visit, step.target) &&
        !/^(button|summary|a|input|select|textarea)$/.test(step.tag) &&
        !ARROW_KEY_ROLES.has(step.target.role),
    );
  const deaf: PlannedStep[] = [];
  for (const step of suspects.slice(0, 5)) {
    let heard = false;
    for (const key of ['Enter', ' ']) {
      const ready = await page.evaluate(
        ([s, offLimits]) => {
          const kit = window.__12strangers;
          const at = kit.locate(s, offLimits);
          const el = kit.find(s.target.selector);
          if (!at.found || !(el instanceof HTMLElement) || kit.isOffLimits(el, offLimits)) return false;
          el.focus({ preventScroll: true });
          kit.watch(s);
          return document.activeElement === el;
        },
        [step, OFF_LIMITS] as const,
      );
      if (!ready) {
        heard = true; // We could not try it, so we do not blame it.
        break;
      }
      await page.keyboard.press(key);
      await sleep(600);
      if (didSomething(await stopWatch(page))) {
        heard = true;
        break;
      }
    }
    if (!heard) deaf.push(step);
  }
  return deaf;
}

/** The top of the page with every stop on it, or the place where Tab went past something. */
async function pictureOf(visit: Visit, trip: Trip, skipped: TargetRef[] = []): Promise<Exhibit[]> {
  const { page } = visit;
  const paths = skipped.map((target) => target.selector);
  await page.evaluate((all) => {
    (document.activeElement as HTMLElement | null)?.blur();
    scrollTo({ top: 0, behavior: 'instant' });
    window.__12strangers.find(all[0] ?? '')?.scrollIntoView({ block: 'center', behavior: 'instant' });
  }, paths);
  await sleep(150);
  const boxes = await page.evaluate((all) => {
    const boxes = all.flatMap((path) => window.__12strangers.find(path)?.getBoundingClientRect() ?? []);
    const marks = boxes.map((box) => ({
      x: box.x / innerWidth,
      y: box.y / innerHeight,
      w: box.width / innerWidth,
      h: box.height / innerHeight,
    }));
    return { top: scrollY, left: scrollX, marks };
  }, paths);
  const { top, left, marks } = boxesAs(boxes);
  const shot =
    skipped.length > 0
      ? await visit.takeShot('skipped', 'The page with red boxes around what the Tab key skipped', marks)
      : await visit.takeShot('tab-stops', 'The page with every stop of the Tab key');
  const size = page.viewportSize() ?? { width: 1280, height: 800 };
  if (!shot) return [];
  const invisible = new Set(trip.invisible);
  const stops: FocusStop[] = trip.stops
    .map((stop, index) => ({
      n: index + 1,
      x: (stop.left - left + Math.min(stop.box.width / 2, 24)) / size.width,
      y: (stop.top - top + stop.box.height / 2) / size.height,
      name: stop.target.name,
      ...(skipped.length === 0 && (invisible.has(stop) || !stop.shows) ? { bad: true } : {}),
    }))
    .filter((stop) => stop.x > 0 && stop.x < 1 && stop.y > 0 && stop.y < 1);
  const caption =
    skipped.length > 0
      ? 'The numbers show where the Tab key took them. It went past everything that has a red box around it.'
      : 'Where the Tab key took them';
  return [{ kind: 'path', caption, shot, stops }];
}

function longestRun<T>(items: T[], test: (item: T) => boolean): T[] {
  let best: T[] = [];
  let run: T[] = [];
  for (const item of items) {
    run = test(item) ? [...run, item] : [];
    if (run.length > best.length) best = run;
  }
  return best;
}
