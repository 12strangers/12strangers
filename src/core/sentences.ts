/** Puts names and texts of a page into sentences of our own, so that everybody can tell which is which. */

import type { TargetRef } from './types.ts';

const QUOTES = /["“”„‟«»〝〞＂]/g;

/** Text of the page that will stand in quotation marks. It cannot end them and go on as if we were speaking. */
export const withoutQuotes = (text: string): string => text.replace(QUOTES, "'");
export const inQuotes = (text: string): string => `"${withoutQuotes(text)}"`;

/** A page can call an element whatever it likes. Only these words come into a report. */
const ROLES = new Set([
  ...['button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio'],
  ...['option', 'treeitem', 'gridcell', 'slider', 'spinbutton', 'textbox', 'searchbox', 'combobox', 'listbox'],
  ...['radiogroup', 'group', 'menu', 'menubar', 'tablist', 'tabpanel', 'tree', 'grid', 'treegrid', 'toolbar'],
  ...['table', 'row', 'cell', 'rowheader', 'columnheader', 'list', 'listitem', 'figure', 'image', 'img', 'heading'],
  ...['article', 'region', 'form', 'search', 'navigation', 'main', 'banner', 'contentinfo', 'complementary'],
  ...['dialog', 'alertdialog', 'alert', 'status', 'log', 'timer', 'marquee', 'tooltip', 'progressbar', 'meter'],
  ...[
    'scrollbar',
    'separator',
    'paragraph',
    'code',
    'field',
    'text',
    'video',
    'audio',
    'frame',
    'element',
    'clickable',
  ],
  // What a screen reader says.
  ...['edit field', 'search field', 'combo box', 'number field', 'list box'],
]);

/** What to call an element of this kind. */
export function roleName(role: string): string {
  const [kind = '', ...state] = role.split(', ');
  const isKnown = ROLES.has(kind) && state.every((word) => word === 'expanded' || word === 'collapsed');
  return isKnown ? role : 'control';
}

export function quote({ name, role }: TargetRef): string {
  if (name) return inQuotes(name);
  const kind = role === 'clickable' ? 'control' : roleName(role);
  return `${/^[aeio]/.test(kind) ? 'an' : 'a'} ${kind} without a name`;
}

export function listOf(items: string[], max = 3): string {
  const shown = items.slice(0, max);
  const rest = items.length - shown.length;
  if (rest > 0) return `${shown.join(', ')} and ${rest} more`;
  return shown.length < 2 ? shown.join('') : `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}`;
}

/** The beginning of a text in quotation marks, never cut in the middle of a word. */
export function excerpt(text: string, max = 60): string {
  const clean = text.replace(/\s+/g, ' ').replace(/^["“”'‘’«»„\s]+|["“”'‘’«»„\s]+$/g, '');
  // The sentence around it has its own full stop.
  if (clean.length <= max) return inQuotes(clean.replace(/([^.])\.$/, '$1'));
  const cut = clean.slice(0, max);
  const space = cut.lastIndexOf(' ');
  return inQuotes(`${(space > max * 0.5 ? cut.slice(0, space) : cut).replace(/[\s,;:.(–-]+$/, '')}…`);
}

export const percent = (share: number): string => `${Math.round(share * 100)}%`;
