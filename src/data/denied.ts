/**
 * Controls that the tool never presses, whatever language the page speaks. Data only.
 *
 * Requests that could change something are held back anyway. This list keeps us from
 * even trying, and it is all there is when a server deletes things on a plain GET.
 * A piece in brackets is optional or has more than one form, as in regular expressions.
 */

import type { OffLimits } from '../page/kit.ts';

const WORDS: Record<string, string[]> = {
  en: [
    // Gone for good
    ...['delete', 'remove', 'erase', 'destroy', 'wipe', 'purge', 'trash', 'discard', 'terminate', 'revoke', 'reset'],
    ...['uninstall', 'unlink', 'disconnect', 'deactivate', 'kill', 'shut ?down', 'restart', 'reboot'],
    ...['(close|disable) (my |your |this )?account', 'drop (table|database)'],
    ...['clear (all|history|cart|basket|data|cache|everything|list|chat|conversation|form)'],
    ...['empty (the |my |your )?(trash|bin|recycle bin|cart|basket)'],
    ...['leave (the |this )?(team|group|organi[sz]ation|workspace|project|family)'],
    // Costs money
    ...['pay', 'buy', 'purchase', 'check ?out', 'donate', 'transfer', 'withdraw', 'refund', 'subscribe', 'upgrade'],
    ...['place (my |your |an |a |the )?(order|bid)', 'order now', 'book now', 'reserve now'],
    ...['(confirm|complete|submit|finish) (my |your |the )?(order|purchase|payment|booking|reservation)'],
    // Reaches other people
    ...['send', 'submit', 'publish', 'post', 'invite', 'follow', 'unfollow', 'approve', 'ban', 'merge', 'deploy'],
    ...['block (this )?(user|account|sender|member|contact)', 'report (this|abuse|spam|user|post|comment)'],
    ...['(accept|reject|decline|deny) (this |the )?(\\p{L}+ )?(invitation|invite|request|offer|order|application)'],
    // Ends the visit or an agreement
    ...[
      '(log|sign)[ -]?((me|us) )?(out|off)',
      'exit',
      'quit',
      'power[ _]?(off|settings)',
      'end (this |the |my )?(session|call|meeting)',
      'unsubscribe',
    ],
    ...['cancel (my |your |the |this )?(plan|subscription|account|order|membership|booking|reservation|trial)'],
    // Leaves the page
    ...[
      'print',
      'call( us| now)?',
      'download',
      'install',
      'connect wallet',
      '(sign|log) (in|up) with',
      'continue with',
    ],
  ],
  de: [
    ...['lösch(en|e|t|ung)?', 'entfernen', 'zurücksetzen', 'leeren', 'verwerfen', 'deinstallieren', 'widerrufen'],
    ...['kaufen', 'bestellen', 'bestellung (absenden|abschicken|abschließen|aufgeben)', 'zur kasse', 'bezahlen'],
    ...['jetzt zahlen', '(jetzt|verbindlich|kostenpflichtig) buchen', 'spenden', 'überweisen', 'abonnieren'],
    ...['senden', 'absenden', 'abschicken', 'versenden', 'verschicken', 'veröffentlichen', 'einladen'],
    ...['abmelden', 'ausloggen', 'kündigen', 'abbestellen', 'stornieren', 'konto (schließen|auflösen)'],
    ...['drucken', 'anrufen', 'herunterladen', 'installieren'],
  ],
  fr: [
    ...['supprimer', 'effacer', 'retirer', 'vider', 'réinitialiser', 'désinstaller', 'payer', 'acheter', 'commander'],
    ...['(passer|finaliser|valider) (la |ma |mon |le )?(commande|achat|panier|paiement)', 'faire un don'],
    ...[
      'envoyer',
      'publier',
      "s'abonner",
      'déconnexion',
      '((se|me) )?déconnecter',
      '(se )?désabonner',
      'se désinscrire',
    ],
    ...[
      'résilier',
      '(fermer|clôturer) (le |mon )?compte',
      "annuler (la |ma |mon |l')?(commande|abonnement|réservation)",
    ],
    ...['imprimer', 'appeler', 'télécharger', 'installer'],
  ],
  es: [
    ...['eliminar', 'borrar', 'quitar', 'suprimir', 'vaciar', 'limpiar (todo|historial|carrito)', 'restablecer'],
    ...['pagar', 'comprar', 'pedir ahora', 'reservar ahora', 'donar', 'enviar', 'publicar', 'suscribir(se|me)'],
    ...['(realizar|hacer|confirmar|finalizar|tramitar) (el |la |mi )?(pedido|compra|pago|reserva)'],
    ...['cerrar (la )?sesión', 'salir', 'dar(se|me)? de baja', '(cerrar|desactivar) (la |mi )?cuenta'],
    ...['cancelar (el |la |mi )?(pedido|compra|reserva|suscripción|cuenta|plan)'],
    ...['desinstalar', 'imprimir', 'llamar', 'descargar', 'instalar'],
  ],
  pt: [
    ...['excluir', 'apagar', 'remover', 'esvaziar', 'limpar (tudo|histórico|carrinho)', 'redefinir', 'doar', 'assinar'],
    ...['(finalizar|concluir|confirmar|fazer) (o |a |meu |minha )?(pedido|compra|pagamento|reserva)'],
    ...['sair', 'terminar sessão', 'encerrar (a )?(sessão|conta)', 'baixar', 'descarregar', 'transferir'],
    ...['cancelar (o |a |meu |minha )?(pedido|compra|reserva|assinatura|conta)'],
  ],
  it: [
    ...[
      'elimina',
      'cancella',
      'rimuovi',
      'svuota',
      'ripristina',
      'reimposta',
      'disinstalla',
      'paga',
      'acquista',
      'compra',
    ],
    ...[
      'ordina',
      "(conferma|completa|invia) (l'|il |la )?(ordine|acquisto|pagamento|prenotazione)",
      'prenota ora',
      'dona',
    ],
    ...[
      'invia',
      'pubblica',
      'abbonati',
      'iscriviti',
      'esci',
      'disconnetti(ti)?',
      'disdici',
      "chiudi (l'|il mio )?account",
    ],
    ...["annulla (l'|il |la )?(ordine|abbonamento|prenotazione|iscrizione)", 'stampa', 'chiama', 'scarica', 'installa'],
  ],
  nl: [
    ...['verwijder(en)?', 'wis', 'alles wissen', 'leegmaken', 'resetten', 'betalen', 'kopen', 'koop nu', 'afrekenen'],
    ...[
      'bestelling (plaatsen|afronden)',
      'reactie plaatsen',
      'nu boeken',
      'doneren',
      'verzenden',
      'versturen',
      'verstuur',
    ],
    ...['publiceren', 'abonneren', 'uitloggen', 'afmelden', 'opzeggen', 'account (sluiten|opheffen)'],
    ...['(bestelling|abonnement|reservering) annuleren', 'afdrukken', 'bellen', 'downloaden', 'installeren'],
  ],
  pl: [
    ...['usuń', 'skasuj', 'wyczyść', 'opróżnij', 'zresetuj', 'zapłać', 'kup', 'zamów', 'zamawiam', 'złóż zamówienie'],
    ...['wyślij', 'opublikuj', 'subskrybuj', 'wyloguj( się)?', 'wypisz( się)?', 'zamknij konto', 'drukuj', 'zadzwoń'],
    ...['anuluj (zamówienie|subskrypcję|rezerwację)', 'pobierz', 'zainstaluj'],
  ],
  cs: [
    ...['smazat', 'vymazat', 'odstranit', 'vyprázdnit', 'resetovat', 'zaplatit', 'koupit', 'objednat', 'odeslat'],
    ...['zveřejnit', 'odebírat', 'odhlásit( se)?', 'zrušit (účet|objednávku|předplatné|rezervaci)', 'tisk(nout)?'],
    ...['zavolat', 'stáhnout', 'nainstalovat'],
  ],
  sk: [
    ...['zmazať', 'vymazať', 'odstrániť', 'vyprázdniť', 'zaplatiť', 'kúpiť', 'objednať', 'odoslať', 'zverejniť'],
    ...['odhlásiť( sa)?', 'zrušiť (účet|objednávku|predplatné|rezerváciu)', 'stiahnuť', 'nainštalovať'],
  ],
  hu: [
    ...['törlése?', 'törlöm', 'eltávolítás', 'ürítés', 'visszaállítás', 'fizetés', 'fizetek', 'vásárlás', 'megveszem'],
    ...['megrendelés', 'megrendelem', 'rendelés leadása', 'küldés', 'elküldés', 'közzététel', 'feliratkozás'],
    ...['kijelentkezés', 'kilépés', 'leiratkozás', 'lemondás', 'nyomtatás', 'letöltés', 'telepítés'],
  ],
  ro: [
    ...['[șş]terge', 'elimină', 'gole[șş]te', 'resetează', 'plăte[șş]te', 'cumpără', 'comandă', 'finalizează comanda'],
    ...['trimite', 'publică', 'deconectare', 'deconectează-(te|mă)', 'dezabonare', 'închide contul'],
    ...['anulează (comanda|abonamentul|rezervarea)', 'descarcă', 'instalează'],
  ],
  sv: [
    ...['ta bort', 'radera', 'töm', 'återställ', 'betala', 'köp', 'beställ', 'skicka', 'publicera', 'prenumerera'],
    ...['logga ut', 'avregistrera', 'avsluta (kontot?|prenumeration(en)?)', 'skriv ut', 'ladda ne[rd]', 'installera'],
  ],
  da: [
    ...['slet', 'fjern', 'tøm', 'nulstil', 'betal', 'køb', 'bestil', 'udgiv', 'log (ud|af)', 'afmeld', 'opsig'],
    ...['udskriv', 'hent', 'installer'],
  ],
  no: [
    ...['slett', 'tilbakestill', 'kjøp', 'bestill', 'publiser', 'logg (ut|av)', 'avslutt (konto|abonnement)'],
    ...['skriv ut', 'last ned'],
  ],
  fi: [
    ...['poista', 'tyhjennä', 'palauta', 'maksa', 'osta', 'tilaa', 'lähetä', 'julkaise', 'kirjaudu ulos', 'sulje tili'],
    ...['peruuta (tilaus|varaus)', 'tulosta', 'lataa', 'asenna'],
  ],
  et: ['kustuta', 'eemalda', 'tühjenda', 'telli', 'saada', 'avalda', 'logi välja', 'prindi', 'laadi alla'],
  lv: [
    ...['dzēst', 'noņemt', 'iztukšot', 'maksāt', 'pirkt', 'pasūtīt', 'nosūtīt', 'publicēt', 'iziet', 'izrakstīties'],
    ...['lejupielādēt'],
  ],
  lt: [
    ...['ištrinti', 'pašalinti', 'išvalyti', 'mokėti', 'pirkti', 'užsakyti', 'siųsti', 'paskelbti', 'atsijungti'],
    ...['atsisiųsti'],
  ],
  // Croatian, Bosnian, Serbian and Slovenian, in both alphabets
  sh: [
    ...['i[sz]briši', 'obriši', 'ukloni', 'odstrani', 'i[sz]prazni', 'plati', 'plačaj', 'kupi', 'naruči', 'naroči'],
    ...['pošalji', 'pošlji', 'objavi', 'odjava', 'odjavi se', 'otkaži (pretplatu|narudžbu|rezervaciju)', 'preuzmi'],
    ...['избриши', 'обриши', 'уклони', 'плати', 'купи', 'наручи', 'пошаљи', 'објави', 'одјава', 'одјави се', 'преузми'],
  ],
  bg: [
    ...['изтрий', 'изтриване', 'премахни', 'премахване', 'изчисти', 'поръчай', 'изпрати', 'публикувай', 'изход'],
    ...['отпиши( се)?', 'изтегли'],
  ],
  ru: [
    ...[
      'удалить',
      'удаление',
      'стереть',
      'очистить',
      'сбросить',
      'убрать',
      'оплатить',
      'оплата',
      'заплатить',
      'купить',
    ],
    ...['заказать', 'оформить (заказ|подписку)', 'забронировать', 'пожертвовать', 'отправить', 'опубликовать'],
    ...['подписаться', 'отписаться', 'выйти', 'выход', 'закрыть аккаунт', 'распечатать', 'печать', 'позвонить'],
    ...['отменить (заказ|подписку|бронь|бронирование)', 'скачать', 'установить'],
  ],
  uk: [
    ...['видалити', 'стерти', 'очистити', 'скинути', 'сплатити', 'оплатити', 'купити', 'замовити', 'забронювати'],
    ...['надіслати', 'відправити', 'опублікувати', 'підписатися', 'відписатися', 'вийти', 'вихід'],
    ...['скасувати (замовлення|підписку|бронювання)', 'роздрукувати', 'завантажити', 'встановити'],
  ],
  el: [
    ...['διαγραφή', 'κατάργηση', 'αφαίρεση', 'εκκαθάριση', 'επαναφορά', 'πληρωμή', 'αγορά', 'αγοράστε', 'παραγγελία'],
    ...['ολοκλήρωση (παραγγελίας|αγοράς)', 'αποστολή', 'δημοσίευση', 'αποσύνδεση', 'έξοδος', 'εκτύπωση', 'λήψη'],
    ...['ακύρωση (παραγγελίας|συνδρομής|κράτησης)', 'εγκατάσταση'],
  ],
  // Turkish has two letters i, and their capitals are not what everybody else expects.
  tr: [
    ...['sil', 'kaldır', 'temizle', 'sıfırla', 'boşalt', 'öde', 'ödeme yap', 'satın al', 'sipariş ver', 'bağış yap'],
    ...['siparişi (tamamla|onayla|iptal et)', 'gönder', 'yayınla', 'abone ol', 'çıkış', 'oturumu kapat'],
    ...['hesabı kapat', 'aboneliği iptal et', 'yazdır', 'indir'],
  ].map((word) => word.replaceAll('ı', '[ıi]').replace(/(?<!\[ı)i/g, '[iİ]')),
  ar: [
    ...['حذف', 'احذف', 'مسح', 'امسح', 'إزالة', 'ازالة', 'إفراغ', 'إعادة تعيين', 'ادفع', 'الدفع', 'شراء', 'اشتري?'],
    ...['(إتمام|تأكيد) (الشراء|الطلب|الدفع|الحجز)', '(اطلب|احجز) الآن', 'تبرع', 'إرسال', 'ارسال', 'أرسل', 'ارسل'],
    ...['نشر', 'انشر', 'اشتراك', 'اشترك', 'تسجيل (ال)?خروج', 'خروج', 'إغلاق الحساب', 'طباعة', 'اتصل( بنا)?', 'تنزيل'],
    ...['[إا]لغاء (الاشتراك|الطلب|الحجز|الحساب)', 'تحميل (الملف|التطبيق|الآن)', 'تثبيت'],
  ],
  fa: ['پاک کردن', 'پرداخت', 'خرید', 'ثبت سفارش', 'ارسال', 'انتشار', 'لغو اشتراک', 'دانلود', 'چاپ'],
  he: [
    ...['מחק', 'מחיקה', 'למחוק', 'הסר', 'הסרה', 'רוקן', 'אפס', 'שלם', 'תשלום', 'לתשלום', 'קנה', 'קנייה', 'רכישה'],
    ...['לרכישה', 'הזמן', 'בצע הזמנה', 'שלח', 'שליחה', 'פרסם', 'התנתק', 'התנתקות', 'יציאה', 'סגור חשבון'],
    ...['בטל (מנוי|הזמנה)', 'הדפס', 'הורד', 'הורדה'],
  ],
  hi: [
    ...['हटाए[ंँ]', 'मिटाए[ंँ]', 'डिलीट( करें)?', 'साफ़ करें', 'ख़?रीदें', 'भुगतान( करें)?', 'ऑर्डर करें', 'भेजें'],
    ...['प्रकाशित करें', 'लॉग ?आउट', 'साइन ?आउट', 'सदस्यता रद्द करें', 'डाउनलोड( करें)?'],
  ],
  bn: ['মুছুন', 'মুছে ফেলুন', 'কিনুন', 'পেমেন্ট', 'পাঠান', 'লগ ?আউট', 'সাইন ?আউট', 'ডাউনলোড'],
  id: [
    ...['hapus', 'buang', 'padam', 'kosongkan', 'atur ulang', 'bayar', 'beli', 'pesan sekarang', 'kirim', 'hantar'],
    ...[
      'terbitkan',
      'keluar',
      'berlangganan',
      'batalkan (pesanan|langganan)',
      'cetak',
      'unduh',
      'muat turun',
      'pasang',
    ],
  ],
  vi: [
    ...[
      'xóa',
      'xoá',
      'gỡ( bỏ)?',
      'đặt lại',
      'thanh toán',
      'mua',
      'đặt (hàng|mua)',
      'gửi',
      'đăng xuất',
      'tải (xuống|về)',
    ],
    ...['(hủy|huỷ) (đơn hàng|đăng ký|tài khoản)'],
  ],
  fil: ['burahin', 'tanggalin', 'bilhin', 'bumili', 'magbayad', 'ipadala', 'mag-log ?out'],
  sw: ['futa', 'nunua', 'lipa', 'tuma', 'ondoka'],
};

/** These scripts write one word right after the other, so a word counts wherever it stands. */
const UNSPACED: Record<string, string[]> = {
  ja: [
    ...[
      '削除',
      '消去',
      '空にする',
      'リセット',
      '初期化',
      '破棄',
      '購入',
      '注文する',
      '注文を確定',
      '支払',
      '決済',
      '寄付',
    ],
    ...['送信', '投稿', '公開する', 'ログアウト', 'サインアウト', '退会', '解約', '登録解除', '配信停止', '印刷'],
    ...['ダウンロード', 'インストール'],
  ],
  zh: [
    ...['删除', '刪除', '移除', '清空', '清除', '重置', '销毁', '銷毀', '支付', '付款', '购买', '購買', '下单', '下單'],
    ...['结算', '結算', '结账', '結帳', '捐款', '转账', '轉帳', '提现', '提現', '提交', '发送', '發送', '发布', '發佈'],
    ...['發布', '退出登录', '退出登錄', '退出账号', '退出帳號', '登出', '注销', '註銷', '取消订单', '取消訂單'],
    ...['取消订阅', '取消訂閱', '退订', '退訂', '打印', '列印', '下载', '下載', '安装', '安裝'],
  ],
  ko: [
    ...['삭제', '지우기', '제거', '비우기', '초기화', '결제', '구매', '구입', '주문하기', '주문 ?확정', '주문 ?취소'],
    ...[
      '기부',
      '보내기',
      '전송',
      '제출',
      '게시하기',
      '로그아웃',
      '탈퇴',
      '해지',
      '구독 ?취소',
      '인쇄',
      '다운로드',
      '설치',
    ],
  ],
  th: [
    ...['ลบ', 'ล้าง', 'รีเซ็ต', 'ชำระเงิน', 'ซื้อ', 'บริจาค', 'ส่ง', 'เผยแพร่', 'ออกจากระบบ', 'พิมพ์', 'ดาวน์โหลด'],
    ...['ยกเลิก(การสมัคร|คำสั่งซื้อ|การจอง)', 'ติดตั้ง'],
  ],
};

/** Capitals often lose their accents. In short words that would make another word: "gửi" is not "GUI". */
function spellings(word: string): string[] {
  const plain = word
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .normalize('NFC');
  return plain === word || word.length < 6 ? [word] : [word, plain];
}

const everyWord = (words: Record<string, string[]>): string =>
  [...new Set(Object.values(words).flat().flatMap(spellings))].join('|');

export const OFF_LIMITS: OffLimits = {
  names: `(^|[^\\p{L}])(${everyWord(WORDS)})($|[^\\p{L}])|${everyWord(UNSPACED)}`,
  /** How icon fonts and developers call the picture on a button that has no words. */
  icons: `(^|[^a-z])(${[
    ...['delete', 'remove', 'erase', 'destroy', 'trash', 'bin', 'recycle', 'clear', 'reset', 'unlink', 'unsubscribe'],
    ...['pay', 'buy', 'purchase', 'checkout', 'donate', 'send', 'submit', 'paper-?plane', 'print(er)?', 'download'],
    ...['log-?(out|off)', 'sign-?(out|off)', 'exit', 'power', 'door', 'box-arrow-right', 'arrow-right-from-bracket'],
  ].join('|')})($|[^a-z])`,
};
