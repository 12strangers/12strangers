/**
 * Writes the parts of the documentation that the code already knows, so that
 * they cannot disagree:
 *
 * - docs/findings.md and docs/strangers.md
 * - the option tables in docs/configuration.md
 * - the table of the twelve in README.md
 * - the sample workflow in docs/github-action.md
 * - the version in every install snippet, in the plugin manifests and in the skill
 *
 *   npm run docs          writes them
 *   npm run docs:check    fails when one of them is out of date
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { checkConfig } from '../src/cli/config.ts';
import { workflow } from '../src/cli/init.ts';
import { GROUPS } from '../src/cli/options.ts';
import { COMMON_RULES } from '../src/core/common.ts';
import { REPOSITORY } from '../src/project.ts';
import { STRANGERS } from '../src/strangers/index.ts';

const root = join(import.meta.dirname, '..');
const { version } = JSON.parse(read('package.json'));

/** The two findings per stranger that the README shows. */
const TYPICAL = {
  translator: ['translation-crash', 'frozen-text'],
  blocker: ['dead-control', 'held-back-page'],
  decliner: ['trackers-after-no', 'no-way-to-say-no'],
  tabber: ['unreachable-control', 'invisible-focus'],
  listener: ['unnamed-control', 'unlabeled-field'],
  magnifier: ['sideways-scroll', 'crowded-screen'],
  'old-phone': ['slow-to-show', 'lost-tap'],
  assistant: ['ai-sees-nothing', 'ai-misses-content'],
  firewalled: ['waits-on-blocked-host', 'captcha-wall'],
  'night-owl': ['unreadable-dark'],
  'calm-one': ['hidden-without-motion', 'keeps-moving'],
  'real-name': ['name-refused', 'email-refused'],
};

