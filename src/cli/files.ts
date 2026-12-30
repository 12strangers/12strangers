/** Writes the report folder. */

import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { type BrowserChoice, openBrowser } from '../core/browser.ts';
import { UsageError } from '../core/options.ts';
import type { Report, StrangerDefinition } from '../core/types.ts';
import { YOU } from '../core/you.ts';
import { ALWAYS, FORMATS, type Format, formatInfo } from '../report/formats.ts';
import { STRANGERS } from '../strangers/index.ts';

/** Page, visitor, number and name: `1-blocker-02-end.jpg`. */
const SHOT = /^\d+-(.+?)(?:-again)?-\d{2}-[a-z\d-]+\.jpg$/i;
/** The report can show what is behind a login, so it should not end up in Git by accident. */
const IGNORE_ALL = '*\n';
const LOCK = '.running';
const UNFINISHED = new Set(['.gitignore', 'shots', LOCK]);

/** What this process has claimed. A container that starts again has the same name and number as before. */
const claimed = new Set<string>();

/** Two runs in one folder would mix their pictures. Returns what gives the folder back. */
export function claimFolder(folder: string): () => void {
  const path = join(folder, LOCK);
  const own = `${hostname()} ${process.pid}`;
  const claim = (): void => {
    writeFileSync(path, own, { flag: 'wx' });
    claimed.add(path);
  };
  try {
    try {
      claim();
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
      if (isHeld(path))
        throw new UsageError(`Another run is writing to ${folder}. Wait for it, or give this one a folder with --out.`);
      rmSync(path, { force: true });
      claim();
    }
  } catch (error) {
    if (error instanceof UsageError) throw error;
    throw new UsageError(`I cannot write to ${folder}${reasonIn(error)}. Choose another folder with --out.`);
  }
  return () => {
    claimed.delete(path);
    rmSync(path, { force: true });
  };
}

