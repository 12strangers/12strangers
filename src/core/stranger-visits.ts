/** Sends one stranger, and sends them again before anybody is blamed. */

import { COMMON_RULES, commonChecks } from './common.ts';
import { arrive, type PageJob, waitForTheRest, withVisit } from './job.ts';
import { cleanTarget, confirm, type Judgement, judge, type Praise, reasonFor, undecided, withdraw } from './judge.ts';
import { type Refusal, refusalOf } from './normal.ts';
import type { Yardstick } from './normal-visits.ts';
import type { Normal, PlannedStep, Rule, Shot, StepResult, StrangerDefinition, Visit, VisitReport } from './types.ts';
import { sleep } from './visit.ts';
import { walk } from './walk.ts';

/** Most limits count the requests of the last ten seconds. */
const COOL_DOWN_MS = 12_000;

/** `askMore` gives the same yardstick with two more normal visitors. They are only sent once. */
export async function sendStranger(
  job: PageJob,
  who: StrangerDefinition,
  { normal, order, restless }: Yardstick,
  askMore: () => Promise<Normal>,
): Promise<VisitReport> {
  const started = Date.now();
  const { id, name, line } = who;
  const excuse = excuseOf(who, normal);
  if (excuse) return { id, name, line, ...undecided(excuse), stayedHome: true, durationMs: 0 };
  const rules = rulesFor(who);
  const go = (
    yardstick: Normal,
    steps: PlannedStep[],
    again?: Pick<VisitPlan, 'suspects' | 'doubted'>,
  ): Promise<OneVisit> => visitOnce({ job, who, normal: yardstick, order: steps, restless, rules, ...again });

  let first = await go(normal, order);
  if (first.refusal && first.judgement.verdict !== 'got-in') {
    // The site has seen enough of us for the moment.
    await sleep(COOL_DOWN_MS);
    first = await go(normal, order);
  }
  let { judgement } = first;
  const { refusal } = first;
  // Pages have bad moments. Before anybody is blamed, the stranger goes back and looks again.
  const doubtful = judgement.findings.filter(
    (finding) => rules.get(finding.rule)?.needsSecondVisit && (refusal || !first.certain.has(finding.rule)),
  );
  if (refusal) {
    if (doubtful.length > 0) judgement = withdraw(judgement, doubtful, refusal.reason);
  } else if (doubtful.length > 0) {
    const suspects = new Set(doubtful.map((finding) => finding.rule));
    const places = new Set(doubtful.flatMap((finding) => finding.targets.map((target) => target.selector)));
    // A report shortens a long selector, so both have to be shortened to find the control again.
    const steps = order.filter((step) => places.has(cleanTarget(step.target).selector));
    for (const step of steps) places.add(step.target.selector);
    const isAboutText = [...suspects].some((rule) => rules.get(rule)?.comparesText);
    const second = await go(isAboutText ? await askMore() : normal, steps, { suspects, doubted: places });
    judgement = second.refusal
      ? withdraw(judgement, doubtful, second.refusal.reason)
      : confirm(judgement, second.judgement, suspects, second.praise);
  }
  return {
    id,
    name,
    line,
    ...judgement,
    ...(first.shot ? { shot: first.shot } : {}),
    durationMs: Date.now() - started,
  };
}

interface VisitPlan {
  job: PageJob;
  who: StrangerDefinition;
  normal: Normal;
  order: PlannedStep[];
  restless: string[];
  rules: Map<string, Rule>;
  /** Set on the second visit. */
  suspects?: ReadonlySet<string>;
  /** See `Visit.doubted`. */
  doubted?: ReadonlySet<string>;
}

interface OneVisit {
  judgement: Judgement;
  /** Set when the site turned us down for coming too often. */
  refusal?: Refusal;
  /** Rules whose evidence needs no second look. */
  certain: Set<string>;
  praise: Praise;
  shot?: Shot;
}

async function visitOnce({
  job,
  who,
  normal,
  order,
  restless,
  rules,
  suspects,
  doubted,
}: VisitPlan): Promise<OneVisit> {
  let seen: Visit | undefined;
  const certain = new Set<string>();
  let refusal: Refusal | undefined;
  let judgement: Judgement;
  try {
    judgement = await withVisit(
      job,
      who,
      normal.steps.map((s) => s.step),
      suspects ? `${who.id}-again` : who.id,
      async (visit) => {
        seen = visit;
        if (doubted && doubted.size > 0) visit.doubted = doubted;
        await arrive(visit, job.settings.consent);
        await waitForTheRest(visit, job.settings.consent, normal.first.arrival.words);
        refusal = refusalOf(visit, normal);
        if (refusal?.whole) return undecided(refusal.reason);
        const scripted = who.context?.javaScriptEnabled !== false;
        await visit.ignoreMoving(restless);
        if (who.measure) visit.measured = await who.measure(visit);
        await visit.handsOff(true);
        await who.afterLoad?.(visit);
        if (scripted && (who.walk ?? 'click') === 'click') {
          const expected = new Map<number, StepResult>(normal.steps.map((s) => [s.step.index, s]));
          if (!(await walk(visit, order, { expected, photographAll: false })))
            visit.doubt ??= 'there was no time left to try every control. Give them more with --timeout.';
        }
        visit.trace('tried the controls');
        visit.departure = await visit.snapshot();
        // The stranger goes first, because it may know a better explanation than the common checks.
        const own = (await who.check?.(visit, normal)) ?? [];
        visit.trace('checked');
        const all = [...own, ...commonChecks(visit, normal)].filter((finding) => !job.ignore.has(finding.rule));
        for (const finding of all) if (finding.certain) certain.add(finding.rule);
        refusal ??= refusalOf(visit, normal);
        if (who.needsText && normal.first.arrival.words < 3)
          visit.doubt ??= 'there is not a word on this page, so there was nothing to read.';
        const { status = 200 } = visit;
        if (status >= 400)
          visit.doubt ??= `the site answered this visit with HTTP ${status}, and others with the page.`;
        return judge(visit, all, rules, job.target);
      },
      suspects,
    );
  } catch (error) {
    judgement = undecided(reasonFor(error, seen));
  }
  return {
    judgement,
    certain,
    praise: { welcome: seen?.welcome ?? who.welcome, ...(seen?.doubt ? { doubt: seen.doubt } : {}) },
    ...(refusal ? { refusal } : {}),
    ...(seen?.shot ? { shot: seen.shot } : {}),
  };
}

/** A stranger that somebody wrote themselves can have mistakes. The others still go. */
function excuseOf(who: StrangerDefinition, normal: Normal): string | undefined {
  try {
    return who.excuse?.(normal);
  } catch (error) {
    return reasonFor(error, undefined);
  }
}

function rulesFor(who: StrangerDefinition): Map<string, Rule> {
  return new Map([...COMMON_RULES, ...(who.rules ?? [])].map((rule) => [rule.id, rule]));
}
