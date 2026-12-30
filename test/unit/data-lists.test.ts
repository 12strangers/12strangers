import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { anyOf } from '../../src/core/words.ts';
import { CLOSE } from '../../src/data/close.ts';
import * as consent from '../../src/data/consent.ts';
import { OFF_LIMITS } from '../../src/data/denied.ts';
import * as errors from '../../src/data/errors.ts';
import * as fields from '../../src/data/fields.ts';
import { CAPTCHA_URL, FIREWALLED_HOSTS } from '../../src/data/firewall.ts';
import { EMAILS, NAMES, PHONES, PLAIN, PLAIN_PHONES } from '../../src/data/people.ts';

const { ACCEPT, REJECT, SETTINGS } = consent;

/** The same flags as in the page. */
const denied = new RegExp(OFF_LIMITS.names, 'iu');
const icon = new RegExp(OFF_LIMITS.icons, 'iu');
const pressed = (names: string[]): string[] => names.filter((name) => !denied.test(name));
const leftAlone = (names: string[]): string[] => names.filter((name) => denied.test(name));

describe('lists of words', () => {
  const { KNOWN_BANNERS, CONSENT_FRAMES: _, ...phrases } = consent;
  const lists = Object.entries({ ...phrases, ...errors, ...fields });

  it('are patterns that every browser understands, and none of them fits everything', () => {
    for (const [name, list] of [...lists, ['CLOSE', CLOSE] as const]) {
      const pattern = new RegExp(typeof list === 'string' ? list : anyOf(list), 'iu');
      for (const text of ['', ' ', '§', '-']) assert.ok(!pattern.test(text), `${name} fits "${text}"`);
    }
  });

  it('have every phrase once, the way people write it', () => {
    for (const [name, list] of lists) {
      if (typeof list === 'string') continue;
      const spellings = list.map((phrase) => phrase.toLowerCase());
      const twice = spellings.filter((phrase, i) => spellings.indexOf(phrase) !== i);
      assert.deepEqual(twice, [], name);
      assert.deepEqual(
        list.filter((phrase) => phrase !== phrase.trim() || /\s\s|^$/.test(phrase)),
        [],
        name,
      );
    }
    assert.equal(new Set(KNOWN_BANNERS).size, KNOWN_BANNERS.length);
  });

  it('do not mind which apostrophe somebody types', () => {
    const pattern = new RegExp(anyOf(["can't load", 'l’erreur']), 'u');
    for (const text of ["we can't load it", 'we can’t load it', "l'erreur", 'l’erreur']) assert.match(text, pattern);
  });
});

