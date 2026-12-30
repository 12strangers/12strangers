/** Problems a team already knows about, so that only new ones fail the build. */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { UsageError } from '../core/options.ts';
import type { KnownFinding, Report } from '../core/types.ts';
import { reasonIn } from './files.ts';

/** One element with one problem. Only the first two are compared, the rest is for whoever reads the file. */
interface Entry extends KnownFinding {
  /** Without the host, because the same page is at home in many places. */
  page: string;
  stranger: string;
  rule: string;
  about: string;
}

export interface Baseline {
  entries: Entry[];
  /** Writes down what a run found. Returns a sentence about it. */
  update(report: Report): string;
}

/** `typed` is how messages call the file. An update can start with nothing. */
export function openBaseline(folder: string, typed: string, isUpdate = false): Baseline {
  const file = resolve(folder, typed);
  const isNew = !existsSync(file);
  if (isNew && !isUpdate) throw new UsageError(`There is no baseline at ${file}. Create it with --update-baseline.`);
  const entries = isNew ? [] : entriesIn(file);
  return {
    entries,
    update(report) {
      const { judged, found, kept } = merge(entries, report);
      if (!judged) return `I left ${typed} alone, because nobody could be judged.`;
      const findings = [...new Map([...kept, ...found].map((entry) => [entry.fingerprint, entry])).values()].sort(
        // A new problem is one new block in the diff.
        (a, b) => (orderOf(a) < orderOf(b) ? -1 : 1),
      );
      try {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, `${JSON.stringify({ version: 1, findings }, null, 2)}\n`);
      } catch (error) {
        throw new UsageError(`I could not write ${typed}${reasonIn(error)}.`);
      }
      const count =
        findings.length === 0
          ? `Wrote an empty baseline to ${typed}, because there is nothing to forgive.`
          : `Wrote ${findings.length} ${findings.length === 1 ? 'entry' : 'entries'} to ${typed}, one for each element with a problem.`;
      if (kept.length === 0) return count;
      return `${count} ${kept.length === 1 ? 'One' : kept.length} of them ${kept.length === 1 ? 'is' : 'are'} from before, because this run could not check ${kept.length === 1 ? 'it' : 'them'}.`;
    },
  };
}

function entriesIn(file: string): Entry[] {
  try {
    const content = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as { findings: Entry[] };
    // Another file can have a list with this name, and an update would drop the rest of it.
    const isOurs = Object.keys(content).every((key) => key === 'version' || key === 'findings');
    if (isOurs && content.findings.every(isEntry)) return content.findings;
  } catch {
    // The sentence below says it all.
  }
  throw new UsageError(`${file} is not a baseline, so I leave it alone. Choose another file, or delete this one.`);
}

const isEntry = (entry: Entry): boolean =>
  typeof entry.fingerprint === 'string' && ['blocker', 'friction', 'note'].includes(entry.severity);

const placeOf = ({ page, stranger }: Pick<Entry, 'page' | 'stranger'>): string => `${page}\n${stranger}`;
const orderOf = (entry: Entry): string => [placeOf(entry), entry.rule, entry.about, entry.fingerprint].join('\n');

/**
 * What this run could not look at is kept: other pages, strangers who were not sent, and
 * visits that ended in "couldn't tell".
 */
function merge(before: readonly Entry[], report: Report): { judged: boolean; found: Entry[]; kept: Entry[] } {
  const judged = new Set<string>();
  const found: Entry[] = [];
  for (const { url, visits } of report.pages)
    for (const { id: stranger, verdict, findings } of visits) {
      const page = new URL(url).pathname;
      if (verdict !== 'unsure') judged.add(placeOf({ page, stranger }));
      for (const { rule, severity, fingerprints } of findings)
        for (const { id: fingerprint, about } of fingerprints)
          found.push({ fingerprint, severity, page, stranger, rule, about });
    }
  const again = new Set(found.map((entry) => entry.fingerprint));
  const kept = before.filter((entry) => !judged.has(placeOf(entry)) && !again.has(entry.fingerprint));
  return { judged: judged.size > 0, found, kept };
}
