/** The result in three short lines, for a chat or a post. One dot for each stranger, in order. */

import { withoutQuotes } from '../core/sentences.ts';
import type { Report, Totals, Verdict } from '../core/types.ts';
import { STATUS } from './brand.ts';
import { brokenPages, guests, nobodyWasSent, publicName } from './summary.ts';
import { disarm, oneLine, truncate } from './text.ts';

const INVITATION = 'Your turn: npx 12strangers';

export function renderShareText(report: Report): string {
  return disarm(`${result(report)}\n${INVITATION}\n`);
}

function result(report: Report): string {
  const { name, from } = publicName(report);
  const place = from === 'title' ? `“${withoutQuotes(truncate(name, 60))}”` : name;
  if (nobodyWasSent(report)) return `Even a normal visitor couldn't get into ${place}`;
  const broken = brokenPages(report).length;
  // No dots here. A row of green ones would hide that a page was never tested.
  if (broken > 0) {
    const pages = `${broken} of ${report.pages.length} pages${from === 'count' ? '' : ` of ${place}`}`;
    return `${pages} didn't open, not even for a normal visitor`;
  }
  const crowd = guests(report);
  const dots = crowd.map(({ visit }) => STATUS[visit.verdict].dot).join('');
  const [only] = crowd;
  if (only && crowd.length === 1) return `${alone(only.visit.verdict, oneLine(only.visit.name), place)}\n${dots}`;
  return `${together(report.totals, place)}\n${dots}`;
}

/** The headline of every other format, with the name of the place in it. */
function together({ strangers, gotIn, struggled, turnedAway, unsure }: Totals, place: string): string {
  if (gotIn === strangers) return `All ${strangers} strangers got into ${place}`;
  if (gotIn > 0) return `${gotIn} of ${strangers} strangers got into ${place}`;
  if (unsure === strangers) return `We couldn't tell if anybody got into ${place}`;
  if (unsure === 0) return `None of ${strangers} strangers got into ${place}`;
  if (turnedAway === 0) return `${struggled} of ${strangers} strangers struggled with ${place}`;
  return `${turnedAway} of ${strangers} strangers ${turnedAway === 1 ? 'was' : 'were'} turned away at ${place}`;
}

function alone(verdict: Verdict, name: string, place: string): string {
  if (verdict === 'got-in') return `${name} got into ${place}`;
  if (verdict === 'struggled') return `${name} struggled with ${place}`;
  if (verdict === 'turned-away') return `${name} was turned away at ${place}`;
  return `We couldn't tell if ${name} got into ${place}`;
}
