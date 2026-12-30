/** The project page as one HTML file. Everything about the visit comes from the report. */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { HOMEPAGE, REPOSITORY } from '../src/project.ts';
import { STATUS } from '../src/report/brand.ts';
import { drawStops, picture, sentence } from '../src/report/exhibits.ts';
import { withCode } from '../src/report/guestbook.ts';
import { character, logo, renderTerminal } from '../src/report/index.ts';
import { escapeAttribute, escapeHtml } from '../src/report/text.ts';
import { STRANGERS } from '../src/strangers/index.ts';

const here = import.meta.dirname;
/** Shows the view of whoever is picked. Browsers that don't know :has() show all of them. */
const PICKED = `@supports selector(:has(*)){.view{display:none}${STRANGERS.map(({ id }) => `.eyes:has(#as-${id}:checked) #view-${id}`).join(',')}{display:grid}}`;
const STYLE = readFileSync(join(here, 'style.css'), 'utf8') + PICKED;
const SCRIPT = readFileSync(join(here, 'peephole.js'), 'utf8');
const COMMAND = 'npx 12strangers https://your-site.com';

const [owner = '', name = ''] = REPOSITORY.split('/');
const ADDRESS = `https://${owner}.github.io/${name}/`;

/**
 * What the ring shows for each of them: the finding it comes from, where the ring hangs (in
 * percent of the picture), and what lies outside and inside of it.
 */
const VIEWS = {
  translator: { rule: 'translation-crash', at: [30, 52] },
  blocker: { rule: 'dead-control', at: [25, 67] },
  decliner: { rule: 'trackers-after-no', at: [34, 50], inside: loadedAnyway },
  tabber: { rule: 'unreachable-control', at: [26, 62] },
  listener: { rule: 'unnamed-control', at: [32, 50], inside: spoken },
  magnifier: { rule: 'sideways-scroll', at: [72, 46], outside: 'arrival' },
  'old-phone': { rule: 'slow-to-show', at: [34, 46] },
  assistant: { rule: 'ai-sees-nothing', at: [38, 46], inside: onlyText },
  firewalled: { rule: 'waits-on-blocked-host', at: [44, 40] },
  'night-owl': { rule: 'unreadable-dark', at: [24, 58], outside: 'arrival', plain: true },
  'calm-one': { rule: 'hidden-without-motion', at: [50, 50], outside: 'pictures/reviews.jpg', plain: true },
  'real-name': { rule: 'name-refused', at: [73, 50], outside: 'pictures/form.jpg', plain: true },
};

export function renderPage(report) {
  const [page] = report.pages;
  const visits = STRANGERS.map((stranger) => ({ stranger, visit: page.visits.find(({ id }) => id === stranger.id) }));
  const hash = (text) => `'sha256-${createHash('sha256').update(text, 'utf8').digest('base64')}'`;
  const policy = `default-src 'none'; img-src 'self' data:; font-src 'self'; style-src-elem ${hash(STYLE)}; style-src-attr 'unsafe-inline'; script-src ${hash(SCRIPT)}; base-uri 'none'; form-action 'none'`;
  const title = '12 Strangers: see who can’t use your website';
  const about =
    'It works for you. Send 12 strangers to your site and see who couldn’t get in: ad blockers, translation, keyboard only, screen readers, slow phones, AI assistants and more.';
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${policy}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${title}</title>
<meta name="description" content="${about}">
<link rel="canonical" href="${ADDRESS}">
<link rel="icon" type="image/svg+xml" href="favicon.svg">
<link rel="preload" href="fonts/atkinson-hyperlegible-next.woff2" as="font" type="font/woff2" crossorigin>
<meta property="og:type" content="website">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${about}">
<meta property="og:url" content="${ADDRESS}">
<meta property="og:image" content="${ADDRESS}social-preview.png">
<meta name="twitter:card" content="summary_large_image">
<style>${STYLE}</style>
</head>
<body>
<a class="skip" href="#eyes">Skip to the strangers</a>
<div class="wall">
<header class="bar">
<a class="home" href="./"><span class="by-day">${logo('ink', 28, { silent: true })}</span><span class="at-night">${logo('paper', 28, { silent: true })}</span>12 Strangers</a>
<nav aria-label="Main">
<a href="example/">Example report</a>
<a href="${HOMEPAGE}/tree/main/docs">Docs</a>
<a href="${HOMEPAGE}">GitHub</a>
</nav>
</header>
<main>
<section class="hello">
<h1><span>It works for you.</span> <span>We sent 12 strangers.</span></h1>
<p class="lead">Send 12 strangers to your site and see who couldn’t get in. One blocks ads, one reads it in translation, one never touches a mouse. Nine more wait behind them.</p>
<div class="try">
${plate(COMMAND)}
<p>Needs Node.js 22.18 or newer, and Chrome or Edge. No account, no config, no AI.</p>
</div>
</section>
<section class="eyes" id="eyes" tabindex="-1" aria-labelledby="eyes-title">
<h2 id="eyes-title">This bakery works for you, too. Pick somebody and look again.</h2>
<fieldset class="twelve">
<legend class="unseen">Whose eyes?</legend>
${visits.map(({ stranger }, index) => choice(stranger, index)).join('\n')}
</fieldset>
<div class="views">
${visits.map(({ stranger, visit }) => view(stranger, visit, page)).join('\n')}
</div>
</section>
</div>
<div class="calm">
<section class="book">
<div>
<h2>One command, twelve visits</h2>
<p>They open your page, read it and try its buttons, each in their own situation. A minute later there is a guest book on your computer: who got in, who didn’t, what they saw and how to fix it.</p>
<p>It is a plain folder. There is also a summary for the terminal, and JSON, Markdown and JUnit for everything else.</p>
<p><a class="go" href="example/">Open the guest book of this visit</a></p>
</div>
<a class="cover" href="example/" tabindex="-1" aria-hidden="true"><picture><source media="(prefers-color-scheme: dark)" srcset="pictures/report-dark.jpg"><img src="pictures/report-light.jpg" width="1280" height="760" loading="lazy" alt=""></picture></a>
<pre class="term" tabindex="0" role="region" aria-label="The same visit in the terminal">${terminal(report)}</pre>
</section>
<section class="fair">
<h2>Nobody gets blamed for bad luck</h2>
<ol>
<li><div class="faces">${character('you')}${character('you-again')}</div>
<h3>Two normal visitors go first</h3>
<p>Big screen, fast connection, mouse, English. What those two don’t agree on, like a carousel or a random tip, is noise. The buttons that work for both are the ones to try.</p></li>
<li><div class="faces">${character('blocker')}${character('night-owl')}${character('tabber')}</div>
<h3>Then each stranger, alone</h3>
<p>A fresh browser, one situation, the same page and the same buttons. What works for you and not for them is a finding.</p></li>
<li><div class="faces">${character('old-phone', { verdict: 'unsure' })}${character('old-phone', { verdict: 'struggled' })}</div>
<h3>When in doubt, they look again</h3>
<p>A slow second can be an accident. So the stranger goes back, and only what happens twice is written down.</p></li>
</ol>
<p class="more"><a href="${HOMEPAGE}/blob/main/docs/how-it-works.md">How it works, in detail</a></p>
</section>
<section class="places">
<h2>Send them from where you already work</h2>
<div class="way">
<div>
<h3>Your terminal</h3>
<p>Send them to an address, to a server on your computer, or to the folder with your finished site.</p>
</div>
<div>${code('npx 12strangers http://localhost:3000')}${code('npx 12strangers ./dist')}</div>
</div>
<div class="way">
<div>
<h3>Your coding agent</h3>
<p>Install the skill, then say: “Send 12 strangers to my local site and fix what turns them away.”</p>
</div>
<div>
${code(`/plugin install 12strangers --marketplace ${REPOSITORY}`, 'In Claude Code')}
${code(`codex plugin marketplace add ${REPOSITORY}\ncodex plugin add 12strangers@12strangers`, 'For Codex, in a terminal')}
</div>
</div>
<div class="way">
<div>
<h3>Every pull request</h3>
<p>This writes a workflow for GitHub Actions. It puts the result into the job summary and fails when somebody is turned away. What is in your baseline doesn’t count.</p>
</div>
<div>${code('npx 12strangers init')}</div>
</div>
</section>
<section class="manners">
<div>
<h2>They have good manners</h2>
<dl>
<div><dt>They look and don’t write.</dt><dd>No form is ever sent. While they try the buttons, the page can’t save, order or delete anything.</dd></div>
<div><dt>They stay out of your browser.</dt><dd>Everybody gets a fresh profile. Your cookies, passwords and history are never touched.</dd></div>
<div><dt>They keep to themselves.</dt><dd>No telemetry, no uploads, and no AI that reads your page. The guest book stays on your computer.</dd></div>
</dl>
</div>
<div>
<h2>They don’t know everything</h2>
<dl>
<div><dt>This is not an accessibility audit.</dt><dd>It finds some barriers and misses others. Nothing replaces testing with people who live with them every day.</dd></div>
<div><dt>It is not a promise.</dt><dd>“All 12 got in” means that these twelve did, on this page, today.</dd></div>
<div><dt>They are not people.</dt><dd>They are simulations. They can’t tell you that a sentence is confusing or that a price is wrong.</dd></div>
</dl>
</div>
</section>
</main>
</div>
<footer class="wall end">
<div>
<h2>Somebody is at your door.</h2>
${plate(COMMAND)}
<p class="links"><a href="${HOMEPAGE}">Code and documentation on GitHub</a> <a href="${HOMEPAGE}/issues/new/choose">They were wrong about my page</a></p>
<p class="small">Free and open source under the <a href="${HOMEPAGE}/blob/main/LICENSE">MIT license</a>. Set in Atkinson Hyperlegible, a typeface made for readers with low vision. The bakery is made up. What happened to its visitors is not: this page was built from a real run of version ${escapeHtml(report.tool.version)}.</p>
</div>
</footer>
<script>${SCRIPT}</script>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// The peephole
// ---------------------------------------------------------------------------

const choice = ({ id, name }, index) =>
  `<label><input type="radio" name="who" id="as-${id}" value="${id}"${index === 0 ? ' checked' : ''}>${character(id)}<span>${name.replace(/^The /, '')}</span></label>`;

function view(stranger, visit, page) {
  const { id, name, line, why, source } = stranger;
  const plan = VIEWS[id];
  const finding = visit.findings.find(({ rule }) => rule === plan.rule);
  if (!finding) throw new Error(`${name} did not find "${plan.rule}" in the bakery.`);
  const [exhibit] = finding.exhibits;
  const [x, y] = plan.at;
  return `<article class="view" id="view-${id}" aria-labelledby="name-${id}">
<div>
<h3 id="name-${id}">${name}</h3>
<p>${sentence(line)}</p>
<p class="happened${finding.title.length > 80 ? ' long' : ''}">${sentence(finding.title)}</p>
</div>
<figure>
<div class="scene"><div class="stage" style="--home:${x / 100};--high:${y / 100};--x:${x}%;--y:${y}%">
<div class="yours">${outside(plan, exhibit, page)}</div>
<div class="theirs">${inside(plan, exhibit, finding, id)}</div>
<div class="ring" aria-hidden="true">${character(id, { verdict: visit.verdict })}</div>
</div></div>
<figcaption><span>You see what is around the ring. ${name} sees what is inside.</span>
<label class="open"><input type="checkbox" role="switch" aria-label="Show everything as ${name} sees it"> Show everything their way</label></figcaption>
</figure>
<div class="told">
<p><b>How to fix it</b> ${withCode(finding.fix)}</p>
<p>${sentence(why)} <a href="${escapeAttribute(source.url)}">${escapeHtml(source.label)}</a></p>
</div>
</article>`;
}

function outside({ outside }, exhibit, page) {
  if (outside?.startsWith('pictures/'))
    return `<img src="${outside}" width="1280" height="800" loading="lazy" alt="The same place on the page as you see it">`;
  if (outside === 'arrival' || exhibit.kind === 'heard' || exhibit.kind === 'text')
    return image(page.normal.shot, 'The bakery as you see it');
  return image(exhibit.kind === 'compare' ? exhibit.you : exhibit.shot, 'The page as you see it');
}

function inside(plan, exhibit, finding, id) {
  if (plan.inside) return `<div class="words ${id}">${plan.inside(exhibit, finding)}</div>`;
  if (exhibit.kind === 'compare') return image(exhibit.them, exhibit.them.alt);
  if (plan.plain) return image(exhibit.shot, exhibit.shot.alt);
  const stops = exhibit.kind === 'path' ? drawStops(exhibit.stops) : '';
  return picture(exhibit.shot, { picture: ({ file }) => `example/${file}` }, 'bad', exhibit.caption, stops);
}

const image = ({ file, width, height }, alt) =>
  `<img src="example/${escapeAttribute(file)}" width="${width}" height="${height}" loading="lazy" alt="${escapeAttribute(alt)}">`;

/** What the Listener hears right before the first thing without a name. */
function spoken({ lines }) {
  const end = lines.findIndex(({ bad }) => bad) + 1;
  const items = lines.slice(Math.max(0, end - 5), end).map(({ role, text, bad }) => {
    const said = role === 'text' ? '' : `<span>${escapeHtml(role)}</span> `;
    return `<li${bad ? ' class="bad"' : ''}>${said}${bad ? '<b>and no name</b>' : escapeHtml(text)}</li>`;
  });
  return `<ul>${items.join('')}</ul>`;
}

function onlyText({ text }) {
  return `<p>${escapeHtml(text)}</p>`;
}

/** What came after "Reject all". */
function loadedAnyway(_, { facts }) {
  const loaded = facts.find(({ label }) => label === 'Loaded').value.split(', ');
  return `<p>After “Reject all”, these loaded anyway:</p><ul>${loaded.map((service) => `<li class="bad">${escapeHtml(service)}</li>`).join('')}</ul>`;
}

// ---------------------------------------------------------------------------
// Small parts
// ---------------------------------------------------------------------------

/** The status is not inside of the button, because then Chrome gives the button no name. The Listener told us. */
const copyButton = '<button type="button" class="copy" hidden>Copy</button><span class="unseen" role="status"></span>';

const plate = (command) => `<div class="plate"><code>${escapeHtml(command)}</code>${copyButton}</div>`;

const code = (text, label = '') =>
  `${label ? `<p class="where">${label}</p>` : ''}<div class="code"><code>${escapeHtml(text)}</code>${copyButton}</div>`;

/** The real output, with the colors a terminal shows. */
function terminal(report) {
  const files = { html: '12strangers-report/index.html' };
  const text = renderTerminal(report, { color: true, unicode: true, width: 118, files });
  const tones = Object.fromEntries(Object.entries(STATUS).map(([verdict, { ansi }]) => [ansi, verdict]));
  let open = 0;
  const body = text
    .trim()
    .split('\u001b[')
    .map((part, index) => {
      const [, codes = '', end = ''] = /^([\d;]*)m([\s\S]*)$/.exec(index === 0 ? `m${part}` : part) ?? [];
      const rest = escapeHtml(end);
      if (codes === '' || codes === '0' || /^(22|39)$/.test(codes)) {
        const closed = '</span>'.repeat(codes === '' || codes === '0' ? open : Math.min(open, 1));
        open -= closed.length / '</span>'.length;
        return `${closed}${rest}`;
      }
      open++;
      const kind = codes === '1' ? 'strong' : codes === '2' ? 'dim' : (tones[codes] ?? 'plain');
      return `<span class="${kind}">${rest}`;
    })
    .join('');
  return `<span class="dim">$</span> npx 12strangers demo\n\n  ${body}${'</span>'.repeat(open)}`;
}
