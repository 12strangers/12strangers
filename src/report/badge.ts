/** A small picture for a README: "12 strangers", and next to it how many got in. */

import type { Report } from '../core/types.ts';
import { COLOR, STATUS } from './brand.ts';
import { outlineText, textWidth } from './outline.ts';
import { brokenPages, nobodyWasSent } from './summary.ts';

const HEIGHT = 20;
const SIZE = 11.5;
const PAD = 7;
const EYES = 22;

export function renderBadge(report: Report): string {
  const { strangers } = report.totals;
  const label = strangers === 1 ? '1 stranger' : `${strangers || 12} strangers`;
  const value = result(report);
  const left = Math.ceil(EYES + textWidth(label, SIZE) + PAD);
  const width = Math.ceil(left + PAD + textWidth(value, SIZE) + PAD);
  const title = `${label}: ${value}`;
  // The letters are shapes, because a badge is shown on pages that don't have our font.
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${HEIGHT}" viewBox="0 0 ${width} ${HEIGHT}" role="img" aria-label="${title}"><title>${title}</title>` +
    `<rect width="${width}" height="${HEIGHT}" rx="4" fill="${COLOR.night}"/>` +
    `<path fill="${color(report)}" d="M${left} 0H${width - 4}A4 4 0 0 1 ${width} 4V16A4 4 0 0 1 ${width - 4} 20H${left}Z"/>` +
    `<circle cx="12.500" cy="10" r="6" fill="${COLOR.porch}"/><circle cx="10.600" cy="10.500" r="1.400" fill="${COLOR.ink}"/><circle cx="14.400" cy="10.500" r="1.400" fill="${COLOR.ink}"/>` +
    outlineText(label, EYES, 14.1, SIZE, COLOR.white) +
    outlineText(value, left + PAD, 14.1, SIZE, COLOR.white) +
    '</svg>\n'
  );
}

function result(report: Report): string {
  const { strangers, gotIn, unsure } = report.totals;
  if (nobodyWasSent(report)) return 'not tested';
  const broken = brokenPages(report).length;
  if (broken > 0) return `${broken} ${broken === 1 ? 'page' : 'pages'} didn't open`;
  if (unsure === strangers) return "couldn't tell";
  return gotIn === strangers ? 'all got in' : `${gotIn} got in`;
}

/** The color of the worst thing that happened. The words next to it say the same. */
function color(report: Report): string {
  const { totals } = report;
  if (totals.turnedAway > 0 || (brokenPages(report).length > 0 && !nobodyWasSent(report))) {
    return STATUS['turned-away'].onLight;
  }
  if (totals.struggled > 0) return STATUS.struggled.onLight;
  if (totals.unsure > 0 || totals.strangers === 0) return STATUS.unsure.onLight;
  return STATUS['got-in'].onLight;
}
