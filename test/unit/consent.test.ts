import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { runInNewContext } from 'node:vm';
import type { Frame, Page } from 'playwright-core';
import { answerBanner, findBanner, pressInBanner } from '../../src/core/consent.ts';
import type { TargetRef } from '../../src/core/types.ts';
import { norm } from '../../src/core/words.ts';
import { ACCEPT, COOKIES, GLUE, KNOWN_BANNERS, REJECT, SETTINGS, TOPIC } from '../../src/data/consent.ts';

const target = (name: string): TargetRef => ({ selector: `#${name.toLowerCase()}`, role: 'button', name });
const BANNER = {
  root: '#cookies',
  text: 'We use cookies.',
  accept: target('Accept'),
  reject: target('Reject'),
  covers: 0.2,
};

interface Room {
  url?: string;
  /** What is found in this frame, one answer after the other. The last one stays. */
  shows?: (Partial<typeof BANNER> | undefined)[];
  /** The frame is gone when somebody looks at it. */
  gone?: boolean;
  /** Why the button cannot be pressed calmly: it never stands still, or something lies on top of it. */
  trouble?: 'moves' | 'covered';
  /** What the button is called by the time somebody presses it. */
  nowCalled?: string;
}

/** A page made of frames. Finding the banner itself needs a browser and is tested there. */
function pretendPage(...rooms: Room[]) {
  const pressed: string[] = [];
  const looked: string[] = [];
  const frames = rooms.map(({ url = 'https://bakery.example/', shows = [undefined], gone, trouble, nowCalled }) => {
    const answers = [...shows];
    const button = ({ selector }: TargetRef) => ({
      click: async ({ force }: { force?: boolean }) => {
        if (trouble && !force) throw new Error('Timeout 2500ms exceeded.');
        if (trouble !== 'covered') pressed.push(selector);
      },
      // The guard that makes sure that a forced click hits nothing else.
      evaluateHandle: async () => ({ evaluate: async () => trouble !== 'covered' }),
    });
    return {
      url: () => url,
      evaluate: async (_: unknown, words?: unknown) => {
        if (gone) throw new Error('Frame was detached');
        if (words === undefined) return true; // The kit is there.
        looked.push(url);
        return answers.length > 1 ? answers.shift() : answers[0];
      },
      evaluateHandle: async (work: unknown, wanted: TargetRef) => {
        const kit = { find: () => wanted, roleOf: () => 'button', nameOf: () => nowCalled ?? wanted.name };
        const found = runInNewContext(`(${work})`, { window: { __12strangers: kit } })(wanted);
        return { asElement: () => (found ? button(wanted) : null) };
      },
    } as unknown as Frame;
  });
  const page = { mainFrame: () => frames[0], frames: () => frames, waitForTimeout: async () => undefined };
  return { page: page as unknown as Page, frames, pressed, looked };
}

describe('findBanner', () => {
  it('says which frame the banner is in', async () => {
    const { page, frames } = pretendPage({ shows: [BANNER] });
    assert.deepEqual(await findBanner(page), { ...BANNER, frame: frames[0] });
  });

  it('looks into the frames of consent tools, but not into every advert', async () => {
    const { page, frames, looked } = pretendPage(
      {},
      { url: 'https://ads.example/banner.html', shows: [BANNER] },
      { url: 'https://cdn.privacy-mgmt.com/index.html?message_id=1', shows: [BANNER] },
    );
    assert.equal((await findBanner(page))?.frame, frames[2]);
    assert.deepEqual(looked, ['https://bakery.example/', 'https://cdn.privacy-mgmt.com/index.html?message_id=1']);
  });

  it('goes on when a frame disappears', async () => {
    const url = 'https://cdn.privacy-mgmt.com/index.html';
    const { page, frames } = pretendPage({}, { url, gone: true }, { url, shows: [BANNER] });
    assert.equal((await findBanner(page))?.frame, frames[2]);
  });

  it('does not spend its time on a page with a hundred frames', async () => {
    const url = 'https://cdn.privacy-mgmt.com/index.html';
    const { page, looked } = pretendPage({}, ...Array.from({ length: 100 }, () => ({ url })));
    assert.equal(await findBanner(page), undefined);
    assert.ok(looked.length <= 6, String(looked.length));
  });
});

