# Security

## Report a problem

Please do not open an issue for a security problem. Use GitHub's private reporting instead:

**[Report a vulnerability](https://github.com/12strangers/12strangers/security/advisories/new)**

You also find it in this repository under "Security and quality", then "Report a vulnerability". Only the maintainers can read it. You need a GitHub account.

Tell us what somebody could do, how to repeat it, and which version you used (`npx 12strangers --version`). A small page or a few lines of code help a lot. This is a small project, so an answer can take a few days.

Fixes go into the newest version. Older versions do not get updates.

## What the tool promises

12 Strangers opens pages that nobody has checked, and its reports are read by people and by coding agents. So these are promises, and breaking one of them is a security problem:

- **Your page's server is left alone.** While controls are being pressed, the page cannot send POST, PUT, PATCH or DELETE requests, no form is submitted, and the page cannot move to another address. `--allow-writes` switches off the first of these on purpose.
- **Extra headers go only to the address you test.** The values of `--header` do not reach another site, not even after a redirect. Where the page repeats one, the report and the log say `[hidden]` instead. That works from six characters on.
- **A page cannot break out of the report.** Titles, button names and error messages are escaped in every format. The HTML report runs no scripts and loads nothing from the internet.
- **A page cannot give orders in the agent report.** Everything that comes from the page is in lines that start with `>` and is introduced as untrusted.
- **Secrets are kept out.** Addresses are written without passwords and without the values in their query. Texts that look like an access token or an email address are hidden, but no tool finds all of them.
- **The browser is isolated.** Each visitor gets a fresh profile, the sandbox of the browser is on, downloads are canceled, and your own browser profile is never touched.
- **The server for a folder is private.** It listens on 127.0.0.1 only, reads only, and never leaves the folder. If you name a single file, it hands out only that file and the styles, scripts, pictures, fonts, sounds and films around it.
- **Nothing is sent to us.** There is no telemetry.

## What it cannot promise

- **Screenshots show what the page shows.** If that is somebody's name, it is in the report. Look before you share, and use test accounts.
- **A page can work against the tool.** It can waste time, end a run (exit code 3), hide a problem, invent one, or switch off the part of the lock that runs inside the page. The part outside the page still stops its requests, and what the page says stays plain text. But a page that knows the value of a header can write it backwards or in another code, and then nobody recognizes it. So give the tool a password for testing, not the one that opens everything.
- **The lock is made for ordinary pages.** [How it works](docs/how-it-works.md#what-the-page-cannot-do) lists the few roads around it that we know.
- **A page can read what is served with it.** Every page in a folder can read every file in that folder, and pass it on. Do not test a folder with private files in it.
- **A coding agent can still be fooled.** Marking text as untrusted lowers the risk and does not remove it.
- **A config file is code.** Like many tools, this one runs the `12strangers.config.js` or `.mjs` that it finds in the current folder. The `browser` setting names a program to start, also in `12strangers.config.json`. Do not run the tool in a folder you do not trust.
- **`--no-sandbox` and `--allow-writes` remove protection.** That is what they are for.
- **A page can notice the tool.** It says `12strangers` in its user agent, and that is intended.