describe('controls that are never pressed', () => {
  it('leaves alone what costs money', () => {
    const names = ['Buy now', 'Buy', 'Pay', 'Pay €12.50', 'PAY NOW', 'Place order', 'Place your order', 'Checkout'];
    const others = [
      'Jetzt kaufen',
      'Zahlungspflichtig bestellen',
      'Zur Kasse',
      'Payer',
      'Acheter',
      'Comprar',
      'Acquista',
    ];
    const more = ['Купить', 'شراء', '購入する', '今すぐ購入', '立即购买', '立即購買', '去支付', '결제하기', '구매하기'];
    assert.deepEqual(pressed([...names, ...others, ...more]), []);
  });

  it('leaves alone what cannot be undone', () => {
    const names = ['Delete account', 'Delete', '🗑 Delete', 'Remove item', 'Close my account', 'Cancel my subscription'];
    const others = ['Konto löschen', 'Kündigen', 'Supprimer', 'Supprimer mon compte', 'Eliminar cuenta', 'Elimina'];
    const more = ['Удалить аккаунт', 'حذف', 'アカウントを削除', '删除账户', '刪除帳號', '삭제하기'];
    assert.deepEqual(pressed([...names, ...others, ...more]), []);
  });

  it('leaves alone what ends the visit', () => {
    const names = ['Log out', 'Logout', 'Log-out', 'Log off', 'Sign out', 'Sign off', 'Signout'];
    const others = ['Abmelden', 'Ausloggen', 'Déconnexion', 'Se déconnecter', 'Cerrar sesión', 'Sair', 'Uitloggen'];
    const more = ['Выйти', 'تسجيل الخروج', 'ログアウトする', '退出登录', '登出', '로그아웃'];
    assert.deepEqual(pressed([...names, ...others, ...more]), []);
  });

  it('leaves alone what reaches other people', () => {
    const names = ['Send', 'Send message', 'Submit', 'Post', 'Post comment', 'Publish', 'Call us', 'Donate'];
    const others = ['Absenden', 'Nachricht senden', 'Envoyer', 'Enviar mensaje', 'Invia', 'Verzenden'];
    const more = ['Отправить', 'إرسال', '送信する', '发送消息', '메시지 보내기'];
    assert.deepEqual(pressed([...names, ...others, ...more]), []);
  });

  it('presses everything else', () => {
    const names = [
      'Show details',
      'Menu',
      'Open menu',
      'Next',
      'Read more',
      'Opening hours',
      'Order',
      'Search',
      'Dark',
    ];
    const alike = ['Payment methods', 'Compositor', 'Postcards', 'Recall', 'Sender', 'Undeleted', 'Calls and texts'];
    const others = ['Mehr anzeigen', 'Speisekarte', 'Voir plus', 'Ver más', 'Mostra altro', 'Подробнее', 'المزيد'];
    const more = ['もっと見る', 'メニュー', '显示更多', '菜单', '더 보기', '메뉴'];
    assert.deepEqual(leftAlone([...names, ...alike, ...others, ...more, '']), []);
  });

  it('knows the most dangerous words in many languages', () => {
    const gone = [
      ...['Ta bort', 'Slett', 'Slet', 'Poista', 'Smazat', 'Vymazať', 'Törlés', 'Șterge', 'Şterge', 'Διαγραφή', 'Sil'],
      ...['Rimuovi', 'Effacer', 'Quitar', 'Remover', 'Verwijder', 'Wyczyść', 'Очистить', 'Изтриване', 'Избриши'],
      ...['Izbriši', 'Ištrinti', 'Dzēst', 'Kustuta', 'מחק', 'مسح', 'حذف کردن', 'हटाएं', 'মুছুন', 'Hapus', 'Padam', 'Xóa'],
      ...['ลบ', '清空', '初期化', '초기화', 'Clear history', 'Empty trash', 'Reset settings', 'Revoke access'],
    ];
    const costs = [
      ...['Köp', 'Kjøp', 'Køb', 'Osta', 'Koupit', 'Vásárlás', 'Cumpără', 'Αγορά', 'Mua ngay', 'ซื้อ', 'Beli', 'خرید'],
      ...['Ordina ora', 'Commander', 'Jetzt bestellen', 'Afrekenen', 'Kup teraz', 'Заказать', '下单', '注文する'],
      ...['Confirm order', 'Book now', 'Subscribe', 'Upgrade plan', 'Refund'],
    ];
    const ends = [
      ...['Logga ut', 'Logg ut', 'Log ud', 'Kirjaudu ulos', 'Odhlásit se', 'Odhlásiť', 'Kijelentkezés', 'Deconectare'],
      ...['Αποσύνδεση', 'התנתק', 'Đăng xuất', 'ออกจากระบบ', 'लॉग आउट', 'Keluar', 'Disconnetti', 'Afmelden', 'Çıkış'],
      ...['End session', 'Disable account', 'Leave team', 'Cancel booking', 'Konto schließen', 'Dar de baja', 'خروج'],
    ];
    assert.deepEqual(pressed([...gone, ...costs, ...ends]), []);
  });

  it('knows them in capitals and without accents, too', () => {
    const names = [
      'SUPPRIMER',
      'SE DECONNECTER',
      'Reinitialiser',
      'CERRAR SESION',
      'LÖSCHEN',
      'ΔΙΑΓΡΑΦΗ',
      'ODHLASIT SE',
    ];
    assert.deepEqual(pressed([...names, 'SİL', 'SIL', 'ÇIKIŞ', 'TEMİZLE', 'УДАЛИТЬ']), []);
  });

  it('does not take a short word for another one without its accents', () => {
    assert.deepEqual(leftAlone(['GUI', 'Kop', 'Ode to joy', 'Total']), []);
  });

  it('lets people accept and decline what other people ask for', () => {
    assert.deepEqual(
      pressed(['Accept request', 'Reject request', 'Accept this friend request', 'Decline invitation']),
      [],
    );
  });

  it('never keeps us from answering a cookie banner', () => {
    assert.deepEqual(leftAlone([...REJECT, ...ACCEPT, ...SETTINGS]), []);
    assert.deepEqual(leftAlone(['Confirm my choices', 'Save preferences', 'Save and close']), []);
  });

  it('knows the usual names of icons', () => {
    const html = (name: string): string => `<button class="btn ${name}"><svg></svg></button>`;
    for (const name of [
      'icon-delete',
      'fa-trash-o',
      'bi bi-trash3',
      'lucide-trash-2',
      'fa-sign-out',
      'log-out',
      'btn-pay',
    ])
      assert.match(html(name), icon, name);
    for (const name of ['icon-menu', 'binding', 'combine', 'display', 'payload', 'chevron', 'mdi-magnify', 'exited'])
      assert.doesNotMatch(html(name), icon, name);
  });

  it('has no empty word', () => {
    // An empty word between two bars would match everything.
    for (const list of Object.values(OFF_LIMITS)) assert.doesNotMatch(list, /\|\||\(\||\|\)(?![?*])|\|$/);
    assert.doesNotMatch('', denied);
    assert.doesNotMatch('', icon);
  });

  it('answers quickly, however long the name is', () => {
    const started = performance.now();
    for (const piece of ['cancel ', 'sign ', 'close my ', 'accept a', 'a ', '削', 'log-'])
      denied.test(piece.repeat(20_000));
    const took = performance.now() - started;
    assert.ok(took < 1000, `${Math.round(took)} ms`);
  });
});

