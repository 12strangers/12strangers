// Crumb, the shop. One file, no build step, and a small renderer of our own.

// Renderer --------------------------------------------------------------------

const SVG = 'http://www.w3.org/2000/svg';

/** Describes an element. A child that is false keeps its place, but shows nothing. */
function h(tag, props, ...children) {
  return { tag, props: props ?? {}, children: children.flat(Infinity) };
}

const isText = (item) => typeof item === 'string' || typeof item === 'number';

/** Makes the real thing and holds on to it, so that we can change it later. */
function create(item) {
  if (isText(item)) return { text: `${item}`, node: document.createTextNode(item) };
  const isDrawing = item.tag === 'svg' || item.tag === 'path';
  const node = isDrawing ? document.createElementNS(SVG, item.tag) : document.createElement(item.tag);
  setProps(node, {}, item.props);
  const children = item.children.map((child) => (child === false ? null : create(child)));
  for (const child of children) if (child) node.appendChild(child.node);
  return { ...item, node, children };
}

/** Compares what is there with what should be there, and changes only the difference. */
function patch(parent, old, item, next) {
  if (item === false) {
    if (old) parent.removeChild(old.node);
    return null;
  }
  if (!old) {
    const made = create(item);
    parent.insertBefore(made.node, next);
    return made;
  }
  if (isText(item) && 'text' in old) {
    if (old.text !== `${item}`) old.node.nodeValue = item;
    return { text: `${item}`, node: old.node };
  }
  if (old.tag !== item.tag || old.props.key !== item.props.key) {
    const made = create(item);
    parent.replaceChild(made.node, old.node);
    return made;
  }
  setProps(old.node, old.props, item.props);
  const children = [];
  let after = null;
  for (let i = Math.max(old.children.length, item.children.length) - 1; i >= 0; i--) {
    children[i] = patch(old.node, old.children[i], item.children[i] ?? false, after);
    after = children[i]?.node ?? after;
  }
  return { ...item, node: old.node, children };
}

function setProps(node, before, after) {
  for (const name of Object.keys({ ...before, ...after })) {
    const value = after[name] ?? false;
    if (name === 'key' || value === before[name]) continue;
    if (name.startsWith('on')) node[name] = value || null;
    else if (value === false) node.removeAttribute(name);
    else node.setAttribute(name, value === true ? '' : value);
  }
}

const root = document.getElementById('root');
let shown = null;

function render() {
  try {
    shown = patch(root, shown, App(), null);
  } catch (error) {
    // Half a page is worse than no page. The big frameworks do the same.
    root.replaceChildren();
    throw error;
  }
}

function set(changes) {
  Object.assign(state, changes);
  render();
}

// What we sell ----------------------------------------------------------------

const BREADS = {
  sourdough: [
    {
      name: 'Country loaf',
      cents: 900,
      picture: 'country-loaf.svg',
      alt: 'IMG_2931.jpg',
      text: 'Wheat with a little rye, a thick crust, and an open crumb. Good for four days, then good for toast.',
      small: '2 lb. Contains wheat and rye.',
    },
    {
      name: 'Seeded batard',
      cents: 950,
      picture: 'seeded-batard.svg',
      alt: 'IMG_2938.jpg',
      text: 'Rolled in sesame, sunflower, and flax before it goes in. The seeds toast while the bread bakes.',
      small: '1.5 lb. Contains wheat and sesame.',
    },
    {
      name: 'Baguettes',
      cents: 700,
      picture: 'baguettes.svg',
      alt: 'IMG_2944.jpg',
      text: 'Two to a bag. Sharp crust, soft middle. Eat them the day they arrive, which is rarely a problem.',
      small: 'Two, 9 oz each. Contains wheat.',
    },
  ],
  rye: [
    {
      name: 'Dark rye',
      cents: 1000,
      picture: 'dark-rye.svg',
      alt: 'IMG_3012.jpg',
      text: 'Dense, a little sour, and happiest in thin slices. Better on the second day than on the first.',
      small: '2 lb. Contains rye.',
    },
    {
      name: 'Caraway rye',
      cents: 900,
      picture: 'caraway-rye.svg',
      alt: 'IMG_3015.jpg',
      text: 'Half rye, half wheat, with caraway all the way through. It has been waiting for mustard.',
      small: '1.5 lb. Contains rye and wheat.',
    },
    {
      name: 'Crispbread',
      cents: 650,
      picture: 'crispbread.svg',
      alt: 'IMG_3021.jpg',
      text: 'One big wheel, baked until it snaps. Keeps for months if nobody finds it.',
      small: '10 oz. Contains rye.',
    },
  ],
  sweet: [
    {
      name: 'Cardamom knots',
      cents: 1100,
      picture: 'cardamom-knots.svg',
      alt: 'IMG_3107.jpg',
      text: 'Four soft knots with cardamom butter and pearl sugar. Five minutes in a warm oven brings them back.',
      small: 'Four. Contains wheat, milk, and egg.',
    },
    {
      name: 'Cinnamon rolls',
      cents: 1400,
      picture: 'cinnamon-rolls.svg',
      alt: 'IMG_3110.jpg',
      text: 'Seven in a round tin, stuck together on purpose. The one in the middle is the best one.',
      small: 'Seven. Contains wheat, milk, and egg.',
    },
    {
      name: 'Braided brioche',
      cents: 1200,
      picture: 'braided-brioche.svg',
      alt: 'IMG_3118.jpg',
      text: 'Butter, eggs, and patience. What is left on Sunday makes the best French toast of the week.',
      small: '1.5 lb. Contains wheat, milk, and egg.',
    },
  ],
};

