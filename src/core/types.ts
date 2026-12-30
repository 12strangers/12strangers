/**
 * The shared contracts of 12 Strangers.
 *
 * Everything that crosses a module boundary is defined here: what a stranger is,
 * what happens during a visit, and the shape of the report every reporter reads.
 *
 * Text that comes from a visited page (titles, button names, error messages) is
 * untrusted. Reporters must escape it for the format they write.
 */

import type { BrowserContext, BrowserContextOptions, CDPSession, Page } from 'playwright-core';

/** How a visit ended for one stranger. */
export type Verdict = 'got-in' | 'struggled' | 'turned-away' | 'unsure';

/**
 * How much a finding matters.
 * - `blocker`: the visitor cannot use the page. Verdict becomes `turned-away`.
 * - `friction`: the visitor can go on, but something is broken or painful for them. Verdict becomes `struggled`.
 * - `note`: worth knowing. Never changes the verdict.
 */
export type Severity = 'blocker' | 'friction' | 'note';

// ---------------------------------------------------------------------------
// Report: the stable, documented output. Changes here are breaking changes.
// ---------------------------------------------------------------------------

/** A rectangle on a screenshot, in fractions of its width and height (0 to 1). */
export interface Mark {
  x: number;
  y: number;
  w: number;
  h: number;
  label?: string;
}

/** A screenshot written next to the report. `file` is relative to the report folder. */
export interface Shot {
  file: string;
  width: number;
  height: number;
  /** Plain description for people who cannot see the picture. */
  alt: string;
  marks?: Mark[];
}

/** One line of what a screen reader would announce. */
export interface HeardLine {
  /** What kind of thing it is: "heading level 1", "button", "link", "image". */
  role: string;
  /** Its accessible name. Empty when it has none, which is the problem. */
  text: string;
  bad?: boolean;
}

/** One stop of the Tab key. `x` and `y` are fractions of the screenshot. */
export interface FocusStop {
  n: number;
  x: number;
  y: number;
  name: string;
  bad?: boolean;
}

/** Something to show the reader: proof, not opinion. */
export type Exhibit =
  | { kind: 'compare'; caption: string; you: Shot; them: Shot }
  | { kind: 'shot'; caption: string; shot: Shot }
  | { kind: 'heard'; caption: string; lines: HeardLine[] }
  | { kind: 'text'; caption: string; text: string }
  | { kind: 'path'; caption: string; shot: Shot; stops: FocusStop[] };

/** A fact that supports a finding, such as `{ label: 'Error', value: '...' }`. */
export interface Fact {
  label: string;
  value: string;
}

/** The element a finding is about. */
export interface TargetRef {
  /** CSS path that finds the element on the page as a normal visitor sees it. */
  selector: string;
  role: string;
  name: string;
  /** The opening tag as the page has it, shortened. Helps to find it in the source. */
  html?: string;
}

/** What a repair looks like in code. */
export interface CodeExample {
  /** For example `css`, `html` or `jsx`. */
  lang: string;
  before: string;
  after: string;
}

export interface Finding {
  /** Rule id, for example `frozen-text`. `12strangers explain <rule>` documents each one. */
  rule: string;
  severity: Severity;
  /** One plain sentence: what happened to this visitor. */
  title: string;
  /** What a normal visitor gets in the same situation. */
  normally?: string;
  facts: Fact[];
  targets: TargetRef[];
  exhibits: Exhibit[];
  /** How to fix it, in one to three sentences. */
  fix: string;
  /** The same repair in a few lines of code. It comes from the rule and has nothing of the page in it. */
  example?: CodeExample;
  /** One for each element it is about, or a single one for the whole page. Used by `--baseline`. */
  fingerprints: Fingerprint[];
  /** All of it was in the baseline, so it is not new. */
  known?: true;
}

/** Recognizes one problem of one element in the next run, also when a number in its name has changed. */
export interface Fingerprint {
  id: string;
  /** Name or selector of the element. Empty for the whole page. */
  about: string;
}

export interface VisitReport {
  id: string;
  name: string;
  /** The situation this visitor is in. */
  line: string;
  verdict: Verdict;
  /** One sentence that sums up the visit, good or bad. */
  headline: string;
  findings: Finding[];
  /** What the page looked like to them. */
  shot?: Shot;
  /** They were never sent, because this page cannot tell them anything. Sending them again changes nothing. */
  stayedHome?: true;
  durationMs: number;
}

export interface NormalReport {
  /** False when even a normal visitor could not load the page. Then nobody else is judged. */
  ok: boolean;
  /** Why it was not ok. */
  problem?: string;
  /** HTTP status of the document. */
  status?: number;
  /** Visible words a normal visitor could read. */
  words: number;
  /** Controls the normal visitor tried and that reliably did something. */
  tried: TargetRef[];
  shot?: Shot;
}

