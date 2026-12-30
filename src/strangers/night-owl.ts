import { contrastsOf } from '../core/pixels.ts';
import { excerpt, listOf } from '../core/sentences.ts';
import { box as boxAs, list, maybe, number, path, place, record, text } from '../core/shape.ts';
import type { FindingInput, StrangerDefinition, Visit } from '../core/types.ts';
import { norm, wordsOf } from '../core/words.ts';

interface Reading {
  at: string;
  text: string;
  /** Contrast by the style sheet, or undefined when a picture lies behind the text. */
  ratio?: number;
}

const readingAs = record<Reading>({ at: path, text: text(400), ratio: maybe(number) });

/** Below this, text is not just hard to read, it is practically gone. */
const GONE = 2;
const FINE = 3;
/** Photographing every line of a long page would take too long. */
const MAX_PICTURES = 12;

/** Runs in the page: contrast of every visible line of text, from computed styles. */
function measureContrast(): Reading[] {
  const kit = window.__12strangers;
  const canvas = new OffscreenCanvas(1, 1);
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  type Color = [number, number, number, number];
  const known = new Map<string, Color>();
  const parse = (css: string): Color => {
    const cached = known.get(css);
    if (cached || !pen) return cached ?? [0, 0, 0, 1];
    pen.clearRect(0, 0, 1, 1);
    pen.fillStyle = css;
    pen.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, a = 0] = pen.getImageData(0, 0, 1, 1).data;
    const color: Color = [r, g, b, a / 255];
    known.set(css, color);
    return color;
  };
  const over = (top: Color, under: Color): Color => {
    const a = top[3];
    return [top[0] * a + under[0] * (1 - a), top[1] * a + under[1] * (1 - a), top[2] * a + under[2] * (1 - a), 1];
  };
  const linear = (value: number): number =>
    value / 255 <= 0.04045 ? value / 255 / 12.92 : ((value / 255 + 0.055) / 1.055) ** 2.4;
  const brightness = (c: Color): number => 0.2126 * linear(c[0]) + 0.7152 * linear(c[1]) + 0.0722 * linear(c[2]);

  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;width:0;height:0;background:Canvas';
  document.documentElement.append(probe);
  const paper = parse(getComputedStyle(probe).backgroundColor);
  probe.remove();

  const behind = (el: Element): Color | undefined => {
    const layers: Color[] = [];
    for (let node: Element | null = el; node; node = node.parentElement) {
      const style = getComputedStyle(node);
      if (style.backgroundImage !== 'none') return undefined;
      const color = parse(style.backgroundColor);
      if (color[3] > 0) layers.push(color);
      if (color[3] >= 0.99) break;
    }
    return layers.reduceRight((under, layer) => over(layer, under), paper);
  };

  return kit.lines().map((line): Reading => {
    const block = kit.find(line.at);
    if (!block) return { at: line.at, text: line.text };
    // The color that counts belongs to the element that holds the text itself.
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT, (node) =>
      /\S/.test((node as Text).data) && node.parentElement && kit.isVisible(node.parentElement)
        ? NodeFilter.FILTER_ACCEPT
        : NodeFilter.FILTER_SKIP,
    );
    const el = walker.nextNode()?.parentElement ?? block;
    const style = getComputedStyle(el);
    const back = behind(el);
    if (!back || style.webkitTextFillColor !== style.color || style.textShadow !== 'none')
      return { at: line.at, text: line.text };
    const front = over(parse(style.color), back);
    const [a, b] = [brightness(front), brightness(back)];
    return { at: line.at, text: line.text, ratio: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
  });
}

/** A picture of the first line of a text. Asks twice, because a busy computer can take its time. */
async function photographLine({ page }: Visit, at: string): Promise<Buffer | undefined> {
  const found = await page.evaluate((path) => {
    const el = window.__12strangers.find(path);
    if (!el) return undefined;
    el.scrollIntoView({ block: 'center', behavior: 'instant' });
    const range = document.createRange();
    range.selectNodeContents(el);
    const box = range.getClientRects()[0] ?? el.getBoundingClientRect();
    const x = Math.max(0, box.x);
    const y = Math.max(0, box.y);
    return { x, y, width: Math.min(box.width, innerWidth - x), height: Math.min(box.height, innerHeight - y) };
  }, at);
  const clip = maybe(boxAs)(found);
  if (!clip || clip.width < 4 || clip.height < 4 || clip.width > 5000 || clip.height > 5000) return undefined;
  const take = (timeout: number) => page.screenshot({ clip, type: 'png', timeout });
  return take(4000).catch(() => take(10_000).catch(() => undefined));
}

