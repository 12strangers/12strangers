/**
 * Writes one note for each failed test, in the words that GitHub Actions understands. Everybody can read the notes
 * on the page of the run. The log itself is only there for people who are signed in.
 */

import { relative } from 'node:path';

const clean = (text) => text.replaceAll('%', '%25').replaceAll('\r', '%0D').replaceAll('\n', '%0A');
const inProperty = (text) => clean(text).replaceAll(':', '%3A').replaceAll(',', '%2C');

export default async function* failedTests(events) {
  for await (const { type, data } of events) {
    const error = data?.details?.error;
    // A group fails because of the tests in it, and those have notes of their own.
    if (type !== 'test:fail' || error?.failureType === 'subtestsFailed') continue;
    const file = data.file ? relative(process.cwd(), data.file).replaceAll('\\', '/') : '';
    const place = file ? `file=${inProperty(file)},line=${data.line ?? 1},` : '';
    const why = String(error?.cause?.stack ?? error?.cause ?? error?.message ?? 'It failed.').slice(0, 3000);
    yield `\n::error ${place}title=${inProperty(data.name)}::${clean(why)}\n`;
  }
}
