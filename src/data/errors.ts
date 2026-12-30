/** How pages say that something went wrong. Data only, written the way people write it. */

/** Something failed while the page was working on it. */
export const FAILURES = [
  // English
  ...['something went wrong', 'something broke', 'went wrong', 'oops', 'whoops', 'uh oh', 'uh-oh'],
  ...['an error occurred', 'an error has occurred', 'error occurred', 'there was an error', 'there was a problem'],
  ...['unexpected error', 'application error', 'internal error', 'server error', 'network error', 'unknown error'],
  ...[
    'could not load',
    "couldn't load",
    'could not be loaded',
    "couldn't be loaded",
    'failed to load',
    'loading failed',
  ],
  ...['failed to fetch', 'unable to load', 'cannot load', "can't load", 'could not connect', "couldn't connect"],
  ...['unable to connect', 'connection failed', 'connection lost', 'connection error', 'please try again'],
  ...['try again later', 'temporarily unavailable', 'currently unavailable', 'not available right now'],
  // German, French, Spanish, Portuguese, Italian, Dutch
  ...['etwas ist schiefgelaufen', 'etwas ist schief gelaufen', 'ging etwas schief', 'ist ein fehler aufgetreten'],
  ...['fehler beim laden', 'konnte nicht geladen werden', 'konnten nicht geladen werden', 'versuchen sie es'],
  ...['versuche es später', 'versuche es erneut', 'verbindung fehlgeschlagen', 'derzeit nicht verfügbar'],
  ...["une erreur s'est produite", 'une erreur est survenue', "s'est mal passé", "n'a pas pu être chargé"],
  ...['impossible de charger', 'échec du chargement', 'veuillez réessayer', 'réessayez'],
  ...['algo salió mal', 'algo ha salido mal', 'algo fue mal', 'se ha producido un error', 'ha ocurrido un error'],
  ...['ocurrió un error', 'no se pudo cargar', 'no se ha podido cargar', 'inténtalo de nuevo', 'inténtelo de nuevo'],
  ...['algo deu errado', 'algo correu mal', 'ocorreu um erro', 'não foi possível carregar', 'tente novamente'],
  ...['qualcosa è andato storto', 'si è verificato un errore', 'impossibile caricare', 'riprova più tardi'],
  ...['er is iets misgegaan', 'er ging iets mis', 'er is een fout opgetreden', 'kon niet worden geladen'],
  ...['probeer het opnieuw', 'probeer het later'],
  // Polish, Czech, Hungarian, Romanian, Nordic, Turkish, Greek
  ...['coś poszło nie tak', 'wystąpił błąd', 'nie udało się załadować', 'spróbuj ponownie'],
  ...['něco se pokazilo', 'došlo k chybě', 'nepodařilo se načíst', 'zkuste to znovu'],
  ...['valami hiba történt', 'hiba történt', 'próbálja újra', 'ceva nu a mers bine', 'a apărut o eroare'],
  ...['något gick fel', 'ett fel uppstod', 'försök igen', 'noget gik galt', 'der opstod en fejl', 'prøv igen'],
  ...['noe gikk galt', 'det oppstod en feil', 'prøv på nytt', 'jokin meni pieleen', 'yritä uudelleen'],
  ...['bir şeyler ters gitti', 'bir hata oluştu', 'yüklenemedi', 'tekrar deneyin', 'κάτι πήγε στραβά'],
  // Cyrillic, Arabic, Hebrew
  ...['что-то пошло не так', 'произошла ошибка', 'не удалось загрузить', 'попробуйте ещё раз', 'попробуйте позже'],
  ...['щось пішло не так', 'сталася помилка', 'не вдалося завантажити', 'спробуйте ще раз'],
  ...['حدث خطأ', 'تعذر التحميل', 'حاول مرة أخرى', 'أعد المحاولة', 'משהו השתבש', 'אירעה שגיאה', 'נסה שוב'],
  // Asia
  ...[
    'エラーが発生',
    '問題が発生',
    '読み込めません',
    '読み込みに失敗',
    'もう一度お試し',
    '出错了',
    '出了点问题',
    '发生错误',
  ],
  ...['發生錯誤', '加载失败', '載入失敗', '请重试', '請重試', '稍后再试', '稍後再試', '오류가 발생', '문제가 발생'],
  ...['불러올 수 없', '다시 시도', 'terjadi kesalahan', 'gagal memuat', 'coba lagi', 'đã xảy ra lỗi', 'không thể tải'],
  ...['thử lại', 'เกิดข้อผิดพลาด', 'ลองอีกครั้ง', 'कुछ गलत हो गया', 'पुनः प्रयास करें'],
];

/** A form does not like what somebody typed. */
export const REFUSALS = [
  // English
  ...['invalid', 'not valid', 'not a valid', 'valid name', 'valid email', 'valid phone', 'valid number'],
  ...['only letters', 'letters only', 'only contain', 'contain only', 'only use', 'use only', 'special characters'],
  ...['not allowed', 'not accepted', 'too short', 'too long', 'at least', 'please check', 'please enter your'],
  // Europe
  ...['ungültig', 'gültige', 'nur buchstaben', 'sonderzeichen', 'zu kurz', 'invalide', 'non valide', 'valide'],
  ...['caractères spéciaux', 'uniquement des lettres', 'inválid', 'no es válido', 'válido', 'solo letras'],
  ...['caracteres especiales', 'só letras', 'non valido', 'valido', 'solo lettere', 'ongeldig', 'geldig'],
  ...['nieprawidłow', 'prawidłow', 'neplatn', 'érvénytelen', 'ogiltig', 'ugyldig', 'gyldig', 'virheelli', 'geçersiz'],
  ...['μη έγκυρ', 'неверн', 'некорректн', 'недопустим', 'недійсн'],
  // Arabic, Hebrew, Asia
  ...['غير صالح', 'غير صحيح', 'לא חוקי', 'לא תקין', '無効', '正しく入力', '无效', '無效', '格式不正确', '格式不正確'],
  ...['유효하지 않', '올바르지 않', '올바른', 'tidak valid', 'không hợp lệ', 'ไม่ถูกต้อง', 'अमान्य'],
];
