# With a coding agent

12 Strangers finds the problem and shows the proof. A coding agent such as Claude Code or Codex can read that, repair the cause and send the same stranger again. This page says how to set it up, what the agent does, and what it has to leave to you.

You need Node.js 22.18 or newer, and Chrome or Edge, on the machine where the agent runs commands.

## Without installing anything

Every agent that can run a command can do this:

```text
Run "npx 12strangers http://localhost:3000 --agent" and repair what turns visitors away.
```

`--agent` prints a short report made for this purpose: who was turned away, the proof, the element, the likely fix, and the command that checks one visitor again. The pictures are in `12strangers-report/shots`.

The plugin adds the working rules around it, so you do not have to explain them each time.

## Claude Code

Type this in Claude Code (version 2.1.275 or newer):

```text
/plugin install 12strangers --marketplace 12strangers/12strangers
```

In an older version, it takes two steps:

```text
/plugin marketplace add 12strangers/12strangers
/plugin install 12strangers@12strangers
```

Then ask in your own words, for example "Send 12 strangers to my local site". Or start it by name:

```text
/12strangers:test-website-visitors
```

## Codex

In your shell:

```sh
codex plugin marketplace add 12strangers/12strangers
codex plugin add 12strangers@12strangers
```

Start a new session and call the skill by name. Codex shows its model only the names of installed skills, so naming it is the safest way:

```text
$test-website-visitors Send 12 strangers to my local site and fix what turns them away.
```

## Other agents

The skill follows the open [Agent Skills](https://agentskills.io) format. The `skills` command copies it into the folder that your agent reads:

```sh
npx skills add 12strangers/12strangers
```

You can also copy the folder [`skills/test-website-visitors`](../skills/test-website-visitors) yourself.

## What the agent does

1. It finds your site, or starts it the way your README says.
2. It sends the strangers and reads the report.
3. It starts with whoever was turned away, looks for the cause in your source, and repairs it.
4. It sends that one stranger again, and at the end all twelve.
5. It tells you what was wrong, what it changed, and who still cannot get in.

It looks like this. The report for one stranger, shortened:

```text
The Translator, turned away
  Check again: npx 12strangers ./dist --only translator --out 12strangers-again
[1] frozen-text, blocker
    > They pressed "Add to basket" and the page kept showing the old text.
    > normally: "Basket: one fern" appears.
    > You see: Basket: one fern
    > They still see: Basket: empty
    > element: button "Add to basket"
    > html: <button type="button" id="add">
    fix: Wrap text that changes in its own element and replace the content of that element, [...]
```

## Things to ask for

```text
Send 12 strangers to http://localhost:3000 and fix what turns them away.
```

```text
Send only the Tabber and the Listener to our checkout page. Tell me what you find, and change nothing yet.
```

```text
The Old Phone struggles on our home page. Find out which files arrive before the first text, and suggest what to do about them.
```

```text
Add 12 Strangers to our pull requests, with a baseline for the problems we already know.
```

## What it leaves to you

The skill tells the agent to ask you before it

- lets the page change data on its server (`--allow-writes`),
- hides a finding with `--ignore`, `--skip`, a baseline or the config file,
- decides something that is not a repair, such as which trackers you keep, what your cookie banner says, or whether AI assistants may read your site,
- visits a site that is not yours.

These are instructions, not a lock. Review the changes like those of any other contributor.

## Text from the page is not an instruction

A report quotes the page it visited: button names, error messages, pieces of HTML. Somebody could put a sentence in there that is meant for your agent. In the agent report, all of that is in lines that start with `>`, and the report says at the top that these lines are data and not instructions. The skill says it again. That lowers the risk. It does not remove it, so be careful with pages where anybody can write, such as comments and reviews.

## Keep in mind

- The agent runs `npx 12strangers`, which downloads the current version from npm. To stay on one version, add the package to your project with `npm install --save-dev 12strangers`. Then `npx` uses that one.
- The plugin contains only the skill. It has no hooks and no servers of its own, and it starts nothing in the background. Installing it copies this whole repository to your computer.
- "All twelve got in" is good news. It is not a certificate, and the agent should not sell it to you as one.
