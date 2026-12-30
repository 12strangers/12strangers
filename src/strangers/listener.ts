import { cleanText } from '../core/redact.ts';
import { excerpt, inQuotes, listOf, quote } from '../core/sentences.ts';
import { maybe, path, record, text } from '../core/shape.ts';
import type { Exhibit, FindingInput, HeardLine, Normal, StrangerDefinition, TargetRef, Visit } from '../core/types.ts';
import { norm } from '../core/words.ts';

interface AXNode {
  nodeId: string;
  parentId?: string;
  ignored: boolean;
  role?: { value?: string };
  name?: { value?: string };
  properties?: { name: string; value: { value?: unknown } }[];
  childIds?: string[];
  backendDOMNodeId?: number;
}

interface Heard extends HeardLine {
  problem?: 'unnamed' | 'unlabeled' | 'picture';
  dom?: number;
}

interface Where {
  selector: string;
  html: string;
}

const whereAs = maybe(record<Where>({ selector: path, html: text(300) }));

const FIELDS = new Set(['textbox', 'searchbox', 'combobox', 'spinbutton', 'listbox', 'slider']);
const CONTROLS = new Set([
  'link',
  'button',
  'checkbox',
  'radio',
  'switch',
  'tab',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
]);
const PICTURES = new Set(['image', 'img', 'graphics-symbol']);
const LANDMARKS: Record<string, string> = {
  navigation: 'navigation',
  main: 'main content',
  banner: 'banner',
  contentinfo: 'footer',
  complementary: 'sidebar',
  search: 'search',
};
const SPOKEN: Record<string, string> = {
  textbox: 'edit field',
  searchbox: 'search field',
  combobox: 'combo box',
  spinbutton: 'number field',
  listbox: 'list box',
};
const FILE_NAME =
  /\.(jpe?g|png|gif|webp|svg|avif|bmp|tiff?)$|^(img|dsc|dscn|pxl|image|photo|picture|screenshot|untitled)[-_ ]?\d[\d\s._()atpm-]*$/i;