/** A run that was stopped the hard way leaves its mark behind. So does a container that is gone. */
function isHeld(path: string): boolean {
  try {
    const [host, pid] = readFileSync(path, 'utf8').split(' ');
    const isOld = Date.now() - statSync(path).mtimeMs > 3_600_000;
    if (isOld || host !== hostname() || !Number(pid)) return false;
    if (Number(pid) === process.pid) return claimed.has(path);
    process.kill(Number(pid), 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/**
 * Makes the folder and finds out whether it can be used. What comes back removes what the last run left there,
 * and nothing that is not ours. It is called once the browser is up, because until then the old report is all there is.
 */
export function prepareFolder(folder: string, formats: Format[] = [], plusOnes: StrangerDefinition[] = []): () => void {
  const orExplain = <T>(work: () => T): T => {
    try {
      return work();
    } catch (error) {
      if (error instanceof UsageError) throw error;
      throw new UsageError(`I cannot write to ${folder}${reasonIn(error)}. Choose another folder with --out.`);
    }
  };
  return orExplain(() => {
    const names = existsSync(folder) ? readdirSync(folder) : [];
    const ignore = join(folder, '.gitignore');
    const isIgnored = names.includes('.gitignore') && readFileSync(ignore, 'utf8') === IGNORE_ALL;
    // The second case is a run that somebody stopped before there was a report.
    const isOurs = isReport(join(folder, 'report.json')) || (isIgnored && names.every((name) => UNFINISHED.has(name)));
    const wanted = [...ALWAYS, ...formats].map((format) => FORMATS[format].file);
    // With "--out ." the report would replace the start page of the site.
    // The disk decides whether "Index.html" is the same file, because that depends on the system.
    const taken = wanted.find((name) => isTaken(join(folder, name), isOurs));
    if (taken)
      throw new UsageError(`${folder} has a file called ${taken} that is not ours. Choose another folder with --out.`);
    const shots = join(folder, 'shots');
    // A project from somebody else can bring a report folder with links in it that lead to your files.
    const linked = ['shots', '.gitignore', ...wanted].find((name) => isLink(join(folder, name)));
    if (linked) throw new UsageError(`${linked} in ${folder} is a link to another place. Remove it first.`);
    mkdirSync(shots, { recursive: true });
    if (names.length === 0) writeFileSync(ignore, IGNORE_ALL);
    const visitors = new Set([YOU, ...STRANGERS, ...plusOnes].map((who) => who.id.toLowerCase()));
    const isShot = (name: string): boolean => visitors.has(SHOT.exec(name)?.[1]?.toLowerCase() ?? '');
    // A picture would be written through a link, to wherever it leads.
    for (const name of readdirSync(shots)) if (isShot(name) && isLink(join(shots, name))) rmSync(join(shots, name));
    return () =>
      orExplain(() => {
        if (!isOurs) return;
        for (const name of readdirSync(shots)) if (isShot(name)) rmSync(join(shots, name), { force: true });
        // A summary of an older run must not stay next to a new report. Only in a folder that is all ours.
        if (!isIgnored) return;
        for (const { file } of Object.values(FORMATS)) {
          const path = join(folder, file);
          if (!wanted.includes(file) && existsSync(path) && !isTaken(path, true)) rmSync(path);
        }
      });
  });
}

const isLink = (path: string): boolean => lstatSync(path, { throwIfNoEntry: false })?.isSymbolicLink() === true;

/** Next to a report of ours, only files that look like ours are replaced. Next to anything else, none. */
function isTaken(path: string, besideOurs: boolean): boolean {
  if (!existsSync(path)) return false;
  if (!besideOurs) return true;
  if (!statSync(path).isFile()) return true;
  const content = readFileSync(path);
  // A full disk leaves empty files behind.
  if (content.length === 0) return false;
  // The picture has no words in it, but nobody else makes one of this size.
  if (path.endsWith('.png'))
    return content.length < 24 || content.readUInt32BE(16) !== 2400 || content.readUInt32BE(20) !== 1260;
  return !/12.?strangers|\d strangers?: /i.test(content.toString('utf8'));
}

function isReport(path: string): boolean {
  try {
    const { tool } = JSON.parse(readFileSync(path, 'utf8')) as Partial<Report>;
    return tool?.name === '12strangers';
  } catch {
    return false;
  }
}

const REASONS: Record<string, string> = {
  ENOTDIR: 'a part of the path is a file',
  EEXIST: 'there is a file with this name',
  EACCES: 'I am not allowed to',
  EPERM: 'I am not allowed to',
  EROFS: 'the disk is read-only',
  ENOSPC: 'the disk is full',
  EBUSY: 'another program is using it',
};

export function reasonIn(error: unknown): string {
  const { code = '' } = error as NodeJS.ErrnoException;
  return code === '' ? '' : `, because ${REASONS[code] ?? `of ${code}`}`;
}

export interface Written {
  /** Path by format. */
  files: Map<Format, string>;
  /** What could not be written, in words. After minutes of visiting, the result is still worth reading. */
  problems: { format: Format; text: string }[];
}

export async function writeReport(
  report: Report,
  folder: string,
  formats: Format[],
  { browser = {}, strict = false }: { browser?: BrowserChoice; strict?: boolean } = {},
): Promise<Written> {
  const written: Written = { files: new Map(), problems: [] };
  const readShot = (file: string): Buffer | undefined => {
    const path = join(folder, file);
    return existsSync(path) ? readFileSync(path) : undefined;
  };
  for (const format of new Set<Format>([...ALWAYS, ...formats])) {
    const { file, render, photograph } = formatInfo(format);
    const path = join(folder, file);
    try {
      const content = render(report, { readShot, strict });
      writeFileSync(path, photograph ? await pictureOf(content, photograph, browser) : content);
      written.files.set(format, path);
    } catch (error) {
      const reason = reasonIn(error) || `: ${String(error instanceof Error ? error.message : error).split('\n')[0]}`;
      written.problems.push({ format, text: `I could not write ${path}${reason}.` });
    }
  }
  return written;
}

/** The share card is a small web page. This takes its picture. */
async function pictureOf(
  html: string,
  viewport: { width: number; height: number },
  choice: BrowserChoice,
): Promise<Buffer> {
  const browser = await openBrowser(choice);
  try {
    const page = await browser.newPage({ viewport, deviceScaleFactor: 2, javaScriptEnabled: false });
    await page.setContent(html, { waitUntil: 'load' });
    return await page.screenshot({ type: 'png' });
  } finally {
    await browser.close();
  }
}
