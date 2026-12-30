/**
 * A small JSON Schema validator. It knows the keywords that docs/report.schema.json
 * uses and refuses all others, so that nobody relies on a rule that is never checked.
 *
 * It is stricter than the standard in one way: a property that the schema does not
 * mention is a problem. Everybody else has to accept it, because the next version may
 * have more to say. We should not forget to describe it.
 */

export type Schema = { readonly [keyword: string]: unknown };

interface Place {
  /** Where we are, for the message: `report.pages[0].title`. */
  path: string;
  /** The whole schema, for `$ref`. */
  root: Schema;
}

type Check = (value: unknown, rule: unknown, place: Place, schema: Schema) => string[];

/** They describe and do not check. */
const REMARKS = new Set(['$schema', '$id', '$defs', 'title', 'description', 'then']);

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const show = (value: unknown): string => {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 60 ? `${text.slice(0, 60)}…` : text;
};

const TYPES: Record<string, (value: unknown) => boolean> = {
  object: isObject,
  array: Array.isArray,
  string: (value) => typeof value === 'string',
  number: (value) => typeof value === 'number' && Number.isFinite(value),
  integer: Number.isInteger,
  boolean: (value) => typeof value === 'boolean',
};

const CHECKS: Record<string, Check> = {
  $ref: (value, rule, place) => problemsWith(value, resolve(place.root, String(rule)), place),
  type: (value, rule, { path }) => {
    const fits = TYPES[String(rule)];
    if (!fits) throw new Error(`The validator does not know the type "${rule}".`);
    return fits(value) ? [] : [`${path} should be ${rule}, not ${show(value)}`];
  },
  const: (value, rule, { path }) => (value === rule ? [] : [`${path} should be ${show(rule)}, not ${show(value)}`]),
  enum: (value, rule, { path }) =>
    (rule as unknown[]).includes(value) ? [] : [`${path} should be one of ${show(rule)}, not ${show(value)}`],
  minimum: (value, rule, { path }) =>
    typeof value === 'number' && value < Number(rule) ? [`${path} is ${value}, less than ${rule}`] : [],
  minLength: (value, rule, { path }) =>
    typeof value === 'string' && [...value].length < Number(rule) ? [`${path} is too short: ${show(value)}`] : [],
  pattern: (value, rule, { path }) =>
    typeof value === 'string' && !new RegExp(String(rule), 'u').test(value)
      ? [`${path} does not match ${rule}: ${show(value)}`]
      : [],
  format: (value, rule, { path }) => {
    if (rule !== 'date-time') throw new Error(`The validator does not know the format "${rule}".`);
    const good = typeof value !== 'string' || /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(value);
    return good ? [] : [`${path} is not a date and time: ${show(value)}`];
  },
  required: (value, rule, { path }) =>
    isObject(value)
      ? (rule as string[]).filter((name) => !Object.hasOwn(value, name)).map((name) => `${path}.${name} is missing`)
      : [],
  properties: (value, rule, { path, root }, { type }) => {
    if (!isObject(value)) return [];
    const known = rule as Record<string, Schema>;
    return Object.entries(value).flatMap(([name, inside]) => {
      if (known[name]) return problemsWith(inside, known[name], { path: `${path}.${name}`, root });
      // An `if` only mentions what it asks about.
      return type === 'object' ? [`${path}.${name} is not in the schema`] : [];
    });
  },
  items: (value, rule, { path, root }) =>
    Array.isArray(value)
      ? value.flatMap((item, index) => problemsWith(item, rule as Schema, { path: `${path}[${index}]`, root }))
      : [],
  minItems: (value, rule, { path }) =>
    Array.isArray(value) && value.length < Number(rule)
      ? [`${path} has ${value.length} entries, less than ${rule}`]
      : [],
  uniqueItems: (value, _, { path }) =>
    Array.isArray(value) && new Set(value.map((item) => JSON.stringify(item))).size < value.length
      ? [`${path} has the same entry twice`]
      : [],
  oneOf: (value, rule, place) => {
    const answers = (rule as Schema[]).map((schema) => problemsWith(value, schema, place));
    const fitting = answers.filter((problems) => problems.length === 0).length;
    if (fitting === 1) return [];
    if (fitting > 1) return [`${place.path} fits ${fitting} descriptions instead of one`];
    // The one with the fewest problems is most likely what was meant.
    return answers.sort((a, b) => a.length - b.length)[0] ?? [];
  },
  if: (value, rule, place, { then }) =>
    problemsWith(value, rule as Schema, place).length === 0 ? problemsWith(value, then as Schema, place) : [],
};

function resolve(root: Schema, ref: string): Schema {
  const name = /^#\/\$defs\/(\w+)$/.exec(ref)?.[1];
  const found = name && isObject(root['$defs']) ? root['$defs'][name] : undefined;
  if (!isObject(found)) throw new Error(`The schema points to "${ref}", and there is nothing.`);
  return found;
}

/** Everything that is wrong with a value, one line each. Empty when it fits. */
export function problemsWith(
  value: unknown,
  schema: Schema,
  place: Place = { path: 'report', root: schema },
): string[] {
  return Object.entries(schema).flatMap(([keyword, rule]) => {
    if (REMARKS.has(keyword)) return [];
    const check = CHECKS[keyword];
    if (!check) throw new Error(`The validator does not know the keyword "${keyword}".`);
    return check(value, rule, place, schema);
  });
}
