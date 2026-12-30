/** Checks that make sense for every stranger, because they only compare. */

import { isErrorMessage } from './error-text.ts';
import { expectedLines } from './normal.ts';
import { excerpt, listOf, percent, quote } from './sentences.ts';
import type { Exhibit, Fact, FindingInput, Normal, Rule, StepResult, Visit } from './types.ts';
import { didSomething, gotFurther, newText } from './walk.ts';
import { isShown, type Loss, lossOf, norm } from './words.ts';

export const COMMON_RULES: Rule[] = [
  {
    id: 'blank-page',
    severity: 'blocker',
    needsSecondVisit: true,
    title: 'The page is empty',
    means: 'A normal visitor sees your page. This visitor sees nothing, or everything disappears after one click.',
    fix: "Open the page in this visitor's situation and read the first error in the console; it usually names the cause. Then make sure one failing part cannot take the whole page down, for example with an error boundary around it.",
    refs: [
      {
        label: 'React: catching rendering errors with an error boundary',
        url: 'https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary',
      },
    ],
  },
  {
    id: 'missing-content',
    severity: 'friction',
    needsSecondVisit: true,
    comparesText: true,
    title: 'Content is missing',
    means: 'Text or controls that a normal visitor gets never show up for this visitor.',
    fix: 'Find what puts the missing part on the page and why it does not run here. Content that matters should not depend on a script, font, cookie or animation that this visitor does not have.',
  },
  {
    id: 'error-message',
    severity: 'friction',
    needsSecondVisit: true,
    comparesText: true,
    title: 'The page answers with an error',
    means:
      'A normal visitor gets what they asked for. This visitor gets a message that something went wrong, and trying again does not help.',
    fix: 'The message is honest, but the person still cannot go on. Find what failed right before it, in the console or in the `catch` that writes the message, and make that part work in this situation.',
    example: {
      lang: 'js',
      before:
        "try {\n  fbq('track', 'ViewPrice'); // throws when an ad blocker removed it\n  showPrice();\n} catch {\n  show('Something went wrong.');\n}",
      after:
        "try {\n  showPrice();\n} catch {\n  show('Something went wrong.');\n}\nwindow.fbq?.('track', 'ViewPrice');",
    },
  },
  {
    id: 'dead-control',
    severity: 'friction',
    needsSecondVisit: true,
    title: 'A control does nothing',
    means:
      'A normal visitor presses it and something happens. This visitor presses it twice and nothing happens, without any message.',
    fix: 'Do the important thing first and the optional thing after it, and guard the optional part. A click handler should never depend on a third-party script being there.',
    example: {
      lang: 'js',
      before:
        "button.onclick = () => {\n  fbq('track', 'Lead'); // throws when an ad blocker removed it\n  openPanel();\n};",
      after: "button.onclick = () => {\n  openPanel();\n  window.fbq?.('track', 'Lead');\n};",
    },
  },
  {
    id: 'covered-control',
    severity: 'friction',
    needsSecondVisit: true,
    title: 'A control is out of reach',
    means:
      'The control is on the page but cannot be pressed. Another element lies on top of it, or longer words have pushed it off the screen.',
    fix: 'Check fixed and sticky elements, open banners and invisible overlays in this situation. Reserve space for them or let people close them. Let a row of buttons wrap when it gets too long.',
  },
  {
    id: 'page-error',
    severity: 'note',
    needsSecondVisit: true,
    title: 'An error that only this visitor gets',
    means:
      'A script failed for this visitor and not for a normal one. Nothing visible broke while we looked, but something may.',
    fix: 'Follow the error message to the script. Guard calls to things that may be missing for this visitor.',
  },
];

export function newErrors(visit: Visit, normal: Normal): string[] {
  return [...new Set(visit.log.errors)].filter((error) => !normal.errors.has(error));
}

/** "You saw / they saw" for one step, or for the arrival when no step is given. */
export function compare(caption: string, normal: Normal, visit: Visit, step?: StepResult): Exhibit[] {
  const you = step ? normal.first.steps.find((s) => s.step.index === step.step.index)?.shot : normal.first.shot;
  const them = step ? step.shot : visit.shot;
  return you && them ? [{ kind: 'compare', caption, you, them }] : [];
}

