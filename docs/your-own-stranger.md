# Your own stranger

The twelve are a good start, but they are not your visitors. Maybe yours have an old browser, a certain browser extension, or a television. You can describe such a visitor in a few lines, and they will come along with the others.

You need two things:

- the package in your project, so that your config file can import it: `npm install --save-dev 12strangers`
- a file called `12strangers.config.mjs` in the folder where you run the command

## The short version: change one thing

This visitor has an old browser. Some newer JavaScript functions are missing.

```js
// 12strangers.config.mjs
import { defineConfig, defineStranger } from '12strangers';

const oldBrowser = defineStranger({
  id: 'old-browser',
  name: 'The Old Browser',
  line: 'Has a browser that nobody has updated for years.',
  why: 'Televisions, cash registers and office computers often keep the browser they came with.',
  welcome: 'Came with an old browser, and the page did not mind.',

  async beforeLoad(visit) {
    await visit.context.addInitScript(() => {
      delete Array.prototype.toSorted;
      delete Object.groupBy;
      delete Promise.withResolvers;
      delete Set.prototype.union;
    });
  },
});

export default defineConfig({ strangers: [oldBrowser] });
```

Send only this one:

```sh
npx 12strangers ./dist --only old-browser
```

There is no rule in it, and it works anyway. Your stranger is compared with the two normal visitors like all the others: is text missing, does a button do nothing, is the page empty? If the button "Sort by price" needs one of these functions, the report says:

```text
~ The Old Browser   They pressed "Sort by price" and nothing happened.
                    Error: [(...list.children)].toSorted is not a function
                    dead-control
```

