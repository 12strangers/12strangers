import { blankPage, compare, newErrors } from '../core/common.ts';
import { excerpt, listOf, quote } from '../core/sentences.ts';
import { list, number, record, TARGET } from '../core/shape.ts';
import type { FindingInput, Normal, StrangerDefinition, TargetRef, Visit } from '../core/types.ts';
import { sleep } from '../core/visit.ts';
import { didSomething } from '../core/walk.ts';

const HYDRATION =
  /hydrat|did not match|didn't match the client|server rendered html|minified react error #(418|419|421|422|423|425)\b/i;
const BROKEN_VALUE = /\b(Invalid Date|NaN)\b|\[object Object\]/;
/** The page looks for a piece of text that the translation has replaced. */
const LOST_NODE = /failed to execute '(removeChild|insertBefore|replaceChild)' on 'Node'/i;

/**
 * Does to the page what Google's translation does in Chrome: every text node,
 * even a lone number, is replaced by two nested font elements that hold a new
 * text node, and so is text that shows up later. Compared with the DOM that
 * Google's own library leaves behind (December 2026).
 *
 * The words are not really translated. They get accents and grow by a third,
 * like English that becomes German, so the result can be compared with the
 * original.
 */
function translatePage(): void {
  const done = new WeakSet<Node>();
  const accents: Record<string, string> = {
    a: 'á',
    e: 'é',
    i: 'í',
    o: 'ó',
    u: 'ú',
    A: 'Á',
    E: 'É',
    I: 'Í',
    O: 'Ó',
    U: 'Ú',
  };
  const change = (text: string): string =>
    text
      .replace(/\p{L}{3,}/gu, (word) => word + '·'.repeat(Math.ceil(word.length * 0.3)))
      .replace(/[aeiou]/gi, (letter) => accents[letter] ?? letter);
  const leftAlone = (node: Node): boolean => {
    for (let el = node.parentElement; el; el = el.parentElement) {
      if (/^(script|style|noscript|textarea|code|pre|svg|template)$/.test(el.localName)) return true;
      if (el.isContentEditable || el.getAttribute('translate') === 'no' || el.classList.contains('notranslate'))
        return true;
    }
    return false;
  };
  const translate = (root: Node): void => {
    const nodes: Text[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    for (const node of nodes) {
      if (done.has(node) || !/\S/.test(node.data) || leftAlone(node)) continue;
      const outer = document.createElement('font');
      const inner = document.createElement('font');
      outer.dir = inner.dir = 'auto';
      outer.style.verticalAlign = inner.style.verticalAlign = 'inherit';
      const fresh = document.createTextNode(change(node.data));
      done.add(fresh);
      inner.append(fresh);
      outer.append(inner);
      node.parentNode?.replaceChild(outer, node);
    }
  };
  document.documentElement.classList.add('translated-ltr');
  document.documentElement.lang = 'bn';
  translate(document.body);
  new MutationObserver((records) => {
    for (const record of records)
      for (const node of record.addedNodes) {
        if (node instanceof Element) translate(node);
        else if (node instanceof Text && !done.has(node) && node.parentNode) translate(node.parentNode);
      }
  }).observe(document.body, { childList: true, subtree: true });
}

interface CutOff extends TargetRef {
  /** Share of the text that does not fit, from 0 to 1. */
  lost: number;
}

const cutOffAs = list(record<CutOff>({ ...TARGET, lost: number }), 2000);

/** Runs in the page: controls and headings that cannot grow. */
function cutOff(): CutOff[] {
  const kit = window.__12strangers;
  return kit
    .all('button, [role="button"], [role="tab"], nav a, header a, label, h1, h2, h3')
    .filter((el): el is HTMLElement => el instanceof HTMLElement && kit.isVisible(el) && el.clientWidth > 20)
    .flatMap((el) => {
      const style = getComputedStyle(el);
      if (!/hidden|clip/.test(style.overflowX)) return [];
      const lost = 1 - el.clientWidth / el.scrollWidth;
      return [{ selector: kit.pathOf(el), role: kit.roleOf(el), name: kit.nameOf(el), html: kit.tagOf(el), lost }];
    });
}

export const translator: StrangerDefinition = {
  id: 'translator',
  name: 'The Translator',
  line: "Reads your page in another language, with the browser's built-in translation, from another time zone.",
  why: 'More than 1 billion people ask Google for a translation every month. Browser translation rewrites your text while the page runs, and some apps crash because of it.',
  source: {
    label: 'Google, 2026',
    url: 'https://blog.google/products-and-platforms/products/translate/fun-facts-google-translate-20-years/',
  },
  welcome: 'Read the whole page in another language, and every button still worked.',
  context: { locale: 'bn-BD', timezoneId: 'Asia/Dhaka' },
  needsText: true,
  rules: [
    {
      id: 'translation-crash',
      severity: 'blocker',
      needsSecondVisit: true,
      title: 'The page crashes in translation',
      means:
        'Translation puts its own elements where your text was. When the page then adds or removes a piece of text there, the old piece is gone and the browser throws an error. React answers such an error by taking the whole page away.',
      fix: 'Give text that comes and goes an element of its own, and the text next to it as well. Your code then only touches these elements, and they are still there after the translation. An error boundary keeps the rest of the page alive.',
      example: {
        lang: 'jsx',
        before: "<p>\n  {saved && 'Saved. '}\n  Thank you\n</p>",
        after: '<p>\n  {saved && <span>Saved. </span>}\n  <span>Thank you</span>\n</p>',
      },
      refs: [
        {
          label: 'React issue 11538: Google Translate and text nodes',
          url: 'https://github.com/react/react/issues/11538',
        },
        {
          label: 'React: catching rendering errors with an error boundary',
          url: 'https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary',
        },
      ],
    },
    {
      id: 'frozen-text',
      severity: 'blocker',
      needsSecondVisit: true,
      title: 'Text stops updating',
      means:
        'After the browser translates the page, your code keeps updating the old text that is no longer on the screen. The person sees stale numbers, prices or messages and cannot know it.',
      fix: 'Wrap text that changes in its own element and replace the content of that element, instead of a bare text node next to other content. In React, put `{count}` in a `<span>`. If a value must never be translated, add `translate="no"`.',
      example: {
        lang: 'jsx',
        before: '<button>\n  Basket {count}\n</button>',
        after: '<button>\n  <span>Basket</span> <span>{count}</span>\n</button>',
      },
      refs: [
        {
          label: 'React issue 11538: Google Translate and text nodes',
          url: 'https://github.com/react/react/issues/11538',
        },
      ],
    },
    {
      id: 'wrong-clock',
      severity: 'note',
      needsSecondVisit: true,
      title: 'Server and browser disagree about time or language',
      means:
        'The server wrote a date or number in one format and the browser expected another one. The framework throws the server version away and starts again, which is slow and can flicker.',
      fix: 'Render dates and numbers with an explicit locale and time zone on both sides, or render them only in the browser after the first paint.',
      refs: [
        {
          label: 'React: fixing hydration errors',
          url: 'https://react.dev/reference/react-dom/client/hydrateRoot#handling-different-client-and-server-content',
        },
      ],
    },
    {
      id: 'broken-value',
      severity: 'friction',
      title: 'A date or number is broken',
      means: 'The page shows "Invalid Date" or "NaN" to people whose language writes dates or digits in another way.',
      fix: 'Never parse text that was formatted for people. Keep dates as ISO strings and numbers as numbers, and format them only for display.',
    },
    {
      id: 'cut-off-label',
      severity: 'note',
      title: 'Longer words do not fit',
      means:
        'Most languages need more room than English. Labels that barely fit in English are cut off in translation.',
      fix: 'Let buttons and headings grow or wrap. Avoid fixed widths and `overflow: hidden` on text.',
      refs: [
        { label: 'W3C: text size in translation', url: 'https://www.w3.org/International/articles/article-text-size' },
      ],
    },
  ],

  async afterLoad(visit) {
    visit.notes['early'] = [...visit.log.errors, ...visit.log.consoleErrors];
    const before = cutOffAs(await visit.page.evaluate(cutOff));
    await visit.page.evaluate(translatePage);
    await sleep(500);
    const known = new Map(before.map((target) => [target.selector, target]));
    visit.notes['cutOff'] = cutOffAs(await visit.page.evaluate(cutOff))
      .filter(({ selector, lost }) => lost >= 0.12 && (known.get(selector)?.lost ?? 0) < 0.12)
      // Nobody would find their button under its translated name.
      .map((target) => ({ ...target, name: known.get(target.selector)?.name ?? target.name }));
    const shot = await visit.takeShot('translated', 'The page after translation');
    if (shot) visit.shot = shot;
  },

  async check(visit, normal) {
    const findings: FindingInput[] = [];
    if (normal.steps.length === 0) visit.welcome = 'Read the whole page in another language.';
    // A page that greets them in their own language is not missing anything.
    const { lang, url } = visit.arrival;
    const mine = normal.first.arrival;
    if (lang.slice(0, 2) !== mine.lang.slice(0, 2) || new URL(url).pathname !== new URL(mine.url).pathname)
      visit.skip.add('missing-content');

    const crash = translationCrash(visit, normal);
    findings.push(...(crash ? [crash] : frozenText(visit, normal)));

    const early = (visit.notes['early'] as string[] | undefined) ?? [];
    const usual = new Set([...normal.errors, ...normal.first.log.consoleErrors, ...normal.second.log.consoleErrors]);
    const mismatch = early.filter(
      (text) => HYDRATION.test(text) && !usual.has(text) && ![...usual].some((known) => HYDRATION.test(known)),
    );
    if (mismatch[0])
      findings.push({
        rule: 'wrong-clock',
        title: 'The page was built for another time zone or language and had to start over in the browser.',
        facts: [{ label: 'Error', value: mismatch[0] }],
      });

    const broken = visit.arrival.lines.find(
      (line) => BROKEN_VALUE.test(line.text) && !mine.lines.some((l) => l.at === line.at && BROKEN_VALUE.test(l.text)),
    );
    if (broken)
      findings.push({
        rule: 'broken-value',
        title: `The page shows them ${excerpt(broken.text)}.`,
        facts: [{ label: 'You see', value: mine.lines.find((l) => l.at === broken.at)?.text ?? 'a normal value' }],
        targets: [{ selector: broken.at, role: 'text', name: broken.text }],
      });

    const cut = (visit.notes['cutOff'] as CutOff[] | undefined) ?? [];
    if (cut.length > 0)
      findings.push({
        rule: 'cut-off-label',
        severity:
          cut.filter((target) => target.role !== 'clickable' && target.lost > 0.2).length >= 3 ? 'friction' : 'note',
        title: `${listOf(cut.map(quote))} ${cut.length === 1 ? 'is' : 'are'} cut off when the words get a third longer.`,
        targets: cut.map(({ lost: _, ...target }) => target),
      });
    return findings;
  },
};

/** The common checks see what is broken. This knows the reason. */
function translationCrash(visit: Visit, normal: Normal): FindingInput | undefined {
  const errors = newErrors(visit, normal);
  const isLost = (error: string): boolean => LOST_NODE.test(error);
  const threw = errors.some(isLost);
  // An error boundary catches the error, and React then only writes it to the console.
  const usual = [normal.first, normal.second].some(({ log }) => log.consoleErrors.some(isLost));
  const lost = [...new Set([...errors, ...(usual ? [] : visit.log.consoleErrors)])].filter(isLost);
  if (lost.length === 0) return undefined;
  for (const consequence of ['blank-page', 'dead-control', 'error-message', 'page-error']) visit.skip.add(consequence);
  const blank = blankPage(visit, normal, errors);
  if (blank) return { ...blank, rule: 'translation-crash' };
  // A timer can crash while they press an innocent button. The guilty one did not bring its text.
  const step = visit.steps.find(
    (one) => (!threw || one.errors.some(isLost)) && (one.missedText.length > 0 || !didSomething(one.effect)),
  );
  return {
    rule: 'translation-crash',
    severity: 'friction',
    title: step
      ? `They pressed ${quote(step.step.target)} and a part of the page crashed.`
      : 'A part of the page crashed after the translation.',
    facts: lost.slice(0, 3).map((value) => ({ label: 'Error', value })),
    ...(step
      ? {
          targets: [step.step.target],
          exhibits: compare(`After pressing ${quote(step.step.target)}`, normal, visit, step),
        }
      : {}),
  };
}

function frozenText(visit: Visit, normal: Normal): FindingInput[] {
  const frozen = visit.steps.flatMap((step) => {
    const same = normal.steps.find((n) => n.step.index === step.step.index);
    const stuck =
      same &&
      // After "Loading…" a button often gets its old name back.
      !same.isUnfinished &&
      same.effect.added.length > 0 &&
      step.missedText.length === same.effect.added.length &&
      step.staleText.length > 0;
    return stuck && step.outcome === 'done' && step.words > visit.arrival.words * 0.2 ? [{ step, same }] : [];
  });
  const [first] = frozen;
  if (!first) return [];
  // The control works. It is the text that no longer listens.
  visit.skip.add('dead-control');
  return [
    {
      rule: 'frozen-text',
      title: `They pressed ${quote(first.step.step.target)} and the page kept showing the old text.`,
      normally: `${excerpt(first.same.effect.added[0] ?? '', 90)} appears.`,
      facts: [
        { label: 'You see', value: first.same.effect.added[0] ?? '' },
        { label: 'They still see', value: first.step.staleText[0] ?? '' },
        ...first.step.errors.slice(0, 2).map((value) => ({ label: 'Error', value })),
      ],
      targets: frozen.map(({ step }) => step.step.target),
      exhibits: compare(`After pressing ${quote(first.step.step.target)}`, normal, visit, first.step),
    },
  ];
}