/** How each visit is staged, and what it cannot show. Numbers here are compared with the code by a unit test. */
const STAGED = {
  translator: [
    'The browser asks for Bengali and lives in the time zone of Dhaka. Once the page is there, every piece of text is replaced the way Google\'s translation does it in Chrome: two nested `<font>` elements with new text inside. Text that shows up later is replaced as well. Anything marked with `translate="no"` stays as it is.',
    'The words are not really translated, and nothing is sent to a translation service. They get accents and grow by about a third, so the tool can still compare them with the original.',
  ],
  blocker: [
    'Requests to common analytics, ad, session replay and error tracking services are refused, and a few class names that ad blockers hide everywhere, such as `.ad-slot`, are hidden. The list is short and written by hand. In December 2026 it was compared with EasyList and EasyPrivacy, the lists that uBlock Origin and Brave use by default. A real ad blocker knows many more addresses, and Adblock Plus and AdBlock let most analytics through unless people ask for more.',
    'Ad blockers do not hide class names on `localhost`. So this visitor can find something that you do not see when you try it on your own computer.',
  ],
  decliner: [
    'Looks for a cookie banner or a question about analytics, presses the button that says no, a second time if the banner is still there, and opens the page again. After that no tracking service should load and no tracking cookie should be there. The message that Google\'s tags send to report a "no" is not counted. When there is no banner and trackers load anyway, that is worth a hint.',
    'Banners are recognized by their words in many languages and by the names of well-known consent tools. A banner with unusual words can be missed. When there is no button that says no, but one that the tool does not understand, the verdict is "couldn\'t tell". A video that says "this needs your consent" is an honest answer to a no and not a problem. This is not legal advice.',
  ],
  tabber: [
    'Presses Tab up to 60 times and writes down every stop. At up to 16 stops it compares pictures with and without focus. If they are identical, nothing shows where the focus is. Text fields are left out of that, because the cursor blinks in them. Every control that worked with a mouse has to be reachable, and if it is not a real button, it has to react to Enter or Space. Items that people reach with the arrow keys, such as tabs in a tab list, are left out.',
    'Focus counts as stuck when eight stops in a row are in only one or two places and Escape does not help. A button inside a dialog counts as a way out, because it usually closes it.',
  ],
  listener: [
    "Reads Chrome's accessibility tree from top to bottom. That is the information a screen reader gets. It presses nothing itself. Whether a change is announced comes from what happened when the normal visitors pressed the controls.",
    'It is not a real screen reader. NVDA, JAWS, VoiceOver and TalkBack each say things in their own way, and a name can be there and still be a bad one. Nothing replaces listening for yourself or asking somebody who uses one every day.',
  ],
  magnifier: [
    'Gets a window of 320 by 256 pixels. That is what is left of a window of 1280 by 1024 pixels at 400% zoom, the case that WCAG 1.4.10 describes. It only looks and presses nothing.',
    'Anything that scrolls inside its own box may be as wide as it likes. A picture, a table or a video that is too wide is worth a hint and no more. A bar is in the way when it is still there two screens further down. A dialog is in the way when some of its buttons are out of reach. A map, a game or an app that is made of fixed parts is the page itself. If you tell the visitors to ignore cookie banners (`--consent ignore`), the banner does not count either.',
  ],
  'old-phone': [
    'A touch screen of 360 by 740 pixels and a connection of 1.6 Mbit/s with a delay of 150 ms, the slow 4G that Lighthouse uses. Before it opens the page, it measures how fast your computer is and slows the processor down until it works like a phone, where JavaScript takes about four times as long as on a fast desktop computer. So a fast laptop and a slow CI machine play the same phone. As soon as there is something to read, it taps the first control, and again every second for up to 12 seconds.',
    'On a development server (Vite, Next.js or webpack) this visitor stays at home, and the verdict is "couldn\'t tell". The files there are much larger than the ones your visitors get. Build the site and send it to the result: `npx 12strangers ./dist --only old-phone`.',
    'A computer that is slower than the phone cannot play a faster one, and one that is busy with other things makes every page late. The tool compares with a normal visitor before it blames the page, and says "couldn\'t tell" when the computer was the reason. Video, sound and pictures that only load when somebody scrolls down to them are not counted in the weight of the page. When a page has no text at all, such as a game, nobody can tell when it was ready, so nothing is said about waiting.',
  ],
  assistant: [
    'Opens the page with JavaScript switched off and reads the text that is there. It also reads `robots.txt` and looks for rules about `OAI-SearchBot`, `PerplexityBot`, `Claude-User` and `Claude-SearchBot`.',
    'No AI takes part. Text that is in the HTML and hidden by a style sheet counts as read. Missing text is reported when less than 75% of the words arrived. On a page with fewer than 50 words, only nothing at all counts, and otherwise the verdict is "couldn\'t tell". Most assistants do not run scripts, but [Gemini gets its pages from Googlebot](https://vercel.com/blog/the-rise-of-the-ai-crawler), which does.',
  ],
  firewalled: [
    'Everything from Google, YouTube, Vimeo, Facebook, Instagram, X, TikTok, Reddit and Discord hangs and then fails. On a real network that can take 20 seconds or more. Here the wait ends after 6.5 seconds, because the point is made by then.',
    'The list is strict on purpose. Real networks block some of these services and not others, so this visitor says nothing about a certain company, school or country. A page without any text is not judged by how long it takes.',
  ],
  'night-owl': [
    'Turns on `prefers-color-scheme: dark` and works out the contrast of every line of text, in light and in dark. A line is reported when its contrast falls below 2 to 1 in the dark and was at least 3 to 1 in the light. Up to twelve of these lines are photographed first, to make sure that the pixels agree.',
    'Text on top of pictures is not judged. Text that is hard to read in both modes is not reported either, because everybody has that problem.',
  ],
  'calm-one': [
    'Turns on `prefers-reduced-motion: reduce`, looks for text that is there but stays invisible, and then watches the page for a second. Something that still moves by itself after 5.5 seconds is reported. Small things such as a spinner are fine.',
    'The tool sees that something moves. It cannot know whether the movement makes anybody ill.',
  ],
  'real-name': [
    "Fills in fields for a name, an email address or a phone number and looks at what the page thinks of the value: what the browser says, what the page marks as invalid, and what it writes next to the field. The names are O'Brien, O’Connor, Nguyễn, 李娜, محمد, Zoë, Anne-Marie, Ng and O. Nothing is submitted.",
    'A field that takes a name and changes it, such as O\'Brien into OBrien, is reported as well. A field called only "Name" is filled in when the same form also asks how to reach somebody. Otherwise it could be the name of a project or a pet. Each field is tried with plain values first, such as Jane Smith. If even those are refused, nobody is blamed. A form that only checks names on the server, after it was sent, is not caught.',
  ],
};

const SERIOUS = {
  blocker: 'Usually turns people away',
  friction: 'Usually makes people struggle',
  note: 'Worth knowing',
};

const rules = [
  ...STRANGERS.flatMap((who) => (who.rules ?? []).map((rule) => ({ rule, who }))),
  ...COMMON_RULES.map((rule) => ({ rule, who: undefined })),
];

