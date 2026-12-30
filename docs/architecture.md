# Architecture

For people who want to change the code. If you want to know what the tool does and why, [How it works](how-it-works.md) is the better start.

The whole thing is TypeScript that Node.js runs without a build step. There is one dependency, `playwright-core`, which starts the browser that is already on your computer. Nothing is bundled, so the published package looks like the source.

## Folders

| Folder | What is in it |
| --- | --- |
| [`src/cli`](../src/cli) | Commands, options, config file, baseline, live progress, writing the report folder. |
| [`src/core`](../src/core) | The visit itself: browser, normal visitors, pressing controls, comparing, the verdict. |
| [`src/core/types.ts`](../src/core/types.ts) | Every contract between the parts: what a stranger is, what a visit knows, what a report looks like. Start reading here. |
| [`src/page/kit.ts`](../src/page/kit.ts) | The code that runs inside the visited page. |
| [`src/strangers`](../src/strangers) | One file per stranger, with their rules and their checks. |
| [`src/data`](../src/data) | Lists: trackers, words on cookie banners, names of controls that are never pressed, hosts that networks block, names of people. |
| [`src/report`](../src/report) | One file per format. They read the report and write text. |
| [`src/demo`](../src/demo), [`demo`](../demo) | The bakery, broken and repaired, and the small fake internet around it. |
| [`test/unit`](../test/unit), [`test/e2e`](../test/e2e) | Tests without and with a browser. |
| [`scripts`](../scripts) | Build, tests, generated docs, the GitHub Action. |
| [`site`](../site) | The project page. `npm run site` sends the twelve to the bakery and builds the page from what they report, into `site-dist`. `npm run site -- --page` only writes the page again. |

## From a command to a report

1. `src/cli/main.ts` checks the version of Node.js and hands over to `app.ts`, which picks the command. `options.ts` has every option in one table. The parser, the help text and the docs read the same table.
2. `targets.ts` turns what people type into addresses. A folder gets a small server on 127.0.0.1 (`src/core/serve.ts`).
3. `src/core/run.ts` starts the browser and goes from page to page. It is the best file to read after `types.ts`, because the order of everything is there.
4. The two normal visitors come first (`normal-visits.ts`). A visit (`visit.ts`) is one visitor, one fresh browser profile and one page. `job.ts` is what all visits to one page have in common. Three files watch over a visit: `background.ts` listens to requests, errors, dialogs, downloads and new windows, `lock.ts` knows what may leave while controls are being pressed, and `guards.ts` asks it about every request and every message.
5. `walk.ts` presses the controls and writes down what each one does. `normal.ts` keeps what both normal visitors agree on.
6. The strangers follow, several at a time (`stranger-visits.ts`). Each can add their own code before and after the page loads.
7. `common.ts` compares every stranger with the normal visitors. The stranger's own `check` looks for the rest.
8. `judge.ts` turns the evidence into findings and a verdict. If a finding depends on timing, `stranger-visits.ts` sends the stranger again and keeps only what happens twice.
9. The result is one `Report`. The formats in `src/report` read it, `src/cli/files.ts` writes the folder, and `src/cli/visit.ts` picks the exit code.

[`report.schema.json`](report.schema.json) describes the report for everybody outside. Changing its shape is a breaking change.

## The kit in the page

Some questions can only be answered inside the page: what can be read, what is a control, what did that click change? `src/page/kit.ts` answers them. It is one large function, `installKit`. It is turned into text and runs in every page before the page's own scripts. After that it is available as `window.__12strangers`.

This has consequences:

- **It cannot use anything from outside.** No imports except types, no constants from the top of the file. The same is true for every function that is passed to `page.evaluate`. These have the comment "Runs in the page".
- **It shares the page with the page.** The kit runs in the same JavaScript world as the site. It keeps out of the way, but a hostile page could tamper with it. So whatever comes back is data from a stranger. `src/core/ask.ts` asks the questions, and `src/core/shape.ts` checks every answer: a value of the wrong kind becomes an empty one, and a page can only make itself look bad.
- **It is the lock.** While controls are being pressed, the kit stops what the page tries to send. `guards.ts` stops the same requests a second time from outside, because each of the two sees things the other one misses.
- **The Assistant has no JavaScript.** Then the kit is added after the page has loaded, only for reading.

The most used parts: `snapshot()` returns what can be read, `plan()` chooses the controls, `locate()` finds one again, `watch()` and `stopWatch()` say what a click changed, and `scan()` scrolls through the page once.

A check of your own that runs in the page needs the same care: pass its answer through the helpers of `shape.ts`, as every file in `src/strangers` does.

## Adding a rule

1. Decide who reports it. If it belongs to one situation, it goes into that stranger's file. If it only compares and makes sense for everybody, it goes into `src/core/common.ts`.
2. Describe it in `rules`: `id`, `severity`, `title`, what it `means` for a person, the `fix`, an example, a source. This text is the documentation. `explain`, the report and [Findings](findings.md) all use it.
3. Report it in `check`. Return a finding with a title that says what happened to this visitor, in the past tense, with the real name of the button or the real number.
4. If the evidence depends on timing, set `needsSecondVisit: true`. If it depends on which text was there, also set `comparesText: true`, and two more normal visitors have a look first.
5. Add two tests in `test/e2e`: a page that has the problem, and one that looks alike and is fine. The second one is the more important one.
6. Run `npm run docs`.

An id is a promise, because people write it into `--ignore` and into their baselines. Choose it well, and do not change it later.

## Adding a stranger

There are twelve, and that is the name of the tool. So a new idea usually becomes a rule for one of the twelve, or an example in [Your own stranger](your-own-stranger.md). If you think that somebody on the list should make room for somebody more important, open an issue and make the case.

## Rules for the code

- **Text from a page is not trusted.** Titles, names of buttons and error messages can contain anything. Each format in `src/report` has to escape them in its own way, and `src/core/redact.ts` removes secrets before they get there. When such a text goes into one of our sentences, `src/core/sentences.ts` puts it into quotation marks that it cannot leave.
- **The tool sends nothing.** Only two kinds of requests do not come from a page, and both go to the address you test: `--wait` asks whether somebody is there, and The Assistant reads `robots.txt`.
- **A wrong finding is worse than a missing one.** In doubt, say nothing.
- **No new dependencies** without a very good reason.
- **Only TypeScript that can be erased.** No `enum`, no `namespace`, no parameter properties. Relative imports end in `.ts`.
- **Words matter.** Every sentence a person can read follows the same voice: plain, short, on the visitor's side. The site has a problem, not the person.

## Looking inside

```sh
npm run dev -- demo --only translator --headed
DEBUG=12strangers npm run dev -- demo --only old-phone
```

The first command shows the browser windows. The second one writes down what every visitor is doing and when.