export interface PageReport {
  /** The address that was visited, without credentials or query values. */
  url: string;
  /**
   * What was typed instead of an address: a folder, a file or `demo`. Then `url`
   * only existed while the tool was running, and commands have to use this.
   */
  target?: string;
  /** Where the visitors ended up, when the page sent them somewhere else. */
  landed?: string;
  title: string;
  normal: NormalReport;
  visits: VisitReport[];
}

export interface Totals {
  strangers: number;
  gotIn: number;
  struggled: number;
  turnedAway: number;
  unsure: number;
}

export interface Report {
  schemaVersion: 1;
  tool: { name: '12strangers'; version: string };
  startedAt: string;
  durationMs: number;
  browser: string;
  pages: PageReport[];
  /** Each stranger is counted once, by their worst visit. */
  totals: Totals;
  /**
   * What has to be added to the command to visit in the same way again, such as
   * `--wait-for` and its value. Header values are left out, because they can be secret.
   */
  options?: string[];
}

// ---------------------------------------------------------------------------
// Visiting: what a stranger can do and see.
// ---------------------------------------------------------------------------

/** A piece of visible text and the block element that holds it. */
export interface TextLine {
  text: string;
  /** CSS path of the element that holds the text. */
  at: string;
  /** True for h1 to h6 and role=heading. */
  heading: boolean;
}

/** What is visible on the page at one moment. */
export interface Snapshot {
  url: string;
  title: string;
  lang: string;
  lines: TextLine[];
  words: number;
  /** Visible pictures, videos and canvases that are at least 80 by 80 pixels. */
  media: number;
  /** Other text that was visible for a moment while scrolling, such as earlier slides of a carousel. */
  glimpsed: string[];
}

/** A control the normal visitor will try. */
export interface PlannedStep {
  index: number;
  target: TargetRef;
  tag: string;
  /** True when the element is a real button, tab, summary or has a role and can take focus. */
  semantic: boolean;
  /** True when the element can receive keyboard focus. */
  focusable: boolean;
  /** Position among elements with the same tag, role and name, for finding it again. */
  occurrence: number;
}

export type EffectKind = 'text' | 'state' | 'dialog' | 'url' | 'style' | 'popup' | 'scroll' | 'request' | 'download';

/** What changed after a control was used. */
export interface Effect {
  kinds: EffectKind[];
  added: string[];
  removed: string[];
  /** Focus went somewhere else. */
  focusMoved: boolean;
  /** Text was announced through a live region or alert. */
  announced: boolean;
  /** Milliseconds until the first change. Undefined when nothing changed. */
  afterMs?: number;
}

export type StepOutcome = 'done' | 'missing' | 'covered' | 'failed';

export interface StepResult {
  step: PlannedStep;
  outcome: StepOutcome;
  effect: Effect;
  /** What covered it, when `outcome` is `covered`. */
  coveredBy?: string;
  /** Nothing covered it, but it was pushed off the screen. */
  isOutside?: true;
  /** Uncaught errors that happened during this step. */
  errors: string[];
  /** Visible words after the step. A sudden drop means the page broke. */
  words: number;
  /** Nothing at all was left after the step: no word and no picture. */
  isEmpty?: true;
  /** The page was still busy with the click when we stopped looking. */
  isUnfinished?: true;
  /** New text the normal visitors got at this step and this visitor did not. */
  missedText: string[];
  /** Text that went away for the normal visitors and is still there for this visitor. */
  staleText: string[];
  /** Where the control was on the screen. */
  mark?: Mark;
  shot?: Shot;
}

export interface RequestRecord {
  url: string;
  host: string;
  type: string;
  method: string;
  /** Milliseconds since the visit started. */
  at: number;
  status?: number;
  failed?: string;
}

/** Everything that was observed in the background of a visit. */
export interface VisitLog {
  /** Uncaught exceptions, first line only. */
  errors: string[];
  /** console.error messages, first line only. */
  consoleErrors: string[];
  requests: RequestRecord[];
  /** Milliseconds from navigation until at least a sentence of text was visible. */
  firstTextAt?: number;
}