const KINDS = { sourdough: 'Sourdough', rye: 'Rye', sweet: 'Sweet' };

const FRESH = ['Country loaf at 4:40', 'Seeded batard at 5:05', 'Dark rye at 5:20', 'Cinnamon rolls at 5:45'];

const WEEK = {
  Tuesday: ['Baguettes', 'Crispbread', 'Cardamom knots'],
  Wednesday: ['Caraway rye', 'Baguettes', 'Braided brioche'],
  Thursday: ['Dark rye', 'Seeded batard', 'Cardamom knots'],
  Friday: ['Seeded batard', 'Dark rye', 'Cinnamon rolls'],
  Saturday: ['All nine, until they are gone'],
};

const NOTES = [
  [
    'The dark rye came while I was out, so my neighbor signed for it. We are now down to half a loaf.',
    'Noor, Mill Street',
  ],
  [
    'I ordered one country loaf in March, to try it. I have not bought bread anywhere else since.',
    'Daniel, two streets over',
  ],
  [
    'The brioche came out a little dark last week. You told me before I opened the box, and sent another one. That is why I stay.',
    'Mireille, every Wednesday',
  ],
];

const QUESTIONS = [
  [
    'Do you ship abroad?',
    'Not yet. Bread is at its best for a day or two, and the mail is not that fast. The crispbread travels well, so that one goes anywhere in the country.',
  ],
  [
    'Can I freeze it?',
    'Yes. Slice it the day it arrives, freeze the slices flat, and toast them straight from the freezer.',
  ],
  [
    'What if I’m not home?',
    'Tell us where the box may wait. It keeps the crust crisp until evening, and so far the twine has held against every dog on the route.',
  ],
];

// What happens ----------------------------------------------------------------

const state = {
  kind: 'sourdough',
  basket: [],
  basketOpen: false,
  deliveryOpen: false,
  answers: [false, false, false],
  cookies: localStorage.getItem('cookies'),
  nameProblem: false,
  emailProblem: false,
  listed: false,
};

const money = (cents) => `$${(cents / 100).toFixed(2)}`;

function addToBasket({ name, cents }) {
  const known = state.basket.some((line) => line.name === name);
  const basket = known ? state.basket : [...state.basket, { name, cents, count: 0 }];
  set({
    basket: basket.map((line) => (line.name === name ? { ...line, count: line.count + 1 } : line)),
  });
}

function toggleDelivery() {
  // Marketing wants to know who looks at the delivery times.
  window.fbq('track', 'ViewContent', { content_name: 'Delivery times' });
  set({ deliveryOpen: !state.deliveryOpen });
}

function toggleAnswer(index) {
  set({ answers: state.answers.map((open, i) => (i === index ? !open : open)) });
}

function answerCookies(answer) {
  localStorage.setItem('cookies', answer);
  set({ cookies: answer });
  startCounting();
}

/** Counts visits, as soon as the cookie question has been answered. */
function startCounting() {
  if (!localStorage.getItem('cookies')) return;
  for (const address of [
    'https://www.googletagmanager.com/gtag/js?id=G-CRUMB00000',
    'https://static.hotjar.com/c/hotjar-1.js?sv=6',
  ]) {
    const script = document.createElement('script');
    script.src = address;
    document.head.append(script);
  }
  if (window.fbq) {
    window.fbq('init', '000000000000000');
    window.fbq('track', 'PageView');
  }
}

// The page --------------------------------------------------------------------