describe('answerBanner', () => {
  it('does nothing on a page that does not ask', async () => {
    const { page, pressed } = pretendPage({});
    assert.deepEqual(await answerBanner(page, 'accept'), { asked: false });
    assert.deepEqual(pressed, []);
  });

  it('presses the button that fits the answer', async () => {
    for (const [choice, button] of [
      ['accept', '#accept'],
      ['decline', '#reject'],
    ] as const) {
      const { page, pressed } = pretendPage({ shows: [BANNER, undefined] });
      assert.deepEqual(await answerBanner(page, choice), { asked: true });
      assert.deepEqual(pressed, [button]);
    }
  });

  it('never says yes when it was told to say no', async () => {
    const { reject: _, ...onlyYes } = BANNER;
    const { page, frames, pressed } = pretendPage({ shows: [onlyYes] });
    assert.deepEqual(await answerBanner(page, 'decline'), { asked: true, left: { ...onlyYes, frame: frames[0] } });
    assert.deepEqual(pressed, []);
  });

  it('leaves the banner alone when it was told to ignore it', async () => {
    const { page, frames, pressed } = pretendPage({ shows: [BANNER] });
    assert.deepEqual(await answerBanner(page, 'ignore'), { asked: true, left: { ...BANNER, frame: frames[0] } });
    assert.deepEqual(pressed, []);
  });

  it('says so when the banner is still there', async () => {
    const stays = pretendPage({ shows: [BANNER] });
    assert.equal((await answerBanner(stays.page, 'accept')).left?.root, '#cookies');
    const stuck = pretendPage({ shows: [BANNER, undefined], trouble: 'covered' });
    assert.equal((await answerBanner(stuck.page, 'accept')).left?.root, '#cookies');
  });
});

describe('pressInBanner', () => {
  const press = async (room: Room) => {
    const { frames, pressed } = pretendPage(room);
    const [frame] = frames;
    assert.ok(frame);
    return { result: await pressInBanner({ ...BANNER, frame }, BANNER.reject), pressed };
  };

  it('presses the button that was meant', async () => {
    assert.deepEqual(await press({}), { result: 'pressed', pressed: ['#reject'] });
  });

  it('presses nothing when another button has taken its place', async () => {
    assert.deepEqual(await press({ nowCalled: 'Delete my account' }), { result: 'lost', pressed: [] });
  });

  it('presses a button that never stands still', async () => {
    assert.deepEqual(await press({ trouble: 'moves' }), { result: 'pressed', pressed: ['#reject'] });
  });

  it('notices when something lies on top of the button', async () => {
    assert.deepEqual(await press({ trouble: 'covered' }), { result: 'covered', pressed: [] });
  });
});

/**
 * What the search makes of a banner with these buttons. It runs the real search on a page of one box,
 * which belongs to a well-known consent tool or could be anything.
 */
async function answersOf(labels: string[], says = 'We use cookies.', isKnown = false, position = 'static') {
  const buttons = labels.map((name) => ({ name, localName: 'button', matches: () => true }));
  const box = { left: 0, right: 100, top: 80, bottom: 100 };
  const banner = {
    innerText: says,
    parentElement: null,
    querySelectorAll: () => buttons,
    getBoundingClientRect: () => box,
    matches: () => false,
    getAttribute: () => null,
    contains: () => false,
  };
  const kit = {
    norm,
    all: (selector: string) => (isKnown || !KNOWN_BANNERS.includes(selector) ? [banner] : []),
    isVisible: () => true,
    isOffLimits: ({ name }: { name: string }, { names }: { names: string }) => new RegExp(names, 'iu').test(name),
    nameOf: ({ name }: { name: string }) => name,
    roleOf: () => 'button',
    pathOf: () => '#here',
    tagOf: () => '<button>',
  };
  const world = {
    window: { __12strangers: kit },
    document: {},
    innerWidth: 100,
    innerHeight: 100,
    getComputedStyle: () => ({ position }),
  };
  const evaluate = async (work: unknown, words?: unknown) =>
    words === undefined ? true : runInNewContext(`(${work})`, world)(words);
  const frame = { url: () => 'https://bakery.example/', evaluate };
  const page = { mainFrame: () => frame, frames: () => [frame] } as unknown as Page;
  const found = await findBanner(page);
  return (
    found && {
      yes: found.accept?.name,
      no: found.reject?.name,
      more: found.settings?.name,
      ...(found.unclear ? { unclear: found.unclear.name } : {}),
    }
  );
}

