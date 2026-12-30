import { inQuotes, listOf, quote } from '../core/sentences.ts';
import { flag, list, maybe, oneOf, place, record, target as targetAs, text } from '../core/shape.ts';
import type { Exhibit, FindingInput, Mark, StrangerDefinition, TargetRef, Visit } from '../core/types.ts';
import { anyOf } from '../core/words.ts';
import { REFUSALS } from '../data/errors.ts';
import { NAME, PERSON, PHONE, THINGS } from '../data/fields.ts';
import { EMAILS, NAMES, PHONES, PLAIN, PLAIN_PHONES } from '../data/people.ts';

type FieldKind = 'name' | 'email' | 'phone';

interface FieldReport {
  target: TargetRef;
  /** `whose` is a name, but nobody can tell of what. */
  kind: FieldKind | 'whose' | 'other';
  /** An everyday value that the field took. Without one, we do not know what it wants. */
  accepted?: string;
  refused: Refusal[];
  pasteBlocked: boolean;
}

interface Refusal {
  value: string;
  message: string;
}

const reportAs = record<FieldReport>({
  target: targetAs,
  kind: oneOf('other', 'whose', 'name', 'email', 'phone'),
  accepted: maybe(text(100)),
  refused: list(record<Refusal>({ value: text(100), message: text(300) }), 30),
  pasteBlocked: flag,
});

interface Values {
  names: string[];
  emails: string[];
  phones: string[];
  plainPhones: string[];
  plain: { name: string; word: string; email: string };
  /** Sources of regular expressions for text that went through `norm`. */
  words: { person: string; name: string; thing: string; phone: string; refusal: string };
}

const VALUES: Values = {
  names: NAMES,
  emails: EMAILS,
  phones: PHONES,
  plainPhones: PLAIN_PHONES,
  plain: PLAIN,
  words: {
    person: anyOf(PERSON, { whole: true }),
    name: `^(${anyOf(NAME)})$`,
    thing: anyOf(THINGS, { whole: true }),
    phone: anyOf(PHONE, { whole: true }),
    refusal: anyOf(REFUSALS),
  },
};

/**
 * Runs in the page. Types values into fields and asks the page what it thinks
 * of them. Nothing is submitted, and every field gets its old value back.
 */