export interface Visit {
  readonly who: StrangerDefinition;
  readonly page: Page;
  readonly context: BrowserContext;
  readonly url: URL;
  /** What this visitor tells the server about their browser. */
  readonly userAgent: string;
  readonly log: VisitLog;
  readonly options: VisitOptions;
  /** The controls that reliably did something for the normal visitors. Empty for the first normal visitor. */
  readonly plan: PlannedStep[];
  /**
   * What the page sends on its own while it opens, as "POST https://example.com/api" and a code for what it says.
   * Undefined when controls send to the same places, because then nobody can tell who it was.
   */
  readonly usual?: ReadonlySet<string>;
  /** True when an early press had the page say something new to a `usual` address, or when nobody can tell. */
  readonly isMixedUp?: boolean;
  /** Milliseconds until both normal visitors could read something, when they could. */
  readonly usualFirstText?: number;
  /** HTTP status of the document, when there was a response. */
  status?: number;
  /** What the server says that the document is, for example `text/html; charset=utf-8`. */
  contentType?: string;
  /** Address of the first frame on the page. */
  innerFrame?: string;
  /** The cookie banner, when it is still there. `main` is false when it is in a frame. */
  banner?: { root: string; main: boolean };
  /** After the page settled, before anything was clicked. */
  arrival: Snapshot;
  steps: StepResult[];
  /** Name of the control that is being pressed right now. */
  pressing?: string;
  /** Errors from before the first step. Some scripts fail on their own every few seconds. */
  unasked?: ReadonlySet<string>;
  /** After the last step. */
  departure: Snapshot;
  /** Screenshot taken on arrival. */
  shot?: Shot;
  /** Free space for a stranger to carry data from one hook to the next. The core leaves it alone. */
  notes: Record<string, unknown>;
  /** Common checks that make no sense for this visit. Starts with the stranger's `skipCommon`. */
  readonly skip: Set<string>;
  /** Work started in `beforeLoad` that has to finish before the page is looked at. */
  readonly pending: Promise<unknown>[];
  /** Replaces the stranger's `welcome` when nothing went wrong. */
  welcome?: string;
  /**
   * Why this visit proves less than it should. When nothing went wrong, the verdict
   * is `unsure` instead of praise that nobody has earned.
   */
  doubt?: string;
  /** What `measure` returned for this visitor. */
  measured?: unknown;
  /** Rules that this visit has to confirm. Undefined on the first visit, when everything counts. */
  readonly suspects?: ReadonlySet<string>;
  /** The elements that this visit has to confirm. What fails for the first time now is a coincidence as well. */
  doubted?: ReadonlySet<string>;
  cdp(): Promise<CDPSession>;
  snapshot(): Promise<Snapshot>;
  /** Takes a screenshot of the visible part of the page. */
  takeShot(name: string, alt: string, marks?: Mark[]): Promise<Shot | undefined>;
  /**
   * While on, the page cannot send anything or navigate away. The core turns it
   * on before `afterLoad`; switch it off only for something every visitor would do.
   * Whoever presses something earlier has to turn it on first, except for what is `usual`.
   */
  handsOff(on: boolean, except?: ReadonlySet<string>): Promise<void>;
  /** Opens the page again and waits until it has settled. */
  reload(): Promise<void>;
  /**
   * How many milliseconds a normal visitor waits for the first text right now. A busy
   * computer or a slow minute on the network delays everybody, and this tells the difference.
   */
  firstTextForYou(): Promise<number | undefined>;
  /** Milliseconds left before this visit is stopped. */
  timeLeft(): number;
}

/** What two normal visitors agreed on. Anything they disagreed on is noise and is never blamed on a stranger. */
export interface Normal {
  first: Visit;
  second: Visit;
  /** What more normal visitors saw, who were only sent because somebody seemed to miss something. */
  others: Snapshot[];
  /** Share of text both normal visitors saw, from 0 to 1. Pages with random content score lower. */
  agreement: number;
  /** Steps that did something for both of them. */
  steps: StepResult[];
  /** Errors that at least one of them had as well. */
  errors: Set<string>;
  /** What each stranger's `measure` returned for the two normal visitors, by stranger id. */
  measured: Map<string, unknown[]>;
}

/** What a stranger's `check` returns. The core adds the fix, the fingerprint and defaults. */
export interface FindingInput {
  rule: string;
  title: string;
  severity?: Severity;
  normally?: string;
  facts?: Fact[];
  targets?: TargetRef[];
  exhibits?: Exhibit[];
  /** The evidence leaves no doubt, for example an error in the click itself. No second visit needed. */
  certain?: boolean;
}

/** Documentation of a rule. One source for `explain`, the docs and the report. */
export interface Rule {
  id: string;
  severity: Severity;
  /** Short name, for example "Text stops updating". */
  title: string;
  /**
   * Pages have bad moments. A finding that depends on timing is only reported
   * when a second visit runs into the same problem.
   */
  needsSecondVisit?: boolean;
  /**
   * The finding says that this visitor did not get what everybody gets. Some pages
   * are different every time, so two more normal visitors have to agree first.
   */
  comparesText?: boolean;
  /** What it means for the person. */
  means: string;
  /** How to fix it. */
  fix: string;
  example?: CodeExample;
  refs?: { label: string; url: string }[];
}