/** Buttons that only make sense while something on the page moves. */
const ABOUT_MOTION =
  /\b(pause|stop|play|autoplay|animations?|motion)\b|pausieren|anhalten|abspielen|pausar|reproducir|lecture/i;

const errorFacts = (errors: string[]): Fact[] => errors.slice(0, 3).map((value) => ({ label: 'Error', value }));

export function commonChecks(visit: Visit, normal: Normal): FindingInput[] {
  const { skip } = visit;
  const errors = newErrors(visit, normal);
  const blank = blankPage(visit, normal, errors);
  // Once the page is gone, everything else is a consequence of that.
  if (blank) return skip.has(blank.rule) ? [] : [blank];

  const findings: FindingInput[] = [];
  const loss = lossOf(expectedLines(normal), visit.arrival);
  const missing = missingContent(visit, normal, loss);
  if (missing) findings.push(missing);
  findings.push(
    ...errorMessages(visit, normal, loss),
    ...deadControls(visit, normal),
    ...coveredControls(visit, normal),
  );
  if (errors.length > 0 && !findings.some((f) => f.facts?.some((fact) => fact.label === 'Error')))
    findings.push(pageError(visit, errors));
  return findings.filter((finding) => !skip.has(finding.rule));
}

function pageError(visit: Visit, errors: string[]): FindingInput {
  // Some scripts fail on their own every few seconds, also while somebody presses an innocent button.
  const { unasked } = visit;
  // Whoever goes back to look again has to press the same things.
  const pressed = visit.steps.filter((step) =>
    step.errors.some((error) => errors.includes(error) && !unasked?.has(error)),
  );
  const [first] = pressed;
  let title = 'A script failed that works for a normal visitor.';
  if (errors.length > 1) title = `${errors.length} script errors that a normal visitor does not get.`;
  else if (first) title = `They pressed ${quote(first.step.target)} and a script failed.`;
  return { rule: 'page-error', title, facts: errorFacts(errors), targets: pressed.map((step) => step.step.target) };
}

export function blankPage(visit: Visit, normal: Normal, errors: string[]): FindingInput | undefined {
  // When one of the two normal visitors got little as well, nobody can be blamed.
  const words = Math.min(normal.first.arrival.words, normal.second.arrival.words);
  if (words < 3) return undefined;
  // A few words are too little to compare, but nothing at all is clear on a small page as well.
  const isSmall = words < 20;
  const { arrival } = visit;
  const neverThere = isSmall ? arrival.words === 0 && arrival.media === 0 : arrival.words < Math.max(4, words * 0.06);
  const facts = (left: number): Fact[] => [
    { label: 'Words you can read', value: String(words) },
    { label: 'Words they can read', value: String(left) },
    ...errorFacts(errors),
  ];
  if (neverThere)
    return {
      rule: 'blank-page',
      title:
        arrival.words < 10
          ? 'They opened the page and it was empty.'
          : `They opened the page and got ${arrival.words} of ${words} words.`,
      facts: facts(arrival.words),
      exhibits: compare('The same address, at the same moment', normal, visit),
      certain: errors.length > 0,
    };
  const usual = (step: StepResult) => normal.steps.find((s) => s.step.index === step.step.index);
  const broke = visit.steps.find((s, i) => {
    // After a step that led somewhere else, the page was opened again.
    const before = Math.max(visit.steps[i - 1]?.words ?? 0, arrival.words);
    const yours = usual(s)?.words ?? 0;
    if (isSmall) return s.isEmpty === true && before > 0 && yours >= 3;
    if (gotFurther(s, usual(s), arrival)) return false;
    // A long list that closes again leaves less text for everybody.
    return yours > words * 0.5 && s.words < Math.min(before, yours) * 0.2;
  });
  const same = broke && usual(broke);
  if (broke && same) {
    const [rest] = newText(broke, same, arrival);
    return {
      rule: 'blank-page',
      title:
        rest === undefined
          ? `They pressed ${quote(broke.step.target)} and the whole page went blank.`
          : `They pressed ${quote(broke.step.target)} and the page went away. What came instead is ${excerpt(rest)}.`,
      normally: happened(same),
      facts: facts(broke.words),
      targets: [broke.step.target],
      exhibits: compare(`After pressing ${quote(broke.step.target)}`, normal, visit, broke),
      certain: broke.errors.some((error) => !normal.errors.has(error)),
    };
  }
  return undefined;
}

