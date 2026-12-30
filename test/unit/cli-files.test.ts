import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { basename, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { claimFolder, prepareFolder, writeReport } from '../../src/cli/files.ts';
import { UsageError } from '../../src/core/options.ts';
import type { Format } from '../../src/report/formats.ts';
import { STRANGERS } from '../../src/strangers/index.ts';
import { emptyFolder, SOMEBODY, sweep } from '../helpers/fakes.ts';
import { closedReport, happyReport, sampleReport, TINY_PNG } from '../helpers/sample-report.ts';

const ROOM = emptyFolder('cli-files');
after(() => sweep(ROOM));

let rooms = 0;
/** A folder with these files in it. */
function folderWith(...names: string[]): string {
  const folder = join(ROOM, String(rooms++));
  mkdirSync(join(folder, 'shots'), { recursive: true });
  for (const name of names) writeFileSync(join(folder, name), name);
  return folder;
}

/** The same, after a run that wrote its report there. */
function reportWith(...names: string[]): string {
  const folder = folderWith(...names);
  writeFileSync(join(folder, 'index.html'), '<title>12 Strangers</title>');
  writeFileSync(join(folder, 'report.json'), JSON.stringify(sampleReport()));
  return folder;
}

/** What it says when it cannot use a folder. */
function complaintAbout(folder: string, formats?: Format[]): string {
  try {
    prepareFolder(folder, formats)();
  } catch (error) {
    assert.ok(error instanceof UsageError, String(error));
    return error.message;
  }
  return '(no complaint)';
}

describe('claimFolder', () => {
  it('lets one run at a time write into a folder', () => {
    const folder = folderWith();
    const release = claimFolder(folder);
    assert.throws(
      () => claimFolder(folder),
      new UsageError(`Another run is writing to ${folder}. Wait for it, or give this one a folder with --out.`),
    );
    release();
    claimFolder(folder)();
    assert.deepEqual(readdirSync(folder), ['shots']);
  });

  it('does not wait for a run that is long gone', () => {
    const folder = folderWith();
    for (const left of [
      'another-container 1',
      `${hostname()} 999999999`,
      `${hostname()} ${process.pid}`,
      'nonsense',
      '',
    ]) {
      writeFileSync(join(folder, '.running'), left);
      claimFolder(folder)();
    }
    claimFolder(folder);
    const yesterday = Date.now() / 1000 - 86_400;
    utimesSync(join(folder, '.running'), yesterday, yesterday);
    claimFolder(folder)();
  });
});

describe('prepareFolder', () => {
  it('makes a folder that stays out of Git', () => {
    const folder = join(ROOM, 'new', 'report');
    prepareFolder(folder)();
    assert.ok(existsSync(join(folder, 'shots')));
    assert.equal(readFileSync(join(folder, '.gitignore'), 'utf8'), '*\n');
  });

  it('removes every picture of the last run', () => {
    const own = ['you', ...STRANGERS.map((who) => who.id)].flatMap((id) => [
      `shots/1-${id}-01-arrival.jpg`,
      `shots/12-${id}-10-step-3.jpg`,
    ]);
    const more = ['shots/1-blocker-again-02-end.jpg', 'shots/1-somebody-01-arrival.jpg'];
    const folder = reportWith(...own, ...more);
    prepareFolder(folder, [], [SOMEBODY])();
    assert.deepEqual(readdirSync(join(folder, 'shots')), []);
  });

  it('tidies up after a run that was stopped', () => {
    const folder = join(ROOM, 'stopped');
    prepareFolder(folder)();
    writeFileSync(join(folder, 'shots', '1-blocker-01-arrival.jpg'), '');
    prepareFolder(folder)();
    assert.deepEqual(readdirSync(join(folder, 'shots')), []);
  });

  it('removes a summary of the last run, or it would stay next to a new report', async () => {
    const folder = join(ROOM, 'older');
    prepareFolder(folder)();
    await writeReport(sampleReport(), folder, ['markdown', 'junit', 'text']);
    prepareFolder(folder, ['junit'])();
    assert.deepEqual(readdirSync(folder).sort(), ['.gitignore', 'index.html', 'junit.xml', 'report.json', 'shots']);
    // In a folder that the project shares with others, nobody knows whose they are.
    const shared = reportWith('summary.md');
    prepareFolder(shared)();
    assert.ok(existsSync(join(shared, 'summary.md')));
  });

  it('leaves every other file alone', () => {
    const others = [
      'shots/holiday.jpg',
      'shots/1-blocker-01-arrival.png',
      'shots/1-blocker-01-arrival.jpg.bak',
      'shots/blocker-01-arrival.jpg',
      'shots/2024-wedding-01-ceremony.jpg',
      'shots/3-kids-02-beach.jpg',
      'notes.txt',
    ];
    const folder = reportWith(...others);
    writeFileSync(join(folder, '.gitignore'), '*\n');
    prepareFolder(folder)();
    for (const name of others) assert.equal(readFileSync(join(folder, name), 'utf8'), name);
  });

  it('keeps notes that somebody put into the report folder', () => {
    const folder = reportWith('summary.md');
    writeFileSync(join(folder, '.gitignore'), '*\n');
    prepareFolder(folder)();
    assert.equal(readFileSync(join(folder, 'summary.md'), 'utf8'), 'summary.md');
    assert.match(complaintAbout(folder, ['markdown']), /called summary\.md that is not ours/);
  });

  it('touches nothing of the last report until the visit begins', () => {
    const folder = reportWith('shots/1-blocker-01-arrival.jpg');
    const tidyUp = prepareFolder(folder);
    assert.deepEqual(readdirSync(join(folder, 'shots')), ['1-blocker-01-arrival.jpg']);
    tidyUp();
    assert.deepEqual(readdirSync(join(folder, 'shots')), []);
  });

  it('never replaces a file that is not ours', () => {
    // "12strangers . --out ." would otherwise write the report over the site itself.
    const site = folderWith('index.html', 'style.css');
    assert.equal(
      complaintAbout(site),
      `${site} has a file called index.html that is not ours. Choose another folder with --out.`,
    );
    assert.equal(readFileSync(join(site, 'index.html'), 'utf8'), 'index.html');
    // Somebody else may have a report.json as well.
    assert.match(complaintAbout(folderWith('report.json')), /called report\.json that is not ours/);
    // Other names are only in the way when somebody asks for that format.
    const notes = folderWith('summary.md');
    assert.equal(complaintAbout(notes), '(no complaint)');
    assert.match(complaintAbout(notes, ['markdown']), /called summary\.md that is not ours/);
  });

  it('replaces its own files next to a report, and not those of somebody else', async () => {
    const every: Format[] = ['markdown', 'junit', 'badge', 'text', 'agent', 'card'];
    for (const report of [sampleReport(), closedReport(), happyReport()]) {
      const shared = folderWith('package.json');
      prepareFolder(shared, every)();
      const { problems } = await writeReport(report, shared, every.slice(0, -1));
      assert.deepEqual(problems, []);
      assert.equal(complaintAbout(shared, every), '(no complaint)');
    }
    for (const [format, name] of [
      ['markdown', 'summary.md'],
      ['badge', 'badge.svg'],
      ['card', 'card.png'],
    ] as const) {
      const folder = reportWith(name);
      assert.match(complaintAbout(folder, [format]), new RegExp(`called ${name} that is not ours`));
      assert.equal(readFileSync(join(folder, name), 'utf8'), name);
    }
    const picture = reportWith();
    writeFileSync(join(picture, 'card.png'), TINY_PNG);
    assert.match(complaintAbout(picture, ['card']), /called card\.png that is not ours/);
  });

  it('sees a start page that is written in another way, where the disk takes both for the same', () => {
    const site = folderWith('Index.html');
    if (existsSync(join(site, 'index.html'))) assert.match(complaintAbout(site), /that is not ours/);
  });

  it('does not write through a link that came with the folder', () => {
    const elsewhere = folderWith('family.jpg');
    const folder = join(ROOM, 'planted');
    mkdirSync(folder);
    // Windows lets everybody make this kind of link.
    symlinkSync(elsewhere, join(folder, 'shots'), 'junction');
    assert.equal(complaintAbout(folder), `shots in ${folder} is a link to another place. Remove it first.`);
    assert.ok(existsSync(join(elsewhere, 'family.jpg')));
  });

  it('says in words why a folder cannot be used', () => {
    const file = join(folderWith('app.js'), 'app.js');
    for (const folder of [file, join(file, 'report')])
      assert.match(
        complaintAbout(folder),
        /^I cannot write to .*app\.js.*, because .*(file|path).*with --out\.$/,
        folder,
      );
  });

  it('does not hide the files of a project from Git', () => {
    const folder = folderWith('package.json');
    prepareFolder(folder)();
    assert.ok(!existsSync(join(folder, '.gitignore')));
    const own = reportWith();
    writeFileSync(join(own, '.gitignore'), 'shots\n');
    prepareFolder(own)();
    assert.equal(readFileSync(join(own, '.gitignore'), 'utf8'), 'shots\n');
  });
});

describe('writeReport', () => {
  it('always writes the page and the data', async () => {
    const folder = folderWith();
    const { files, problems } = await writeReport(sampleReport(), folder, []);
    assert.deepEqual(problems, []);
    assert.deepEqual(
      [...files].map(([kind, path]) => [kind, basename(path)]),
      [
        ['html', 'index.html'],
        ['json', 'report.json'],
      ],
    );
    assert.match(readFileSync(join(folder, 'index.html'), 'utf8'), /^<!doctype html>/i);
    assert.equal(JSON.parse(readFileSync(join(folder, 'report.json'), 'utf8')).schemaVersion, 1);
  });

  it('writes every other format under its own name', async () => {
    const folder = folderWith();
    const { files } = await writeReport(sampleReport(), folder, ['markdown', 'junit', 'badge', 'text', 'agent']);
    for (const [kind, name, start] of [
      ['markdown', 'summary.md', /\S/],
      ['junit', 'junit.xml', /^<\?xml/],
      ['badge', 'badge.svg', /^<svg/],
      ['text', 'share.txt', /\S/],
      ['agent', 'agent.md', /\S/],
    ] as const) {
      assert.equal(files.get(kind), join(folder, name));
      assert.match(readFileSync(join(folder, name), 'utf8'), start, name);
    }
  });

  it('writes the rest when one of the files cannot be written', async () => {
    const folder = folderWith();
    mkdirSync(join(folder, 'junit.xml'));
    const { files, problems } = await writeReport(sampleReport(), folder, ['junit', 'text', 'card'], {
      browser: { browser: '/there/is/no/browser' },
    });
    assert.deepEqual([...files.keys()], ['html', 'json', 'text']);
    assert.deepEqual(
      problems.map(({ format }) => format),
      ['junit', 'card'],
    );
    for (const { text } of problems)
      assert.match(text, /^I could not write .*(junit\.xml|card\.png)(, because |: ).+\.$/);
  });

  it('puts the pictures into the page, and does without the ones that are missing', async () => {
    const report = sampleReport();
    const shots = JSON.stringify(report).match(/shots\/[\w-]+\.jpg/g) ?? [];
    const [first = ''] = shots;
    assert.ok(first, 'the sample has pictures');
    const folder = folderWith();
    writeFileSync(join(folder, first), TINY_PNG);
    await writeReport(report, folder, []);
    assert.ok(readFileSync(join(folder, 'index.html'), 'utf8').includes(TINY_PNG.toString('base64')));
  });
});