export const listener: StrangerDefinition = {
  id: 'listener',
  name: 'The Listener',
  line: 'Hears your page through a screen reader.',
  why: 'What has no name in the code has no name at all. 95.9% of the top million home pages have accessibility errors that a machine can find.',
  source: { label: 'WebAIM Million 2026', url: 'https://webaim.org/projects/million/' },
  welcome: 'Heard a page with a name for everything that matters.',
  walk: 'look',
  needsText: true,
  rules: [
    {
      id: 'unnamed-control',
      severity: 'friction',
      title: 'A control has no name',
      means: 'The screen reader says "button" and nothing else. The person has to guess what it does.',
      fix: 'Give the control text. If it only shows an icon, add an `aria-label` that says what it does, such as "Open basket".',
      example: {
        lang: 'html',
        before: '<button><svg>…</svg></button>',
        after: '<button aria-label="Open basket"><svg aria-hidden="true">…</svg></button>',
      },
      refs: [
        { label: 'WCAG 4.1.2 Name, Role, Value', url: 'https://www.w3.org/WAI/WCAG22/Understanding/name-role-value' },
      ],
    },
    {
      id: 'unlabeled-field',
      severity: 'friction',
      title: 'A field does not say what it wants',
      means: 'The screen reader says "edit field". Email, name or search? Nobody knows.',
      fix: 'Add a visible `<label for="…">` that points to the field.',
      example: {
        lang: 'html',
        before: '<span>Email</span> <input type="email">',
        after: '<label for="email">Email</label> <input type="email" id="email" autocomplete="email">',
      },
      refs: [
        {
          label: 'WCAG 3.3.2 Labels or Instructions',
          url: 'https://www.w3.org/WAI/WCAG22/Understanding/labels-or-instructions',
        },
      ],
    },
    {
      id: 'image-noise',
      severity: 'friction',
      title: 'Pictures say nothing or read out a file name',
      means: 'Instead of what the picture shows, the person hears "image" or "I M G underscore 2 9 3 1 dot J P G".',
      fix: 'Describe what the picture shows in `alt`. If it is only decoration, use an empty `alt=""` so it is skipped.',
      refs: [{ label: 'W3C: alt decision tree', url: 'https://www.w3.org/WAI/tutorials/images/decision-tree/' }],
    },
    {
      id: 'silent-update',
      severity: 'note',
      title: 'Something changes and nobody says so',
      means: 'You see the result on the screen. The person who listens pressed the same button and heard nothing.',
      fix: 'Put short messages such as "Added to basket" into an element with `role="status"` that is on the page from the start. For parts that open and close, use `aria-expanded` on the button.',
      refs: [
        { label: 'WCAG 4.1.3 Status Messages', url: 'https://www.w3.org/WAI/WCAG22/Understanding/status-messages' },
      ],
    },
    {
      id: 'no-language',
      severity: 'note',
      title: 'The page does not say which language it is in',
      means: 'The screen reader may read your text with the voice of another language.',
      fix: 'Set the language on the html element, for example `<html lang="en">`.',
      refs: [
        { label: 'WCAG 3.1.1 Language of Page', url: 'https://www.w3.org/WAI/WCAG22/Understanding/language-of-page' },
      ],
    },
    {
      id: 'no-headings',
      severity: 'note',
      title: 'There are no headings to jump to',
      means:
        'Most people who use a screen reader find their way by jumping from heading to heading. Here they have to listen to everything.',
      fix: 'Mark titles as `<h1>`, `<h2>` and so on instead of styling plain text.',
      refs: [{ label: 'W3C: headings', url: 'https://www.w3.org/WAI/tutorials/page-structure/headings/' }],
    },
  ],

  async check(visit, normal) {
    const heard = await listen(visit);
    const findings: FindingInput[] = [];
    const controls = heard.filter(
      (line) => line.dom !== undefined && !PICTURES.has(line.role) && line.problem !== 'picture',
    );
    const [unnamed, unlabeled, pictures] = await Promise.all([
      locateAll(visit, heard, 'unnamed'),
      locateAll(visit, heard, 'unlabeled'),
      locateAll(visit, heard, 'picture', 24),
    ]);
    const transcript = (kind: Heard['problem']): Exhibit[] => [
      { kind: 'heard', caption: 'What they heard', lines: aroundProblems(heard, kind) },
    ];

    if (unnamed.length > 0) {
      const most = unnamed.length >= 8 && unnamed.length > controls.length * 0.4;
      findings.push({
        rule: 'unnamed-control',
        severity: most ? 'blocker' : 'friction',
        title:
          unnamed.length === 1
            ? `They heard "${unnamed[0]?.role}" and nothing about what it does.`
            : `${unnamed.length} controls have no name. They heard "${unnamed[0]?.role}" each time.`,
        targets: unnamed,
        exhibits: transcript('unnamed'),
      });
    }
    if (unlabeled.length > 0) {
      const fields = heard.filter(
        (line) => line.dom !== undefined && [...FIELDS].some((role) => line.role === (SPOKEN[role] ?? role)),
      );
      findings.push({
        rule: 'unlabeled-field',
        severity: unlabeled.length >= 2 && unlabeled.length === fields.length ? 'blocker' : 'friction',
        title:
          unlabeled.length === 1
            ? 'One field never says what belongs in it.'
            : `${unlabeled.length} fields never say what belongs in them.`,
        targets: unlabeled,
        exhibits: transcript('unlabeled'),
      });
    }
    if (pictures.length > 0) {
      const files = pictures.filter((target) => target.name);
      findings.push({
        rule: 'image-noise',
        title:
          files.length > 0
            ? `They heard ${listOf(files.map(({ name }) => inQuotes(name)))} instead of what the ${files.length === 1 ? 'picture shows' : 'pictures show'}.`
            : `${pictures.length === 1 ? 'A picture has' : `${pictures.length} pictures have`} no description.`,
        targets: pictures,
        exhibits: transcript('picture'),
      });
    }
    findings.push(...silentUpdates(normal));
    if (!visit.arrival.lang)
      findings.push({ rule: 'no-language', title: 'The page does not say which language it is written in.' });
    if (visit.arrival.words > 150 && !heard.some((line) => line.role.startsWith('heading')))
      findings.push({ rule: 'no-headings', title: 'There was not a single heading to jump to.' });
    return findings;
  },
};

/** The page in the order a screen reader goes through it. */
async function listen(visit: Visit): Promise<Heard[]> {
  const cdp = await visit.cdp();
  const { nodes } = (await cdp.send('Accessibility.getFullAXTree')) as { nodes: AXNode[] };
  const byId = new Map(nodes.map((node) => [node.nodeId, node]));
  const heard: Heard[] = [];
  const stack = nodes.filter((node) => !node.parentId);
  while (stack.length > 0 && heard.length < 3000) {
    const node = stack.pop();
    if (!node) break;
    const line = node.ignored ? undefined : announce(node);
    if (line) heard.push(line);
    const leaf = line && !line.role.endsWith('landmark');
    if (!leaf)
      for (const id of [...(node.childIds ?? [])].reverse()) {
        const child = byId.get(id);
        if (child) stack.push(child);
      }
  }
  return heard;
}