function missingContent(visit: Visit, normal: Normal, loss: Loss): FindingInput | undefined {
  const gone = visit.steps.filter((s) => {
    const same = s.outcome === 'missing' && normal.steps.find((n) => n.step.index === s.step.index);
    // A switch between light and dark is allowed to look different for different people.
    if (!same || same.effect.kinds.includes('style')) return false;
    // Where nothing moves, nobody needs a button that stops it.
    if (visit.who.context?.reducedMotion === 'reduce' && ABOUT_MOTION.test(s.step.target.name)) return false;
    // The page may offer the same thing in another way, for example with everything unfolded.
    return ![s.step.target.name, ...same.effect.added].some((text) => isShown(text, visit.arrival));
  });
  // Pages with random or rotating content differ between two normal visitors as well.
  // On a page with a few words, every word would be a large share of the text.
  const lost = normal.first.arrival.words < 20 ? 0 : Math.max(0, normal.agreement - loss.kept);
  const headings = loss.missing.filter((line) => line.heading);
  const serious = lost > 0.5;
  const noticeable = lost > 0.12 && (headings.length > 0 || loss.missing.length >= 3);
  if (!serious && !noticeable && gone.length === 0) return undefined;
  const examples = loss.missing.slice(0, 5).map((line) => excerpt(line.text, 100));
  return {
    rule: 'missing-content',
    severity: serious ? 'blocker' : 'friction',
    title:
      serious || noticeable
        ? `${percent(lost)} of the text never showed up for them${headings[0] ? `, including ${excerpt(headings[0].text)}` : ''}.`
        : `They could not find ${listOf(gone.map((s) => quote(s.step.target)))}.`,
    facts: [
      ...(serious || noticeable ? examples.map((value) => ({ label: 'Missing', value })) : []),
      ...gone.slice(0, 3).map((s) => ({ label: 'Missing control', value: quote(s.step.target) })),
      ...errorFacts(newErrors(visit, normal)),
    ],
    targets: gone.map((s) => s.step.target),
    exhibits: compare('The same address, at the same moment', normal, visit),
  };
}

/** Messages that something went wrong, which no normal visitor gets. */
function errorMessages(visit: Visit, normal: Normal, loss: Loss): FindingInput[] {
  const everyday = [normal.first, normal.second].flatMap(({ arrival, steps }) => [
    ...arrival.lines.map((line) => line.text),
    ...steps.flatMap((step) => step.effect.added),
  ]);
  const usual = new Set(
    [...everyday, ...normal.others.flatMap(({ lines }) => lines.map((line) => line.text))].map(norm),
  );
  const complaintIn = (texts: string[]): string | undefined =>
    texts.find((text) => isErrorMessage(text) && !usual.has(norm(text)));

  const answered = visit.steps.flatMap((step) => {
    const same = normal.steps.find((n) => n.step.index === step.step.index);
    const says = same && complaintIn(step.effect.added);
    return says ? [{ step, same, says }] : [];
  });
  const [first] = answered;
  if (first) {
    const targets = answered.map(({ step }) => step.step.target);
    return [
      {
        rule: 'error-message',
        title: `They pressed ${listOf(targets.map(quote))} and got an error: ${excerpt(first.says)}.`,
        normally: happened(first.same),
        facts: [
          ...answered.slice(1, 3).map(({ says }) => ({ label: 'Also', value: excerpt(says) })),
          ...errorFacts([...new Set(answered.flatMap(({ step }) => step.errors))]),
        ],
        targets,
        exhibits: compare(`After pressing ${quote(first.step.step.target)}`, normal, visit, first.step),
      },
    ];
  }
  // A map that cannot load should say so. It is only a problem when it stands where text should be.
  const says = loss.missing.length > 0 ? complaintIn(visit.arrival.lines.map((line) => line.text)) : undefined;
  if (says === undefined) return [];
  return [
    {
      rule: 'error-message',
      title: `The page told them ${excerpt(says)}.`,
      facts: [
        ...loss.missing.slice(0, 3).map((line) => ({ label: 'Missing', value: excerpt(line.text, 100) })),
        ...errorFacts(newErrors(visit, normal)),
      ],
      exhibits: compare('The same address, at the same moment', normal, visit),
    },
  ];
}

