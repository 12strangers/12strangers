/** Every file a report can be written to, in one table. */

import type { Report } from '../core/types.ts';
import { renderAgent } from './agent.ts';
import { renderBadge } from './badge.ts';
import { renderCard } from './card.ts';
import { renderHtml } from './html.ts';
import { renderJson } from './json.ts';
import { renderJunit } from './junit.ts';
import { renderMarkdown } from './markdown.ts';
import { renderShareText } from './share.ts';

export interface RenderOptions {
  /** Gets the `file` of a picture and returns its bytes. */
  readShot(file: string): Buffer | undefined;
  /** Somebody who struggled counts as a failure as well. */
  strict: boolean;
}

/**
 * People open agent.md in programs that show HTML and load pictures. Inside a fence it stays what it
 * is, plain text. No line of a page can close it, because those lines start with ">".
 */
const asPlainText = (report: Report): string => `~~~~~~~~text\n${renderAgent(report)}~~~~~~~~\n`;

interface FormatInfo {
  file: string;
  render(report: Report, options: RenderOptions): string;
  /** Set when `render` gives a web page, and the file is a picture of it in this size. */
  photograph?: { width: number; height: number };
}

export const FORMATS = {
  html: { file: 'index.html', render: (report, { readShot }) => renderHtml(report, readShot) },
  json: { file: 'report.json', render: renderJson },
  markdown: { file: 'summary.md', render: renderMarkdown },
  junit: { file: 'junit.xml', render: (report, { strict }) => renderJunit(report, strict) },
  badge: { file: 'badge.svg', render: renderBadge },
  text: { file: 'share.txt', render: renderShareText },
  agent: { file: 'agent.md', render: asPlainText },
  card: { file: 'card.png', render: renderCard, photograph: { width: 1200, height: 630 } },
} as const satisfies Record<string, FormatInfo>;

export type Format = keyof typeof FORMATS;

/** Written after every run. The others have to be asked for. */
export const ALWAYS = ['html', 'json'] as const satisfies readonly Format[];

export const isFormat = (name: string): name is Format => Object.hasOwn(FORMATS, name);

export const formatInfo = (format: Format): FormatInfo => FORMATS[format];