const notice = '<!-- Written by scripts/docs.mjs from the texts in src. Change them there and run "npm run docs". -->';
const anchor = (name) => name.toLowerCase().replaceAll(' ', '-');
const isDone = (text) => /[.?…]["”]?$/.test(text);
const sentence = (text) => (isDone(text) ? text : `${text}.`);
/** The texts are plain text with code in backticks, so a stray "<" is not the start of a tag. */
const prose = (text) => text.replace(/`[^`]*`|</g, (part) => (part === '<' ? '&lt;' : part));
/** Keeps a text inside its table cell. */
const cell = (text) =>
  prose(text)
    .replaceAll('|', '\\|')
    .replace(/\s*\n\s*/g, ' ');
const lines = (...parts) => `${parts.flat(Infinity).join('\n')}\n`;

/** @returns the entry of a hand-written table above, or an error that says what to add. */
function need(table, name, id) {
  if (!Object.hasOwn(table, id)) throw new Error(`Add "${id}" to ${name} in scripts/docs.mjs.`);
  return table[id];
}

function findRule(id) {
  const found = rules.find(({ rule }) => rule.id === id);
  if (!found) throw new Error(`scripts/docs.mjs mentions the rule "${id}", and there is no such rule.`);
  return found.rule;
}

// ---------------------------------------------------------------------------
// The pages and tables
// ---------------------------------------------------------------------------

function findingsPage() {
  const entry = ({ rule }) => [
    '',
    `### ${rule.id}`,
    '',
    `**${sentence(rule.title)}** ${SERIOUS[rule.severity]}.${rule.needsSecondVisit ? ' Confirmed by a second visit.' : ''}`,
    '',
    prose(rule.means),
    '',
    `**How to fix it.** ${prose(rule.fix)}`,
    rule.example
      ? [
          '',
          'Before:',
          '',
          `\`\`\`${rule.example.lang}`,
          rule.example.before,
          '```',
          '',
          'After:',
          '',
          `\`\`\`${rule.example.lang}`,
          rule.example.after,
          '```',
        ]
      : [],
    (rule.refs ?? []).map((ref) => ['', `Read more: [${ref.label}](${ref.url})`]),
  ];
  return lines(
    notice,
    '',
    '# Findings',
    '',
    'Everything the strangers can report, what it means for a person, and how to fix it. In a terminal, `npx 12strangers explain <rule>` shows the same text.',
    '',
    '**How serious is it?** There are three levels:',
    '',
    '- *Turns people away:* the visitor cannot use the page. Their verdict is "turned away".',
    '- *Makes people struggle:* they can go on, but something is broken for them. Their verdict is "struggled".',
    '- *Worth knowing:* a hint. It never changes a verdict.',
    '',
    'This page says what a finding usually is. In a report it can be more or less serious. One control that the keyboard cannot reach is annoying, and when it is every third control, the page is closed for that person.',
    '',
    '**Confirmed by a second visit** means that the stranger goes back with a fresh browser and looks again. If the problem is gone, it is not reported. When the evidence is clear, for example an error in the click itself, one visit is enough. [How it works](how-it-works.md) explains why.',
    '',
    '| Rule | What happened | Who reports it |',
    '| --- | --- | --- |',
    rules.map(
      ({ rule, who }) =>
        `| [${rule.id}](#${rule.id}) | ${cell(rule.title)} | ${who ? `[${who.name}](strangers.md#${anchor(who.name)})` : 'Any stranger'} |`,
    ),
    STRANGERS.map((who) => ['', `## ${who.name}`, '', who.line, rulesOf(who).map(entry)]),
    '',
    '## Any stranger',
    '',
    'These come from comparing a stranger with the two normal visitors.',
    rulesOf(undefined).map(entry),
  );
}

const rulesOf = (who) => rules.filter((entry) => entry.who === who);