/** What a step did for a normal visitor, in words. */
export function happened(step: StepResult): string {
  const { kinds, added, removed } = step.effect;
  if (added[0]) return `${excerpt(added[0], 90)} appears.`;
  if (removed[0]) return `${excerpt(removed[0], 90)} goes away.`;
  if (kinds.includes('dialog')) return 'A dialog opens.';
  if (kinds.includes('state')) return 'The control opens or changes its state.';
  if (kinds.includes('url')) return 'It leads to another page.';
  if (kinds.includes('popup')) return 'A new window opens.';
  if (kinds.includes('download')) return 'A download starts.';
  if (kinds.includes('scroll')) return 'The page moves to another part.';
  return 'The page changes.';
}

/** They may read the same as a normal visitor without pressing anything, for example when nothing was folded away. */
function hasItAnyway(step: StepResult, { effect }: StepResult): boolean {
  const changes = effect.added.length + effect.removed.length;
  return changes > 0 && step.missedText.length === 0 && step.staleText.length === 0;
}

function deadControls(visit: Visit, normal: Normal): FindingInput[] {
  const dead = visit.steps.filter((s) => s.outcome === 'done' && !didSomething(s.effect));
  const proven = dead.flatMap((step) => {
    const same = normal.steps.find((n) => n.step.index === step.step.index);
    // Who keeps dark mode on gets nothing new from a button that says "Dark".
    const isDark = visit.who.context?.colorScheme === 'dark' && same?.effect.kinds.includes('style');
    return same && !isDark && !hasItAnyway(step, same) ? [{ step, same }] : [];
  });
  const [first] = proven;
  if (!first) return [];
  const targets = proven.map(({ step }) => step.step.target);
  const errors = [...new Set(proven.flatMap(({ step }) => step.errors))];
  const most = proven.length >= 2 && proven.length >= normal.steps.length / 2;
  return [
    {
      rule: 'dead-control',
      severity: most ? 'blocker' : 'friction',
      title:
        proven.length === 1
          ? `They pressed ${quote(first.step.step.target)} and nothing happened.`
          : `They pressed ${listOf(targets.map(quote))}, and nothing happened.`,
      normally: happened(first.same),
      facts: errorFacts(errors),
      targets,
      exhibits: compare(`After pressing ${quote(first.step.step.target)}`, normal, visit, first.step),
      // It was pressed twice and answered with a new error both times.
      certain: proven.every(({ step }) => step.errors.some((error) => !normal.errors.has(error))),
    },
  ];
}

function coveredControls(visit: Visit, normal: Normal): FindingInput[] {
  const stuck = visit.steps.filter(
    (s) => s.outcome === 'covered' && normal.steps.some((n) => n.step.index === s.step.index),
  );
  // Two different reasons do not fit into one sentence.
  const covered = stuck.filter((s) => s.isOutside === stuck[0]?.isOutside);
  const [first] = covered;
  if (!first) return [];
  const why = covered.length === 1 ? 'it is outside of the screen' : 'they are outside of the screen';
  const name = quote(first.step.target);
  const caption = first.isOutside ? `${name} is not on the screen` : `Something covers ${name}`;
  return [
    {
      rule: 'covered-control',
      title: `They could not press ${listOf(covered.map((s) => quote(s.step.target)))}, because ${first.isOutside ? why : 'something lies on top'}.`,
      facts: first.coveredBy ? [{ label: 'On top', value: first.coveredBy }] : [],
      targets: covered.map((s) => s.step.target),
      exhibits: first.shot ? [{ kind: 'shot', caption, shot: first.shot }] : [],
    },
  ];
}