function App() {
  return h('div', null, [
    Header(),
    BasketPanel(),
    h('main', null, [
      Hero(),
      Today(),
      Breads(),
      Plan(),
      Notes(),
      h('div', { class: 'last' }, Questions(), Notice()),
    ]),
    Foot(),
    Cookies(),
  ]);
}

function Header() {
  const count = state.basket.reduce((sum, line) => sum + line.count, 0);
  const total = state.basket.reduce((sum, line) => sum + line.count * line.cents, 0);
  return h('header', { class: 'top', id: 'top' }, [
    h('a', { class: 'logo', href: '#top' }, [
      h('img', { src: 'pictures/crumb.svg', alt: 'Crumb', width: 346, height: 110 }),
    ]),
    h('nav', { class: 'menu', 'aria-label': 'Main' }, [
      h('a', { href: '#breads' }, 'Breads'),
      h('a', { href: '#week' }, 'This week'),
      h('a', { href: '#questions' }, 'Questions'),
    ]),
    h('div', { class: 'basket' }, [
      h('p', { class: 'basket-text' }, [
        count === 0 && 'Your basket is empty',
        count > 0 && `${count} ${count === 1 ? 'item' : 'items'}, ${money(total)}`,
      ]),
      h('button', { type: 'button', class: 'basket-button', onclick: () => set({ basketOpen: !state.basketOpen }) }, [
        h('svg', { viewBox: '0 0 28 28', width: 28, height: 28 }, [
          h('path', { d: 'M3 11h22l-2.4 13H5.4zM8 11l4-8M20 11l-4-8M10.5 15v5M14 15v5M17.5 15v5' }),
        ]),
      ]),
      h('span', { class: 'basket-count' }, count),
    ]),
  ]);
}

function BasketPanel() {
  if (!state.basketOpen) return false;
  const total = state.basket.reduce((sum, line) => sum + line.count * line.cents, 0);
  const row = (what, price) => h('li', null, h('span', null, what), h('span', null, price));
  return h('section', { class: 'basket-panel' }, [
    h('ul', { key: state.basket.length }, [
      state.basket.length === 0 && h('li', null, 'Nothing in here yet. The country loaf is a good place to start.'),
      state.basket.map((line) => row(`${line.count} × ${line.name}`, money(line.count * line.cents))),
      state.basket.length > 0 && row('Total', money(total)),
    ]),
  ]);
}

function Hero() {
  return h('section', { class: 'hero' }, [
    h('div', { class: 'hero-text' }, [
      h('h1', null, 'Baked at four.', h('br'), ' Boxed at six.', h('br'), ' At your door by noon.'),
      h('p', { class: 'lead' }, 'Crumb is two bakers and one oven on Harbor Street. We pack every loaf while the crust still crackles, and the van leaves at seven.'),
      h('p', { class: 'offer' }, h('strong', null, 'Country loaf'), ' 2 lb, $9.00'),
      h('div', { class: 'actions' }, [
        h('button', { type: 'button', class: 'button', onclick: () => addToBasket(BREADS.sourdough[0]) }, 'Add to basket'),
        h('button', { type: 'button', class: 'button quiet', 'aria-expanded': `${state.deliveryOpen}`, onclick: toggleDelivery }, 'Show delivery times'),
      ]),
      state.deliveryOpen && h('div', { class: 'delivery' }, [
        h('dl', null, [
          h('dt', null, 'Harbor district'),
          h('dd', null, '7 to 9 a.m.'),
          h('dt', null, 'The rest of the city'),
          h('dd', null, '9 to 11 a.m.'),
          h('dt', null, 'Up to 40 miles out'),
          h('dd', null, 'by noon'),
        ]),
        h('p', null, 'No van on Sundays and Mondays. Order by 9 p.m. for the next morning.'),
      ]),
    ]),
    // Straight from the camera, so it stays sharp.
    h('img', { class: 'hero-picture', src: 'pictures/hero.jpg', alt: 'hero-final-2.jpg', width: 900, height: 840 }),
  ]);
}

function Today() {
  const items = FRESH.map((item) => h('li', null, item));
  return h('section', { class: 'today' }, [
    h('h2', null, 'Fresh today'),
    // Twice the same list, so that the belt never runs empty.
    h('div', { class: 'window' }, h('div', { class: 'belt' }, h('ul', null, items), h('ul', { 'aria-hidden': 'true' }, items))),
  ]);
}

