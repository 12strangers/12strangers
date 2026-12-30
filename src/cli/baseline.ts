/** Problems a team already knows about, so that only new ones fail the build. */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { UsageError } from '../core/options.ts';
import type { KnownFinding, Report } from '../core/types.ts';
import { reasonIn } from './files.ts';

/** One element with one problem. Only the first two are compared, the rest is for whoever reads the file. */
interface Entry extends KnownFinding {
  /** The path without the host, because the same page is at home in many places. For a folder, what was typed. */
  page: string;
  stranger: string;
  rule: string;
  about: string;
}

export interface Baseline {
  entries: Entry[];
  /** Writes down what a run found. Returns a sentence about it. `ignored` are the rules nobody looked at. */
  update(report: Report, ignored?: readonly string[]): string;
}

/** `typed` is how messages call the file. An update can start with nothing. */
export function openBaseline(folder: string, typed: string, isUpdate = false): Baseline {
  const file = resolve(folder, typed);
  const isNew = !existsSync(file);
  if (isNew && !isUpdate) throw new UsageError(`There is no baseline at ${file}. Create it with --update-baseline.`);
  const entries = isNew ? [] : entriesIn(file);
  return {
    entries,
    update(report, ignored = []) {
      const { judged, found, kept } = merge(entries, report, new Set(ignored));
      if (!judged) return `I left ${typed} alone, because nobody could be judged.`;
      const findings = [
        ...new Map([...kept, ...found].sort(mildestFirst).map((entry) => [entry.fingerprint, entry])).values(),
      ].sort(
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

const HOW_BAD = ['note', 'friction', 'blocker'];
const isEntry = (entry: Entry): boolean => typeof entry.fingerprint === 'string' && HOW_BAD.includes(entry.severity);

/** Two pages can share an entry. The last one stays, and that has to be the worst. */
const mildestFirst = (a: Entry, b: Entry): number => HOW_BAD.indexOf(a.severity) - HOW_BAD.indexOf(b.severity);

const placeOf = ({ page, stranger }: Pick<Entry, 'page' | 'stranger'>): string => `${page}\n${stranger}`;
const orderOf = (entry: Entry): string => [placeOf(entry), entry.rule, entry.about, entry.fingerprint].join('\n');

/**
 * What this run could not look at is kept: other pages, strangers who were not sent, rules that
 * were ignored, and visits that ended in "couldn't tell".
 */
function merge(
  before: readonly Entry[],
  report: Report,
  ignored: ReadonlySet<string>,
): { judged: boolean; found: Entry[]; kept: Entry[] } {
  const judged = new Set<string>();
  const found: Entry[] = [];
  for (const { url, target, visits } of report.pages)
    for (const { id: stranger, verdict, findings } of visits) {
      const page = target ?? new URL(url).pathname;
      if (verdict !== 'unsure') judged.add(placeOf({ page, stranger }));
      for (const { rule, severity, fingerprints } of findings)
        for (const { id: fingerprint, about } of fingerprints)
          found.push({ fingerprint, severity, page, stranger, rule, about });
    }
  const again = new Set(found.map((entry) => entry.fingerprint));
  const kept = before.filter(
    (entry) => (ignored.has(entry.rule) || !judged.has(placeOf(entry))) && !again.has(entry.fingerprint),
  );
  return { judged: judged.size > 0, found, kept };
}
