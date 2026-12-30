<!-- Written by scripts/docs.mjs from the texts in src. Change them there and run "npm run docs". -->

# The twelve

Who they are, why they matter, how each visit is staged, and what it cannot show. They are simulations of a situation, not of a person. The situation is real for somebody.

All of them can also report the problems in the section [Any stranger](findings.md#any-stranger). To send only one, use the word in brackets: `npx 12strangers https://your-site.com --only tabber`.

Some pages have no text at all, for example a game or a film. A visit there proves nothing for the ones who read, so the verdict of The Translator, The Listener, The Magnifier, The Assistant and The Night Owl is "couldn't tell".

## The Translator

**Reads your page in another language, with the browser's built-in translation, from another time zone.** (`translator`)

More than 1 billion people ask Google for a translation every month. Browser translation rewrites your text while the page runs, and some apps crash because of it. Source: [Google, 2026](https://blog.google/products-and-platforms/products/translate/fun-facts-google-translate-20-years/)

The browser asks for Bengali and lives in the time zone of Dhaka. Once the page is there, every piece of text is replaced the way Google's translation does it in Chrome: two nested `<font>` elements with new text inside. Text that shows up later is replaced as well. Anything marked with `translate="no"` stays as it is.

The words are not really translated, and nothing is sent to a translation service. They get accents and grow by about a third, so the tool can still compare them with the original.

Can report: [The page crashes in translation](findings.md#translation-crash) · [Text stops updating](findings.md#frozen-text) · [Server and browser disagree about time or language](findings.md#wrong-clock) · [A date or number is broken](findings.md#broken-value) · [Longer words do not fit](findings.md#cut-off-label)

## The Blocker

**Runs a strict ad blocker, so analytics and ad scripts never load.** (`blocker`)

Ad blockers have an estimated 1.1 billion users, about 3 in 10 people online. You never see them in your analytics, so you never hear that something is broken for them. Source: [eyeo, Ad-blocking report 2026](https://eyeo.com/wp-content/uploads/2026/05/eyeo_2026-ad-blocking-report.pdf)

Requests to common analytics, ad, session replay and error tracking services are refused, and a few class names that ad blockers hide everywhere, such as `.ad-slot`, are hidden. The list is short and written by hand. In December 2026 it was compared with EasyList and EasyPrivacy, the lists that uBlock Origin and Brave use by default. A real ad blocker knows many more addresses, and Adblock Plus and AdBlock let most analytics through unless people ask for more.

Ad blockers do not hide class names on `localhost`. So this visitor can find something that you do not see when you try it on your own computer.

Can report: [The page waits for a blocked script](findings.md#held-back-page)

## The Decliner

**Says no to cookies.** (`decliner`)

Saying no should be as easy as saying yes, and it should be true. On 42% of the sites where "Reject all" worked, well-known trackers kept loading anyway. Source: [OpenDingo, 2026](https://opendingo.com/research/2026-11-popular-websites)

Looks for a cookie banner or a question about analytics, presses the button that says no, a second time if the banner is still there, and opens the page again. After that no tracking service should load and no tracking cookie should be there. The message that Google's tags send to report a "no" is not counted. When there is no banner and trackers load anyway, that is worth a hint.

Banners are recognized by their words in many languages and by the names of well-known consent tools. A banner with unusual words can be missed. When there is no button that says no, but one that the tool does not understand, the verdict is "couldn't tell". A video that says "this needs your consent" is an honest answer to a no and not a problem. This is not legal advice.

Can report: [Trackers load after "no"](findings.md#trackers-after-no) · [There is no way to say no](findings.md#no-way-to-say-no) · [The banner does not go away](findings.md#banner-stays) · [Trackers load without asking](findings.md#never-asked)

## The Tabber

**Gets around with the Tab key and never touches a mouse.** (`tabber`)

Some people cannot use a mouse, and some have a broken arm this month. They need to see where they are, and 67% of websites remove the browser's own focus outline. Source: [HTTP Archive, Web Almanac 2025](https://almanac.httparchive.org/en/2025/accessibility)

Presses Tab up to 60 times and writes down every stop. At up to 16 stops it compares pictures with and without focus. If they are identical, nothing shows where the focus is. Text fields are left out of that, because the cursor blinks in them. Every control that worked with a mouse has to be reachable, and if it is not a real button, it has to react to Enter or Space. Items that people reach with the arrow keys, such as tabs in a tab list, are left out.

Focus counts as stuck when eight stops in a row are in only one or two places and Escape does not help. A button inside a dialog counts as a way out, because it usually closes it.

Can report: [Focus gets stuck](findings.md#keyboard-trap) · [A control only works with a mouse](findings.md#unreachable-control) · [A control ignores the Enter key](findings.md#click-only-control) · [Nothing shows where the focus is](findings.md#invisible-focus) · [Focus disappears for a while](findings.md#focus-goes-missing)

## The Listener

**Hears your page through a screen reader.** (`listener`)

What has no name in the code has no name at all. 95.9% of the top million home pages have accessibility errors that a machine can find. Source: [WebAIM Million 2026](https://webaim.org/projects/million/)

Reads Chrome's accessibility tree from top to bottom. That is the information a screen reader gets. It presses nothing itself. Whether a change is announced comes from what happened when the normal visitors pressed the controls.

It is not a real screen reader. NVDA, JAWS, VoiceOver and TalkBack each say things in their own way, and a name can be there and still be a bad one. Nothing replaces listening for yourself or asking somebody who uses one every day.

Can report: [A control has no name](findings.md#unnamed-control) · [A field does not say what it wants](findings.md#unlabeled-field) · [Pictures say nothing or read out a file name](findings.md#image-noise) · [Something changes and nobody says so](findings.md#silent-update) · [The page does not say which language it is in](findings.md#no-language) · [There are no headings to jump to](findings.md#no-headings)

## The Magnifier

**Zooms in to 400% to read.** (`magnifier`)

At 400%, a window 1280 pixels wide has room for 320 pixels, about the width of a small phone. A page that adapts to a phone adapts to this person as well. Source: [W3C, Understanding Reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow)

Gets a window of 320 by 256 pixels. That is what is left of a window of 1280 by 1024 pixels at 400% zoom, the case that WCAG 1.4.10 describes. It only looks and presses nothing.

Anything that scrolls inside its own box may be as wide as it likes. A picture, a table or a video that is too wide is worth a hint and no more. A bar is in the way when it is still there two screens further down. A dialog is in the way when some of its buttons are out of reach. A map, a game or an app that is made of fixed parts is the page itself. If you tell the visitors to ignore cookie banners (`--consent ignore`), the banner does not count either.

Can report: [The page is wider than the screen](findings.md#sideways-scroll) · [Fixed bars take the screen](findings.md#crowded-screen) · [Zooming is switched off](findings.md#zoom-locked)

## The Old Phone

**Has a phone from years ago and a weak signal.** (`old-phone`)

13% of the people who use mobile internet still do so on a 3G smartphone or a feature phone. Your laptop is not a typical visitor. Source: [GSMA, 2026](https://www.gsma.com/somic/wp-content/uploads/2026/09/The-State-of-Mobile-Internet-Connectivity-2026.pdf)

A touch screen of 360 by 740 pixels and a connection of 1.6 Mbit/s with a delay of 150 ms, the slow 4G that Lighthouse uses. Before it opens the page, it measures how fast your computer is and slows the processor down until it works like a phone, where JavaScript takes about four times as long as on a fast desktop computer. So a fast laptop and a slow CI machine play the same phone. As soon as there is something to read, it taps the first control, and again every second for up to 12 seconds.

On a development server (Vite, Next.js or webpack) this visitor stays at home, and the verdict is "couldn't tell". The files there are much larger than the ones your visitors get. Build the site and send it to the result: `npx 12strangers ./dist --only old-phone`.

A computer that is slower than the phone cannot play a faster one, and one that is busy with other things makes every page late. The tool compares with a normal visitor before it blames the page, and says "couldn't tell" when the computer was the reason. Video, sound and pictures that only load when somebody scrolls down to them are not counted in the weight of the page. When a page has no text at all, such as a game, nobody can tell when it was ready, so nothing is said about waiting.

Can report: [It takes too long until there is something to read](findings.md#slow-to-show) · [The page is very heavy](findings.md#heavy-page) · [The first tap is ignored](findings.md#lost-tap)

## The Assistant

**An AI assistant reading your page for someone. It doesn't run JavaScript.** (`assistant`)

In the US, 42% of adults use AI chatbots to search for information. When ChatGPT, Claude or Perplexity opens a page for someone, it reads the HTML and usually does not run scripts. Source: [Pew Research Center, 2026](https://www.pewresearch.org/internet/2026/06/17/americans-and-ai-2026-chatbots-smart-devices-and-views-on-impact/)

Opens the page with JavaScript switched off and reads the text that is there. It also reads `robots.txt` and looks for rules about `OAI-SearchBot`, `PerplexityBot`, `Claude-User` and `Claude-SearchBot`.

No AI takes part. Text that is in the HTML and hidden by a style sheet counts as read. Missing text is reported when less than 75% of the words arrived. On a page with fewer than 50 words, only nothing at all counts, and otherwise the verdict is "couldn't tell". Most assistants do not run scripts, but [Gemini gets its pages from Googlebot](https://vercel.com/blog/the-rise-of-the-ai-crawler), which does.

Can report: [An assistant finds an empty page](findings.md#ai-sees-nothing) · [An assistant misses part of the page](findings.md#ai-misses-content) · [robots.txt sends assistants away](findings.md#ai-not-welcome)

## The Firewalled

**Is on a network that blocks Google, YouTube and social sites.** (`firewalled`)

Some company, school and national networks block Google and YouTube. Google itself offers a second address for reCAPTCHA where google.com cannot be reached. Source: [Google, reCAPTCHA FAQ](https://developers.google.com/recaptcha/docs/faq)

Everything from Google, YouTube, Vimeo, Facebook, Instagram, X, TikTok, Reddit and Discord hangs and then fails. On a real network that can take 20 seconds or more. Here the wait ends after 6.5 seconds, because the point is made by then.

The list is strict on purpose. Real networks block some of these services and not others, so this visitor says nothing about a certain company, school or country. A page without any text is not judged by how long it takes.

Can report: [The page waits for something that never comes](findings.md#waits-on-blocked-host) · [The form needs a blocked service](findings.md#captcha-wall) · [A video or map stays empty](findings.md#empty-frame)

## The Night Owl

**Keeps dark mode on, day and night.** (`night-owl`)

About 4 in 10 pages opened in Chrome are opened with dark mode on. If your style sheet reacts to it, every color has to be ready. Source: [Chrome usage data, December 2026](https://chromestatus.com/metrics/feature/timeline/popularity/3581)

Turns on `prefers-color-scheme: dark` and works out the contrast of every line of text, in light and in dark. A line is reported when its contrast falls below 2 to 1 in the dark and was at least 3 to 1 in the light. Up to twelve of these lines are photographed first, to make sure that the pixels agree.

Text on top of pictures is not judged. Text that is hard to read in both modes is not reported either, because everybody has that problem.

Can report: [Text disappears in dark mode](findings.md#unreadable-dark)

## The Calm One

**Asked their device for less motion, because movement makes them ill.** (`calm-one`)

For some people, large movement on a page brings dizziness, nausea or a migraine. Every major system has a setting to ask for less of it. Source: [web.dev, prefers-reduced-motion](https://web.dev/articles/prefers-reduced-motion)

Turns on `prefers-reduced-motion: reduce`, looks for text that is there but stays invisible, and then watches the page for a second. Something that still moves by itself after 5.5 seconds is reported. Small things such as a spinner are fine.

The tool sees that something moves. It cannot know whether the movement makes anybody ill.

Can report: [Content stays hidden without its animation](findings.md#hidden-without-motion) · [Something keeps moving anyway](findings.md#keeps-moving)

## The Real Name

**Has a real name your form may refuse: O'Brien, Nguyễn, 李娜.** (`real-name`)

In 2025, Ireland's online passport form refused the apostrophe in names like O'Connor when people typed it on an iPhone. Source: [BreakingNews.ie, 2025](https://www.breakingnews.ie/ireland/ono-people-with-apostrophes-in-surnames-facing-passport-application-issues-1810913.html)

Fills in fields for a name, an email address or a phone number and looks at what the page thinks of the value: what the browser says, what the page marks as invalid, and what it writes next to the field. The names are O'Brien, O’Connor, Nguyễn, 李娜, محمد, Zoë, Anne-Marie, Ng and O. Nothing is submitted.

A field that takes a name and changes it, such as O'Brien into OBrien, is reported as well. A field called only "Name" is filled in when the same form also asks how to reach somebody. Otherwise it could be the name of a project or a pet. Each field is tried with plain values first, such as Jane Smith. If even those are refused, nobody is blamed. A form that only checks names on the server, after it was sent, is not caught.

Can report: [The form refuses real names](findings.md#name-refused) · [The form refuses valid email addresses](findings.md#email-refused) · [The form only takes phone numbers from one country](findings.md#phone-refused) · [Pasting is not allowed](findings.md#paste-blocked)
