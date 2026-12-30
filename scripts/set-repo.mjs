/**
 * Changes the address of this repository in every file that mentions it.
 *
 *   npm run set-repo -- owner/name
 *
 * You need this once, when the project gets its real address, or when you fork
 * it for good. You do not need it for a fork that only serves a pull request.
 *
 * It changes "owner/name", the address of the project page on GitHub Pages and
 * the owner in the plugin manifests. The npm package and the plugin keep their
 * name. It can be run again, and it never leaves this repository.
 */

import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
/** The old address is read from here, so this file is changed last. Then an interrupted run can be repeated. */
const SOURCE = 'src/project.ts';
/** Not ours, or made by a command. */
const SKIPPED = new Set(['node_modules', '.git', 'dist', 'site-dist', '12strangers-report', '.tmp']);

function parse(text) {
  const [owner = '', name = '', ...rest] = text.split('/');
  // GitHub allows letters, digits and single dashes for an owner, and dots and underscores for a repository as well.
  const isOwner = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i.test(owner);
  const isName = /^[\w.-]{1,100}$/.test(name) && !/^\.\.?$|\.(git|wiki)$/i.test(name);
  return rest.length === 0 && isOwner && isName ? { owner, name } : undefined;
}

/** Where GitHub Pages shows the project page, without the "https://". */
function pagesOf({ owner, name }) {
  const host = `${owner.toLowerCase()}.github.io`;
  return name.toLowerCase() === host ? host : `${host}/${name}`;
}

const escaped = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Finds these addresses, but not longer ones that only start or end like them. */
const whole = (...texts) =>
  new RegExp(`(?<![\\w.-])(?:${texts.map(escaped).join('|')})(?![\\w-]|\\.(?!git\\b)\\w)`, 'g');

function* filesIn(folder) {
  for (const entry of readdirSync(join(root, folder), { withFileTypes: true })) {
    const path = folder ? `${folder}/${entry.name}` : entry.name;
    if (SKIPPED.has(entry.name)) continue;
    // A link could lead out of the repository. It is neither a folder nor a file here.
    if (entry.isDirectory()) yield* filesIn(path);
    else if (entry.isFile()) yield path;
  }
}

/** The text of a file, or nothing when it is a picture or a font. */
function readText(path) {
  const bytes = readFileSync(join(root, path));
  if (bytes.includes(0)) return undefined;
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

/** The owner stands alone in some manifests. */
const OWNER_FIELDS = {
  '.claude-plugin/marketplace.json': /("owner":\s*\{\s*"name":\s*")([^"]*)(?=")/g,
  'plugin.json': /("developerName":\s*")([^"]*)(?=")/g,
};

function change(path, text, from, to) {
  let count = 0;
  const repository = `${from.owner}/${from.name}`;
  // Both in one go, because the address of a page can be a part of the name of a repository.
  let result = text.replace(whole(repository, pagesOf(from)), (found) => {
    count++;
    return found === repository ? `${to.owner}/${to.name}` : pagesOf(to);
  });
  const field = OWNER_FIELDS[path];
  if (field)
    result = result.replace(field, (all, before, owner) => {
      if (owner === to.owner) return all;
      count++;
      return before + to.owner;
    });
  return { result, count };
}

const given = process.argv.slice(2);
const to = given.length === 1 ? parse(given[0]) : undefined;
if (!to) {
  console.error('Use it like this, with the names from the address on GitHub:\n\n  npm run set-repo -- owner/name');
  process.exit(2);
}
const from = parse(/REPOSITORY = '([^']*)'/.exec(readText(SOURCE) ?? '')?.[1] ?? '');
if (!from) {
  console.error(`${SOURCE} has to contain REPOSITORY = 'owner/name'.`);
  process.exit(1);
}

const files = [...filesIn('')].filter((path) => path !== SOURCE);
const changed = [];
for (const path of [...files, SOURCE]) {
  const text = readText(path);
  if (text === undefined) continue;
  const { result, count } = change(path, text, from, to);
  if (result === text) continue;
  writeFileSync(join(root, path), result);
  changed.push(`${String(count).padStart(4)}  ${path}`);
}

const address = `${to.owner}/${to.name}`;
if (changed.length === 0) console.log(`Nothing to do. Every file already says ${address}.`);
else
  console.log(`${from.owner}/${from.name} is now ${address}. Places changed:

${changed.join('\n')}

Look at the changes with "git diff", then run "npm run check".
Pictures were not changed. The settings on GitHub and npm are not part of this.`);