const NO = {
  en: ['Reject all cookies', 'Deny optional cookies', 'I disagree', 'I do not agree', "Don't allow", 'No, thanks'],
  'en, only some': [
    'Accept necessary cookies',
    'Accept only essential cookies',
    'Allow essential cookies',
    'Use necessary cookies only',
    'Continue without accepting →',
    'Only what is needed',
    'Just the essentials',
  ],
  'nothing but a no': ['No', 'Nein', 'Non', 'Não', 'Όχι', 'Hayır', 'Нет', 'لا', 'いいえ', '아니요', 'Không', 'ไม่'],
  de: ['Alle Cookies ablehnen', 'Cookies ablehnen', 'Nicht akzeptieren', 'Nein, danke', 'Ich stimme nicht zu'],
  'de, only some': ['Nur unbedingt erforderliche Cookies', 'Notwendige Cookies akzeptieren', 'Nur essenzielle Cookies'],
  fr: ['Refuser les cookies', 'Je refuse', "Je n'accepte pas", 'Ne pas accepter', 'Continuer sans accepter'],
  'fr, only some': ['Uniquement les cookies nécessaires', 'Accepter uniquement les cookies nécessaires'],
  es: ['Rechazar cookies', 'No aceptar', 'No acepto', 'Solo cookies necesarias', 'Aceptar solo las necesarias'],
  it: ['Rifiuta i cookie', 'Non accetto', 'Non accettare', 'Solo cookie necessari', 'Accetta solo i necessari'],
  pt: ['Recusar cookies', 'Não aceitar', 'Não aceito', 'Apenas cookies necessários'],
  nl: ['Alle cookies weigeren', 'Niet accepteren', 'Alleen noodzakelijke cookies'],
  pl: ['Odrzuć wszystkie', 'Nie zgadzam się', 'Nie akceptuję', 'Tylko niezbędne pliki cookie'],
  cs: ['Odmítnout vše', 'Nesouhlasím', 'Pouze nezbytné'],
  hu: ['Összes elutasítása', 'Nem fogadom el'],
  ro: ['Respinge tot', 'Nu accept', 'Nu sunt de acord'],
  sv: ['Avvisa alla', 'Acceptera inte', 'Endast nödvändiga'],
  da: ['Afvis alle', 'Accepter ikke', 'Kun nødvendige'],
  no: ['Avvis alle', 'Godta ikke', 'Bare nødvendige'],
  fi: ['Hylkää kaikki', 'En hyväksy', 'Vain välttämättömät'],
  el: ['Απόρριψη όλων', 'Μη αποδοχή', 'Δεν αποδέχομαι'],
  tr: ['Tümünü reddet', 'Kabul etmiyorum'],
  ru: ['Отклонить все', 'Не согласен', 'Не принимать'],
  uk: ['Відхилити все', 'Не погоджуюсь'],
  bg: ['Отказ', 'Не приемам'],
  ar: ['رفض الكل', 'لا أوافق', 'غير موافق', 'عدم القبول'],
  he: ['דחיית הכל', 'לא מסכים'],
  ja: ['すべて拒否', '同意しない', '許可しない', '必要なCookieのみ許可'],
  zh: ['拒绝所有', '不同意', '不接受', '仅接受必要的 Cookie'],
  ko: ['모두 거부', '동의하지 않음', '동의 안 함'],
  id: ['Tolak semua', 'Tidak setuju'],
  vi: ['Từ chối tất cả', 'Không đồng ý', 'Không chấp nhận'],
  th: ['ปฏิเสธทั้งหมด', 'ไม่ยอมรับ'],
  fa: [
    'خیر',
    'رد همه',
    'همه کوکی‌ها را رد کنید',
    'نمی‌پذیرم',
    'نمی پذیرم',
    'نمي‌پذيرم',
    'نمیپذیرم',
    'قبول نمی‌کنم',
    'قبول نمیکنم',
    'عدم پذیرش',
    'ادامه بدون پذیرش',
    'بدون پذیرش ادامه دهید',
    'ادامه بدون قبول کردن',
    'موافق نیستم',
    'فقط کوکی‌های ضروری',
    'پذیرش کوکی‌های ضروری',
  ],
  hi: [
    'नहीं',
    'सभी को अस्वीकार करें',
    'सभी कुकीज़ को अस्वीकार करें',
    'स्वीकार न करें',
    'स्वीकार किए बिना जारी रखें',
    'बिना स्वीकार किए जारी रखें',
    'बिना सहमति के जारी रखें',
    'मैं सहमत नहीं हूँ',
    'मैं स्वीकार नहीं करता हूँ',
    'केवल आवश्यक कुकीज़',
    'सिर्फ़ ज़रूरी कुकीज़',
    'ज़रूरी कुकीज़ स्वीकार करें',
  ],
  ur: [
    'نہیں',
    'سبھی کو مسترد کریں',
    'تمام کوکیز کو رد کریں',
    'قبول نہ کریں',
    'قبول کیے بغیر جاری رکھیں',
    'بغیر قبول کیے جاری رکھیں',
    'میں قبول نہیں کرتا',
    'میں متفق نہیں ہوں',
    'تمام كوكيز مسترد كريں',
    'صرف ضروری کوکیز',
    'لازمی کوکیز قبول کریں',
  ],
  bn: [
    'না',
    'সব প্রত্যাখ্যান করুন',
    'সমস্ত কুকি প্রত্যাখ্যান করুন',
    'গ্রহণ করবেন না',
    'গ্রহণ না করে চালিয়ে যান',
    'আমি গ্রহণ করি না',
    'আমি সম্মত নই',
    'আমি একমত না',
    'আমি অসম্মত',
    'শুধু প্রয়োজনীয় কুকি',
    'প্রয়োজনীয় কুকি গ্রহণ করুন',
  ],
};

