/**
 * The style sheet of the guest book.
 *
 * By day the opening scene is a wall in porch light: whoever got in stands in the same light,
 * and whoever didn't is a dark hole you can't overlook. In dark mode it is night, and the
 * lenses are the only light. Everything below stays quiet.
 */

import { COLOR, FONT, STATUS } from './brand.ts';
import { MONO_FONT, TEXT_FONT } from './fonts.ts';

/** Both fonts, for every page that has to look the same without a network. */
export const FONT_FACES: string = `/* Atkinson Hyperlegible Next and Mono, Copyright 2020-2024 their Project Authors, SIL Open Font License 1.1, https://openfontlicense.org */
@font-face{font-family:'Atkinson Hyperlegible Next';font-weight:400 800;src:url(data:font/woff2;base64,${TEXT_FONT}) format('woff2')}
@font-face{font-family:'Atkinson Hyperlegible Mono';font-weight:400 700;src:url(data:font/woff2;base64,${MONO_FONT}) format('woff2')}
`;

/** Where there is no room for icon and word side by side, the icon sits on the lens like a seal. */
const seals = (
  list: string,
): string => `${list} a{display:grid;grid-template-columns:minmax(0,1fr);justify-items:center;row-gap:.1875rem}
  ${list} a>svg,${list} .status svg{grid-area:1/1}
  ${list} a>svg{margin-bottom:.8125rem}
  ${list} .status{display:contents}
  ${list} .status svg{align-self:end;width:1.375rem;height:1.375rem;overflow:visible}
  ${list} .status circle{stroke:var(--ring);stroke-width:2}`;