async function tryFields(values: Values): Promise<FieldReport[]> {
  const kit = window.__12strangers;
  const wait = (ms: number): Promise<void> => new Promise((done) => setTimeout(done, ms));
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  const { person, name, thing, phone, refusal } = values.words;
  const [isPerson, isName, isThing, isPhone, isRefusal] = [person, name, thing, phone, refusal].map(
    (source) => new RegExp(source, 'u'),
  ) as [RegExp, RegExp, RegExp, RegExp, RegExp];

  /** Without spaces and punctuation, which a field may tidy up. Letters of every script count. */
  const lettersOf = (text: string): string => kit.norm(text).replace(/[^\p{L}\p{M}\p{N}]/gu, '');

  /** An apostrophe and an accent are part of a name. Another kind of apostrophe is still the same name. */
  const nameIn = (text: string): string =>
    text
      .normalize('NFC')
      .replace(/[’‘`´]/g, "'")
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();

  /** `firstName`, `first_name` and `first-name` are all "first name". */
  const readable = (text: string): string =>
    kit.norm(text.replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').replace(/[_-]+/g, ' '));
  const hints = (el: HTMLInputElement): string => readable([el.name, el.id, el.placeholder, kit.nameOf(el)].join(' '));
  const kindOf = (el: HTMLInputElement): FieldKind | 'whose' | undefined => {
    const text = hints(el);
    const wants = el.autocomplete.toLowerCase().split(/\s+/);
    if (el.type === 'email' || wants.includes('email') || /\be ?mail\b/.test(text)) return 'email';
    // Then other fields have the rest of the number.
    if (wants.some((want) => want.startsWith('tel-'))) return undefined;
    // Codes and card numbers are often asked for with `type="tel"` as well, to get a keyboard with digits.
    if (/^(text|tel)$/.test(el.type) && (wants.includes('tel') || isPhone.test(text))) return 'phone';
    if (el.type !== 'text') return undefined;
    if (wants.some((want) => /^(name|given-name|additional-name|family-name)$/.test(want))) return 'name';
    if (isThing.test(text)) return undefined;
    if (isPerson.test(text)) return 'name';
    const label = readable(kit.nameOf(el) || el.placeholder || el.name).replace(/\(.*\)|[*:]/g, '');
    return isName.test(label.trim()) ? 'whose' : undefined;
  };
  /** The country code has its own field, so this one is right to take only the rest of the number. */
  const isRestOfNumber = (el: HTMLInputElement): boolean =>
    [...(el.form ?? document).querySelectorAll('select, [autocomplete="tel-country-code"]')].some(
      (other) => other !== el && (!other.matches('select') || /\+\d/.test(other.textContent ?? '')),
    );

  const FIELDS = 'input:not([type="hidden"]), select, textarea';
  /** The visible lines between the field before this one and the field after it, and what is announced elsewhere. */
  const linesAround = (el: HTMLInputElement): string[] => {
    let own: Element = el;
    while (own.parentElement && own.parentElement.querySelectorAll(FIELDS).length === 1) own = own.parentElement;
    const isFree = (node: Element | null): node is Element =>
      node !== null && !node.matches(FIELDS) && node.querySelector(FIELDS) === null;
    const near = [own, ...kit.all('[role="alert"], [aria-live]')];
    for (let next = own.nextElementSibling; isFree(next); next = next.nextElementSibling) near.push(next);
    for (let last = own.previousElementSibling; isFree(last); last = last.previousElementSibling) near.push(last);
    return (
      near
        // Only what people can see, in the lines they see.
        // biome-ignore lint/performance/useDomNodeTextContent: the layout matters here
        .flatMap((node) => (node instanceof HTMLElement ? node.innerText.split('\n') : []))
        .map((line) => line.trim())
        .filter((line) => line !== '' && line.length <= 200)
    );
  };
  /** `calm` is what stood around the field while it had no complaint. */
  const type = async (
    el: HTMLInputElement,
    value: string,
    calm: ReadonlySet<string>,
  ): Promise<{ ok: boolean; message: string }> => {
    el.focus({ preventScroll: true });
    setter?.call(el, value);
    el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
    el.blur();
    await wait(120);
    const complaint = linesAround(el).find((line) => !calm.has(line) && isRefusal.test(kit.norm(line)));
    // The browser only checks the length of what people type, not of what a script fills in.
    const long = el.maxLength > 0 && value.length > el.maxLength;
    const short = el.minLength > 0 && value.length < el.minLength;
    const flagged = el.getAttribute('aria-invalid') === 'true';
    const same = /[\d@]/.test(value) ? lettersOf : nameIn;
    const changed = same(el.value) !== same(value);
    const described = (el.getAttribute('aria-errormessage') ?? el.getAttribute('aria-describedby') ?? '')
      .split(/\s+/)
      .map((id) => (id ? (document.getElementById(id)?.textContent ?? '') : ''))
      .join(' ')
      .trim();
    return {
      ok: complaint === undefined && el.validity.valid && !flagged && !long && !short && !changed,
      message:
        complaint ||
        (el.validity.valid ? '' : el.validity.patternMismatch && el.title ? el.title : el.validationMessage) ||
        (flagged ? described : '') ||
        (changed
          ? `It turned into "${el.value.replaceAll('"', "'")}".`
          : short
            ? 'Too short for the field.'
            : 'Too long for the field.'),
    };
  };
  const blocksPaste = async (el: HTMLInputElement): Promise<boolean> => {
    const before = el.value;
    const data = new DataTransfer();
    // Something of it is left in every kind of field, also when the page cleans up what people paste.
    data.setData('text/plain', 'jane2025550123@example.com');
    const allowed = el.dispatchEvent(
      new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }),
    );
    // Some widgets stop the event and insert the text on their own, a moment later. That is fine.
    await wait(60);
    return !allowed && el.value === before;
  };
  /** Types an everyday value first. When even that is refused, the field wants something we do not understand. */
  const tryValues = async (
    el: HTMLInputElement,
    kind: FieldKind,
  ): Promise<Pick<FieldReport, 'accepted' | 'refused'>> => {
    const isPart = /\b(first|last|given|family|middle|sur|fore|vor|nach)/.test(`${hints(el)} ${el.autocomplete}`);
    const isWhole = kind === 'name' && !isPart;
    const { plain } = values;
    const everyday = {
      name: isWhole ? [plain.name, plain.word] : [plain.word, plain.name],
      email: [plain.email],
      phone: values.plainPhones,
    }[kind];
    // Some fields complain as soon as somebody has been there.
    el.focus({ preventScroll: true });
    el.blur();
    await wait(120);
    const untouched = new Set(linesAround(el));
    let accepted: string | undefined;
    for (const value of everyday) if (accepted === undefined && (await type(el, value, untouched)).ok) accepted = value;
    if (accepted === undefined || (kind === 'phone' && isRestOfNumber(el))) return { refused: [] };
    await type(el, accepted, untouched);
    const calm = new Set(linesAround(el));
    const results: { value: string; ok: boolean; message: string }[] = [];
    for (const value of { name: values.names, email: values.emails, phone: values.phones }[kind]) {
      const once = await type(el, value, calm);
      // Forms that ask for a whole name may insist on two words. Give them two.
      results.push({ value, ...(isWhole && !once.ok ? await type(el, `${value} ${value}`, calm) : once) });
    }
    const refused = results.filter((r) => !r.ok).map(({ value, message }) => ({ value, message }));
    // One accepted way to write a foreign number is enough.
    return { accepted, refused: kind === 'phone' && refused.length < results.length ? [] : refused };
  };

  const fields = kit
    .all('input')
    .filter(
      (el): el is HTMLInputElement =>
        el instanceof HTMLInputElement &&
        /^(text|email|tel|password)$/.test(el.type) &&
        !el.disabled &&
        !el.readOnly &&
        kit.isVisible(el),
    )
    .slice(0, 30)
    .map((el) => ({ el, kind: el.type === 'password' ? undefined : kindOf(el) }));
  const headings = kit.all('h1, h2, h3, h4, h5, h6, legend');
  /** Many pages have fields without a form around them. Then it counts whether they stand under the same heading. */
  const areTogether = (a: HTMLInputElement, b: HTMLInputElement): boolean => {
    if (a.form || b.form) return a.form === b.form;
    const isBetween = (el: Element): boolean =>
      (a.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) !==
      (b.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING);
    return !headings.some(isBetween);
  };
  const reports: FieldReport[] = [];
  for (const { el, kind: guess } of fields) {
    // A form that also asks how to reach somebody wants the name of a person.
    const asksForPerson = fields.some(
      (other) => areTogether(other.el, el) && /^(name|email|phone)$/.test(other.kind ?? ''),
    );
    const kind = guess === 'whose' && asksForPerson ? 'name' : guess;
    if (!kind && el.type !== 'password') continue;
    const before = el.value;
    const target: TargetRef = {
      selector: kit.pathOf(el),
      role: 'field',
      name: kit.nameOf(el) || el.name || el.type,
      html: kit.tagOf(el),
    };
    const pasteBlocked = await blocksPaste(el);
    const tried = kind && kind !== 'whose' ? await tryValues(el, kind) : { refused: [] };
    setter?.call(el, before);
    el.dispatchEvent(new InputEvent('input', { bubbles: true }));
    reports.push({ target, kind: kind ?? 'other', ...tried, pasteBlocked });
  }
  return reports;
}

/** Runs in the page: types a refused value once more, leaves it there and says where on the screen it is. */
async function typeAgain({ path, value }: { path: string; value: string }): Promise<Mark | undefined> {
  const el = window.__12strangers.find(path);
  if (!(el instanceof HTMLInputElement)) return undefined;
  el.focus({ preventScroll: true });
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(el, value);
  el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: value }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.blur();
  el.scrollIntoView({ block: 'center', behavior: 'instant' });
  await new Promise((done) => setTimeout(done, 300));
  const box = el.getBoundingClientRect();
  return { x: box.x / innerWidth, y: box.y / innerHeight, w: box.width / innerWidth, h: box.height / innerHeight };
}

async function photograph(visit: Visit, { selector, name }: TargetRef, value: string): Promise<Exhibit[]> {
  const mark = maybe(place)(await visit.page.evaluate(typeAgain, { path: selector, value }));
  const caption = `The form after typing ${inQuotes(value)}`;
  const shot = mark && (await visit.takeShot('refused', caption, [{ ...mark, label: name }]));
  return shot ? [{ kind: 'shot', caption, shot }] : [];
}

/** The message for a value that the field replaced with another one, and not with nothing. */
const isRewritten = (message: string): boolean => /^It turned into "[^"]/.test(message);

export const realName: StrangerDefinition = {
  id: 'real-name',
  name: 'The Real Name',
  line: "Has a real name your form may refuse: O'Brien, Nguyễn, 李娜.",
  why: "In 2025, Ireland's online passport form refused the apostrophe in names like O'Connor when people typed it on an iPhone.",
  source: {
    label: 'BreakingNews.ie, 2025',
    url: 'https://www.breakingnews.ie/ireland/ono-people-with-apostrophes-in-surnames-facing-passport-application-issues-1810913.html',
  },
  welcome: 'Typed their real name, and the form believed them.',
  walk: 'look',
  rules: [
    {
      id: 'name-refused',
      severity: 'blocker',
      title: 'The form refuses real names',
      means: "The form decides that this person's name is not a name. They have to lie or leave.",
      fix: 'Do not validate names beyond "not empty". Remove the pattern and the minimum length, and make sure your database stores Unicode.',
      example: {
        lang: 'html',
        before: '<input name="name" pattern="[A-Za-z ]{2,}">',
        after: '<input name="name" autocomplete="name" required>',
      },
      refs: [
        {
          label: 'W3C: personal names around the world',
          url: 'https://www.w3.org/International/questions/qa-personal-names',
        },
      ],
    },
    {
      id: 'email-refused',
      severity: 'friction',
      title: 'The form refuses valid email addresses',
      means: 'Addresses with a plus sign or a long ending are valid and common.',
      fix: 'Use `type="email"` without your own pattern and send a confirmation mail. That is the only test that counts.',
      refs: [
        {
          label: 'HTML standard: valid email address',
          url: 'https://html.spec.whatwg.org/multipage/input.html#valid-e-mail-address',
        },
      ],
    },
    {
      id: 'phone-refused',
      severity: 'friction',
      title: 'The form only takes phone numbers from one country',
      means: 'People from other countries cannot leave their number.',
      fix: 'Accept digits, spaces and a leading plus sign, and store numbers in the international format (E.164).',
      refs: [
        { label: 'web.dev: sign-up form best practices', url: 'https://web.dev/articles/sign-up-form-best-practices' },
      ],
    },
    {
      id: 'paste-blocked',
      severity: 'friction',
      title: 'Pasting is not allowed',
      means: 'People who use a password manager, or who cannot type well, have to copy long text by hand.',
      fix: 'Remove the handler that cancels the `paste` event. It does not make anything safer.',
      refs: [
        {
          label: 'WCAG 3.3.8 Accessible Authentication (Minimum)',
          url: 'https://www.w3.org/WAI/WCAG22/Understanding/accessible-authentication-minimum',
        },
      ],
    },
  ],

  async check(visit) {
    const fields = list(reportAs, 30)(await visit.page.evaluate(tryFields, VALUES));
    const unclear = fields.find((field) => field.kind === 'whose');
    if (!fields.some((field) => field.kind === 'name'))
      visit.welcome = unclear
        ? `${quote(unclear.target)} does not say whose name it wants, so we typed nothing. autocomplete="name" would tell us.`
        : fields.length > 0
          ? 'The form does not ask for a name, and it took everything else.'
          : 'Nobody asked for a name on this page.';
    const findings: FindingInput[] = [];
    const words: Record<FieldKind, { rule: string; what: string }> = {
      name: { rule: 'name-refused', what: 'a name' },
      email: { rule: 'email-refused', what: 'an email address' },
      phone: { rule: 'phone-refused', what: 'a phone number' },
    };
    for (const kind of ['name', 'email', 'phone'] as const) {
      const strict = fields.filter((field) => field.kind === kind && field.refused.length > 0);
      const [first] = strict;
      if (!first) continue;
      const values = first.refused.map((r) => r.value);
      findings.push({
        rule: words[kind].rule,
        // A single exotic case is worth fixing, but it does not lock most people out.
        // Neither does a form that takes the name and changes it.
        ...(kind === 'name' && (values.length < 2 || first.refused.every(({ message }) => isRewritten(message)))
          ? { severity: 'friction' as const }
          : {}),
        title: `The form says ${listOf(values.map(inQuotes))} ${values.length === 1 ? 'is' : 'are'} not ${
          values.length === 1
            ? words[kind].what
            : words[kind].what
                .replace(/^an? /, '')
                .replace('address', 'addresses')
                .replace(/(name|number)$/, '$1s')
        }.`,
        normally: `${inQuotes(first.accepted ?? '')} is fine.`,
        facts: [
          { label: 'Refused', value: values.join(', ') },
          { label: 'What it says', value: first.refused[0]?.message || 'nothing' },
        ],
        targets: strict.map((field) => field.target),
        exhibits: await photograph(visit, first.target, values[0] ?? ''),
      });
    }
    const locked = fields.filter((field) => field.pasteBlocked);
    if (locked.length > 0)
      findings.push({
        rule: 'paste-blocked',
        title: `They could not paste into ${listOf(locked.map((field) => quote(field.target)))}.`,
        targets: locked.map((field) => field.target),
      });
    return findings;
  },
};