const YES = {
  en: ['Accept all cookies', 'I agree', 'Yes, I accept', 'OK', 'Got it!', 'Accept & continue', 'Okay, understood'],
  'en, with a not in it': ['Accept non-essential cookies', 'Accept and do not show this again'],
  'nothing but a yes': ['Yes', 'Ja', 'Oui', 'Sí', 'Kyllä', 'Да', 'نعم', 'はい', '예', 'Có'],
  de: ['Alle Cookies akzeptieren', 'Cookies akzeptieren', 'Ich stimme zu', 'Ich bin einverstanden', 'Alle zulassen'],
  fr: ['Tout accepter', 'Accepter les cookies', "J'accepte"],
  es: ['Aceptar todas las cookies', 'Acepto'],
  it: ['Accetta tutti i cookie', 'Accetto'],
  pt: ['Aceitar todos os cookies', 'Aceito'],
  nl: ['Alle cookies accepteren', 'Akkoord'],
  pl: ['Akceptuj wszystkie', 'Zgadzam się', 'Akceptuję'],
  cs: ['Přijmout vše', 'Souhlasím'],
  hu: ['Összes elfogadása', 'Elfogadom'],
  ro: ['Accept toate cookie-urile'],
  sv: ['Acceptera alla cookies'],
  da: ['Accepter alle', 'Tillad alle cookies'],
  no: ['Godta alle'],
  fi: ['Hyväksy kaikki evästeet'],
  el: ['Αποδοχή όλων'],
  tr: ['Tümünü kabul et'],
  ru: ['Принять все', 'Согласен'],
  uk: ['Прийняти всі'],
  bg: ['Приемам'],
  ar: ['قبول الكل', 'موافق'],
  he: ['אישור'],
  ja: ['同意する', 'すべて許可'],
  zh: ['同意', '接受所有 Cookie'],
  ko: ['모두 동의', '동의합니다'],
  id: ['Terima semua'],
  vi: ['Đồng ý'],
  th: ['ยอมรับทั้งหมด'],
  fa: ['بله', 'پذیرش همه', 'همه کوکی‌ها را می‌پذیرم', 'قبول می‌کنم', 'موافقم', 'پذیرش کوکی‌های غیرضروری'],
  hi: ['हाँ', 'सभी को स्वीकार करें', 'सभी कुकीज़ स्वीकार करें और जारी रखें', 'मैं सहमत हूँ', 'अनुमति दें', 'अनावश्यक कुकीज़ स्वीकार करें'],
  ur: ['ہاں', 'سب کو قبول کریں', 'تمام کوکیز کو قبول کریں', 'میں متفق ہوں', 'اجازت دیں', 'غیر ضروری کوکیز قبول کریں'],
  bn: ['হ্যাঁ', 'সব গ্রহণ করুন', 'সমস্ত কুকি গ্রহণ করুন', 'সব মেনে নিন', 'আমি সম্মত', 'অনুমতি দিন', 'অপ্রয়োজনীয় কুকি গ্রহণ করুন'],
};