export const nightOwl: StrangerDefinition = {
  id: 'night-owl',
  name: 'The Night Owl',
  line: 'Keeps dark mode on, day and night.',
  why: 'About 4 in 10 pages opened in Chrome are opened with dark mode on. If your style sheet reacts to it, every color has to be ready.',
  source: {
    label: 'Chrome usage data, December 2026',
    url: 'https://chromestatus.com/metrics/feature/timeline/popularity/3581',
  },
  welcome: 'Read everything in the dark.',
  context: { colorScheme: 'dark' },
  needsText: true,
  rules: [
    {
      id: 'unreadable-dark',
      severity: 'friction',
      needsSecondVisit: true,
      title: 'Text disappears in dark mode',
      means:
        'Part of the page switched to dark colors and part of it did not. Dark text on a dark background cannot be read.',
      fix: 'Set text and background together, ideally through a few custom properties that change in one place. If you do not support dark mode, set `color-scheme: light` and both colors on the body.',
      example: {
        lang: 'css',
        before: '@media (prefers-color-scheme: dark) {\n  body { background: #17120e; }\n}\n.text { color: #2b2118; }',
        after:
          ':root { --paper: #fff; --ink: #2b2118; }\n@media (prefers-color-scheme: dark) {\n  :root { --paper: #17120e; --ink: #f3e9dc; }\n}\nbody { background: var(--paper); color: var(--ink); }',
      },
      refs: [
        { label: 'WCAG 1.4.3 Contrast (Minimum)', url: 'https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum' },
      ],
    },
  ],

  measure: (visit) => visit.page.evaluate(measureContrast).then(list(readingAs, 10_000)),

  async check(visit, normal) {
    // Some pages flicker, so only what was easy to read for both normal visitors counts.
    const day = new Map<string, number>();
    for (const { text, ratio } of ((normal.measured.get('night-owl') ?? []) as Reading[][]).flat())
      if (ratio !== undefined) day.set(norm(text), Math.min(ratio, day.get(norm(text)) ?? ratio));
    const night = (visit.measured as Reading[] | undefined) ?? [];
    const suspects = night.filter(
      (r) => r.ratio !== undefined && r.ratio < GONE && (day.get(norm(r.text)) ?? 0) >= FINE,
    );
    if (suspects.length === 0) return [];

    // Computed styles cannot see everything, so look at the real pixels before saying anything.
    const browser = visit.context.browser();
    const pictured: { suspect: Reading; picture: Buffer }[] = [];
    for (const suspect of suspects.slice(0, MAX_PICTURES)) {
      if (visit.timeLeft() < 10_000) break;
      const picture = await photographLine(visit, suspect.at);
      if (picture) pictured.push({ suspect, picture });
    }
    const contrasts = browser
      ? await contrastsOf(
          browser,
          pictured.map(({ picture }) => picture),
        )
      : [];
    const confirmed = pictured
      .map(({ suspect }, i) => ({ ...suspect, real: contrasts[i] ?? 21 }))
      .filter(({ real }) => real < GONE + 0.3)
      .sort((a, b) => a.real - b.real);
    const [worst] = confirmed;
    if (!worst) return [];

    const count = (lines: Reading[]): number => lines.reduce((sum, r) => sum + wordsOf(r.text).length, 0);
    const share = (count(suspects) * (confirmed.length / pictured.length)) / Math.max(1, count(night));
    const box = await visit.page.evaluate((path) => {
      const el = window.__12strangers.find(path);
      el?.scrollIntoView({ block: 'center', behavior: 'instant' });
      const box = el?.getBoundingClientRect();
      return box
        ? { x: box.x / innerWidth, y: box.y / innerHeight, w: box.width / innerWidth, h: box.height / innerHeight }
        : undefined;
    }, worst.at);
    const mark = maybe(place)(box);
    const shot = await visit.takeShot('dark', 'Text that cannot be read in dark mode', mark ? [mark] : []);
    const finding: FindingInput = {
      rule: 'unreadable-dark',
      severity: share > 0.3 ? 'blocker' : 'friction',
      title: `They could not read ${listOf(
        confirmed.map((r) => excerpt(r.text, 50)),
        2,
      )}. The text has the color of the background.`,
      normally: `In light mode the contrast is ${(day.get(norm(worst.text)) ?? 0).toFixed(1)} to 1.`,
      facts: [
        { label: 'Contrast in dark mode', value: `${worst.real.toFixed(1)} to 1` },
        { label: 'Affected', value: `about ${Math.max(1, Math.round(share * 100))}% of the text` },
      ],
      targets: confirmed.map((r) => ({ selector: r.at, role: 'text', name: r.text })),
      exhibits: shot ? [{ kind: 'shot', caption: 'What they see', shot }] : [],
    };
    return [finding];
  },
};
