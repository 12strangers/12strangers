<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/wordmark-dark.svg">
    <img src="assets/wordmark.svg" alt="12 Strangers" width="400">
  </picture>
</p>

<p align="center"><b>It works for you. We sent 12 strangers.</b></p>

<p align="center">Send 12 strangers to your site and see who couldn't get in: someone with an ad blocker, someone who reads it in translation, someone without a mouse, and nine more.</p>

```sh
npx 12strangers https://your-site.com
```
https://github.com/user-attachments/assets/93901918-f890-4fdf-83d2-ddbf983e0c1a

The strangers are simulated. The Chrome or Edge on your own computer opens the page the way each of them would, which takes about half a minute and 15 to 25 page loads. A local address or a folder works as well, such as `npx 12strangers ./dist`.

No site at hand? Send them to a bakery that looks perfectly fine:

```sh
npx 12strangers demo
```

You need Node.js 22.18 or newer, and Chrome or Edge. No account, no config, no AI.

<p align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/readme/guest-book.png">
    <img src="assets/readme/demo.gif" alt="A terminal runs npx 12strangers demo. Twelve strangers visit a small online bakery, and one after the other reports a problem. Then the report opens in a browser: a yellow page with the words None of 12 strangers got in, and twelve round portraits, each with a name and turned away or struggled below it. Next comes a list of 19 things to repair, and then the first of them: the page you saw, next to the empty page the Translator saw." width="800">
  </picture>
</p>

## What they tell you

The bakery in the demo sells good bread, and it works for you. This is what the others said:

- **The Translator** pressed "Add to basket" and the whole page went blank.
- **The Blocker** pressed "Show delivery times" and nothing happened.
- **The Night Owl** could not read the prices. They had the color of the background.
- **The Real Name** typed Nguyễn, and the form said that this is not a name.