A visitor who only differs in browser settings is even shorter. `context` takes the [options of a Playwright context](https://playwright.dev/docs/api/class-browser#browser-new-context), such as `locale`, `viewport`, `forcedColors` or `geolocation`:

```js
import { defineConfig, defineStranger } from '12strangers';

export default defineConfig({
  strangers: [
    defineStranger({
      id: 'high-contrast',
      name: 'The High Contrast',
      line: 'Uses the high contrast mode of their computer.',
      why: 'The system replaces your colors with a few strong ones, and everything that was only a color disappears.',
      welcome: 'Swapped all the colors and still found everything.',
      context: { forcedColors: 'active' },
    }),
  ],
});
```

## The long version: measure something

Some problems do not show up in a comparison of texts and buttons. Then your stranger needs a rule of their own. This one asked their browser for larger letters. The question is whether the page listens.

```js
// 12strangers.config.mjs
import { defineConfig, defineStranger } from '12strangers';

const largePrint = defineStranger({
  id: 'large-print',
  name: 'The Large Print',
  line: 'Asked their browser for larger letters.',
  why: 'It is the first setting many people change when small text is hard to read.',
  welcome: 'Asked for larger letters and got them.',
  walk: 'look',

  rules: [
    {
      id: 'ignores-text-size',
      severity: 'friction',
      title: 'The page ignores the text size of the browser',
      means: 'They asked for larger letters. Other pages listen, and this one keeps its own size.',
      fix: 'Use `rem` for text, and do not give `html` a font size in `px`.',
      example: {
        lang: 'css',
        before: 'html { font-size: 16px; }',
        after: 'html { font-size: 100%; }',
      },
    },
  ],

  async beforeLoad(visit) {
    const browser = await visit.cdp();
    await browser.send('Page.setFontSizes', { fontSizes: { standard: 24, fixed: 20 } });
  },

  // Runs twice: for a normal visitor and for this one. Returns the size that most letters have.
  measure: (visit) =>
    visit.page.evaluate(() => {
      const letters = new Map();
      for (const el of document.querySelectorAll('p, li, td, dd')) {
        const size = Number.parseFloat(getComputedStyle(el).fontSize);
        letters.set(size, (letters.get(size) ?? 0) + el.textContent.length);
      }
      const [most] = [...letters].sort((a, b) => b[1] - a[1]);
      return most?.[0];
    }),

  async check(visit, normal) {
    const yours = normal.measured.get('large-print');
    const theirs = visit.measured;
    if (yours === undefined || theirs === undefined || theirs > yours) return [];
    return [
      {
        rule: 'ignores-text-size',
        title: `They asked for larger letters, and the text stayed at ${theirs} pixels.`,
        normally: 'A page that uses the setting would show it at 24 pixels.',
        facts: [{ label: 'Browser setting', value: '24 pixels instead of 16' }],
      },
    ];
  },
});

export default defineConfig({ strangers: [largePrint] });
```

`measure` runs once for a normal visitor and once for yours. `check` compares the two results and returns a list of findings, or an empty list. `rules` explains each finding: what it means for a person and how to fix it.

## What a stranger can have

Only `id`, `name`, `line`, `why` and `welcome` are required.

| Field | What it is for |
| --- | --- |
| `id` | Lower-case letters, digits and dashes. Used with `--only` and `--skip`. |
| `name`, `line` | How the report introduces them. `line` is their situation in one sentence. |
| `why`, `source` | Why this visitor matters, and where you know it from. |
| `welcome` | What the report says when nothing went wrong. |
| `context` | Browser settings, as in Playwright. |
| `walk` | `'click'` (default) presses the same controls as the normal visitors. `'look'` touches nothing. |
| `consent` | What they say to a cookie banner: `'accept'`, `'decline'` or `'ignore'`. Without it, the same as the normal visitors. |
| `rules` | The findings that this stranger can report, next to the [common ones](findings.md#any-stranger). Give a rule `needsSecondVisit: true` when it depends on timing. Then it is only reported when it happens twice. |
| `needsText` | `true` when a visit proves nothing on a page without a single word. The verdict is "couldn't tell" there, and nobody is praised. |
| `skipCommon` | Common rules that make no sense for them. A small screen may leave things out on purpose, so The Magnifier skips `missing-content`. |
| `downloadsEverything` | Downloads all files again instead of sharing them, for when waiting is the point. |
| `takesLonger` | Starts first, because the visit is long. |

And these functions, in the order in which they run. All of them are optional.

| Function | When it runs |
| --- | --- |
| `excuse(normal)` | Before the visit. Return a sentence when a visit could not prove anything on this page, and this visitor stays at home. The verdict is "couldn't tell", with your sentence as the reason. |
| `beforeLoad(visit)` | Before the page opens. Block requests, add scripts, change the browser. |
| `measure(visit)` | When the page has opened and is calm. Also runs for a normal visitor. |
| `afterLoad(visit)` | After that, and before any control is pressed. From here on the page cannot send anything. |
| `check(visit, normal)` | At the end. Returns the findings. |

`visit.page` and `visit.context` are the [page](https://playwright.dev/docs/api/class-page) and the [context](https://playwright.dev/docs/api/class-browsercontext) of Playwright, so everything that Playwright can do, your stranger can do. `visit.log` has the errors and the requests, `visit.arrival` the text on arrival, `visit.steps` what each control did, and `visit.takeShot()` takes a picture for the report. `visit.userAgent` is what this visitor tells the server about their browser, for requests that you send yourself. `normal.first` and `normal.second` are the same things for the two normal visitors. [`src/core/types.ts`](../src/core/types.ts) describes every field, and the twelve in [`src/strangers`](../src/strangers) are examples of all of them.

### When you cannot know

Sometimes a visit proves nothing. Then say so, because "couldn't tell" is better than a guess in either direction:

- `excuse(normal)` returns a sentence before anybody is sent, for example because the page has no form.
- `visit.doubt = 'the page has no table.'` in `check` means: if nothing else went wrong, do not praise this visit.
- `throw new CannotTell('the map never loaded.')` stops the visit at once. Import `CannotTell` from `12strangers`.

The report puts your words after "We couldn't tell:", so start with a small letter and end with a period.

## A good stranger

- **A real situation.** Somebody is in it right now. "A user who clicks 400 times" is a test, not a visitor.
- **One difference.** If two things change at once, nobody knows which one was the problem.
- **No blame without proof.** When you are not sure, return nothing. One wrong finding costs more trust than ten missed ones.
- **Something the page can change.** A finding without a fix is only bad news.
- **Kind words.** The site has a problem, not the person.

Before you trust it, try it on a page that has the problem and on one that does not.

Does your stranger belong to more than your own project? [Suggest them](https://github.com/12strangers/12strangers/issues/new/choose), or read in [CONTRIBUTING](../CONTRIBUTING.md) how to add one.