/** The strangers whose visit needs text, as "The A, The B and The C". */
function readers() {
  const names = STRANGERS.filter((who) => who.needsText).map((who) => who.name);
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

function strangersPage() {
  return lines(
    notice,
    '',
    '# The twelve',
    '',
    'Who they are, why they matter, how each visit is staged, and what it cannot show. They are simulations of a situation, not of a person. The situation is real for somebody.',
    '',
    'All of them can also report the problems in the section [Any stranger](findings.md#any-stranger). To send only one, use the word in brackets: `npx 12strangers https://your-site.com --only tabber`.',
    '',
    `Some pages have no text at all, for example a game or a film. A visit there proves nothing for the ones who read, so the verdict of ${readers()} is "couldn't tell".`,
    STRANGERS.map((who) => [
      '',
      `## ${who.name}`,
      '',
      `**${who.line}** (\`${who.id}\`)`,
      '',
      `${who.why}${who.source ? ` Source: [${who.source.label}](${who.source.url})` : ''}`,
      '',
      need(STAGED, 'STAGED', who.id).flatMap((paragraph) => [paragraph, '']),
      `Can report: ${rulesOf(who)
        .map(({ rule }) => `[${rule.title}](findings.md#${rule.id})`)
        .join(' · ')}`,
    ]),
  );
}

function strangersTable() {
  return [
    '| Who | Their situation | Where they get stuck |',
    '| --- | --- | --- |',
    ...STRANGERS.map((who) => {
      const typical = need(TYPICAL, 'TYPICAL', who.id).map(findRule);
      const links = typical.map((rule) => `[${cell(rule.title)}](docs/findings.md#${rule.id})`);
      return `| [**${who.name}**](docs/strangers.md#${anchor(who.name)}) | ${cell(who.line)} | ${links.join('<br>')} |`;
    }),
  ].join('\n');
}

/** The name in the config file, when there is one. The config checker itself knows which ones exist. */
function keyFor(option) {
  const key = option.name === 'header' ? 'headers' : option.name.replace(/-(\w)/g, (_, letter) => letter.toUpperCase());
  try {
    checkConfig({ [key]: undefined }, 'config');
  } catch (error) {
    if (/is not a setting/.test(error.message)) return undefined;
  }
  return key;
}

function optionTables() {
  return GROUPS.map((group) =>
    [
      `### ${group.title}`,
      '',
      '| Option | What it does | In the config file |',
      '| --- | --- | --- |',
      ...group.options.map((option) => {
        const key = keyFor(option);
        const value = option.value ? ` <${option.value.replaceAll('"', '')}>` : '';
        return `| \`--${option.name}${value}\` | ${cell(sentence(option.help))} | ${key ? `\`${key}\`` : ''} |`;
      }),
    ].join('\n'),
  ).join('\n\n');
}

// ---------------------------------------------------------------------------
// Files
// ---------------------------------------------------------------------------

/** Git may have turned the line ends into the ones of Windows. */
function read(file) {
  return readFileSync(join(root, file), 'utf8').replaceAll('\r\n', '\n');
}

/** Replaces what is between `<!-- name:start -->` and `<!-- name:end -->`. */
function between(name, content) {
  const start = `<!-- ${name}:start -->`;
  const end = `<!-- ${name}:end -->`;
  return (text, file) => {
    const from = text.indexOf(start);
    const to = text.indexOf(end);
    if (from === -1 || to < from) throw new Error(`${file} needs the comments "${start}" and "${end}".`);
    return `${text.slice(0, from + start.length)}\n${content}\n${text.slice(to)}`;
  };
}

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** `uses: owner/name@v1.2.3` in a snippet names the version that this repository is at. */
const pinned = (text) =>
  text.replace(new RegExp(`(${escaped(REPOSITORY)}@v)\\d+\\.\\d+\\.\\d+(?:-[\\w.]+)?`, 'g'), `$1${version}`);
const jsonVersion = (text) => text.replace(/^( {2}"version": ")[^"]*/m, `$1${version}`);
const skillVersion = (text) => text.replace(/^( {2}version: ")[^"]*/m, `$1${version}`);

const docs = readdirSync(join(root, 'docs'))
  .filter((name) => name.endsWith('.md'))
  .map((name) => `docs/${name}`);

/** What happens to each file, in order. */
const work = new Map([
  ['docs/findings.md', [findingsPage]],
  ['docs/strangers.md', [strangersPage]],
  ['docs/configuration.md', [between('options', `\n${optionTables()}\n`)]],
  ['docs/github-action.md', [between('workflow', `\n\`\`\`yaml\n${workflow().trimEnd()}\n\`\`\`\n`)]],
  ['README.md', [between('strangers', `\n${strangersTable()}\n`)]],
  ['plugin.json', [jsonVersion]],
  ['.claude-plugin/plugin.json', [jsonVersion]],
  ['skills/test-website-visitors/SKILL.md', [skillVersion]],
]);
for (const file of ['README.md', 'CONTRIBUTING.md', ...docs]) work.set(file, [...(work.get(file) ?? []), pinned]);

const check = process.argv.includes('--check');
const old = [];
for (const [file, steps] of work) {
  const before = readOrNothing(file);
  const after = steps.reduce((text, step) => step(text, file), before);
  if (after === before) continue;
  old.push(file);
  if (!check) writeFileSync(join(root, file), after);
}

function readOrNothing(file) {
  try {
    return read(file);
  } catch (error) {
    // The generated pages may not exist yet. Everything else has to.
    if (error.code === 'ENOENT' && /^docs\/(findings|strangers)\.md$/.test(file)) return '';
    throw error;
  }
}

const names = old.map((file) => `  ${file}`).join('\n');
if (old.length === 0) console.log('The docs agree with the code.');
else if (!check) console.log(`Updated:\n${names}`);
else {
  console.error(
    `These files do not agree with the code any more:\n${names}\nRun "npm run docs" and commit the result.`,
  );
  process.exitCode = 1;
}
