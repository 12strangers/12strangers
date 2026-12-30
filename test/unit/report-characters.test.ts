import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import type { Verdict } from '../../src/core/types.ts';
import { COLOR, SEVERITY, STATUS, TWELVE, VERDICT_ORDER } from '../../src/report/brand.ts';
import { character, type LogoTone, logo, wordmark } from '../../src/report/index.ts';
import { STRANGERS } from '../../src/strangers/index.ts';
import { everything, HOSTILE, readMarkup } from '../helpers/sample-report.ts';

const EVERYBODY = [...TWELVE, 'you', 'grandma'];

describe('the characters', () => {
  it('are the twelve that come with the tool, in the same order', () => {
    assert.deepEqual(
      STRANGERS.map(({ id }) => id),
      [...TWELVE],
    );
  });

  it('are plain shapes that can stand next to each other a hundred times', () => {
    for (const id of EVERYBODY) {
      for (const verdict of VERDICT_ORDER) {
        const source = character(id, { verdict });
        const root = readMarkup(source);
        assert.equal(root.children[0]?.attributes.get('viewBox'), '0 0 120 120');
        for (const one of everything(root)) {
          assert.match(one.name, /^(?:svg|g|path|circle|rect|ellipse)$/, id);
          for (const key of one.attributes.keys()) assert.doesNotMatch(key, /^(?:id|style|href|on.*)$/, id);
        }
        assert.doesNotMatch(source, /url\(|NaN|undefined|Infinity/, `${id}, ${verdict}`);
      }
    }
  });

  it('look different from each other, and different when they got in', () => {
    const all = EVERYBODY.flatMap((id) => VERDICT_ORDER.map((verdict) => character(id, { verdict })));
    assert.equal(new Set(all).size, all.length);
  });

  it('are hidden from screen readers, or have a name', () => {
    assert.match(character('tabber'), /^<svg [^>]*aria-hidden="true"/);
    const [svg] = readMarkup(character('tabber', { title: HOSTILE.html })).children;
    assert.equal(svg?.attributes.get('role'), 'img');
    assert.equal(svg?.attributes.get('aria-label'), HOSTILE.html);
    assert.equal(svg?.text, HOSTILE.html);
  });

  it('come in any size, with a ring or without', () => {
    assert.match(character('tabber', { size: 24 }), /width="24" height="24"/);
    assert.match(character('tabber'), /class="s12-ring"/);
    assert.doesNotMatch(character('tabber', { ring: false }), /s12-ring/);
  });

  it('have a stand-in for strangers of your own, whatever they are called', () => {
    for (const id of ['grandma', 'constructor', '__proto__', '', HOSTILE.html]) {
      assert.match(character(id), /^<svg [^>]*>.*<\/svg>$/s);
      assert.doesNotMatch(character(id), /onerror/);
    }
  });
});

describe('the look', () => {
  /** Contrast as WCAG 2 defines it. */
  function contrast(a: string, b: string): number {
    const light = (color: string): number => {
      const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => {
        const part = Number.parseInt(color.slice(at, at + 2), 16) / 255;
        return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const [dark = 0, bright = 0] = [light(a), light(b)].sort((x, y) => x - y);
    return (bright + 0.05) / (dark + 0.05);
  }

  it('can be read by everybody, by day and by night', () => {
    for (const verdict of VERDICT_ORDER) {
      const { onLight, onDark } = STATUS[verdict];
      assert.ok(contrast(onLight, COLOR.white) >= 4.5, `${verdict} on white`);
      assert.ok(contrast(onLight, COLOR.fog) >= 4.5, `${verdict} on fog`);
      assert.ok(contrast(onDark, COLOR.ink) >= 4.5, `${verdict} on ink`);
    }
    assert.ok(contrast(COLOR.ink, COLOR.porch) >= 7);
  });

  it('has a word, an icon and a plain mark for every verdict', () => {
    const words: Record<Verdict, string> = {
      'got-in': 'got in',
      struggled: 'struggled',
      'turned-away': 'turned away',
      unsure: "couldn't tell",
    };
    for (const verdict of VERDICT_ORDER) {
      assert.equal(STATUS[verdict].word, words[verdict]);
      assert.match(STATUS[verdict].mark, /^[\x20-\x7e]$/);
    }
    for (const key of ['icon', 'mark', 'dot', 'onLight', 'onDark', 'path'] as const) {
      assert.equal(new Set(VERDICT_ORDER.map((verdict) => STATUS[verdict][key])).size, 4, key);
    }
    assert.equal(new Set(Object.values(SEVERITY).map(({ word }) => word)).size, 3);
  });
});

describe('the files in assets', () => {
  const read = (name: string): string => readFileSync(new URL(`../../assets/${name}`, import.meta.url), 'utf8').trim();

  it('are what the code draws. If not: node scripts/make-assets.mjs', () => {
    const files: Record<string, string> = {
      'logo.svg': logo('light', 128),
      'logo-dark.svg': logo('dark', 128),
      'logo-ink.svg': logo('ink', 128),
      'logo-paper.svg': logo('paper', 128),
      'wordmark.svg': wordmark('light'),
      'wordmark-dark.svg': wordmark('dark'),
    };
    for (const [name, source] of Object.entries(files)) assert.equal(read(name), source, name);
  });

  it('show all twelve', () => {
    for (const name of ['strangers.svg', 'strangers-dark.svg']) {
      const [title = ''] = /<title>[^<]*/.exec(read(name)) ?? [];
      assert.equal(title.match(/The [A-Z]/g)?.length, 12, name);
    }
  });

  it('have the license of the fonts next to them, for both', () => {
    const notice = readFileSync(new URL('../../NOTICE', import.meta.url), 'utf8');
    for (const text of [read('fonts/OFL.txt'), notice]) {
      assert.match(text, /Atkinson Hyperlegible Next Project Authors/);
      assert.match(text, /Atkinson Hyperlegible Mono Project Authors/);
      assert.match(text, /SIL OPEN FONT LICENSE Version 1\.1/);
    }
  });

  it('draw the logo in one color where only one is possible', () => {
    for (const tone of ['ink', 'paper'] satisfies LogoTone[]) {
      assert.equal(new Set(logo(tone).match(/#[0-9A-F]{6}/g)).size, 1);
    }
  });
});