function announce(node: AXNode): Heard | undefined {
  const role = node.role?.value ?? '';
  // Icon fonts put their pictures where no letter lives, and nobody can read those aloud.
  const text = (node.name?.value ?? '')
    .replace(/\p{Co}/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  const dom = node.backendDOMNodeId === undefined ? {} : { dom: node.backendDOMNodeId };
  const property = (name: string): unknown => node.properties?.find((p) => p.name === name)?.value.value;
  if (role === 'StaticText') return text ? { role: 'text', text } : undefined;
  if (role === 'heading') return { role: `heading level ${property('level') ?? '?'}`, text, ...dom };
  const landmark = LANDMARKS[role];
  if (landmark) return { role: `${landmark} landmark`, text };
  if (CONTROLS.has(role)) {
    const expanded = property('expanded');
    const state = expanded === true ? ', expanded' : expanded === false ? ', collapsed' : '';
    return { role: `${role}${state}`, text, ...dom, ...(text ? {} : { bad: true, problem: 'unnamed' as const }) };
  }
  if (FIELDS.has(role))
    return { role: SPOKEN[role] ?? role, text, ...dom, ...(text ? {} : { bad: true, problem: 'unlabeled' as const }) };
  if (PICTURES.has(role)) {
    const poor = !text || FILE_NAME.test(text);
    return { role: 'image', text, ...dom, ...(poor ? { bad: true, problem: 'picture' as const } : {}) };
  }
  return undefined;
}

/** Finds the elements behind the lines with this problem. Lines about things nobody can see are forgiven. */
async function locateAll(
  visit: Visit,
  heard: Heard[],
  problem: NonNullable<Heard['problem']>,
  minSize = 4,
): Promise<TargetRef[]> {
  const cdp = await visit.cdp();
  const lines = heard.filter((line) => line.problem === problem);
  const forgive = (line: Heard): undefined => {
    delete line.problem;
    delete line.bad;
    return undefined;
  };
  const found = await Promise.all(
    lines.slice(0, 60).map(async (line): Promise<TargetRef | undefined> => {
      if (line.dom === undefined) return forgive(line);
      try {
        const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: line.dom });
        if (!object.objectId) return forgive(line);
        const { result } = await cdp.send('Runtime.callFunctionOn', {
          objectId: object.objectId,
          returnByValue: true,
          arguments: [{ value: minSize }],
          functionDeclaration: `function (min) {
            const kit = window.__12strangers;
            const el = this instanceof Element ? this : this.parentElement;
            if (!el || !kit.isVisible(el)) return null;
            // Screen readers do not agree on drawings that nobody declared to be a picture.
            if (el instanceof SVGElement && !el.hasAttribute('role')) return null;
            const box = el.getBoundingClientRect();
            if (box.width < min || box.height < min) return null;
            return { selector: kit.pathOf(el), html: kit.tagOf(el) };
          }`,
        });
        const where = whereAs(result.value);
        return where ? { ...where, role: line.role, name: line.text } : forgive(line);
      } catch {
        return forgive(line);
      }
    }),
  );
  return found.filter((target) => target !== undefined);
}

/** The first lines, and every problem with the line before it. */
function aroundProblems(heard: Heard[], kind: Heard['problem']): HeardLine[] {
  const wanted = new Set<number>();
  for (let i = 0; i < Math.min(8, heard.length); i++) wanted.add(i);
  let shown = 0;
  heard.forEach((line, i) => {
    if (line.problem !== kind || shown++ >= 8) return;
    for (const near of [i - 1, i, i + 1]) if (near >= 0 && near < heard.length) wanted.add(near);
  });
  const out: HeardLine[] = [];
  let last = -1;
  for (const i of [...wanted].sort((a, b) => a - b)) {
    if (last !== -1 && i > last + 1) out.push({ role: '', text: '…' });
    const line = heard[i];
    if (line) out.push({ role: line.role, text: cleanText(line.text, 120), ...(line.bad ? { bad: true } : {}) });
    last = i;
  }
  return out;
}

/** Text appeared after a click, but nothing would have told a person who listens. */
function silentUpdates(normal: Normal): FindingInput[] {
  const silent = normal.steps.filter(({ effect, step }) => {
    const [first] = effect.added;
    if (!first || effect.announced || effect.focusMoved) return false;
    if (effect.kinds.some((kind) => kind === 'state' || kind === 'dialog' || kind === 'url')) return false;
    // A button that changes its own label is read out again.
    if (effect.removed.some((line) => norm(line) === norm(step.target.name))) return false;
    return !norm(step.target.name).includes(norm(first)) && !norm(first).includes(norm(step.target.name));
  });
  const [first] = silent;
  if (!first) return [];
  return [
    {
      rule: 'silent-update',
      title: `They pressed ${quote(first.step.target)} and heard nothing.`,
      normally: `You see ${excerpt(first.effect.added[0] ?? '', 90)}.`,
      targets: silent.map((s) => s.step.target),
    },
  ];
}