For each problem you see your view next to theirs, the element it is about, and how to fix it. [Open the whole report of this visit](https://12strangers.github.io/12strangers/example/) to see what that looks like. You get a web page to look at, a summary in the terminal, and JSON for your scripts. `npx 12strangers demo --fixed` visits the same bakery after the repairs. There, all twelve get in.

## Meet the twelve

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/strangers-dark.svg">
    <img src="assets/strangers.svg" alt="Round portraits of the twelve strangers, each with a name. The table below introduces them." width="800">
  </picture>
</p>

<!-- strangers:start -->

| Who | Their situation | Where they get stuck |
| --- | --- | --- |
| [**The Translator**](docs/strangers.md#the-translator) | Reads your page in another language, with the browser's built-in translation, from another time zone. | [The page crashes in translation](docs/findings.md#translation-crash)<br>[Text stops updating](docs/findings.md#frozen-text) |
| [**The Blocker**](docs/strangers.md#the-blocker) | Runs a strict ad blocker, so analytics and ad scripts never load. | [A control does nothing](docs/findings.md#dead-control)<br>[The page waits for a blocked script](docs/findings.md#held-back-page) |
| [**The Decliner**](docs/strangers.md#the-decliner) | Says no to cookies. | [Trackers load after "no"](docs/findings.md#trackers-after-no)<br>[There is no way to say no](docs/findings.md#no-way-to-say-no) |
| [**The Tabber**](docs/strangers.md#the-tabber) | Gets around with the Tab key and never touches a mouse. | [A control only works with a mouse](docs/findings.md#unreachable-control)<br>[Nothing shows where the focus is](docs/findings.md#invisible-focus) |
| [**The Listener**](docs/strangers.md#the-listener) | Hears your page through a screen reader. | [A control has no name](docs/findings.md#unnamed-control)<br>[A field does not say what it wants](docs/findings.md#unlabeled-field) |
| [**The Magnifier**](docs/strangers.md#the-magnifier) | Zooms in to 400% to read. | [The page is wider than the screen](docs/findings.md#sideways-scroll)<br>[Fixed bars take the screen](docs/findings.md#crowded-screen) |
| [**The Old Phone**](docs/strangers.md#the-old-phone) | Has a phone from years ago and a weak signal. | [It takes too long until there is something to read](docs/findings.md#slow-to-show)<br>[The first tap is ignored](docs/findings.md#lost-tap) |
| [**The Assistant**](docs/strangers.md#the-assistant) | An AI assistant reading your page for someone. It doesn't run JavaScript. | [An assistant finds an empty page](docs/findings.md#ai-sees-nothing)<br>[An assistant misses part of the page](docs/findings.md#ai-misses-content) |
| [**The Firewalled**](docs/strangers.md#the-firewalled) | Is on a network that blocks Google, YouTube and social sites. | [The page waits for something that never comes](docs/findings.md#waits-on-blocked-host)<br>[The form needs a blocked service](docs/findings.md#captcha-wall) |
| [**The Night Owl**](docs/strangers.md#the-night-owl) | Keeps dark mode on, day and night. | [Text disappears in dark mode](docs/findings.md#unreadable-dark) |
| [**The Calm One**](docs/strangers.md#the-calm-one) | Asked their device for less motion, because movement makes them ill. | [Content stays hidden without its animation](docs/findings.md#hidden-without-motion)<br>[Something keeps moving anyway](docs/findings.md#keeps-moving) |
| [**The Real Name**](docs/strangers.md#the-real-name) | Has a real name your form may refuse: O'Brien, Nguyễn, 李娜. | [The form refuses real names](docs/findings.md#name-refused)<br>[The form refuses valid email addresses](docs/findings.md#email-refused) |

<!-- strangers:end -->

Each of them stands for a situation that is real for somebody. [The twelve](docs/strangers.md) says why they matter, with sources, and what each visit cannot show. [Findings](docs/findings.md) lists everything they can report, with the fix.

## How it decides

Two normal visitors go first: big screen, fast connection, mouse, English, no ad blocker. What they do not agree on, such as a carousel or a random recommendation, is noise, and nobody is blamed for it. The buttons that worked for both of them are the ones the strangers try.

So most findings are comparisons: it worked for two normal visitors, and a moment later it did not work for this one. When it could have been bad luck, the stranger goes back and looks again. The rest can be measured directly, such as a button without a name.

And when a visit proves nothing, the report says "couldn't tell" instead of guessing. That happens when a site refuses so many visitors at once, and to The Old Phone on a development server, which sends far larger files than your real site. For that one, build first: `npx 12strangers ./dist --only old-phone`. [How it works](docs/how-it-works.md)

## Let your coding agent fix it

In Claude Code:

```text
/plugin install 12strangers --marketplace 12strangers/12strangers
```

For Codex, in a terminal:

```sh
codex plugin marketplace add 12strangers/12strangers
codex plugin add 12strangers@12strangers
```

Then ask: "Send 12 strangers to my local site and fix what turns them away." The agent runs the tool, repairs the causes in your source, and sends the strangers again. For any other agent, `npx 12strangers http://localhost:3000 --agent` prints a short report that it can read. [More about coding agents](docs/coding-agents.md)

## On every pull request

`npx 12strangers init` writes a GitHub workflow for you. The part that matters:

```yaml
- uses: 12strangers/12strangers@v0.1.1
  with:
    url: http://localhost:3000
    wait: 60
```

The result goes into the job summary, and the step fails when somebody is turned away. If your site has old problems, put them in a baseline, and only new ones fail. [The GitHub Action](docs/github-action.md)

## Safe by design

- **It looks and does not write.** It never submits a form. While the strangers try the buttons, the page cannot send POST, PUT, PATCH or DELETE requests.
- **It stays out of your browser.** Every visitor gets a fresh profile. Your own cookies, passwords and history are never touched.
- **It keeps to itself.** No telemetry and no uploads. The report is a folder on your computer.

Please send them only to sites that are yours, or where you have permission.

## What it is not

- **Not an accessibility audit.** It finds some barriers and misses others. Nothing replaces testing with people who use a screen reader, a keyboard or zoom every day.
- **Not a promise.** It opens the pages you name and tries up to eight controls on each. "All 12 strangers got in" means that these twelve did, on this page, today.
- **Not a person.** The strangers are simulations. They cannot tell you that a text is confusing or that a price is wrong.

More questions? There is an [FAQ](docs/faq.md), and [every option](docs/configuration.md) has its own line.

## Contributing

Did it blame your page for something that works? Did it miss something that does not? [Tell us](https://github.com/12strangers/12strangers/issues/new/choose). Nothing helps more. [CONTRIBUTING.md](CONTRIBUTING.md) explains how to run it from source, and [Your own stranger](docs/your-own-stranger.md) how to send a thirteenth.

## Who made it

[Youssef](https://github.com/Youssef-io) maintains 12 Strangers and decides what goes in. Two coding agents worked on it:

- **Claude Code** wrote code, tests and docs.
- **Codex** reviewed the code before the launch. It imagined what could go wrong for the first people who try it, and wrote down 32 cases. They led to 28 repairs, listed in the [changelog](CHANGELOG.md). For example, a baseline no longer hides a new problem in another app, and nobody is blamed for a cookie button that the tool itself had misread. It also taught The Decliner to read cookie banners in Hindi, Persian, Urdu and Bengali.

The tool itself uses no AI.

## License

[MIT](LICENSE). The reports are set in Atkinson Hyperlegible, a typeface made for readers with low vision, under the [SIL Open Font License](NOTICE).
