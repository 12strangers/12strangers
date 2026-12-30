import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  cleanText,
  columns,
  curly,
  day,
  disarm,
  duration,
  escapeAttribute,
  escapeHtml,
  escapeMarkdown,
  escapeXml,
  escapeXmlAttribute,
  fit,
  listOf,
  manyLines,
  markdownBlock,
  markdownCode,
  markdownHtml,
  oneLine,
  safeUrl,
  shortAddress,
  truncate,
  wrap,
} from '../../src/report/text.ts';
import { timeOf } from '../helpers/fakes.ts';
import { HOSTILE } from '../helpers/sample-report.ts';

const FAMILY = '👩‍👩‍👧';

describe('cleaning page text', () => {
  it('removes terminal sequences together with what belongs to them', () => {
    assert.equal(cleanText('\u001b[1;31mred\u001b[0m'), 'red');
    assert.equal(cleanText('\u001b]0;a new title\u0007after'), 'after');
    assert.equal(cleanText('\u001b]8;;https://evil.example\u001b\\link\u001b]8;;\u001b\\'), 'link');
    assert.equal(cleanText('\u009b2Jgone'), 'gone');
    assert.equal(cleanText('a\u001bcb\u001b'), 'ab');
  });

  it('removes what nobody can see', () => {
    assert.equal(cleanText(HOSTILE.override), 'invoicegpj.exe');
    assert.equal(cleanText(HOSTILE.invisible), 'hello');
    assert.equal(cleanText(HOSTILE.control), 'abcde\uFFFDf');
  });

  it('keeps the joiners that Persian, Hindi and emoji need', () => {
    for (const text of ['می\u200cخواهم', 'क्\u200dष', FAMILY]) assert.equal(cleanText(text), text);
  });

  it('knows every kind of line break', () => {
    assert.equal(oneLine(' a\r\nb\u2028c\u0085d\te\u00a0 f '), 'a b c d e f');
    assert.equal(manyLines('\n\na  \r\n\tb\n\n\n\nc\n'), 'a\n  b\n\nc');
  });

  it('is quick with a long row of spaces', () => {
    const text = `a${' '.repeat(200_000)}b\n`.repeat(3);
    assert.ok(timeOf(() => manyLines(text)) < 500);
  });
});

describe('shortening', () => {
  it('counts letters the way people do and never cuts through one', () => {
    assert.equal(truncate('bakery', 6), 'bakery');
    assert.equal(truncate('bakery', 5), 'bake…');
    assert.equal(truncate(FAMILY.repeat(3), 3), FAMILY.repeat(3));
    assert.equal(truncate(FAMILY.repeat(3), 2), `${FAMILY}…`);
    assert.equal(truncate('e\u0301e\u0301e\u0301', 2), 'e\u0301…');
    assert.equal(truncate('one two', 5), 'one…');
  });

  it('counts terminal columns', () => {
    assert.equal(columns('Nguyễn'), 6);
    assert.equal(columns('李娜'), 4);
    assert.equal(columns(FAMILY), 2);
    assert.equal(columns('e\u0301'), 1);
    assert.equal(fit('李娜李娜', 6), '李娜…');
    assert.equal(fit('bakery', 5, '...'), 'ba...');
  });

  it('wraps at spaces and keeps every word', () => {
    const text = `They pressed "Add to basket" and nothing happened. ${'x'.repeat(50)} 李娜李娜李娜李娜李娜李娜`;
    const lines = wrap(text, 20);
    for (const line of lines) assert.ok(columns(line) <= 20, line);
    assert.equal(lines.join('').replaceAll(' ', ''), text.replaceAll(' ', ''));
    assert.deepEqual(wrap('', 20), ['']);
  });
});

describe('sentences', () => {
  it('sets quotes and apostrophes like a book', () => {
    assert.equal(curly('They pressed "Add to basket".'), 'They pressed “Add to basket”.');
    assert.equal(curly('"Rye", ("Sweet") and "Sourdough"'), '“Rye”, (“Sweet”) and “Sourdough”');
    assert.equal(curly("They couldn't open tomorrow's page"), 'They couldn’t open tomorrow’s page');
  });

  it('leaves names and code alone, because a form may refuse one apostrophe and not the other', () => {
    for (const text of ["O'Brien", "D'Souza", "Failed to execute 'removeChild' on 'Node'"])
      assert.equal(curly(text), text);
  });

  it('says times, days and lists in words', () => {
    assert.equal(duration(500), 'less than a second');
    assert.equal(duration(1000), '1 second');
    assert.equal(duration(4240), '4.2 seconds');
    assert.equal(duration(48_300), '48 seconds');
    assert.equal(duration(125_000), '2 minutes');
    assert.equal(duration(Number.NaN), 'no time');
    assert.equal(day('2026-12-28T23:59:00.000Z'), 'December 28, 2026');
    assert.equal(day('yesterday'), '');
    assert.equal(listOf(['The Blocker', 'The Tabber', 'The Listener']), 'The Blocker, The Tabber and The Listener');
    assert.equal(listOf(['The Blocker']), 'The Blocker');
  });
});

