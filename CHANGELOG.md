# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the version numbers follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

The ids of rules and strangers, the options, the exit codes and the shape of `report.json` are part of the promise. The words in a report are not, so do not search for them in a script.

## [Unreleased]

### Added

- The Decliner understands cookie banners in Hindi, Persian, Urdu and Bengali. Codex wrote this one.

### Fixed

- A button such as "Only necessary and analytics cookies" no longer counts as a no.

## [0.1.1] - 2026-12-30

Most of these came out of a review by Codex before the launch.

### Changed

- The baseline knows folders by what was typed, and no longer only by the path of the page. Two apps in one repository no longer hide each other's problems. If you have a baseline for a folder, write it again.
- With several addresses and `--wait`, the ones that answer are visited, also when another one never does. The exit code is still 3.
- Two runs can no longer write into the same report folder at the same time.

### Fixed

Nobody is blamed anymore for:

- a cookie button such as "Accept necessary and optional cookies" or "Accept nonessential cookies", which The Decliner took for a no
- a field for the name of a project next to a newsletter form without a form element
- controls that the page itself brings into focus when somebody presses Tab
- movement that only started because the visitor pressed a button
- a photo that fills the first screen of a phone, with the text below it
- controls that failed in only one of two visits, or a problem that was much smaller the second time

These are no longer missed:

- a form that deletes or changes a name while somebody types it, such as 李娜 or O'Brien
- text that is unreadable in dark mode when something hidden stands in front of it
- a list that an assistant cannot read, when the words in it also stand somewhere else
- most of the page being gone after a no to cookies, when the page also mentions cookies
- a control that does nothing and has a very long address in the page
- a login behind a hash, such as `#/login`

And:

- A visitor who was asked for a login, got an error page or ran out of time no longer counts as let in. The report says "couldn't tell".
- A file of your own in the report folder is never deleted. A browser that does not start leaves the last report as it was.
- The GitHub Action names no report when the run did not write one, so an old one is not uploaded again. It could also leave out the job summary on systems that keep the time of a file in whole seconds.
- `--update-baseline` keeps the entries of ignored rules and the worst of two equal entries, and cannot overwrite the report.
- `--update-baseline` and `demo` no longer hide that a file could not be written.
- `--wait` does not wait longer than it says.
- The report for coding agents no longer says "Nothing to repair" when nobody could tell.

## [0.1.0] - 2026-12-30

The first version.

### Added

- Twelve strangers: The Translator, The Blocker, The Decliner, The Tabber, The Listener, The Magnifier, The Old Phone, The Assistant, The Firewalled, The Night Owl, The Calm One and The Real Name.
- Two normal visitors who go first, so that nobody is blamed for a page that changes by itself, and a second visit before a finding that depends on timing is reported.
- An honest "couldn't tell" for visits that prove nothing: The Old Phone stays at home when the page comes from a development server, and nobody is blamed when a site answers "too many requests".
- The commands `demo`, `list`, `explain`, `init` and `doctor`.
- A report as one HTML file and as JSON, and on request as Markdown, JUnit, badge, picture, share text or text for a coding agent.
- A baseline for problems that are already known, a config file, and strangers of your own with `defineStranger`.
- A GitHub Action, and a skill for Claude Code, Codex and other coding agents.

[Unreleased]: https://github.com/12strangers/12strangers/compare/v0.1.1...HEAD
[0.1.1]: https://github.com/12strangers/12strangers/releases/tag/v0.1.1
[0.1.0]: https://www.npmjs.com/package/12strangers/v/0.1.0