describe('the buttons of a banner', () => {
  const wrongOnes = async (labels: string[], answer: 'yes' | 'no'): Promise<string[]> => {
    const wrong: string[] = [];
    for (const label of labels)
      for (const isKnown of [true, false])
        if ((await answersOf([label], 'We use cookies.', isKnown))?.[answer] !== label) wrong.push(label);
    return wrong;
  };

  for (const [language, labels] of Object.entries(NO))
    it(`knows a no when it sees one (${language})`, async () => assert.deepEqual(await wrongOnes(labels, 'no'), []));

  for (const [language, labels] of Object.entries(YES))
    it(`knows a yes when it sees one (${language})`, async () => assert.deepEqual(await wrongOnes(labels, 'yes'), []));

  it('does not mind words that change nothing about the answer', async () => {
    const yes = ['Accept all and visit the site', 'Yes, I’m happy to accept all cookies', 'Accept and proceed'];
    const more = ['Alle akzeptieren & schließen', 'Tout accepter et fermer', 'Aceptar y cerrar', 'Accetta e chiudi'];
    const others = [
      'Akceptuję i przechodzę do serwisu',
      'Souhlasím a pokračovat',
      'Принять все и закрыть',
      'قبول ومتابعة',
    ];
    assert.deepEqual(
      await wrongOnes(
        [...yes, ...more, ...others, 'すべて同意して閉じる', '全部接受并继续', '모두 동의하고 계속'],
        'yes',
      ),
      [],
    );
    const no = [
      'Reject all and close',
      'Alle ablehnen und schließen',
      'Refuser et continuer',
      'Rifiuta tutti e chiudi',
    ];
    assert.deepEqual(await wrongOnes([...no, 'Відхилити всі й закрити', '拒绝并关闭'], 'no'), []);
  });

  it('does not take more than necessary for a no', async () => {
    for (const label of [
      'Accept nonessential cookies',
      'Accept non-essential cookies',
      'Accept necessary and optional cookies',
      'Accept unnecessary cookies',
      'Accept only necessary and analytics cookies',
      'پذیرش کوکی‌های ضروری و اختیاری',
      'پذیرش کوکی‌های ضروری و غیرضروری',
      'قبول کوکی‌های غیر‌ضروری',
      'आवश्यक और वैकल्पिक कुकीज़ स्वीकार करें',
      'केवल आवश्यक और विश्लेषणात्मक कुकीज़ स्वीकार करें',
      'गैर-ज़रूरी कुकीज़ स्वीकार करें',
      'ضروری اور اختیاری کوکیز قبول کریں',
      'ضروری اور غیر ضروری کوکیز قبول کریں',
      'প্রয়োজনীয় ও ঐচ্ছিক কুকি গ্রহণ করুন',
      'প্রয়োজনীয় ও অপ্রয়োজনীয় কুকি গ্রহণ করুন',
    ]) {
      const found = await answersOf([label, 'Reject all'], 'We use cookies.', true);
      assert.deepEqual([found?.yes, found?.no], [label, 'Reject all'], label);
      assert.equal((await answersOf([label, 'Reject all']))?.no, 'Reject all', label);
    }
  });

  it('does not say yes to something else', async () => {
    const about = 'We use cookies. Jane Example asks us to erase all of her orders.';
    const wrong: string[] = [];
    for (const label of [
      ...[
        'Accept request',
        'Accept the offer',
        'Agree to the transfer',
        'Allow access',
        'Allow Jane',
        'I agree to pay',
      ],
      ...['Reject request', 'Deny access', 'Refuse the order', 'Accept order 4711', 'Yes, erase', 'Ok, drop it'],
      ...[
        'Anfrage akzeptieren',
        'Bestellung ablehnen',
        'Accepter la demande',
        'Aceptar solicitud',
        'Rifiuta richiesta',
      ],
      ...[
        'Принять заявку',
        'قبول الطلب',
        '接受请求',
        'リクエストを許可',
        '요청 수락',
        'ยอมรับคำขอ',
        'Chấp nhận yêu cầu',
      ],
      ...['پذیرش درخواست', 'अनुरोध स्वीकार करें', 'درخواست قبول کریں', 'অনুরোধ গ্রহণ করুন'],
      ...['رد درخواست', 'अनुरोध अस्वीकार करें', 'درخواست مسترد کریں', 'অনুরোধ প্রত্যাখ্যান করুন'],
    ])
      if (await answersOf([label], about)) wrong.push(label);
    assert.deepEqual(wrong, []);
  });

  it('only answers a box that is about cookies, unless it comes from a consent tool', async () => {
    for (const says of [
      'Privacy request 4711: Jane Example asks us to erase all of her orders.',
      'Consent form: Do you agree to the operation?',
      'We take GDPR seriously. Delete the data of this customer now?',
    ]) {
      assert.equal(await answersOf(['Accept', 'Reject'], says), undefined, says);
      assert.equal(await answersOf(['OK'], says), undefined, says);
    }
    const said = { yes: 'Accept', no: 'Reject', more: undefined };
    assert.deepEqual(await answersOf(['Accept', 'Reject'], 'We value your privacy.', true), said);
    assert.deepEqual(await answersOf(['Accept', 'Reject'], 'We use cookies and value your privacy.'), said);
  });

  it('leaves cookies alone that somebody wants to eat', async () => {
    const wrong: string[] = [];
    for (const says of [
      'Order 4711 is ready: 24 oatmeal cookies for Jane. Hand it over now?',
      'Add a box of twelve chocolate chip cookies to your order for $9?',
      'New order from the website: oatmeal cookies for Jane, tracking number 4711.',
      'We use only good butter. Add cookies for 4 € to your basket?',
      'We set aside the cookies for Jane. Is that right?',
      'The cookies are sold out. Tell the kitchen?',
      ...['24 Cookies für Jana sind fertig. Abgeholt?', 'Beställning: tolv kakor till Anna.'],
      ...['Zamówienie: ciasteczka dla Anny. Gotowe?', 'クッキーのご注文があります。', '쿠키 주문이 들어왔습니다.'],
      ...['سفارش کوکی شما آماده است.', 'कुकीज़ का ऑर्डर तैयार है।', 'کوکیز کا آرڈر تیار ہے۔', 'কুকির অর্ডার প্রস্তুত।'],
    ])
      for (const buttons of [
        ['OK', 'Later'],
        ['Yes', 'No, thanks'],
        ['Accept', 'Decline'],
      ])
        for (const position of ['static', 'fixed'])
          if (await answersOf(buttons, says, false, position)) wrong.push(`${position}: ${says} ${buttons}`);
    assert.deepEqual(wrong, []);
  });

  it('knows a banner by its words, however it says them', async () => {
    const wrong: string[] = [];
    for (const says of [
      'This website uses cookies to improve your experience.',
      'Cookies on this site. Some of them are essential.',
      'Cookies help us deliver our services.',
      "We'd like to set additional cookies to understand how you use the forms.",
      'By continuing you agree to our use of cookies.',
      'May we count our visitors with cookies?',
      'We and our 842 partners use cookies and read data on your device.',
      'We care about your privacy. Cookies stay off until you say yes.',
      ...['کوکی‌ها و حریم خصوصی شما', 'कुकीज़ और आपकी गोपनीयता', 'کوکیز اور آپ کی رازداری', 'কুকি ও আপনার গোপনীয়তা'],
      ...[
        'Wir und unsere 214 Partner verwenden Cookies.',
        'Nous utilisons des cookies.',
        'Este sitio utiliza cookies.',
      ],
      ...['Questo sito usa i cookie.', 'Usamos cookies para melhorar a sua visita.', 'Ta strona używa plików cookie.'],
    ])
      if (!(await answersOf(['OK'], says))) wrong.push(says);
    assert.deepEqual(wrong, []);
    // The button can be all that says it.
    assert.ok(await answersOf(['Accept all cookies'], 'Welcome to the bakery in the old mill.'));
    assert.equal(await answersOf(['Accept 24 cookies'], 'Welcome to the bakery in the old mill.'), undefined);
  });

  it('takes a box in front of the page for a banner, even if it says little', async () => {
    const wrong: string[] = [];
    for (const says of [
      'Cookies, but the other kind. They tell us which breads people look at, through Google, Facebook, and Hotjar.',
      'Cookies? Yes please.',
      'Mmm, cookies! They remember who you are.',
      'We value your time. In order to remember you, this needs cookies.',
      'Some cookies are essential, others help us improve.',
      'Choose your cookies.',
      ...['Cookies erlauben?', 'On aime les cookies. Et vous ?', '¿Aceptas las cookies?', 'Cookie, sì o no?'],
      ...['Czy możemy zapisać ciasteczka?', 'Cookies toestaan?', 'Får vi spara kakor?', 'Cookieを許可しますか？'],
    ])
      for (const buttons of [['Accept all', 'Reject all'], ['OK'], ['Accept']])
        if (!(await answersOf(buttons, says, false, 'fixed'))) wrong.push(`${says} ${buttons}`);
    assert.deepEqual(wrong, []);
    // In the middle of a page, a few words prove nothing.
    assert.equal(await answersOf(['OK'], 'Choose your cookies.'), undefined);
  });

  it('understands every word around the answer in Russian and Ukrainian', async () => {
    for (const label of [
      'Принять все файлы cookie',
      'Прийняти всі файли cookie',
      'Принять использование файлов cookie',
    ])
      assert.equal((await answersOf([label]))?.yes, label);
  });

  it('is quick, however long somebody goes on about cookies', async () => {
    for (const says of ['cookie '.repeat(850), 'we use '.repeat(850), 'cookie'.repeat(990), 'we a b c '.repeat(660)]) {
      const from = performance.now();
      await answersOf(['OK'], says);
      assert.ok(performance.now() - from < 500, says.slice(0, 12));
    }
  });

  it('recognizes any box that is about cookies', async () => {
    const wrong: string[] = [];
    for (const says of [
      'We and our partners store and/or access information on a device.',
      'We use similar technologies to understand how you use our site.',
      ...['Używamy ciasteczek.', 'Az oldal sütiket használ.', 'Vi använder kakor.', 'Käytämme evästeitä.'],
      ...['Vi bruker informasjonskapsler.', 'Vi bruger informationskapsler.', 'Deze site gebruikt cookies.'],
      ...['Çerezleri kullanıyoruz.', 'Мы используем файлы cookie.', 'Мы используем куки.', 'Използваме бисквитки.'],
      ...['Koristimo kolačiće.', 'Uporabljamo piškotke.', 'Naudojame slapukus.', 'Mēs izmantojam sīkdatnes.'],
      ...[
        'See sait kasutab küpsiseid.',
        'Utilitzem galetes.',
        'نستخدم ملفات تعريف الارتباط.',
        'از کوکی‌ها استفاده می‌کنیم.',
      ],
      ...['אנו משתמשים בעוגיות', 'हम कुकीज़ का उपयोग करते हैं।', '当サイトはクッキーを使用しています。'],
      ...['ما از كوكي‌ها استفاده می‌کنیم.', 'यह वेबसाइट कुकी का इस्तेमाल करती है।'],
      ...['ہم کوکیز استعمال کرتے ہیں۔', 'আমরা কুকি ব্যবহার করি।'],
      ...['我们使用 Cookie 来改善体验。', '이 사이트는 쿠키를 사용합니다.', 'เว็บไซต์นี้ใช้คุกกี้'],
    ])
      if (!(await answersOf(['OK'], says))) wrong.push(says);
    assert.deepEqual(wrong, []);
  });

  it('tells them apart on one banner', async () => {
    assert.deepEqual(await answersOf(['Accept necessary cookies', 'Accept all cookies', 'Cookie settings']), {
      yes: 'Accept all cookies',
      no: 'Accept necessary cookies',
      more: 'Cookie settings',
    });
    assert.deepEqual(await answersOf(['Einstellungen', 'Cookies ablehnen', 'Alle Cookies akzeptieren']), {
      yes: 'Alle Cookies akzeptieren',
      no: 'Cookies ablehnen',
      more: 'Einstellungen',
    });
    for (const [yes, no, more] of [
      ['پذیرش همه', 'رد همه', 'تنظیمات کوکی‌ها'],
      ['सभी स्वीकार करें', 'सभी अस्वीकार करें', 'कुकी सेटिंग'],
      ['سب قبول کریں', 'سب مسترد کریں', 'کوکیز کی ترتیبات'],
      ['সব গ্রহণ করুন', 'সব প্রত্যাখ্যান করুন', 'কুকি সেটিংস'],
    ] as const)
      assert.deepEqual(await answersOf([yes, no, more]), { yes, no, more });
  });

  it('says so when there is no way to say no', async () => {
    assert.deepEqual(await answersOf(['Accept all', 'Learn more']), {
      yes: 'Accept all',
      no: undefined,
      more: 'Learn more',
    });
  });

  it('admits that it does not know what a button means', async () => {
    assert.deepEqual(await answersOf(['Accept all', 'Do not count me']), {
      yes: 'Accept all',
      no: undefined,
      more: undefined,
      unclear: 'Do not count me',
    });
    // Nobody wonders about these.
    assert.deepEqual(await answersOf(['Accept all', 'Close', '×', '✕', 'Privacy policy']), {
      yes: 'Accept all',
      no: undefined,
      more: 'Privacy policy',
    });
  });

  it('is not interested in other boxes', async () => {
    assert.equal(await answersOf(['Read more', 'Close', 'Next']), undefined);
    assert.equal(await answersOf(['Allow', 'Not now'], 'Would you like to hear about new bread?'), undefined);
    const letter = 'Get 10% off your first loaf. By signing up you agree to our privacy policy.';
    assert.equal(await answersOf(['Sign up', 'No thanks'], letter), undefined);
    for (const policy of ['سیاست حفظ حریم خصوصی', 'गोपनीयता नीति', 'رازداری کی پالیسی', 'গোপনীয়তা নীতি'])
      assert.equal(await answersOf(['OK'], `Newsletter — ${policy}`, true), undefined, policy);
    // Words that only look alike.
    assert.equal(await answersOf(['Disallowed', 'Unacceptable', 'Agreement', 'Regenerate']), undefined);
  });

  it('knows a question about counting visitors, also when nobody says "cookie"', async () => {
    for (const says of [
      'We use anonymous analytics to improve this site.',
      'This website uses privacy-friendly analytics.',
      'We need some storage for signing in. Analytics is optional and stays off unless you accept it.',
    ])
      assert.deepEqual(await answersOf(['OK', 'Opt out'], says), { yes: 'OK', no: 'Opt out', more: undefined }, says);
    // This one sells something.
    const tour = 'New: use analytics to find out which bread sells best.';
    assert.equal(await answersOf(['Got it', 'No thanks'], tour), undefined);
  });

  it('recognizes what the banner is about in every language that it can answer', async () => {
    const wrong: string[] = [];
    for (const says of [
      'We value your privacy.',
      'Wir schätzen Ihre Privatsphäre.',
      'Nous respectons votre vie privée.',
      'Valoramos tu privacidad.',
      'Rispettiamo la tua privacy.',
      'Valorizamos a sua privacidade.',
      'Używamy ciasteczek.',
      'Tento web používá soubory cookie.',
      'Az oldal sütiket használ.',
      'Vi använder kakor.',
      'Vi bruker informasjonskapsler.',
      'Käytämme evästeitä.',
      'Çerezleri kullanıyoruz.',
      'Мы используем файлы cookie.',
      'Използваме бисквитки.',
      'نستخدم ملفات تعريف الارتباط',
      'אנו משתמשים בעוגיות',
      '当サイトはクッキーを使用しています。',
      '我们重视您的隐私，请选择您的偏好。',
      '我們重視您的隱私，請選擇您的偏好。',
      '개인정보를 소중히 생각합니다.',
      'เว็บไซต์นี้ใช้คุกกี้',
      'حریم خصوصی شما برای ما مهم است.',
      'हम आपकी निजता का सम्मान करते हैं।',
      'ہم آپ کی رازداری کا احترام کرتے ہیں۔',
      'আমরা আপনার গোপনীয়তাকে সম্মান করি।',
      ...['تنظیمات کوکی‌ها', 'कुकी सेटिंग', 'کوکیز کی ترتیبات', 'কুকি সেটিংস'],
    ])
      if (!(await answersOf(['OK'], says, true))) wrong.push(says);
    assert.deepEqual(wrong, []);
  });
});

describe('the words for banners', () => {
  it('are there once, and never empty', () => {
    for (const list of [REJECT, ACCEPT, SETTINGS, KNOWN_BANNERS]) {
      const said = list.map(norm);
      assert.deepEqual(
        said.filter((word, i) => word.length < 2 || said.indexOf(word) !== i),
        [],
      );
    }
    for (const about of [TOPIC, COOKIES]) assert.doesNotMatch('', new RegExp(about, 'iu'));
    assert.deepEqual(
      GLUE.filter((word, i) => GLUE.indexOf(word) !== i),
      [],
    );
  });

  it('never mean yes and no at the same time', () => {
    const yes = new Set(ACCEPT.map(norm));
    assert.deepEqual(
      [...REJECT, ...SETTINGS].filter((word) => yes.has(norm(word))),
      [],
    );
  });
});