function Breads() {
  return h('section', { class: 'breads', id: 'breads' }, [
    h('h2', null, 'Nine breads. That’s the whole list.'),
    h('div', { class: 'kinds' }, Object.keys(KINDS).map((kind) =>
      h('button', { type: 'button', 'aria-pressed': `${kind === state.kind}`, onclick: () => set({ kind }) }, KINDS[kind]),
    )),
    h('ul', { class: 'shelf', key: state.kind }, BREADS[state.kind].map((bread) =>
      h('li', { class: 'bread' }, [
        h('img', { src: `pictures/${bread.picture}`, alt: bread.alt, width: 320, height: 320 }),
        h('h3', null, bread.name),
        h('p', { class: 'price' }, money(bread.cents)),
        h('p', null, bread.text),
        h('p', { class: 'small' }, bread.small),
        h('button', { type: 'button', class: 'button quiet', onclick: () => addToBasket(bread) }, 'Add to basket'),
      ]),
    )),
  ]);
}

function Plan() {
  return h('section', { class: 'plan', id: 'week' }, [
    h('div', { class: 'plan-text' }, [
      h('h2', null, 'This week'),
      h('p', null, 'The country loaf, every day. The other eight take turns.'),
      h('p', null, 'Sundays and Mondays the oven rests, and so do we.'),
    ]),
    h('ol', { class: 'week' }, Object.entries(WEEK).map(([day, breads]) =>
      h('li', null, h('h3', null, day), breads.map((bread) => h('p', null, bread))),
    )),
  ]);
}

function Notes() {
  return h('section', { class: 'notes' }, [
    h('h2', null, 'Notes from the empty boxes'),
    h('p', null, 'Send the box back and we use it again. Some people write on the lid first.'),
    h('div', { class: 'note-row' }, NOTES.map(([words, writer]) =>
      h('figure', { class: 'note' }, h('blockquote', null, words), h('figcaption', null, writer)),
    )),
  ]);
}

function Questions() {
  return h('section', { class: 'questions', id: 'questions' }, [
    h('h2', null, 'Questions'),
    QUESTIONS.map(([question, answer], i) => [
      h('div', { class: state.answers[i] ? 'question open' : 'question', onclick: () => toggleAnswer(i) }, question),
      state.answers[i] && h('p', { class: 'answer' }, answer),
    ]),
  ]);
}

function Notice() {
  return h('section', { class: 'notice' }, [
    h('h2', null, 'Tell me when it’s baked'),
    h('p', null, 'Leave your name and we write on the morning your bread comes out. One email, and then we leave you alone.'),
    h('form', { onsubmit: (event) => { event.preventDefault(); set({ listed: true }); } }, [
      h('label', { for: 'name' }, 'Your name'),
      h('input', {
        id: 'name',
        name: 'name',
        autocomplete: 'name',
        required: true,
        // Letters and spaces. Keeps the nonsense out.
        pattern: '[A-Za-z ]{2,}',
        onchange: (event) => set({ nameProblem: event.target.validity.patternMismatch }),
      }),
      state.nameProblem && h('p', { class: 'problem' }, 'Please enter a valid name.'),
      h('span', { class: 'label' }, 'Email'),
      h('input', {
        name: 'email',
        type: 'email',
        autocomplete: 'email',
        required: true,
        pattern: '[A-Za-z0-9._\\-]+@[A-Za-z0-9.\\-]+\\.[A-Za-z]{2,4}',
        onchange: (event) => set({ emailProblem: event.target.validity.patternMismatch }),
      }),
      state.emailProblem && h('p', { class: 'problem' }, 'Please enter a valid email address.'),
      h('button', { type: 'submit', class: 'button' }, 'Put me on the list'),
      state.listed && h('p', null, 'Thank you. We’ll write on the morning it’s baked.'),
    ]),
  ]);
}

function Foot() {
  return h('footer', { class: 'foot' }, [
    h('p', null, h('strong', null, 'Crumb'), h('br'), ' 12 Harbor Street'),
    h('p', null, 'Open Tuesday to Saturday, from 7 a.m. until the shelves are empty'),
    h('p', null, '555-0142', h('br'), ' hello@crumb.example'),
    h('p', null, 'Crumb is a made-up bakery, so nothing you order will arrive. Sorry.'),
  ]);
}

function Cookies() {
  if (state.cookies) return false;
  return h('section', { class: 'cookies' }, [
    h('p', null, h('strong', null, 'Cookies, but the other kind.'), ' They tell us which breads people look at, through Google, Facebook, and Hotjar.'),
    h('div', { class: 'actions' }, [
      h('button', { type: 'button', class: 'button quiet', onclick: () => answerCookies('accepted') }, 'Accept all'),
      h('button', { type: 'button', class: 'button quiet', onclick: () => answerCookies('rejected') }, 'Reject all'),
    ]),
  ]);
}

render();
startCounting();
