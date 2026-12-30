/** The report as data. This shape is documented and stable. */

import type { Report } from '../core/types.ts';

/**
 * Characters that are allowed in JSON but that hide text or change how it reads. They are
 * written as escapes: a program reads exactly what was there, a person sees that it is there.
 */
const HIDDEN =
  /\u034f|\u17b4|\u17b5|[\u180b-\u180d]|[\u007f-\u009f\u00ad\u061c\u115f\u1160\u180e\u200b\u200e\u200f\u2028-\u202e\u2060-\u206f\u3164\ufeff\uffa0\ufff0-\ufffb]|[\u{e0000}-\u{e0fff}]/gu;

export function renderJson(report: Report): string {
  const text = JSON.stringify(report, null, 2)
    .replace(HIDDEN, (char) =>
      Array.from({ length: char.length }, (_, i) => `\\u${char.charCodeAt(i).toString(16).padStart(4, '0')}`).join(''),
    )
    // Printed in a build, "##[" would be a command to the server.
    .replaceAll('##', '#\\u0023');
  return `${text}\n`;
}