describe('addresses', () => {
  it('are shown the way people say them', () => {
    assert.equal(shortAddress('https://crumb.example/'), 'crumb.example');
    assert.equal(shortAddress('https://crumb.example/br%C3%B6tchen/'), 'crumb.example/brötchen/');
    assert.equal(shortAddress('https://crumb.example/#/order'), 'crumb.example/#/order');
    assert.equal(shortAddress('https://crumb.example/search?q=…'), 'crumb.example/search?q=…');
    assert.equal(shortAddress('https://crumb.example/%E0%A4%A'), 'crumb.example/%E0%A4%A');
    // With spaces in it, a path could go on like a sentence of ours.
    assert.equal(
      shortAddress('https://crumb.example/start.%20All%20is%20fine'),
      'crumb.example/start.%20All%20is%20fine',
    );
    for (const blank of ['%0A', '%E2%80%AE', '%C2%A0', '%E2%A0%80', '%E3%85%A4'])
      assert.equal(shortAddress(`https://crumb.example/a${blank}b`), `crumb.example/a${blank}b`);
  });

  it('are only linked when they lead to a website, and never with a password', () => {
    assert.equal(safeUrl('https://jane:secret@crumb.example/'), 'https://crumb.example/');
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'crumb', '']) {
      assert.equal(safeUrl(bad), undefined, bad);
    }
  });
});

describe('commands for build servers', () => {
  it('are taken apart wherever a server would read them', () => {
    assert.equal(disarm('::error::owned'), ': :error::owned');
    assert.equal(disarm('fine\n  ::add-mask::a'), 'fine\n  : :add-mask::a');
    assert.equal(disarm('a ##[error]b ##vso[c]d ##teamcity[e]'), 'a # #[error]b # #vso[c]d # #teamcity[e]');
    assert.equal(disarm('std::vector and ## a heading'), 'std::vector and ## a heading');
  });
});

describe('escaping', () => {
  it('leaves no markup in HTML', () => {
    assert.equal(escapeHtml(`<b a="1" b='2'>&amp;`), '&lt;b a=&quot;1&quot; b=&#39;2&#39;&gt;&amp;amp;');
    assert.equal(escapeAttribute('a\n"b"'), 'a &quot;b&quot;');
  });

  it('writes only what XML 1.0 can hold', () => {
    assert.equal(escapeXml(']]><x a="1">\u0001\uFFFF'), ']]&gt;&lt;x a=&quot;1&quot;&gt;');
    assert.equal(escapeXmlAttribute('a\n\tb'), 'a&#10;&#9;b');
  });

  it('leaves nothing in Markdown that a Git host would act on', () => {
    assert.equal(escapeMarkdown('@everyone'), '<span>@</span>everyone');
    assert.equal(escapeMarkdown('fixes #1 and GH-2'), 'fixes <span>#</span>1 and GH<span>-</span>2');
    assert.equal(escapeMarkdown('![x](https://a.example)'), '!\\[x\\](https<span>:</span>//a.example)');
    assert.equal(escapeMarkdown('www.a.example'), 'www<span>.</span>a.example');
    assert.equal(escapeMarkdown('<img src=x>'), '&lt;img src=x&gt;');
    assert.equal(escapeMarkdown('a | b `c` **d** _e_ ~~f~~'), 'a \\| b \\`c\\` \\*\\*d\\*\\* \\_e\\_ \\~\\~f\\~\\~');
    assert.equal(escapeMarkdown('$x$'), '<span>$</span>x<span>$</span>');
    assert.equal(escapeMarkdown('a:smile:'), 'a<span>:</span>smile:');
  });

  it('keeps text that would start a list or a heading as text', () => {
    assert.equal(escapeMarkdown('1. first'), '1\\. first');
    assert.equal(escapeMarkdown('1.0 to 1'), '1.0 to 1');
    assert.equal(escapeMarkdown('- one'), '\\- one');
    assert.equal(escapeMarkdown('# one'), '<span>#</span> one');
  });

  it('works inside the HTML of a Markdown file', () => {
    assert.equal(markdownHtml('<b>@x</b> #1'), '&lt;b&gt;<span>@</span>x&lt;/b&gt; <span>#</span>1');
  });

  it('chooses fences that the text can not close', () => {
    assert.equal(markdownCode('a'), '`a`');
    assert.equal(markdownCode('a ``b`` c'), '```a ``b`` c```');
    assert.equal(markdownCode('`a`'), '`` `a` ``');
    assert.equal(markdownCode('a|b', 'table'), '`a\\|b`');
    assert.equal(markdownCode(' \n '), '');
    assert.equal(markdownBlock('a\n```\nb'), '````text\na\n```\nb\n````');
  });
});
