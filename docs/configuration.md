# Options, config file and output

Nothing here is required. `npx 12strangers https://your-site.com` is a complete command.

You need Node.js 22.18 or newer, and Chrome, Edge or Chromium. `npx 12strangers doctor` checks both.

- [Commands](#commands)
- [Where to send them](#where-to-send-them)
- [Options](#options)
- [Config file](#config-file)
- [Pages behind a login](#pages-behind-a-login)
- [Exit codes](#exit-codes)
- [Files in the report folder](#files-in-the-report-folder)
- [Baseline: start with old problems](#baseline-start-with-old-problems)
- [Environment variables](#environment-variables)

## Commands

| Command | What it does |
| --- | --- |
| `npx 12strangers <address or folder>...` | Sends 12 strangers to one or more pages. |
| `npx 12strangers demo` | Tries it on a bakery that turns people away. Needs no internet connection once the package is there. |
| `npx 12strangers demo --fixed` | Visits the same bakery after the repairs. |
| `npx 12strangers list` | Introduces the strangers and their ids. |
| `npx 12strangers explain` | Lists every rule. |
| `npx 12strangers explain frozen-text` | Says what one finding means and how to fix it. |
| `npx 12strangers init` | Writes a GitHub workflow into this project. It never overwrites one. |
| `npx 12strangers doctor` | Checks that everything it needs is there, and says which browser it uses. |

## Where to send them

```sh
npx 12strangers https://your-site.com
npx 12strangers localhost:3000 localhost:3000/pricing
npx 12strangers ./dist
npx 12strangers ./dist/about.html
```

- An address without `https://` gets it. Only addresses on your own computer, such as `localhost` and `127.0.0.1`, get `http://`.
- An address that you copy from a report can contain "…". The tool left something out there, because it could be private. Put the complete address in its place.
- A folder needs an `index.html`. It is served on 127.0.0.1 while the visit lasts, and nobody else can reach it. An address such as `/about` finds `about.html`. If your app decides in the browser what to show at an address, start your own server and use that.
- A single file works too. Its page gets the styles, scripts, pictures, fonts, sounds and films around it, and no other files.
- Several pages are visited one after the other. The verdicts count each stranger once, by their worst visit.

## Options

<!-- options:start -->

### Who and what

| Option | What it does | In the config file |
| --- | --- | --- |
| `--only <ids>` | Send only these strangers, for example --only blocker,tabber. | `only` |
| `--skip <ids>` | Leave these strangers at home. | `skip` |
| `--ignore <rules>` | Do not report these rules. | `ignore` |
| `--consent <choice>` | What normal visitors do with a cookie banner: accept (default), decline or ignore. | `consent` |
| `--max-steps <number>` | Most controls to try on a page (default 8). | `maxSteps` |
| `--wait-for <selector>` | Wait until this element is visible before looking at the page. | `waitFor` |

### Getting in

| Option | What it does | In the config file |
| --- | --- | --- |
| `--header <Name: value>` | Extra header, sent only to your own origin. Use "Name: env:VARIABLE" to keep secrets out of the command. | `headers` |
| `--storage-state <file>` | Playwright storage state, for pages behind a login. | `storageState` |
| `--wait <seconds>` | Wait this long for a local server to come up. |  |
| `--allow-writes` | Let scripts save, order and delete while controls are tried: POST, PUT, PATCH, DELETE and WebSockets. | `allowWrites` |

### Results

| Option | What it does | In the config file |
| --- | --- | --- |
| `--out <folder>` | Where the report goes (default 12strangers-report). | `out` |
| `--format <list>` | More files to write: markdown, junit, badge, card, text or agent. HTML and JSON are always written. | `format` |
| `--open` | Open the report when it is ready. |  |
| `--json` | Print the JSON report instead of the summary. |  |
| `--agent` | Print a short report for a coding agent instead of the summary. |  |
| `--quiet` | Print nothing but errors. |  |
| `--fail-on <verdict>` | When to exit with code 1: turned-away (default), struggled or never. | `failOn` |
| `--baseline <file>` | Known findings that should not fail the run. | `baseline` |
| `--update-baseline` | Write everything found now into the baseline file. |  |

### Browser

| Option | What it does | In the config file |
| --- | --- | --- |
| `--browser <name or path>` | chrome, msedge, chromium or a full path (default: the first one found). | `browser` |
| `--headed` | Show the browser windows. |  |
| `--parallel <number>` | Strangers on the page at the same time. | `parallel` |
| `--timeout <seconds>` | Longest visit (default 90). | `timeout` |
| `--no-sandbox` | Turn the browser sandbox off, for containers that cannot run it. |  |

### Other

| Option | What it does | In the config file |
| --- | --- | --- |
| `--config <file>` | Config file (default: 12strangers.config.js, .mjs or .json). |  |
| `--fixed` | With demo: visit the repaired bakery. |  |
| `--help` | Show this text. |  |
| `--version` | Show the version. |  |

<!-- options:end -->

`-o`, `-h` and `-v` are short for `--out`, `--help` and `--version`.

Lists take commas, and you can repeat the option: `--only blocker,tabber` is the same as `--only blocker --only tabber`. To name a value that starts with a dash, write it with an equals sign: `--out=-report`.

`--max-steps` goes from 0 to 50, `--parallel` from 1 to 12, `--timeout` from 20 to 600 seconds and `--wait` from 1 to 600 seconds. The config file has the same limits. Without `--parallel`, two to six strangers visit at the same time, depending on your processor.

## Config file

Put a file called `12strangers.config.js`, `12strangers.config.mjs` or `12strangers.config.json` into the folder where you run the command. `--config` points to a file somewhere else. A typo in it is an error, not a surprise.

```js
// 12strangers.config.mjs
export default {
  urls: ['http://localhost:3000', 'http://localhost:3000/pricing'],
  skip: ['decliner'],
  ignore: ['heavy-page'],
  headers: { Authorization: 'env:STAGING_AUTHORIZATION' },
  waitFor: 'main h1',
  format: ['markdown'],
  failOn: 'turned-away',
  baseline: '12strangers-baseline.json',
};
```

The tables above show the name of each option in the config file. Two settings exist only there:

| Setting | What it is |
| --- | --- |
| `urls` | A list of addresses or folders, for when the command names none. Then `npx 12strangers` is all you have to type. |
| `strangers` | Your own strangers. [Your own stranger](your-own-stranger.md) shows how to write one. |

- **The command line wins.** `--only tabber` replaces the list in the file. Headers are the exception: the ones from the command line are added to the ones from the file.
- **Types:** `only`, `skip`, `ignore`, `format` and `urls` are lists of texts. `maxSteps`, `parallel` and `timeout` are numbers, and `timeout` is in seconds. `allowWrites` is `true` or `false`. `headers` is an object. The rest are texts.
- Paths are seen from the folder where you run the command, not from the config file.
- The demo does not read the config file.

If you install the package with `npm install --save-dev 12strangers`, your editor can complete the settings:

```js
import { defineConfig } from '12strangers';

export default defineConfig({
  urls: ['http://localhost:3000'],
  failOn: 'struggled',
});
```

## Pages behind a login

**With a header,** for example for a staging server with a password. Put the whole value into an environment variable, so it does not end up in a script or a log:

```sh
export STAGING_AUTHORIZATION="Basic $(printf 'user:password' | base64)"
npx 12strangers https://staging.example.com --header "Authorization: env:STAGING_AUTHORIZATION"
```

If the variable holds only the token, write `Authorization: Bearer env:STAGING_TOKEN`.

Headers go only to the origin of the page you test. Other sites do not get them, not even after a redirect.

**With a saved login.** Playwright can save the cookies of a browser window into a file. Log in, then close the window:

```sh
npx playwright-core codegen --channel=chrome --save-storage=storage-state.json https://staging.example.com
npx 12strangers https://staging.example.com/account --storage-state storage-state.json
```

That file is as good as your password. Do not commit it, and use a test account. If it contains the answer to your cookie banner, no stranger will see the banner.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Fine. Nobody was turned away, or only for reasons that are in the baseline. |
| 1 | Somebody was turned away. With `--fail-on struggled`, also when somebody struggled. |
| 2 | The command was wrong, for example a typo or a file that does not exist. |
| 3 | The page could not be tested. Even a normal visitor could not open it, no address answered in the time that `--wait` allows, every single verdict was "couldn't tell", or no browser was found. |

With several pages, a 3 wins over a 1: one page that could not be tested is enough. The report still says who was turned away from the others.

`--fail-on never` turns a 1 into a 0. A page that could not be tested is still a 3, because nobody knows how it is. The demo ends with 0, although it turns people away on purpose.

## Files in the report folder

The folder is called `12strangers-report` unless you say `--out`. It contains a `.gitignore`, so it stays out of Git.

| File | When | What it is |
| --- | --- | --- |
| `index.html` | always | The guest book. One file with all pictures in it, so you can send it to somebody. It needs no internet connection and runs no scripts. |
| `report.json` | always | Everything, for your own scripts. [`report.schema.json`](report.schema.json) describes it. A later version may add properties, so ignore the ones you do not know. |
| `shots/` | always | The screenshots that `report.json` mentions. |
| `summary.md` | `--format markdown` | For a pull request or a job summary. |
| `junit.xml` | `--format junit` | For test dashboards. One test per stranger. It fails when the stranger is turned away, unless everything that turned them away is already in the baseline. With `--fail-on struggled`, the same goes for everybody who struggled. Without it, they pass with a note. "Couldn't tell" counts as skipped. |
| `agent.md` | `--format agent` | For a coding agent. `--agent` prints the same text without the fence around it. |
| `badge.svg` | `--format badge` | A badge for a README. |
| `card.png` | `--format card` | A picture to share, 1200 by 630 pixels at double size. |
| `share.txt` | `--format text` | Three lines to share. |

A new run replaces the files of the last one. Files that the tool did not write stay where they are. When one of them is in the way, the run stops before it starts and says so. Two runs at the same time need two folders, so give one of them another `--out`.

**Look before you share.** Screenshots show what the page shows, and that can be somebody's name or address. Header values of six characters or more are hidden when the page repeats them, and addresses are written without the values in their query. Texts that look like an access token or an email address are hidden as well, but no tool finds all of them.

## Baseline: start with old problems

A site that has been around for a while has problems that will not be gone by tomorrow. Write them down once:

```sh
npx 12strangers http://localhost:3000 --baseline 12strangers-baseline.json --update-baseline
```

Commit the file. From now on, only new problems fail:

```sh
npx 12strangers http://localhost:3000 --baseline 12strangers-baseline.json
```

Known findings stay in the report, marked as known. Every element with a problem has an entry of its own, made of the stranger, the rule, the path of the page and the name of the element. For a folder, what you typed takes the place of the path, so two apps in one repository can share a baseline. So an entry survives another port, another day and another number in the text, and a second broken button does not hide behind the first one. A finding is new again when a control gets another name or when the problem gets worse.

After a repair, write the baseline again, so that the old problem cannot come back unnoticed. `--update-baseline` only replaces what this run has looked at. With `--only tabber`, the entries of everybody else stay, and so do those of a rule that you `--ignore`. To start over, delete the file first.

`--ignore` is different. It switches a rule off for everybody, and the report does not mention it at all.

## Environment variables

| Variable | What it does |
| --- | --- |
| `NO_COLOR=1` | No colors in the terminal. |
| `FORCE_COLOR=1` | Colors even when the output goes to a file. |
| `DEBUG=12strangers` | Shows what every visitor is doing, and full error messages. Good for a bug report. Do not use `DEBUG=*` or `DEBUG=pw:*` for that: then the browser library writes everything down, your passwords as well. |
