import { expectedLines } from '../core/normal.ts';
import { excerpt, listOf, percent } from '../core/sentences.ts';
import { flag, list, maybe, number, oneOf, place, record, TARGET } from '../core/shape.ts';
import type { Exhibit, FindingInput, StrangerDefinition, TargetRef, Visit } from '../core/types.ts';
import { sleep } from '../core/visit.ts';
import { lossOf } from '../core/words.ts';

interface Mover extends TargetRef {
  kind: 'video' | 'element';
  /** A video with its own pause button. */
  pausable?: boolean;
}

interface Hidden extends TargetRef {
  reason: string;
}

const moverAs = record<Mover>({ ...TARGET, kind: oneOf('element', 'video'), pausable: maybe(flag) });
const hiddenAs = record<Hidden>({ ...TARGET, reason: oneOf('opacity: 0', 'visibility: hidden') });

/** Runs in the page: what is still moving on its own? */
async function findMovers(): Promise<Mover[]> {
  const kit = window.__12strangers;
  const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
  const elements = [...document.body.querySelectorAll('*')].slice(0, 6000);
  const where = (): DOMRect[] => elements.map((el) => el.getBoundingClientRect());
  const first = where();
  await wait(500);
  const second = where();
  await wait(500);
  const third = where();
  const moved = (a: DOMRect | undefined, b: DOMRect | undefined): boolean =>
    a !== undefined &&
    b !== undefined &&
    Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.width - b.width) + Math.abs(a.height - b.height) > 3;
  const moving = new Set(elements.filter((_, i) => moved(first[i], second[i]) && moved(second[i], third[i])));
  const big = (el: Element, min: number): boolean => {
    const box = el.getBoundingClientRect();
    return Math.min(box.width, innerWidth) * Math.min(box.height, innerHeight) >= min;
  };
  const ref = (el: Element, kind: Mover['kind']): Mover => ({
    selector: kit.pathOf(el),
    role: kind,
    name: kit.nameOf(el),
    html: kit.tagOf(el),
    kind,
  });
  const outer = [...moving].filter(
    (el) => !(el.parentElement && moving.has(el.parentElement)) && kit.isVisible(el) && big(el, 8000),
  );
  // Many siblings that move together are one thing, so name their parent.
  const groups = new Set(
    outer.map((el) =>
      outer.filter((other) => other.parentElement === el.parentElement).length > 2 && el.parentElement
        ? el.parentElement
        : el,
    ),
  );
  const videos = kit
    .all('video')
    .filter(
      (el) =>
        el instanceof HTMLVideoElement &&
        !el.paused &&
        !el.ended &&
        (el.loop || el.duration > 5) &&
        kit.isVisible(el) &&
        big(el, 40_000),
    );
  return [
    ...[...groups].map((el) => ref(el, 'element')),
    ...videos.map((el) => ({ ...ref(el, 'video'), pausable: (el as HTMLVideoElement).controls })),
  ].slice(0, 8);
}

/** Runs in the page: is there a large canvas? What moves in there is not in the document. */
function hasDrawing(): boolean {
  const kit = window.__12strangers;
  return kit.all('canvas').some((el) => kit.isVisible(el) && el.clientWidth * el.clientHeight >= 40_000);
}

/** Runs in the page: which of these texts exist but cannot be seen? */
function findHidden(paths: string[]): Hidden[] {
  const kit = window.__12strangers;
  return paths.flatMap((path) => {
    const el = kit.find(path);
    if (!el || kit.isVisible(el) || !el.textContent?.trim()) return [];
    let node: Element | null = el;
    while (node && node !== document.body) {
      const style = getComputedStyle(node);
      if (style.opacity === '0' || style.visibility === 'hidden')
        return [
          {
            selector: kit.pathOf(node),
            role: 'text',
            name: kit.nameOf(el),
            html: kit.tagOf(node),
            reason: style.opacity === '0' ? 'opacity: 0' : 'visibility: hidden',
          },
        ];
      node = node.parentElement;
    }
    return [];
  });
}

/** The gap where the text should be. Both pictures of the arrival can look the same when it is further down. */
async function photographGap(visit: Visit, { selector, name }: TargetRef): Promise<Exhibit[]> {
  const box = await visit.page.evaluate((path) => {
    const el = window.__12strangers.find(path);
    el?.scrollIntoView({ block: 'center', behavior: 'instant' });
    const box = el?.getBoundingClientRect();
    return (
      box && { x: box.x / innerWidth, y: box.y / innerHeight, w: box.width / innerWidth, h: box.height / innerHeight }
    );
  }, selector);
  const mark = maybe(place)(box);
  await sleep(300);
  const label = excerpt(name, 40);
  const shot = mark && (await visit.takeShot('gap', `An empty space where ${label} should be`, [{ ...mark, label }]));
  return shot ? [{ kind: 'shot', caption: 'The text should be in the frame', shot }] : [];
}

