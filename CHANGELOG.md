# Changelog

All notable changes are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the version numbers follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

The ids of rules and strangers, the options, the exit codes and the shape of `report.json` are part of the promise. The words in a report are not, so do not search for them in a script.

## [Unreleased]

### Fixed

- The GitHub Action could leave out the job summary on systems that keep the time of a file in whole seconds.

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

[Unreleased]: https://github.com/12strangers/12strangers/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/12strangers/12strangers/releases/tag/v0.1.0
