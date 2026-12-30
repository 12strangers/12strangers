/** Recognizes what a page writes when something went wrong. */

import { FAILURES } from '../data/errors.ts';
import { anyOf, norm } from './words.ts';

const FAILED = new RegExp(anyOf(FAILURES), 'u');

/** Errors are short. A longer text may be a story about one. */
export const isErrorMessage = (text: string): boolean => text.length <= 200 && FAILED.test(norm(text));