describe('the strict network', () => {
  const isOut = (host: string): boolean => FIREWALLED_HOSTS.some((one) => host === one || host.endsWith(`.${one}`));

  it('blocks Google, video and social sites', () => {
    for (const host of [
      'fonts.googleapis.com',
      'fonts.gstatic.com',
      'www.google.com',
      'www.youtube.com',
      'www.youtube-nocookie.com',
      'i.ytimg.com',
      'player.vimeo.com',
      'connect.facebook.net',
      'www.instagram.com',
      'x.com',
      'platform.twitter.com',
    ])
      assert.ok(isOut(host), host);
  });

  it('does not block what is not on the list', () => {
    for (const host of [
      // Google offers this address for networks like this one.
      'www.recaptcha.net',
      'netflix.com',
      'cdn.jsdelivr.net',
      'challenges.cloudflare.com',
      'js.stripe.com',
      'google.bakery.example',
    ])
      assert.ok(!isOut(host), host);
  });

  it('has every host once, in lower case and without an address around it', () => {
    assert.deepEqual(FIREWALLED_HOSTS, [...new Set(FIREWALLED_HOSTS)]);
    for (const host of FIREWALLED_HOSTS) {
      assert.match(host, /^[a-z\d-]+(\.[a-z\d-]+)+$/, host);
      assert.ok(!FIREWALLED_HOSTS.some((other) => host.endsWith(`.${other}`)), `${host} is already covered`);
    }
  });

  it('knows a captcha that cannot load here', () => {
    assert.match('https://www.google.com/recaptcha/api.js?render=explicit', CAPTCHA_URL);
    assert.match('https://www.gstatic.com/recaptcha/releases/a/recaptcha__en.js', CAPTCHA_URL);
    assert.doesNotMatch('https://www.recaptcha.net/recaptcha/api.js', CAPTCHA_URL);
    assert.doesNotMatch('https://www.google.com/maps/embed', CAPTCHA_URL);
    assert.doesNotMatch('https://bakery.example/?next=https://www.google.com/recaptcha/', CAPTCHA_URL);
    // Every captcha address is really out of reach.
    for (const host of ['www.google.com', 'www.gstatic.com']) assert.ok(isOut(host), host);
  });
});

describe('invented people', () => {
  it('has every value once, and no empty one', () => {
    for (const list of [NAMES, EMAILS, PHONES, PLAIN_PHONES, Object.values(PLAIN)]) {
      assert.deepEqual(list, [...new Set(list)]);
      for (const value of list) assert.equal(value, value.trim());
      assert.ok(list.every((value) => value.length > 0));
    }
  });

  it('tries the names that forms get wrong', () => {
    const has = (what: RegExp): boolean => NAMES.some((name) => what.test(name));
    assert.ok(has(/'/), 'a straight apostrophe');
    assert.ok(has(/\u2019/), 'the apostrophe that phones type');
    assert.ok(has(/-/), 'a hyphen');
    assert.ok(has(/^.{1,2}$/), 'a short name');
    assert.ok(has(/\p{Script=Han}/u), 'Chinese');
    assert.ok(has(/\p{Script=Arabic}/u), 'Arabic');
    assert.ok(has(/[\u00c0-\u1eff]/), 'Latin letters with marks');
    assert.match(PLAIN.name, /^[A-Za-z]+ [A-Za-z]+$/);
  });

  it('only uses email addresses that a browser accepts', () => {
    // The pattern that the HTML standard gives for <input type="email">.
    const valid =
      /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
    for (const email of [PLAIN.email, ...EMAILS]) assert.match(email, valid);
  });

  it('only uses phone numbers that belong to nobody', () => {
    // +1 202 555 0100 to 0199, and +44 20 7946 0000 to 0999.
    for (const phone of PLAIN_PHONES) assert.match(phone.replace(/\D/g, ''), /^1?20255501\d\d$/, phone);
    for (const phone of PHONES) assert.match(phone.replace(/\D/g, ''), /^(00)?442079460\d{3}$/, phone);
  });
});
