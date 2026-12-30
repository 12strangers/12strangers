# GitHub Action

Sends 12 strangers to your site on every pull request, writes the result into the job summary, and fails when somebody is turned away.

## Set it up

```sh
npx 12strangers init
```

This writes `.github/workflows/12strangers.yml`. Change the two lines that build and start your site, and commit the file. It looks like this:

<!-- workflow:start -->

```yaml
name: 12 Strangers

on:
  pull_request:
  workflow_dispatch:

permissions:
  contents: read

jobs:
  visit:
    runs-on: ubuntu-latest
    timeout-minutes: 15
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
      # Build your site and start it. Change these two lines to fit your project.
      - run: npm ci && npm run build
      - run: npm start &
      - uses: 12strangers/12strangers@v0.1.0
        id: strangers
        with:
          url: http://localhost:3000
          wait: 60
      # The full report, with pictures. It can show what is behind a login, so mind who can download it.
      - uses: actions/upload-artifact@v7
        if: ${{ !cancelled() && steps.strangers.outputs.report }}
        with:
          name: 12strangers-report
          path: ${{ steps.strangers.outputs.report }}
          include-hidden-files: false
```

<!-- workflow:end -->

The action needs Node.js 22.18 or newer and Chrome or Edge. `ubuntu-latest` comes with Chrome.

## A site made of files

If your build makes a folder with an `index.html`, you need no server:

```yaml
- run: npm ci && npm run build
- uses: 12strangers/12strangers@v0.1.0
  with:
    url: ./dist
```

## Several pages

```yaml
- uses: 12strangers/12strangers@v0.1.0
  with:
    url: |
      http://localhost:3000
      http://localhost:3000/pricing
      http://localhost:3000/contact
    wait: 60
```

## A preview address

Any address works that the runner can open, also the one of a preview deployment. If the preview asks for a login or checks for bots, even the normal visitors cannot get in, and the step says so.

## Inputs

| Input | What it does | Default |
| --- | --- | --- |
| `url` | Addresses or folders to visit, one per line. Required. | |
| `only` | Send only these strangers, separated by commas. | everybody |
| `skip` | Leave these strangers at home, separated by commas. | nobody |
| `ignore` | Rules that should not be reported, separated by commas. | none |
| `fail-on` | When the step fails: `turned-away`, `struggled` or `never`. | `turned-away` |
| `baseline` | File with findings that are already known. | none |
| `wait` | Seconds to wait for a local server to come up. | does not wait |
| `config` | Config file, when it is not in the root of the repository. | `12strangers.config.*` |
| `out` | Folder for the report. | `12strangers-report` |
| `summary` | Write the result into the job summary: `true` or `false`. | `true` |

Everything else, such as headers or your own strangers, goes into the [config file](configuration.md#config-file).

## Outputs

| Output | What it is |
| --- | --- |
| `report` | Folder with the report, for `actions/upload-artifact`. Empty when this run did not write one. |
| `result` | `fine`, `findings` when the step fails because of new problems, or `untested` when the page could not be tested or an input was wrong. |

## Start with old problems

Most sites have some. Write a baseline on your computer, commit it, and only new problems fail:

```sh
npx 12strangers http://localhost:3000 --baseline 12strangers-baseline.json --update-baseline
```

```yaml
- uses: 12strangers/12strangers@v0.1.0
  with:
    url: http://localhost:3000
    wait: 60
    baseline: 12strangers-baseline.json
```

[Baseline](configuration.md#baseline-start-with-old-problems) explains what counts as the same problem. To look without ever failing, use `fail-on: never`.

## What it may do

- `contents: read` is enough. The action does not comment on pull requests, because that would need permission to write.
- Use `pull_request`, not `pull_request_target`. The second one gives code from a fork access to your secrets.
- The report has screenshots in it. Whoever can read the repository can download it, so think twice before you test pages behind a login. If in doubt, leave out the last step.
- The action installs one package, `playwright-core`, in the exact version from its own lock file and without running install scripts.
- A tag can be moved to other code. A commit id cannot. For the strictest setup, use the commit id of a release and keep the version as a comment: `uses: 12strangers/12strangers@<commit id> # v0.1.0`.

## Other systems

It is a normal command, so it runs anywhere with Node.js and Chrome:

```sh
npx 12strangers http://localhost:3000 --wait 60 --format junit
```

The [exit code](configuration.md#exit-codes) says how it went, and `12strangers-report/junit.xml` has one test per stranger. In some containers Chrome cannot set up its sandbox. The error message says so. `--no-sandbox` helps, but use it only for pages you trust.