function describe(mover: Mover | undefined): string {
  if (mover?.kind === 'video') return 'A video kept playing,';
  if (!mover?.name) return 'Part of the page kept moving,';
  return `The part with ${excerpt(mover.name, 40)} kept moving,`;
}

export const calmOne: StrangerDefinition = {
  id: 'calm-one',
  name: 'The Calm One',
  line: 'Asked their device for less motion, because movement makes them ill.',
  why: 'For some people, large movement on a page brings dizziness, nausea or a migraine. Every major system has a setting to ask for less of it.',
  source: { label: 'web.dev, prefers-reduced-motion', url: 'https://web.dev/articles/prefers-reduced-motion' },
  welcome: 'Asked for less motion, and the page kept still without hiding anything.',
  context: { reducedMotion: 'reduce' },
  rules: [
    {
      id: 'hidden-without-motion',
      severity: 'friction',
      needsSecondVisit: true,
      title: 'Content stays hidden without its animation',
      means:
        'The text starts invisible and an animation is supposed to reveal it. For people who asked for less motion the animation never runs, so the text never appears.',
      fix: 'Make the visible state the default and only start hidden when motion is allowed, for example inside `@media (prefers-reduced-motion: no-preference)`.',
      example: {
        lang: 'css',
        before:
          '.review { opacity: 0; animation: rise 1s forwards; }\n@media (prefers-reduced-motion: reduce) {\n  .review { animation: none; }\n}',
        after: '@media (prefers-reduced-motion: no-preference) {\n  .review { animation: rise 1s backwards; }\n}',
      },
      refs: [
        {
          label: 'MDN: prefers-reduced-motion',
          url: 'https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion',
        },
      ],
    },
    {
      id: 'keeps-moving',
      severity: 'friction',
      title: 'Something keeps moving anyway',
      means: 'They told their device that movement makes them ill, and this part of the page does not listen.',
      fix: 'Stop endless animations and autoplaying videos when `prefers-reduced-motion: reduce` is set, and offer a pause button for everybody.',
      example: {
        lang: 'css',
        before: '.strip { animation: slide 20s linear infinite; }',
        after:
          '@media (prefers-reduced-motion: no-preference) {\n  .strip { animation: slide 20s linear infinite; }\n}',
      },
      refs: [
        { label: 'WCAG 2.2.2 Pause, Stop, Hide', url: 'https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide' },
      ],
    },
  ],

  /** Before anybody presses a button, because what a button starts is what people asked for. */
  async afterLoad(visit) {
    if (visit.suspects && !visit.suspects.has('keeps-moving')) return;
    // Movement that ends within five seconds is fine.
    const age = number(await visit.page.evaluate(() => performance.now()));
    if (age < 5500) await sleep(Math.min(5500, 5500 - age));
    visit.notes['movers'] = list(moverAs, 8)(await visit.page.evaluate(findMovers));
  },

  async check(visit, normal) {
    const findings: FindingInput[] = [];
    const loss = lossOf(expectedLines(normal), visit.arrival);
    const paths = loss.missing.slice(0, 40).map((line) => line.at);
    const hidden = list(hiddenAs, 40)(await visit.page.evaluate(findHidden, paths));
    const lost = Math.max(0, normal.agreement - loss.kept);
    if (hidden.length > 0) visit.skip.add('missing-content');
    // A line or two may just be the other half of something that takes turns.
    if (hidden.length > 0 && (lost > 0.03 || loss.missing.some((line) => line.heading))) {
      const unique = [...new Map(hidden.map((target) => [target.selector, target])).values()];
      findings.push({
        rule: 'hidden-without-motion',
        severity: lost > 0.4 ? 'blocker' : 'friction',
        title: `${listOf(loss.missing.slice(0, 2).map((line) => excerpt(line.text, 50)))} never appeared, because the animation that reveals it was switched off.`,
        facts: [
          { label: 'Hidden by', value: unique[0]?.reason ?? 'opacity: 0' },
          { label: 'Affected', value: `${percent(Math.max(lost, 0.01))} of the text` },
        ],
        targets: unique.map(({ reason: _, ...target }) => target),
        exhibits: unique[0] ? await photographGap(visit, unique[0]) : [],
      });
    }

    if (visit.suspects && !visit.suspects.has('keeps-moving')) return findings;
    const movers = visit.notes['movers'] as Mover[];
    if (await visit.page.evaluate(hasDrawing))
      visit.welcome = 'Asked for less motion, and nothing stayed hidden. We cannot see what moves inside of a drawing.';
    if (movers.length > 0) {
      const [first] = movers;
      findings.push({
        rule: 'keeps-moving',
        severity: movers.every((mover) => mover.pausable) ? 'note' : 'friction',
        title: `${describe(first)} although they asked for less motion.`,
        targets: movers.map(({ kind: _, pausable: __, ...target }) => target),
      });
    }
    return findings;
  },
};