/** How a stranger walks the page. */
export type WalkMode =
  /** Click the same controls as the normal visitor and expect the same reactions. */
  | 'click'
  /** Load the page and look, but touch nothing. */
  | 'look';

export interface StrangerDefinition {
  /** Lower-case id, for example `ad-blocker`. */
  id: string;
  /** Display name, for example "The Blocker". */
  name: string;
  /** The situation they are in, one sentence. */
  line: string;
  /** Why this visitor matters, with a source when it has a number in it. */
  why: string;
  source?: { label: string; url: string };
  /** What the report says when nothing went wrong. */
  welcome: string;
  /** Browser settings for this visitor. */
  context?: BrowserContextOptions;
  walk?: WalkMode;
  /** What this visitor does with a cookie banner. Default: the same as the normal visitors. */
  consent?: ConsentChoice;
  /** Rules this stranger can report, next to the common ones. */
  rules?: Rule[];
  /** Without a word on the page their visit proves nothing. Then the verdict is `unsure`, and nobody is praised. */
  needsText?: boolean;
  /** Common checks to leave out, for example `missing-content` on a small screen. */
  skipCommon?: string[];
  /**
   * Scripts, styles, fonts and pictures are normally downloaded once and shared.
   * Set this when the time a download takes is the point of the visit.
   */
  downloadsEverything?: boolean;
  /** This visit takes much longer than the others, so it should start first. */
  takesLonger?: boolean;
  /**
   * Why this visitor can stay at home, when a visit to this page could not prove
   * anything. The verdict is `unsure` then, with this reason.
   */
  excuse?(normal: Normal): string | undefined;
  /** Runs before the page is opened: block requests, add scripts, slow the network. */
  beforeLoad?(visit: Visit): Promise<void>;
  /** Runs after the page settled and before the walk. */
  afterLoad?(visit: Visit): Promise<void>;
  /**
   * Measures something on arrival, for both normal visitors and for this one, so
   * that `check` can compare `normal.measured.get(id)` with `visit.measured`.
   */
  measure?(visit: Visit): Promise<unknown>;
  /** Looks at the visit and reports what went wrong. */
  check?(visit: Visit, normal: Normal): Promise<FindingInput[]>;
}

// ---------------------------------------------------------------------------
// Options
// ---------------------------------------------------------------------------

/** What normal visitors do with a cookie banner. The Decliner always declines. */
export type ConsentChoice = 'accept' | 'decline' | 'ignore';

export interface VisitOptions {
  /** Folder for screenshots, or undefined to take none. */
  shotsDir?: string;
  /** Longest time for one visit, in milliseconds. */
  timeoutMs: number;
  /** Most controls to try. */
  maxSteps: number;
  consent: ConsentChoice;
  /** Wait until this selector is visible before looking at the page. */
  waitFor?: string;
  /** Let the page send POST, PUT, PATCH and DELETE requests while controls are being tried. */
  allowWrites: boolean;
  /** Extra headers, sent only to the origin of the page under test. */
  headers: Record<string, string>;
  /** Playwright storage state file, for pages behind a login. */
  storageState?: string;
  /** Answers for hosts that must not be contacted for real. Used by the demo and the tests. */
  fakeInternet?: FakeInternet;
}

export type FakeInternet = (url: URL) => { status: number; contentType: string; body: string | Buffer } | undefined;

export interface RunOptions extends Partial<VisitOptions> {
  urls: string[];
  /** What was typed for each address, when that was a folder, a file or `demo`. */
  targets?: (string | undefined)[];
  /** Ids to send. Default: all twelve. */
  only?: string[];
  /** Ids to leave at home. */
  skip?: string[];
  /** Your own strangers, next to the twelve. */
  plusOnes?: StrangerDefinition[];
  /** Rule ids that should not be reported. */
  ignore?: string[];
  /** Browser channel or path: `chrome`, `msedge`, `chromium` or an absolute path. */
  browser?: string;
  headed?: boolean;
  /** Turn the browser sandbox off. Only for containers that cannot run it. */
  noSandbox?: boolean;
  /** Visits at the same time. */
  parallel?: number;
  /** What was there before and is not new. */
  baseline?: KnownFinding[];
  onEvent?: (event: RunEvent) => void;
}

/** One fingerprint of a finding, and how bad it was. */
export interface KnownFinding {
  fingerprint: string;
  severity: Severity;
}

export type RunEvent =
  | { type: 'page-start'; url: string; target?: string; strangers: StrangerDefinition[] }
  | { type: 'normal-done'; url: string; normal: NormalReport }
  | { type: 'visit-start'; url: string; id: string }
  | { type: 'visit-done'; url: string; visit: VisitReport }
  | { type: 'page-done'; page: PageReport };