const LAYOUT = `
:root{
  color-scheme:light dark;
  --page:${COLOR.white};--text:${COLOR.ink};--soft:${STATUS.unsure.onLight};--fog:${COLOR.fog};--line:${COLOR.line};
  --wall:${COLOR.porch};--pool:#FFE59B;--wall-text:${COLOR.ink};--plate:${COLOR.ink};--plate-text:${COLOR.white};
  --ring:${COLOR.ink};--on-status:${COLOR.white};--alarm:#FCEBEE;
  --turned-away:${STATUS['turned-away'].onLight};--struggled:${STATUS.struggled.onLight};--unsure:${STATUS.unsure.onLight};--got-in:${STATUS['got-in'].onLight};
  --side:clamp(1.25rem,5vw,3.5rem);
}
@media screen and (prefers-color-scheme:dark){:root{
  --page:${COLOR.ink};--text:${COLOR.fog};--soft:${STATUS.unsure.onDark};--fog:#22232D;--line:#3B3D4B;
  --wall:${COLOR.ink};--pool:#3A3322;--wall-text:${COLOR.white};--plate:${COLOR.white};--plate-text:${COLOR.ink};
  --ring:#50556B;--on-status:${COLOR.ink};--alarm:#3B2029;
  --turned-away:${STATUS['turned-away'].onDark};--struggled:${STATUS.struggled.onDark};--unsure:${STATUS.unsure.onDark};--got-in:${STATUS['got-in'].onDark};
}}
*,*::before,*::after{box-sizing:border-box}
html{-webkit-text-size-adjust:100%;text-size-adjust:100%}
body{margin:0;background:var(--page);color:var(--text);font:400 1.0625rem/1.55 ${FONT.text};overflow-wrap:break-word}
h1,h2,h3,h4,h5,p,ul,ol,dl,dd,figure,pre{margin:0;padding:0}
ul,ol{list-style:none}
h1,h2,h3,h4,h5{line-height:1.2;font-weight:700;text-wrap:balance}
p{text-wrap:pretty}
img,svg{display:block}
code,pre{font-family:${FONT.mono};font-size:.9375em}
code{overflow-wrap:anywhere}
a{color:inherit;text-underline-offset:.2em;text-decoration-thickness:.08em}
:focus-visible{outline:3px solid var(--text);outline-offset:3px;border-radius:6px}
.s12-ring{stroke:var(--ring)}
.skip{position:absolute;left:var(--side);top:-6rem;z-index:1;padding:.75rem 1rem;background:var(--plate);color:var(--plate-text);border-radius:8px}
.skip:focus{top:1rem;outline-color:var(--plate-text);outline-offset:-6px}

/* The door */
.door{background:var(--wall);background-image:radial-gradient(46rem 34rem at 74% 42%,var(--pool),transparent 78%);color:var(--wall-text)}
.door :focus-visible{outline-color:var(--wall-text)}
.sign{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.25rem 1.5rem;max-width:80rem;margin:0 auto;padding:1.25rem var(--side) 0}
.sign b{display:flex;align-items:center;font-size:1.125rem;font-weight:800;letter-spacing:-.01em}
.sign svg{width:1.625rem;height:1.625rem;margin-right:.5rem}
.sign .at-night{display:none}
@media screen and (prefers-color-scheme:dark){.sign .by-day{display:none}.sign .at-night{display:block}}
.door-in{max-width:80rem;margin:0 auto;padding:clamp(1.75rem,4.5vw,3rem) var(--side) clamp(2.5rem,6vw,4.5rem);display:grid;gap:2.5rem 3.5rem;align-items:center}
.plate{display:inline-block;max-width:100%;padding:.5rem .95rem .55rem;border:3px solid var(--plate);border-radius:8px;background:var(--plate);color:var(--plate-text);box-shadow:inset 0 0 0 1.5px var(--plate-text);font-weight:700;font-size:1.125rem;line-height:1.3;text-decoration:none;overflow-wrap:anywhere}
a.plate:hover{text-decoration:underline}
h1{font-size:clamp(3.25rem,18vw,6rem);font-weight:800;line-height:.96;letter-spacing:-.035em;word-spacing:-.06em;margin:1.5rem 0 1.25rem}
h1.long{font-size:clamp(2.5rem,12.5vw,5rem);line-height:1;letter-spacing:-.03em}
.lead{font-size:clamp(1.125rem,2.4vw,1.375rem);line-height:1.45;max-width:27em}
.lenses ul{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1.25rem .625rem}
.lenses a{display:block;text-align:center;text-decoration:none;font-size:.875rem;line-height:1.2;border-radius:12px;padding-bottom:.25rem}
.lenses a>svg{width:100%;height:auto;max-width:8.25rem;margin:0 auto .5rem}
.lenses b{display:block;font-weight:700;overflow-wrap:anywhere}
.lenses a:hover b{text-decoration:underline}
.lenses .status{margin-top:.2rem;color:inherit}

/* Icon and word */
.status{display:inline-flex;align-items:center;gap:.35em;font-weight:400}
.status svg{flex:none;width:1.05em;height:1.05em}
.status circle{fill:currentColor}
.status path{fill:none;stroke:var(--on-status);stroke-width:2;stroke-linecap:round;stroke-linejoin:round}
.status.turned-away circle{fill:var(--turned-away)}.status.struggled circle{fill:var(--struggled)}.status.unsure circle{fill:var(--unsure)}.status.got-in circle{fill:var(--got-in)}

main,.foot-in{max-width:80rem;margin:0 auto;padding:0 var(--side)}

/* Where to start */
.todo{padding:clamp(2rem,5vw,3.25rem) 0 clamp(1.75rem,4vw,2.5rem);border-bottom:1px solid var(--line)}
.todo h2{font-size:clamp(1.75rem,4.4vw,2.75rem);font-weight:800;letter-spacing:-.025em;line-height:1.05}
.todo>p{margin-top:.5rem;color:var(--soft)}
.todo ol{margin-top:1.25rem;display:grid;gap:.875rem;max-width:56rem}
.todo li{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.75rem;align-items:start}
.todo .status svg{width:1.5rem;height:1.5rem}
.todo a{font-weight:700}
.todo p>span{display:block;color:var(--soft)}
.landed{margin-top:.75rem;max-width:36em}

/* You */
.you{display:grid;grid-template-columns:auto minmax(0,1fr);gap:.25rem 1rem;align-items:start;padding:1.5rem 0;border-bottom:1px solid var(--line)}
.you>svg{width:3.5rem;height:3.5rem}
.you p{max-width:46em}
.you details{margin-top:.25rem}

/* Pages, when there are several */
.page{margin-top:clamp(4rem,9vw,7rem);padding-top:2rem;border-top:6px solid var(--text)}
.page>h2{font-size:clamp(1.75rem,4.4vw,3rem);font-weight:800;letter-spacing:-.025em;line-height:1.05;overflow-wrap:anywhere}
.page-address{margin-top:.75rem;color:var(--soft);overflow-wrap:anywhere}
.page-sum{margin-top:1.25rem;font-size:1.25rem;font-weight:700}
.row{display:flex;flex-wrap:wrap;gap:.5rem;margin-top:1rem}
.row a{display:block;border-radius:50%}
.row svg{width:3.25rem;height:3.25rem}
.trouble{margin-top:1.5rem;padding:1.25rem 1.5rem;border-radius:12px;background:var(--alarm);max-width:46rem}
.trouble p+p{margin-top:.5rem}
.pages{margin-top:1.75rem;display:grid;gap:.75rem}
.pages li{overflow-wrap:anywhere}
.pages span{display:block}

/* Groups */
.group{margin-top:clamp(3.5rem,8vw,6rem)}
.group-head h2,.group-head h3{font-size:clamp(2.25rem,6vw,3.75rem);font-weight:800;letter-spacing:-.03em;word-spacing:-.05em;line-height:1}
.page .group-head h3{font-size:clamp(1.75rem,4vw,2.5rem)}
.count{color:var(--soft);font-weight:400;letter-spacing:0}
.group-head p{margin-top:.625rem;color:var(--soft)}

/* One entry */
.entry{display:grid;gap:1rem;padding:2.25rem 0 3rem;border-bottom:1px solid var(--line);scroll-margin-top:1rem}
.back{margin-top:2.25rem}
.entry+.back{margin-top:1.75rem}
.entry:has(+.back){border-bottom:0;padding-bottom:0}
.entry>.lens svg{width:7rem;height:7rem}
.name{font-size:1.375rem;font-weight:800;letter-spacing:-.01em}
.line{color:var(--soft);max-width:46em}
.headline{word-spacing:-.04em;margin-top:1rem;font-size:clamp(1.625rem,4.4vw,2.375rem);font-weight:800;line-height:1.14;letter-spacing:-.022em;max-width:22em;text-wrap:balance}
.finding{margin-top:1.75rem}
:is(h4,h5).headline+.finding{margin-top:.625rem}
.finding+.finding,.more .finding{padding-top:1.75rem;border-top:1px solid var(--line)}
.finding h4,.finding h5{font-size:1.25rem;line-height:1.3;max-width:34em}
.weight{color:var(--soft);margin-top:.25rem}

/* Proof */
.proof{margin-top:1.25rem;scroll-margin-top:1rem}
.one,.route{max-width:46rem}
figcaption{margin-bottom:.75rem;max-width:46em}
.sides{display:grid;gap:1.25rem}
.who{display:flex;align-items:center;gap:.5rem;margin-bottom:.5rem;font-weight:700}
.who svg{flex:none}
.frame{position:relative;width:fit-content;max-width:100%;border:1px solid var(--line);border-radius:8px;background:${COLOR.white}}
.frame img{max-width:100%;height:auto;border-radius:7px}
.tall .frame img{width:auto;max-height:30rem}
.over{position:absolute;inset:0;overflow:visible;font:700 14px/1 ${FONT.text}}
.mark rect{x:-5px;y:-5px;width:calc(100% + 10px);height:calc(100% + 10px)}
.zoom{display:none;margin-top:.75rem}
.smaller{display:none}
.again{margin-top:1.25rem}
.missing{padding:1rem 1.25rem;border-radius:8px;background:var(--fog);color:var(--soft);max-width:46em}
.stops{display:flex;flex-wrap:wrap;gap:.25rem 1.25rem;margin-top:.875rem;counter-reset:none}
.stops li{display:inline-flex;gap:.375rem;align-items:baseline}
.stops li::before{content:attr(value);font-weight:700}
.bad b{margin-left:.375rem;padding:.0625rem .5rem .125rem;border-radius:99px;background:var(--turned-away);color:var(--on-status);font-size:.8125em;font-weight:700;white-space:nowrap}
.speech{display:grid;grid-template-columns:auto minmax(0,1fr);gap:1rem;padding:1.25rem;border-radius:12px;background:var(--fog);max-width:46rem}
.speech ol{display:grid;grid-template-columns:fit-content(11.5rem) minmax(0,1fr)}
.speech li{display:grid;grid-column:1/-1;grid-template-columns:8.5rem minmax(0,1fr);grid-template-columns:subgrid;gap:0 1.25rem;padding:.3125rem .75rem;border-radius:8px}
.speech li.bad{background:var(--alarm)}
.speech .role,.speech i{color:var(--soft)}
.speech .said{margin-right:.5rem;font-weight:700}
.speech .bad b{margin-left:0}
.raw pre,.paste pre{padding:1.125rem 1.25rem;border-radius:12px;background:var(--fog);white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5;max-width:46rem}

/* Facts and repair */
dl{display:grid;gap:.5rem;margin-top:1.25rem;max-width:46rem}
dl>div{display:grid;gap:0 1.5rem}
dt{color:var(--soft)}
dd{overflow-wrap:anywhere}
.targets li+li{margin-top:.5rem}
.targets code{display:block;color:var(--soft)}
.fix{margin-top:1.25rem;padding:1rem 1.25rem 1.125rem;border-radius:12px;background:var(--fog);max-width:46rem}
.label{font-weight:700}
.code{display:grid;grid-template-columns:minmax(0,1fr);margin-top:.875rem}
.code p{color:var(--soft);font-size:.9375rem}
.code pre{margin:.25rem 0 .75rem;padding:.75rem 1rem;border-radius:8px;background:var(--page);white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.5}
.code pre:last-child{margin-bottom:.25rem}
.rule{margin-top:.75rem;color:var(--soft);font-size:.9375rem}
.send{margin-top:1.75rem;max-width:46rem}
main>.send{margin-top:clamp(2.5rem,6vw,4rem)}
.run{user-select:all;-webkit-user-select:all}
.whole{display:inline-block;max-width:100%}

summary{cursor:pointer;width:fit-content;max-width:100%;padding:.375rem 0;font-weight:700;text-decoration:underline;text-underline-offset:.2em;text-decoration-thickness:.08em}
.more{margin-top:1.75rem}
details[open]>summary{margin-bottom:.5rem}

/* Who got in */
.welcome{display:grid;gap:2.25rem 3rem;margin-top:2rem}
.guest{display:grid;grid-template-columns:4.5rem minmax(0,1fr);gap:1.125rem;scroll-margin-top:1rem}
.guest>.lens svg{width:4.5rem;height:4.5rem}
.guest .name{font-size:1.1875rem}
.guest .told>p:not(.line){margin-top:.375rem}
.guest details{margin-top:.375rem}
.guest .finding{margin-top:.75rem}

/* What to do with it */
.next{margin-top:clamp(4rem,9vw,7rem);padding-top:clamp(2.5rem,5vw,3.5rem);border-top:1px solid var(--line);display:grid;gap:3rem 3.5rem}
.next h2,.foot h2{font-size:clamp(1.5rem,3.4vw,2rem);font-weight:800;letter-spacing:-.02em}
.next p{margin-top:.625rem;max-width:36em}
.paste{margin-top:1rem}
.paste pre{user-select:all;-webkit-user-select:all}
.foot{margin-top:clamp(4rem,9vw,6rem);background:var(--fog)}
.foot-in{padding-top:2.5rem;padding-bottom:3rem}
.foot p{margin-top:.75rem;max-width:46em}
.foot .made{color:var(--soft)}

@media (min-width:40rem){
  .lenses ul{grid-template-columns:repeat(6,minmax(0,1fr));gap:1.5rem .75rem}
  .sides{grid-template-columns:repeat(2,minmax(0,1fr))}
  .phone .sides{display:flex;align-items:flex-start}
  .phone .side{flex:1.6 1 0;min-width:0}
  .phone .tall{flex-grow:.4865}
  .phone .tall img{max-height:none}
  dl>div{grid-template-columns:10.5rem minmax(0,1fr)}
  .welcome{grid-template-columns:repeat(2,minmax(0,1fr))}
  .proof:target .sides{grid-template-columns:minmax(0,1fr)}
  .zoom{display:block}
  .proof:target .smaller{display:inline}
  .proof:target .larger{display:none}
}
@media (min-width:62rem){
  body{font-size:1.125rem}
  .door-in{grid-template-columns:minmax(0,5fr) minmax(0,6fr);min-height:min(46rem,92vh)}
  .door-in.alone{grid-template-columns:minmax(0,1fr) auto;min-height:0}
  h1{font-size:clamp(4.5rem,7.4vw,6.25rem);margin:1.75rem 0 1.5rem}
  h1.long{font-size:clamp(3.75rem,6vw,5rem)}
  .lenses ul{grid-template-columns:repeat(4,minmax(0,1fr));gap:1.75rem 1rem}
  .lenses .crowd{grid-template-columns:repeat(6,minmax(0,1fr))}
  .lenses .crowd a{font-size:.875rem}
  ${seals('.crowd')}
  .lenses a{font-size:clamp(.875rem,1.35vw,1rem)}
  .entry{grid-template-columns:9.5rem minmax(0,1fr);gap:2.5rem;padding:2.75rem 0 3.75rem}
  .entry>.lens svg{width:9.5rem;height:9.5rem}
  .next{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media screen and (max-width:46.99rem){
  .the{display:none}
  ${seals('.lenses')}
}
@media (max-width:39.99rem){
  .speech{grid-template-columns:minmax(0,1fr);padding:.875rem .75rem}
  .speech>svg{display:none}
  .speech ol{grid-template-columns:fit-content(8.5rem) minmax(0,1fr)}
  .speech li{padding:.3125rem .5rem;gap:0 .875rem}
  .route .over{font-size:11px}
  .route .over circle{r:9px}
  .route .over text{transform:translateY(-1px)}
}
@media (max-width:22rem){.lenses ul{grid-template-columns:repeat(3,minmax(0,1fr))}}

/* One moment at the start: they look at you, and each of them blinks once. */
.s12-eyes{transform-box:fill-box;transform-origin:50% 55%}
@media (prefers-reduced-motion:no-preference){
  .lenses .s12-eyes,.lenses a:hover .s12-eyes{animation:blink .22s ease-in-out 1}
  .lenses a:hover .s12-eyes{animation-name:blink-again}
  ${Array.from({ length: 12 }, (_, i) => `.lenses li:nth-child(${i + 1}) .s12-eyes{animation-delay:${900 + ((i * 5) % 12) * 130}ms}`).join('')}
  .lenses li:nth-child(n) a:hover .s12-eyes{animation-delay:0s}
  @keyframes blink{50%{transform:scaleY(.08)}}
  @keyframes blink-again{50%{transform:scaleY(.08)}}
}

@media print{
  :root{color-scheme:light}
  body{font-size:10.5pt}
  .door{background:none;color:${COLOR.ink}}
  .sign{padding:0 0 1.25rem}
  .door-in{padding:0 0 1.5rem;min-height:0;grid-template-columns:minmax(0,1fr)}
  /* Small areas that mean something keep their color. The big yellow wall would only cost ink. */
  .plate,.bad b,.speech li.bad,.fix,.speech,.raw pre,.trouble{-webkit-print-color-adjust:exact;print-color-adjust:exact}
  h1,h1.long{font-size:38pt;margin:.75rem 0}
  .lenses ul{grid-template-columns:repeat(6,minmax(0,1fr));gap:.75rem}
  .lenses a>svg{max-width:4.5rem}
  .lenses a{font-size:8.5pt}
  main,.foot-in{padding-left:0;padding-right:0;max-width:none}
  /* Not a grid here: browsers only keep a heading with what follows it in a plain flow. */
  .entry{display:block;position:relative;padding:1.25rem 0 1.25rem 6.25rem}
  .entry>.lens{position:absolute;left:0;top:1.25rem}
  .entry>.lens svg{width:5rem;height:5rem}
  .headline{font-size:17pt}
  .group{margin-top:2rem}
  .sides{grid-template-columns:repeat(2,minmax(0,1fr))}
  /* Folds are opened on paper, except for pictures that only add to what is shown already. */
  .zoom,.skip,.next,.back,.look{display:none!important}
  .frame img{max-height:9cm;width:auto}
  .guest,.fix,.speech,.proof,dl>div,.targets li,.foot,.group-head,.name,.line,.headline,h4,h5{break-inside:avoid}
  .group-head,.name,.line,.headline,.weight,h3,h4,h5,figcaption,summary{break-after:avoid}
  .rule{break-before:avoid}
  /* A long list of elements may go on, or it would leave the rest of the page before it empty. */
  dl>div:has(details){display:block;position:relative;padding-left:12rem;break-inside:auto}
  dl>div:has(details)>dt{position:absolute;left:0}
  .targets+details{margin-top:.5rem}
  .targets+details>summary{display:none}
  summary{list-style:none;text-decoration:none}
  .foot{background:none}
  details::details-content{content-visibility:visible;display:block;block-size:auto}
}
`;

/** The one style block of the report. No line breaks other than \n, or its hash would not match. */
export const REPORT_STYLE = (FONT_FACES + LAYOUT).replaceAll('\r', '');
