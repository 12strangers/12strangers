# How it works

A page that works for you can fail for somebody else, and it usually fails quietly. 12 Strangers finds these places by comparing. First it learns what the page does for a normal visitor. Then it looks at what twelve other visitors get.

Everything below happens in the Chrome or Edge on your computer. There is no AI in it, so nothing is guessed.

## 1. Two normal visitors

The first visitors are like you: a window of 1280 by 800 pixels, English, light mode, a mouse, your own connection, no ad blocker. In a report they are called "You".

Each of them

1. opens the page in a fresh browser profile and waits until it is calm,
2. says yes to the cookie banner, if there is one (`--consent` changes that; a banner that nobody answers is left out of the comparison),
3. scrolls down once, so that content that loads late gets its chance (a stranger who gets less than half of the text waits up to 20 seconds more for the rest of the page),
4. writes down all the text that can be read, and takes a picture,
5. presses up to eight controls, one after the other, and writes down what each one does: text that appears or goes away, a dialog, something that opens, another address, a download. When a control loads the next part of an app, everybody waits for it, for up to eight seconds.

There are two of them because one is not enough. A carousel shows another slide, a shop recommends something else, an experiment changes the headline. If a stranger were compared with one visitor only, all of this would look like a problem. So only what both of them agree on counts:

- **Text:** a line has to be there for both. If they agree on only 80% of the text, a stranger who gets 80% has lost nothing.
- **Controls:** a control has to do the same kind of thing for both.
- **Errors:** a script error that one of them had as well is not news.
- **Things that change by themselves,** such as clocks and tickers, are noticed before anything is pressed, and left out. The second visitor also starts two seconds later, so a slogan that changes every few seconds is not taken for the effect of a click.

If the page does not work for these two, nobody else is sent. A server error, an empty page or a bot check says nothing about strangers. The run ends with exit code 3.

## 2. Twelve strangers

Each stranger gets a fresh profile as well, plus the one thing that makes their visit different. [The twelve](strangers.md) describes how each of them is staged.

- The Translator, The Blocker, The Decliner, The Firewalled, The Night Owl and The Calm One press the same controls as the normal visitors.
- The Tabber uses the keyboard. The Listener reads what a screen reader would be told. The Magnifier looks. The Old Phone waits, and taps the first control it sees. The Assistant reads. The Real Name types into fields.

Several of them visit at the same time, between two and six, depending on your processor (`--parallel` changes that). Scripts, styles, fonts and pictures are downloaded once and shared, so everybody gets the same files and your server has less to do. The page itself and the data it fetches always come from your server. The Old Phone downloads everything on its own, because waiting is what that visit is about.

### Which controls they press

Real buttons, tabs, switches, things that open and close, and anything with a hand as its mouse pointer. The tool takes one of each name and at most three that look alike, so a list with fifty "Add to basket" buttons does not use up all eight.

It never presses

- a button that submits a form,
- a link to another page,
- the tab or choice that is already selected, because pressing it again does nothing for anybody,
- anything with a name like "Pay", "Delete", "Send", "Log out" or "Download", in many languages, or with an icon that says the same. The list is in [`src/data/denied.ts`](../src/data/denied.ts).

If a control tries to leave the page, the tool stops it there and writes down "it leads to another page".

## 3. A second look

Pages have bad moments. A server is slow for a second, a picture arrives late. Before a stranger blames your page for something that could have been bad luck, they go back with a fresh browser and look again. If the problem is gone, it is not reported.

When text seems to be missing, two more normal visitors have a look as well. Two people can see the same suggestions by chance. Four hardly ever do.

Two things need no second look. One is evidence that is clear from the start, for example when a click throws an error that no normal visitor gets, twice in a row. The other is a fact that does not depend on timing, such as a button without a name. [Findings](findings.md) shows which rules need a second visit.

If the second visit itself fails, the first result stays.

### When the site says no

Some sites get nervous when a dozen visitors arrive within a minute. They let the normal visitors in and then answer "too many requests" (HTTP 429), "forbidden" (403), "unavailable" (503) or with a bot check. The stranger waits twelve seconds and comes back once. If the site still says no, what they missed is not held against your page, because it has nothing to do with their situation. The verdict is "couldn't tell". `--parallel 1` helps, and so does a local or staging address.

## 4. What counts as evidence

These come from comparing, and any stranger can report them:

