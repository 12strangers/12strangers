# Questions

- [Isn't this Lighthouse or axe?](#isnt-this-lighthouse-or-axe)
- [Is this an accessibility audit?](#is-this-an-accessibility-audit)
- [Does it use AI?](#does-it-use-ai)
- [Why does it say my site is broken when it works for me?](#why-does-it-say-my-site-is-broken-when-it-works-for-me)
- [Can I see the problem myself?](#can-i-see-the-problem-myself)
- [It is wrong. What now?](#it-is-wrong-what-now)
- [Is it safe on production?](#is-it-safe-on-production)
- [May I test a site that is not mine?](#may-i-test-a-site-that-is-not-mine)
- [What does it send?](#what-does-it-send)
- [How long does it take?](#how-long-does-it-take)
- [Why twelve?](#why-twelve)

When something does not work:

- [It says "We couldn't tell"](#it-says-we-couldnt-tell)
- [Even the normal visitor cannot get in](#even-the-normal-visitor-cannot-get-in)
- [It does not press my buttons](#it-does-not-press-my-buttons)
- [It does not find a browser, or the browser does not start](#it-does-not-find-a-browser-or-the-browser-does-not-start)

## Isn't this Lighthouse or axe?

No, and it does not replace them. axe checks the code of a page against accessibility rules, and it knows many more of them than we do. Lighthouse measures speed and checks good practices.

12 Strangers asks another question: does the page still work when the situation changes? It presses your buttons with an ad blocker, with a translated page, without Google, and compares the result with what happens for you. A button that throws an error in one of these situations can have perfect code.

A few findings overlap, such as a button without a name. Use all three.

## Is this an accessibility audit?

No. Some of the twelve meet barriers that people with disabilities meet every day: The Tabber, The Listener, The Magnifier and The Calm One. They find common ones. An audit is done by people who know the subject, it covers every criterion of a standard such as WCAG, and it covers more than one page.

If nobody was turned away, that does not mean that your site is accessible, or that it follows a law. Test with real people. They will tell you things that no tool can.

## Does it use AI?

No. The strangers are a browser with different settings and a lot of careful comparing. As long as your page stays the same, the answers do too, apart from timing.

The Assistant is about AI, but it is not one: it reads your page the way most AI assistants get it, without running JavaScript. And if you want, [a coding agent can repair what the strangers find](coding-agents.md). That is your agent and your choice.

## Why does it say my site is broken when it works for me?

Because it works for you. That is where these problems hide: you have a fast computer, no translation, no blocked network, and you know where to click. Nobody writes to you to say that a button did nothing. They leave.

Two visitors like you go first, and a stranger is only compared with what worked for both of them. Every finding shows the same moment for you and for them.

## Can I see the problem myself?

Most of the time, yes. You need Chrome and a few minutes. The words are from the menus of Chrome.

| Who | How to be them |
| --- | --- |
| The Translator | Click the page with the right button and choose "Translate to ...". Then use the page. |
| The Blocker | Install an ad blocker and open the real address. Ad blockers do less on `localhost`. |
| The Decliner | Open a private window, say no in the cookie banner, load the page again, and look at the "Network" tab of the developer tools. |
| The Tabber | Put the mouse away. Press Tab, Shift+Tab, Enter, Space and Escape. |
| The Listener | Turn on the screen reader of your system: VoiceOver on a Mac, Narrator on Windows. Or look at the accessibility tree in the "Elements" tab. |
| The Magnifier | Make the window 1280 pixels wide and zoom in to 400%. |
| The Old Phone | In the developer tools, choose slow 4G in the "Network" tab and slow down the processor in the "Performance" tab. |
| The Assistant | Turn off JavaScript in the developer tools: press Ctrl+Shift+P (Mac: Cmd+Shift+P), type "JavaScript" and choose "Disable JavaScript". Then load the page again. |
| The Firewalled | Block the addresses of Google in the developer tools: click a request in the "Network" tab with the right button. A blocked request fails at once there. On a real network it hangs first, so the page is even slower. |
| The Night Owl | Switch your system to dark mode. |
| The Calm One | Switch on "Reduce motion" on a Mac, or switch off "Animation effects" on Windows. |
| The Real Name | Type `O'Brien` into the field for the last name. |

## It is wrong. What now?

That can happen, and we want to know. [Report a wrong finding](https://github.com/12strangers/12strangers/issues/new/choose). A wrong finding is a bug, and it goes to the top of the list.

Until it is repaired, `--ignore <rule>` switches a rule off, `--skip <stranger>` leaves somebody at home, and a [baseline](configuration.md#baseline-start-with-old-problems) marks this one finding as known.

## Is it safe on production?

It is built to be careful. A test server is still the better place.

What it does to protect you:

- While controls are being pressed, the page cannot send POST, PUT, PATCH or DELETE requests, and no form is submitted.
- It never presses anything called "Pay", "Delete", "Send" or "Log out", or anything else on [a long list](../src/data/denied.ts). The list covers many languages, but not all of them.
- It types into fields and does not send them.

What you should know:

- **It is a small crowd.** About 15 to 25 page loads arrive within a minute.
- **The page does what it always does when it loads.** It counts the visit, and it runs your analytics. The visits have `12strangers` in their user agent, so you can filter them out.
- **GET requests go through.** They are not supposed to change anything. If a button on your site deletes something with a GET request, a press can do that, unless its name gives it away.

## May I test a site that is not mine?

It does nothing that a dozen visitors would not do. Still, ask first. The people who run the site can use the report, and they know what their server can take. And please do not use it to make fun of somebody's work. Most of these problems come from things that nobody told them.

## What does it send?

To us: nothing. There is no account, no telemetry and no update check. The report stays on your computer.

To your site: the page loads of the visitors, and a request for `robots.txt`. If you use `--wait`, it also asks your address whether somebody is there yet.

To others: whatever your page loads. If your page uses Google Fonts or an analytics service, the browser contacts them, as it does for every visitor. If a page checks a field on its server while somebody types, and uses a GET request for that, it gets the names and email addresses that The Real Name tries. They are invented.

From the browser itself: Chrome and Edge talk to Google and Microsoft on their own, on every page. On 30 December 2026, with a page on the same computer, Chrome 159 only fetched a public key for Safe Browsing. Edge asked about ten addresses of Microsoft for its settings, ads and an account. The tool switches off the question that both ask about the forms on a page. For the rest, the rules of your browser apply. Use Chrome or Chromium if you want less of it.

The demo contacts nobody. Its outside world is made up, and the browser is kept from calling home.

`npx` downloads the package from npm, and `npx playwright-core install` downloads a browser. Those are the only downloads, and you start them yourself.

## How long does it take?

About half a minute for the demo on a laptop. A heavy page or a slow server takes longer. One visit takes 90 seconds at most (`--timeout`), and a stranger who finds something goes a second time.

`--only` sends fewer visitors and is much quicker while you are repairing something.

## Why twelve?

Because thirteen brings bad luck. You can still [bring somebody](your-own-stranger.md).

## It says "We couldn't tell"

Then the visit proved nothing, and the tool says so instead of guessing. The usual reasons:

- **A development server.** The page comes from Vite, Next.js or webpack while you are working on it. The files are far larger than the ones your visitors get, so The Old Phone stays at home. Build the site and send it to the result:

  ```sh
  npx 12strangers ./dist --only old-phone
  ```

- **"Too many requests", or a bot check.** The site let the normal visitors in and then had enough of us. The stranger waits twelve seconds and tries once more. If that does not help, send them one at a time, or test a local or staging address:

  ```sh
  npx 12strangers https://staging.example.com --parallel 1
  ```

- **The visit took too long.** Give it more time with `--timeout 180`.

## Even the normal visitor cannot get in

Then nobody else is sent, and the exit code is 3. The report says why: a login, a bot check, an error from the server, or an empty page.

- For a login, see [Pages behind a login](configuration.md#pages-behind-a-login).
- If the server needs a moment to start, use `--wait 60`.
- If the page shows its content late, name something to wait for: `--wait-for "main h1"`.

## It does not press my buttons

`report.json` lists the controls that were pressed under `normal.tried`. A control is missing there when

- it did nothing for the normal visitors, or not the same thing twice,
- it submits a form or leads to another page,
- its name is on [the list of things it never presses](../src/data/denied.ts),
- it needs a POST request to do anything. `--allow-writes` permits that. Use it only with test data,
- it is further down and eight others came first. `--max-steps 20` tries more.

## It does not find a browser, or the browser does not start

It looks for Chrome, Edge and Chromium, also for the Chromium that comes with a Linux distribution. If there is none:

```sh
npx playwright-core install chromium
```

If yours is somewhere unusual, use `--browser` with the full path. In a container, the browser sometimes cannot set up its sandbox. `--no-sandbox` helps, but use it only for pages you trust. `npx 12strangers doctor` says which browser it uses and where it is.
