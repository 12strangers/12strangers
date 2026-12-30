# Contributing

Thank you for being here. You do not have to write code to help. A page where the tool was wrong is worth more to us than most pull requests.

## Without code

- **A wrong finding.** The tool says that a page is broken, and it is not. This is the most important kind of report.
- **A missed problem.** Somebody could not use a page, and all twelve got in.
- **A crash,** or a sentence that is hard to understand.
- **An idea for a stranger:** a situation that people are really in.

There is [a form for each of them](https://github.com/12strangers/12strangers/issues/new/choose). Please do not attach a report without looking at it first. It has screenshots and text from the page in it. For a security problem, read [SECURITY](SECURITY.md) and do not open an issue.

## With code

You need Node.js 22.18 or newer, and Chrome or Edge.

```sh
git clone https://github.com/12strangers/12strangers.git 12strangers
cd 12strangers
npm ci
npm run dev -- demo
```

`npm run dev --` stands for `npx 12strangers`, and it runs the source directly. There is nothing to build.

| Command | What it does |
| --- | --- |
| `npm run check` | Everything that a pull request has to pass. |
| `npm run test:unit` | Tests without a browser. They take seconds. |
| `npm run test:e2e` | Tests with real pages in a real browser. |
| `npm run format` | Formats the code. |
| `npm run docs` | Writes the generated parts of the docs again. |
| `npm run site` | Builds the project page into `site-dist`. It runs the demo for that. |

To run one test file, name a part of it: `node scripts/test.mjs e2e safety`.

[Architecture](docs/architecture.md) shows where things are and how to add a rule.

## What a pull request needs

- **One topic.** Two small pull requests are easier than one large one.
- **Two pages for a new check:** one that has the problem and one that looks alike and is fine. If the check cannot tell them apart, it is not ready.
- **Words for people.** A finding says what happened, what it means for a person, and how to fix it. Write plain and short. The site has a problem, not the person. We say "uses a screen reader", and we never say that somebody suffers from something.
- **A source for every number.** No source, no number.
- **Honest limits.** If a check cannot see something, say so in the docs.

What we will probably say no to: a new dependency, anything that sends data somewhere, and rules that depend on taste.

If you used an AI tool, that is fine. You are responsible for the result, so read it before we do.

By contributing you agree that your work is published under the [MIT license](LICENSE). Everybody here follows the [code of conduct](CODE_OF_CONDUCT.md).

## For maintainers

### A release

1. Write the changes into [CHANGELOG](CHANGELOG.md).
2. Change the version in `package.json` and `src/version.ts`, then run `npm install --package-lock-only` and `npm run docs`. That updates the lock file, the manifests and every install snippet.
3. Run `npm run check` and commit. Then start the workflow `macos.yml` by hand on GitHub, because the other checks do not run on macOS.
4. Tag the commit with `v` and the version, for example `v0.1.1`, and push the tag. The workflow `publish.yml` makes sure that the tag and `package.json` agree, runs `npm run check` once more, and sends the package to npm.
5. Publish a GitHub release for the tag, so that people hear about it.

### The first time

Nobody but the owner can do these steps, and each of them is needed once.

1. **The names, before anybody hears of them.** Take the name on GitHub first, then publish on npm, and only then push the code to a public repository and talk about it. In another order, somebody else could take the name and give their own program to everybody who follows the README. The email address of an npm account is public, so use one that may be.
2. **npm.** Publish the first version by hand with `npm publish`, because npm can only trust a workflow for a package that exists. Then open the package on npmjs.com and add a trusted publisher in its settings: GitHub Actions, the owner, the repository, the file name `publish.yml` and the environment `npm`. Tick `npm publish`. Under "Publishing access", choose to require two-factor authentication and to disallow tokens. In the settings of the repository, open the environment `npm` and allow only tags that match `v*`. npm forgets this setup after two days unless a version was published with it, so push the next tag soon. From then on there is no npm token anywhere. npm calls this [trusted publishing](https://docs.npmjs.com/trusted-publishers).
3. **The project page.** In the settings of the repository, choose "GitHub Actions" as the source under "Pages". `pages.yml` does the rest.
4. **Private reports.** In the settings, under "Advanced Security", enable "Private vulnerability reporting". [SECURITY](SECURITY.md) and the [code of conduct](CODE_OF_CONDUCT.md) send people there.

### Another repository

The address of this repository is in many files: the manifests, the docs, the workflows, the generated samples. If you fork the project for good, or set it up for the first time, change all of them in one step:

```sh
npm run set-repo -- your-name/your-repository
```

The name of the npm package stays `12strangers`. You do not need this for a fork that only serves a pull request.
