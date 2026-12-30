/**
 * Checks what comes back from a page.
 *
 * A page can replace anything that runs inside of it, even the functions that pack
 * an answer for us. So an answer can be of any kind and of any size, and it only
 * goes on into a sentence or a report after it went through one of these.
 */

import { roleName } from './sentences.ts';
import type { Mark, TargetRef } from './types.ts';

export type Check<T> = (value: unknown) => T;

/** Anything but a text becomes an empty one. */
export const text =
  (max: number): Check<string> =>
  (value) =>
    typeof value === 'string' ? value.slice(0, max) : '';

/** Anything but a number becomes 0. */
export const number: Check<number> = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : 0);

export const flag: Check<boolean> = (value) => value === true;

/** One of a few known words, and the first of them for everything else. */
export const oneOf =
  <T extends string>(first: T, ...others: T[]): Check<T> =>
  (value) =>
    others.find((word) => word === value) ?? first;

export const list =
  <T>(item: Check<T>, max: number): Check<T[]> =>
  (value) =>
    Array.isArray(value) ? value.slice(0, max).map((one: unknown) => item(one)) : [];

export const maybe =
  <T>(check: Check<T>): Check<T | undefined> =>
  (value) =>
    value === undefined || value === null ? undefined : check(value);

type Shape<T> = { [K in keyof T]-?: Check<object extends Pick<T, K> ? T[K] | undefined : T[K]> };

/** Only the parts that are listed come through. */
export const record =
  <T extends object>(shape: Shape<T>): Check<T> =>
  (value) => {
    const given = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
    const parts = Object.entries<Check<unknown>>(shape).map(([key, check]) => [key, check(given[key])] as const);
    return Object.fromEntries(parts.filter(([, part]) => part !== undefined)) as T;
  };

/** Long enough for an element that sits in hundreds of others. */
export const path = text(20_000);

/** For everything that says a little more than which element it is about. */
export const TARGET: Shape<TargetRef> = {
  selector: path,
  role: (value) => roleName(text(60)(value)),
  name: text(200),
  html: maybe(text(300)),
};

export const target = record<TargetRef>(TARGET);

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** In CSS pixels. */
export const box = record<Box>({ x: number, y: number, width: number, height: number });

/** Where something is on the screen, as shares of the window. */
export const place = record<Omit<Mark, 'label'>>({ x: number, y: number, w: number, h: number });