| Finding | It is reported when |
| --- | --- |
| [The page is empty](findings.md#blank-page) | less than 6% of the words are left, also after the last picture has arrived, or pressing a control takes more than 80% of them away. On a page with fewer than 20 words, only nothing at all counts. |
| [Content is missing](findings.md#missing-content) | more than 12% of the text is gone, and with it a heading or at least three lines. More than half means "turned away". A control that is not there also counts. |
| [The page answers with an error](findings.md#error-message) | a message such as "Something went wrong" is there instead of the answer that both normal visitors got. |
| [A control does nothing](findings.md#dead-control) | it was pressed twice, and nothing changed. If that is true for half of the controls, and for at least two, it means "turned away". |
| [A control is out of reach](findings.md#covered-control) | another element lies on top, even after pressing Escape, or it is outside of the screen and scrolling does not help. |
| [An error that only this visitor gets](findings.md#page-error) | a script failed, and neither of the normal visitors had that error. This is a hint and never changes a verdict. |

Each stranger also has rules of their own. Some compare, such as the contrast in light and in dark mode. Some measure one thing, such as seconds until the first text or pixels that stick out of the screen.

A problem is only as good as its proof. That is why a finding comes with pictures of the same moment for you and for them, the error message, the element with its opening tag, and the numbers.

## 5. The verdict

| Verdict | What it means |
| --- | --- |
| got in | Nothing serious happened. There can still be hints. |
| struggled | They could go on, but something was broken for them. |
| turned away | They could not use the page. |
| couldn't tell | The visit could not be finished or could not prove anything, for example because it took longer than 90 seconds (`--timeout`) or the site refused it. Not knowing is not the same as failing. |

With several pages, each stranger is counted once, by their worst visit.

## What your server notices

- **Page loads:** 14 at least, two normal visitors and twelve strangers. The Decliner comes back once after saying no, and second looks add a few. About 15 to 25 is common.
- **One request** for `robots.txt`, from The Assistant.
- **A name:** every request says `12strangers` at the end of its user agent, so you can find the visits in your logs, leave them out of your statistics, or let them pass a bot check on a test server.
- **Analytics:** the visits look like visits. While a page loads, its own scripts run as usual, and your statistics count them. Test a local or a staging address if that bothers you.

## What the page cannot do

Before anybody presses anything, the tool closes the door from the inside. Until the visit is over, the page can fetch things, but requests such as POST, PUT, PATCH and DELETE are stopped, forms are not submitted, messages through a WebSocket or a beacon are held back, no new window opens, and the page cannot move to another address. This is the same for everybody. A control that needs such a request does nothing for the normal visitors either, so nobody is blamed for it.

There are two locks, one inside the page and one outside of it, because each sees things that the other one misses. They are made for ordinary pages, and we know a few roads around them:

- Requests with GET go through. They are how a page gets something to show, and they are not supposed to change anything.
- A page can still send with WebRTC or WebTransport, and a script in the background (a worker) can still send through a WebSocket. The lock reaches it only after it has started.
- The door is still open while somebody answers a cookie banner, because the answer has to reach the server. A box counts as a banner only when it talks about data. An order that is worded like a cookie banner ("We use butter in our cookies. Accept?") can still be taken for one. With `--consent ignore`, only The Decliner answers, and says no.
- The browser itself sends a report when a page breaks a security policy that asks for reports.

`--allow-writes` opens the door, for pages that need it to do anything at all. Use it only with a server full of test data. Even then, the page does not move to another address, so a form that would load a new page is not sent.

## Limits

- **It looks at a page, not at a journey.** It tries controls on the page you name. It does not log in, fill a basket and pay.
- **Up to eight controls.** `--max-steps` raises that to 50, and the visits take longer.
- **Buttons are tried on a large screen.** The Magnifier only looks, and The Old Phone taps one control. A menu that exists only on phones is not opened.
- **Experiments hide things.** When the two normal visitors get different versions of a page, only what both versions have in common is compared.
- **Only Chrome and Edge.** Safari and Firefox have surprises of their own.
- **Not everything is visible to it.** It looks into open shadow roots, but not into frames, apart from cookie banners. Offline features are off, because service workers are.
- **Seconds are never exact.** The Old Phone first measures your computer and slows it down to the speed of a phone, so a fast laptop and a slow CI machine give the same result. Still, a busy machine makes everybody slow. That is why the limits are generous and the slow moments are checked twice.
- **A development server is not your site.** Vite, Next.js and webpack send large files in hundreds of pieces while you work. The Old Phone stays at home then, and the verdict is "couldn't tell". Everybody else visits as usual. Build the site and send it to the result: `npx 12strangers ./dist --only old-phone`.
- **It stops at a bot check.** Test an address that has none, or let the user agent through.
- **It simulates situations, not people.** It cannot tell you that a text is confusing. When all twelve get in, you know that none of them ran into a wall on this page. You do not know that everybody is happy.

Did it get your page wrong? [Tell us](https://github.com/12strangers/12strangers/issues/new/choose). A wrong finding is a bug.
