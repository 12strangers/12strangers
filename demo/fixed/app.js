// Crumb, repaired. The page is complete without this file: it only adds comfort.

const find = (id) => document.getElementById(id);

// Buttons that open and close something: the basket, the delivery times, the questions.
for (const button of document.querySelectorAll('[aria-expanded]')) {
  button.addEventListener('click', () => {
    const open = button.getAttribute('aria-expanded') !== 'true';
    button.setAttribute('aria-expanded', open);
    find(button.getAttribute('aria-controls')).hidden = !open;
    // Fix 2: open first, count later, and only if an ad blocker let the counter in.
    if (open && button.dataset.track) {
      window.fbq?.('track', 'ViewContent', { content_name: button.dataset.track });
    }
  });
}

// Sourdough, rye or sweet.
const kinds = document.querySelectorAll('[data-shelf]');
for (const kind of kinds) {
  kind.addEventListener('click', () => {
    for (const other of kinds) {
      other.setAttribute('aria-pressed', other === kind);
      find(other.dataset.shelf).hidden = other !== kind;
    }
  });
}

// The basket.
const basket = new Map();
const money = (cents) => `$${(cents / 100).toFixed(2)}`;

for (const button of document.querySelectorAll('[data-name]')) {
  button.addEventListener('click', () => {
    const { name, cents } = button.dataset;
    const line = basket.get(name) ?? { count: 0, cents: Number(cents) };
    line.count += 1;
    basket.set(name, line);
    showBasket();
  });
}

function showBasket() {
  let count = 0;
  let total = 0;
  const rows = [];
  for (const [name, line] of basket) {
    count += line.count;
    total += line.count * line.cents;
    rows.push(row(`${line.count} × ${name}`, money(line.count * line.cents)));
  }
  // Fix 1: give whole elements new text and never touch the text inside them. The browser's
  // translation puts elements of its own in there.
  find('basket-text').textContent = `${count} ${count === 1 ? 'item' : 'items'}, ${money(total)}`;
  find('basket-count').textContent = count;
  find('basket-list').replaceChildren(...rows, row('Total', money(total)));
}

function row(...texts) {
  const item = document.createElement('li');
  for (const text of texts) {
    const cell = document.createElement('span');
    cell.textContent = text;
    item.append(cell);
  }
  return item;
}

// Cookies. The answer is kept in the browser, unless the browser keeps nothing at all.
const answers = {
  read() {
    try {
      return localStorage.getItem('cookies');
    } catch {
      return null;
    }
  },
  save(answer) {
    try {
      localStorage.setItem('cookies', answer);
    } catch {
      // Then we ask again next time.
    }
  },
};

function follow(answer) {
  find('cookies').hidden = answer !== null;
  // Fix 3: only a yes is a yes.
  if (answer === 'yes') startCounting();
}

for (const button of document.querySelectorAll('[data-cookies]')) {
  button.addEventListener('click', () => {
    answers.save(button.dataset.cookies);
    follow(button.dataset.cookies);
  });
}

follow(answers.read());

function startCounting() {
  load('https://www.googletagmanager.com/gtag/js?id=G-CRUMB00000');
  load('https://static.hotjar.com/c/hotjar-1.js?sv=6');
  load('https://connect.facebook.net/en_US/fbevents.js', () => {
    window.fbq('init', '000000000000000');
    window.fbq('track', 'PageView');
  });
}

function load(address, whenLoaded = null) {
  const script = document.createElement('script');
  script.src = address;
  script.onload = whenLoaded;
  document.head.append(script);
}

// The order notice. This demo has no kitchen behind it, so nothing is sent.
find('notice').addEventListener('submit', (event) => {
  event.preventDefault();
  find('notice-done').textContent = 'Thank you. We’ll write on the morning it’s baked.';
});
