<!-- Written by scripts/docs.mjs from the texts in src. Change them there and run "npm run docs". -->

# Findings

Everything the strangers can report, what it means for a person, and how to fix it. In a terminal, `npx 12strangers explain <rule>` shows the same text.

**How serious is it?** There are three levels:

- *Turns people away:* the visitor cannot use the page. Their verdict is "turned away".
- *Makes people struggle:* they can go on, but something is broken for them. Their verdict is "struggled".
- *Worth knowing:* a hint. It never changes a verdict.

This page says what a finding usually is. In a report it can be more or less serious. One control that the keyboard cannot reach is annoying, and when it is every third control, the page is closed for that person.

**Confirmed by a second visit** means that the stranger goes back with a fresh browser and looks again. If the problem is gone, it is not reported. When the evidence is clear, for example an error in the click itself, one visit is enough. [How it works](how-it-works.md) explains why.

| Rule | What happened | Who reports it |
| --- | --- | --- |
| [translation-crash](#translation-crash) | The page crashes in translation | [The Translator](strangers.md#the-translator) |
| [frozen-text](#frozen-text) | Text stops updating | [The Translator](strangers.md#the-translator) |
| [wrong-clock](#wrong-clock) | Server and browser disagree about time or language | [The Translator](strangers.md#the-translator) |
| [broken-value](#broken-value) | A date or number is broken | [The Translator](strangers.md#the-translator) |
| [cut-off-label](#cut-off-label) | Longer words do not fit | [The Translator](strangers.md#the-translator) |
| [held-back-page](#held-back-page) | The page waits for a blocked script | [The Blocker](strangers.md#the-blocker) |
| [trackers-after-no](#trackers-after-no) | Trackers load after "no" | [The Decliner](strangers.md#the-decliner) |
| [no-way-to-say-no](#no-way-to-say-no) | There is no way to say no | [The Decliner](strangers.md#the-decliner) |
| [banner-stays](#banner-stays) | The banner does not go away | [The Decliner](strangers.md#the-decliner) |
| [never-asked](#never-asked) | Trackers load without asking | [The Decliner](strangers.md#the-decliner) |
| [keyboard-trap](#keyboard-trap) | Focus gets stuck | [The Tabber](strangers.md#the-tabber) |
| [unreachable-control](#unreachable-control) | A control only works with a mouse | [The Tabber](strangers.md#the-tabber) |
| [click-only-control](#click-only-control) | A control ignores the Enter key | [The Tabber](strangers.md#the-tabber) |
| [invisible-focus](#invisible-focus) | Nothing shows where the focus is | [The Tabber](strangers.md#the-tabber) |
| [focus-goes-missing](#focus-goes-missing) | Focus disappears for a while | [The Tabber](strangers.md#the-tabber) |
| [unnamed-control](#unnamed-control) | A control has no name | [The Listener](strangers.md#the-listener) |
| [unlabeled-field](#unlabeled-field) | A field does not say what it wants | [The Listener](strangers.md#the-listener) |
| [image-noise](#image-noise) | Pictures say nothing or read out a file name | [The Listener](strangers.md#the-listener) |
| [silent-update](#silent-update) | Something changes and nobody says so | [The Listener](strangers.md#the-listener) |
| [no-language](#no-language) | The page does not say which language it is in | [The Listener](strangers.md#the-listener) |
| [no-headings](#no-headings) | There are no headings to jump to | [The Listener](strangers.md#the-listener) |
| [sideways-scroll](#sideways-scroll) | The page is wider than the screen | [The Magnifier](strangers.md#the-magnifier) |
| [crowded-screen](#crowded-screen) | Fixed bars take the screen | [The Magnifier](strangers.md#the-magnifier) |
| [zoom-locked](#zoom-locked) | Zooming is switched off | [The Magnifier](strangers.md#the-magnifier) |
| [slow-to-show](#slow-to-show) | It takes too long until there is something to read | [The Old Phone](strangers.md#the-old-phone) |
| [heavy-page](#heavy-page) | The page is very heavy | [The Old Phone](strangers.md#the-old-phone) |
| [lost-tap](#lost-tap) | The first tap is ignored | [The Old Phone](strangers.md#the-old-phone) |
| [ai-sees-nothing](#ai-sees-nothing) | An assistant finds an empty page | [The Assistant](strangers.md#the-assistant) |
| [ai-misses-content](#ai-misses-content) | An assistant misses part of the page | [The Assistant](strangers.md#the-assistant) |
| [ai-not-welcome](#ai-not-welcome) | robots.txt sends assistants away | [The Assistant](strangers.md#the-assistant) |
| [waits-on-blocked-host](#waits-on-blocked-host) | The page waits for something that never comes | [The Firewalled](strangers.md#the-firewalled) |
| [captcha-wall](#captcha-wall) | The form needs a blocked service | [The Firewalled](strangers.md#the-firewalled) |
| [empty-frame](#empty-frame) | A video or map stays empty | [The Firewalled](strangers.md#the-firewalled) |
| [unreadable-dark](#unreadable-dark) | Text disappears in dark mode | [The Night Owl](strangers.md#the-night-owl) |
| [hidden-without-motion](#hidden-without-motion) | Content stays hidden without its animation | [The Calm One](strangers.md#the-calm-one) |
| [keeps-moving](#keeps-moving) | Something keeps moving anyway | [The Calm One](strangers.md#the-calm-one) |
| [name-refused](#name-refused) | The form refuses real names | [The Real Name](strangers.md#the-real-name) |
| [email-refused](#email-refused) | The form refuses valid email addresses | [The Real Name](strangers.md#the-real-name) |
| [phone-refused](#phone-refused) | The form only takes phone numbers from one country | [The Real Name](strangers.md#the-real-name) |
| [paste-blocked](#paste-blocked) | Pasting is not allowed | [The Real Name](strangers.md#the-real-name) |
| [blank-page](#blank-page) | The page is empty | Any stranger |
| [missing-content](#missing-content) | Content is missing | Any stranger |
| [error-message](#error-message) | The page answers with an error | Any stranger |
| [dead-control](#dead-control) | A control does nothing | Any stranger |
| [covered-control](#covered-control) | A control is out of reach | Any stranger |
| [page-error](#page-error) | An error that only this visitor gets | Any stranger |

## The Translator

Reads your page in another language, with the browser's built-in translation, from another time zone.

### translation-crash

**The page crashes in translation.** Usually turns people away. Confirmed by a second visit.

Translation puts its own elements where your text was. When the page then adds or removes a piece of text there, the old piece is gone and the browser throws an error. React answers such an error by taking the whole page away.

**How to fix it.** Give text that comes and goes an element of its own, and the text next to it as well. Your code then only touches these elements, and they are still there after the translation. An error boundary keeps the rest of the page alive.

Before:

```jsx
<p>
  {saved && 'Saved. '}
  Thank you
</p>
```

After:

```jsx
<p>
  {saved && <span>Saved. </span>}
  <span>Thank you</span>
</p>
```

Read more: [React issue 11538: Google Translate and text nodes](https://github.com/react/react/issues/11538)

Read more: [React: catching rendering errors with an error boundary](https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary)

### frozen-text

**Text stops updating.** Usually turns people away. Confirmed by a second visit.

After the browser translates the page, your code keeps updating the old text that is no longer on the screen. The person sees stale numbers, prices or messages and cannot know it.

**How to fix it.** Wrap text that changes in its own element and replace the content of that element, instead of a bare text node next to other content. In React, put `{count}` in a `<span>`. If a value must never be translated, add `translate="no"`.

Before:

```jsx
<button>
  Basket {count}
</button>
```

After:

```jsx
<button>
  <span>Basket</span> <span>{count}</span>
</button>
```

Read more: [React issue 11538: Google Translate and text nodes](https://github.com/react/react/issues/11538)

### wrong-clock

**Server and browser disagree about time or language.** Worth knowing. Confirmed by a second visit.

The server wrote a date or number in one format and the browser expected another one. The framework throws the server version away and starts again, which is slow and can flicker.

**How to fix it.** Render dates and numbers with an explicit locale and time zone on both sides, or render them only in the browser after the first paint.

Read more: [React: fixing hydration errors](https://react.dev/reference/react-dom/client/hydrateRoot#handling-different-client-and-server-content)

### broken-value

**A date or number is broken.** Usually makes people struggle.

The page shows "Invalid Date" or "NaN" to people whose language writes dates or digits in another way.

**How to fix it.** Never parse text that was formatted for people. Keep dates as ISO strings and numbers as numbers, and format them only for display.

### cut-off-label

**Longer words do not fit.** Worth knowing.

Most languages need more room than English. Labels that barely fit in English are cut off in translation.

**How to fix it.** Let buttons and headings grow or wrap. Avoid fixed widths and `overflow: hidden` on text.

Read more: [W3C: text size in translation](https://www.w3.org/International/articles/article-text-size)

## The Blocker

Runs a strict ad blocker, so analytics and ad scripts never load.

### held-back-page

**The page waits for a blocked script.** Usually makes people struggle. Confirmed by a second visit.

The page hides itself until a testing or tag script answers. With some ad blockers the answer never comes, so people look at an empty page until a timer runs out.

**How to fix it.** Remove the anti-flicker snippet, or give it a timeout of a few hundred milliseconds. Load experiments on the server where you can.

Read more: [Chrome: render-blocking requests](https://developer.chrome.com/docs/performance/insights/render-blocking)

## The Decliner

Says no to cookies.

### trackers-after-no

**Trackers load after "no".** Usually makes people struggle.

The person pressed "Reject". The page thanked them and tracked them anyway.

**How to fix it.** Load tracking scripts only after consent, not next to the banner. In a tag manager, give every tag a consent requirement and test it by pressing "Reject" on a fresh profile and reloading.

Read more: [Google: set up consent mode](https://developers.google.com/tag-platform/security/guides/consent)

### no-way-to-say-no

**There is no way to say no.** Usually makes people struggle.

The banner offers "Accept", but declining takes extra steps or is not possible at all.

**How to fix it.** Put "Reject all" next to "Accept all", in the same size and on the same layer.

Read more: [EDPB cookie banner taskforce report](https://www.edpb.europa.eu/documents/task-force-report/report-of-the-work-undertaken-by-the-cookie-banner-taskforce_en)

### banner-stays

**The banner does not go away.** Usually makes people struggle.

They declined, and the banner is still there or comes back on the next page.

**How to fix it.** Store the "no" like you store the "yes", and close the banner in both cases.

### never-asked

**Trackers load without asking.** Worth knowing.

There is no banner, but tracking services load and store data. Depending on where your visitors live, you may need to ask first.

**How to fix it.** Check whether you need these services. If you do, ask before they load.

## The Tabber

Gets around with the Tab key and never touches a mouse.

### keyboard-trap

**Focus gets stuck.** Usually turns people away.

After some presses of Tab, focus stays in one place and nothing gets it out again. The rest of the page is out of reach.

**How to fix it.** Let Tab leave every widget. Only a dialog may keep focus inside, and Escape must close it.

Read more: [WCAG 2.1.2 No Keyboard Trap](https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap)

### unreachable-control

**A control only works with a mouse.** Usually turns people away.

It reacts to a click, but the Tab key skips it because it is not a real button. For this person it does not exist.

**How to fix it.** Use a `<button type="button">` instead of a `<div>` or `<span>` with a click handler. You get focus, Enter, Space and the right name for free.

Before:

```html
<div class="question" onclick="toggle()">Do you ship abroad?</div>
```

After:

```html
<button type="button" class="question" aria-expanded="false">Do you ship abroad?</button>
```

Read more: [WCAG 2.1.1 Keyboard](https://www.w3.org/WAI/WCAG22/Understanding/keyboard)

### click-only-control

**A control ignores the Enter key.** Usually turns people away. Confirmed by a second visit.

It can receive focus, but pressing Enter or Space does nothing.

**How to fix it.** Use a real `<button>`. If you cannot, listen for Enter and Space as well as for clicks.

Read more: [WCAG 2.1.1 Keyboard](https://www.w3.org/WAI/WCAG22/Understanding/keyboard)

### invisible-focus

**Nothing shows where the focus is.** Usually makes people struggle.

The focused element looks exactly like it did before. The person has to guess where they are, like a mouse pointer that you cannot see.

**How to fix it.** Do not remove outlines without a replacement. Style `:focus-visible` with a clear outline that stands out from the background.

Before:

```css
:focus { outline: none; }
```

After:

```css
:focus-visible {
  outline: 3px solid currentColor;
  outline-offset: 3px;
}
```

Read more: [WCAG 2.4.7 Focus Visible](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible)

### focus-goes-missing

**Focus disappears for a while.** Usually makes people struggle. Confirmed by a second visit.

Focus walks through things that are not on the screen, such as a closed menu, or hides under a fixed bar.

**How to fix it.** Hide closed menus with `display: none`, `visibility: hidden` or the `inert` attribute, not only by moving them off the screen. Give the page `scroll-padding` as tall as your fixed header.

Read more: [WCAG 2.4.11 Focus Not Obscured (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum)

## The Listener

Hears your page through a screen reader.

### unnamed-control

**A control has no name.** Usually makes people struggle.

The screen reader says "button" and nothing else. The person has to guess what it does.

**How to fix it.** Give the control text. If it only shows an icon, add an `aria-label` that says what it does, such as "Open basket".

Before:

```html
<button><svg>…</svg></button>
```

After:

```html
<button aria-label="Open basket"><svg aria-hidden="true">…</svg></button>
```

Read more: [WCAG 4.1.2 Name, Role, Value](https://www.w3.org/WAI/WCAG22/Understanding/name-role-value)

### unlabeled-field

**A field does not say what it wants.** Usually makes people struggle.

The screen reader says "edit field". Email, name or search? Nobody knows.

**How to fix it.** Add a visible `<label for="…">` that points to the field.

Before:

```html
<span>Email</span> <input type="email">
```

After:

```html
<label for="email">Email</label> <input type="email" id="email" autocomplete="email">
```

Read more: [WCAG 3.3.2 Labels or Instructions](https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions)

### image-noise

**Pictures say nothing or read out a file name.** Usually makes people struggle.

Instead of what the picture shows, the person hears "image" or "I M G underscore 2 9 3 1 dot J P G".

**How to fix it.** Describe what the picture shows in `alt`. If it is only decoration, use an empty `alt=""` so it is skipped.

Read more: [W3C: alt decision tree](https://www.w3.org/WAI/tutorials/images/decision-tree/)

### silent-update

**Something changes and nobody says so.** Worth knowing.

You see the result on the screen. The person who listens pressed the same button and heard nothing.

**How to fix it.** Put short messages such as "Added to basket" into an element with `role="status"` that is on the page from the start. For parts that open and close, use `aria-expanded` on the button.

Read more: [WCAG 4.1.3 Status Messages](https://www.w3.org/WAI/WCAG22/Understanding/status-messages)

### no-language

**The page does not say which language it is in.** Worth knowing.

The screen reader may read your text with the voice of another language.

**How to fix it.** Set the language on the html element, for example `<html lang="en">`.

Read more: [WCAG 3.1.1 Language of Page](https://www.w3.org/WAI/WCAG22/Understanding/language-of-page)

### no-headings

**There are no headings to jump to.** Worth knowing.

Most people who use a screen reader find their way by jumping from heading to heading. Here they have to listen to everything.

**How to fix it.** Mark titles as `<h1>`, `<h2>` and so on instead of styling plain text.

Read more: [W3C: headings](https://www.w3.org/WAI/tutorials/page-structure/headings/)

## The Magnifier

Zooms in to 400% to read.

### sideways-scroll

**The page is wider than the screen.** Usually makes people struggle.

To read a single line, the person has to scroll right and left again. Every line.

**How to fix it.** Replace fixed widths with `max-width: 100%`, let grids and rows wrap, and give long words `overflow-wrap: anywhere`. Let wide tables scroll inside their own box.

Before:

```css
.offer { width: 860px; }
```

After:

```css
.offer { width: min(860px, 100%); }
```

Read more: [WCAG 1.4.10 Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow)

### crowded-screen

**Fixed bars take the screen.** Usually makes people struggle.

Headers, banners and chat buttons that stay in place leave only a small gap to read through.

**How to fix it.** Let bars scroll away on small and low windows, for example with `@media (max-height: 480px) { header { position: static; } }`.

Read more: [WCAG 1.4.10 Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow)

### zoom-locked

**Zooming is switched off.** Usually makes people struggle.

The page tells phones not to zoom. People who need larger text cannot get it.

**How to fix it.** Remove `user-scalable=no` and `maximum-scale` from the viewport tag.

Before:

```html
<meta name="viewport" content="width=device-width, user-scalable=no">
```

After:

```html
<meta name="viewport" content="width=device-width, initial-scale=1">
```

Read more: [WCAG 1.4.4 Resize Text](https://www.w3.org/WAI/WCAG22/Understanding/resize-text)

## The Old Phone

Has a phone from years ago and a weak signal.

### slow-to-show

**It takes too long until there is something to read.** Usually makes people struggle. Confirmed by a second visit.

The screen stays white for so long that most people would leave.

**How to fix it.** Look at what has to arrive before the first text: scripts in the head without `defer`, large style sheets, and content that only appears after JavaScript has run. Send the text in the HTML and load the rest later.

Read more: [web.dev: optimize Largest Contentful Paint](https://web.dev/articles/optimize-lcp)

### heavy-page

**The page is very heavy.** Usually makes people struggle.

It costs time, battery and, on many contracts, money.

**How to fix it.** Start with the largest files listed here. Resize pictures to the size they are shown in, use AVIF or WebP, add `loading="lazy"` to pictures further down, and split large scripts.

Read more: [web.dev: fast load times](https://web.dev/explore/fast)

### lost-tap

**The first tap is ignored.** Usually makes people struggle. Confirmed by a second visit.

The page looks ready before it is. The person taps, nothing happens, and they tap again or leave.

**How to fix it.** Make controls work without waiting for the whole bundle: use native elements such as `<details>` and links, split the code, and hydrate important parts first. Until then, show that the control is not ready.

Read more: [web.dev: optimize Interaction to Next Paint](https://web.dev/articles/optimize-inp)

## The Assistant

An AI assistant reading your page for someone. It doesn't run JavaScript.

### ai-sees-nothing

**An assistant finds an empty page.** Usually turns people away.

Your server sends an empty shell and JavaScript fills it. An assistant that does not run scripts has nothing to read, so it cannot recommend or explain your page.

**How to fix it.** Send the main content in the HTML: render on the server, or build static pages. Next.js, Nuxt, SvelteKit, Remix and Astro do this by default. For a small page, writing the content into the HTML is enough.

Read more: [web.dev: rendering on the web](https://web.dev/articles/rendering-on-the-web)

### ai-misses-content

**An assistant misses part of the page.** Usually makes people struggle.

Some of the text only exists after scripts have run. An assistant answers questions about your page without that part.

**How to fix it.** Put the missing text into the HTML your server sends, and let JavaScript add behavior, not content.

Read more: [web.dev: rendering on the web](https://web.dev/articles/rendering-on-the-web)

### ai-not-welcome

**robots.txt sends assistants away.** Worth knowing.

Your robots.txt tells assistants that answer people's questions to stay out. That can be a choice. It is worth checking that it is yours.

**How to fix it.** If you want to be found in ChatGPT, Claude or Perplexity, allow their search and user agents. You can still keep training crawlers out; they use other names.

Read more: [OpenAI: overview of crawlers](https://developers.openai.com/api/docs/bots)

## The Firewalled

Is on a network that blocks Google, YouTube and social sites.

### waits-on-blocked-host

**The page waits for something that never comes.** Usually turns people away.

A style sheet or script from a blocked service holds back the whole page. The person looks at a white screen until the connection gives up, which can take a minute.

**How to fix it.** Host fonts and libraries on your own domain. Give third-party scripts `async` or `defer`, and never put a third-party style sheet in the head without a fallback.

Before:

```html
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Lora">
```

After:

```html
<link rel="stylesheet" href="/fonts/lora.css">
```

Read more: [web.dev: best practices for fonts](https://web.dev/articles/font-best-practices)

### captcha-wall

**The form needs a blocked service.** Usually makes people struggle.

The form asks Google whether the visitor is human. On this network the answer never arrives, so the form cannot be sent.

**How to fix it.** Use a check that runs on your own server, or load reCAPTCHA from `www.recaptcha.net`, which Google offers for this case.

Read more: [reCAPTCHA FAQ: using it globally](https://developers.google.com/recaptcha/docs/faq)

### empty-frame

**A video or map stays empty.** Worth knowing.

There is a hole in the page where the video or map should be, and no hint what was in it.

**How to fix it.** Show a picture with a link and a line of text first, and load the player when somebody asks for it.

## The Night Owl

Keeps dark mode on, day and night.

### unreadable-dark

**Text disappears in dark mode.** Usually makes people struggle. Confirmed by a second visit.

Part of the page switched to dark colors and part of it did not. Dark text on a dark background cannot be read.

**How to fix it.** Set text and background together, ideally through a few custom properties that change in one place. If you do not support dark mode, set `color-scheme: light` and both colors on the body.

Before:

```css
@media (prefers-color-scheme: dark) {
  body { background: #17120e; }
}
.text { color: #2b2118; }
```

After:

```css
:root { --paper: #fff; --ink: #2b2118; }
@media (prefers-color-scheme: dark) {
  :root { --paper: #17120e; --ink: #f3e9dc; }
}
body { background: var(--paper); color: var(--ink); }
```

Read more: [WCAG 1.4.3 Contrast (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum)

## The Calm One

Asked their device for less motion, because movement makes them ill.

### hidden-without-motion

**Content stays hidden without its animation.** Usually makes people struggle. Confirmed by a second visit.

The text starts invisible and an animation is supposed to reveal it. For people who asked for less motion the animation never runs, so the text never appears.

**How to fix it.** Make the visible state the default and only start hidden when motion is allowed, for example inside `@media (prefers-reduced-motion: no-preference)`.

Before:

```css
.review { opacity: 0; animation: rise 1s forwards; }
@media (prefers-reduced-motion: reduce) {
  .review { animation: none; }
}
```

After:

```css
@media (prefers-reduced-motion: no-preference) {
  .review { animation: rise 1s backwards; }
}
```

Read more: [MDN: prefers-reduced-motion](https://developer.mozilla.org/en-US/docs/Web/CSS/Reference/At-rules/@media/prefers-reduced-motion)

### keeps-moving

**Something keeps moving anyway.** Usually makes people struggle.

They told their device that movement makes them ill, and this part of the page does not listen.

**How to fix it.** Stop endless animations and autoplaying videos when `prefers-reduced-motion: reduce` is set, and offer a pause button for everybody.

Before:

```css
.strip { animation: slide 20s linear infinite; }
```

After:

```css
@media (prefers-reduced-motion: no-preference) {
  .strip { animation: slide 20s linear infinite; }
}
```

Read more: [WCAG 2.2.2 Pause, Stop, Hide](https://www.w3.org/WAI/WCAG22/Understanding/pause-stop-hide)

## The Real Name

Has a real name your form may refuse: O'Brien, Nguyễn, 李娜.

### name-refused

**The form refuses real names.** Usually turns people away.

The form decides that this person's name is not a name. They have to lie or leave.

**How to fix it.** Do not validate names beyond "not empty". Remove the pattern and the minimum length, and make sure your database stores Unicode.

Before:

```html
<input name="name" pattern="[A-Za-z ]{2,}">
```

After:

```html
<input name="name" autocomplete="name" required>
```

Read more: [W3C: personal names around the world](https://www.w3.org/International/questions/qa-personal-names)

### email-refused

**The form refuses valid email addresses.** Usually makes people struggle.

Addresses with a plus sign or a long ending are valid and common.

**How to fix it.** Use `type="email"` without your own pattern and send a confirmation mail. That is the only test that counts.

Read more: [HTML standard: valid email address](https://html.spec.whatwg.org/multipage/input.html#valid-e-mail-address)

### phone-refused

**The form only takes phone numbers from one country.** Usually makes people struggle.

People from other countries cannot leave their number.

**How to fix it.** Accept digits, spaces and a leading plus sign, and store numbers in the international format (E.164).

Read more: [web.dev: sign-up form best practices](https://web.dev/articles/sign-up-form-best-practices)

### paste-blocked

**Pasting is not allowed.** Usually makes people struggle.

People who use a password manager, or who cannot type well, have to copy long text by hand.

**How to fix it.** Remove the handler that cancels the `paste` event. It does not make anything safer.

Read more: [WCAG 3.3.8 Accessible Authentication (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum)

## Any stranger

These come from comparing a stranger with the two normal visitors.

### blank-page

**The page is empty.** Usually turns people away. Confirmed by a second visit.

A normal visitor sees your page. This visitor sees nothing, or everything disappears after one click.

**How to fix it.** Open the page in this visitor's situation and read the first error in the console; it usually names the cause. Then make sure one failing part cannot take the whole page down, for example with an error boundary around it.

Read more: [React: catching rendering errors with an error boundary](https://react.dev/reference/react/Component#catching-rendering-errors-with-an-error-boundary)

### missing-content

**Content is missing.** Usually makes people struggle. Confirmed by a second visit.

Text or controls that a normal visitor gets never show up for this visitor.

**How to fix it.** Find what puts the missing part on the page and why it does not run here. Content that matters should not depend on a script, font, cookie or animation that this visitor does not have.

### error-message

**The page answers with an error.** Usually makes people struggle. Confirmed by a second visit.

A normal visitor gets what they asked for. This visitor gets a message that something went wrong, and trying again does not help.

**How to fix it.** The message is honest, but the person still cannot go on. Find what failed right before it, in the console or in the `catch` that writes the message, and make that part work in this situation.

Before:

```js
try {
  fbq('track', 'ViewPrice'); // throws when an ad blocker removed it
  showPrice();
} catch {
  show('Something went wrong.');
}
```

After:

```js
try {
  showPrice();
} catch {
  show('Something went wrong.');
}
window.fbq?.('track', 'ViewPrice');
```

### dead-control

**A control does nothing.** Usually makes people struggle. Confirmed by a second visit.

A normal visitor presses it and something happens. This visitor presses it twice and nothing happens, without any message.

**How to fix it.** Do the important thing first and the optional thing after it, and guard the optional part. A click handler should never depend on a third-party script being there.

Before:

```js
button.onclick = () => {
  fbq('track', 'Lead'); // throws when an ad blocker removed it
  openPanel();
};
```

After:

```js
button.onclick = () => {
  openPanel();
  window.fbq?.('track', 'Lead');
};
```

### covered-control

**A control is out of reach.** Usually makes people struggle. Confirmed by a second visit.

The control is on the page but cannot be pressed. Another element lies on top of it, or longer words have pushed it off the screen.

**How to fix it.** Check fixed and sticky elements, open banners and invisible overlays in this situation. Reserve space for them or let people close them. Let a row of buttons wrap when it gets too long.

### page-error

**An error that only this visitor gets.** Worth knowing. Confirmed by a second visit.

A script failed for this visitor and not for a normal one. Nothing visible broke while we looked, but something may.

**How to fix it.** Follow the error message to the script. Guard calls to things that may be missing for this visitor.
