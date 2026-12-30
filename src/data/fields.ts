/** What forms call their fields. Data only. Accents and capitals do not matter. */

/** Asks for the name of a person. */
export const PERSON = [
  // English
  ...['first name', 'last name', 'full name', 'given name', 'given names', 'family name', 'middle name', 'surname'],
  ...['forename', 'firstname', 'lastname', 'fullname', 'maiden name', 'legal name', 'real name', 'your name'],
  ...['contact name', 'customer name', 'recipient name', 'guest name', 'passenger name', 'patient name'],
  ...['student name', 'contact person', 'first and last name'],
  // Western Europe
  ...['vorname', 'nachname', 'familienname', 'ihr name', 'dein name', 'vollständiger name', 'ansprechpartner'],
  ...['prénom', 'nom de famille', 'nom et prénom', 'votre nom', 'ton nom', 'nom complet'],
  ...['apellido', 'apellidos', 'nombre completo', 'nombre y apellidos', 'tu nombre', 'su nombre', 'primer nombre'],
  ...['sobrenome', 'nome completo', 'seu nome', 'primeiro nome', 'último nome', 'cognome', 'nome e cognome'],
  ...['il tuo nome', 'voornaam', 'achternaam', 'uw naam', 'je naam', 'volledige naam'],
  // Northern, Central and Eastern Europe
  ...['förnamn', 'efternamn', 'ditt namn', 'fornavn', 'efternavn', 'etternavn', 'dit navn', 'etunimi', 'sukunimi'],
  ...['nazwisko', 'imię i nazwisko', 'příjmení', 'křestní jméno', 'vezetéknév', 'keresztnév', 'teljes név'],
  ...['prenume', 'nume de familie', 'soyadı', 'soyadınız', 'adınız', 'ad soyad', 'επώνυμο', 'ονοματεπώνυμο'],
  ...['фамилия', 'фио', 'ваше имя', 'полное имя', 'прізвище', "ваше ім'я"],
  // Arabic, Hebrew, Asia
  ...['الاسم الكامل', 'الاسم الأول', 'اسم العائلة', 'اسمك', 'שם פרטי', 'שם משפחה', 'שם מלא', '姓名', '氏名', 'お名前'],
  ...['성명', '성함', 'họ và tên', 'họ tên', 'nama lengkap', 'nama depan', 'nama belakang', 'पूरा नाम', 'आपका नाम'],
];

/** Just "Name" can be anything, unless the same form also asks how to reach somebody. */
export const NAME = [
  ...['name', 'nom', 'nombre', 'nome', 'naam', 'namn', 'navn', 'nimi', 'név', 'nume', 'jméno', 'imię', 'isim', 'ad'],
  ...['имя', "ім'я", 'όνομα', 'الاسم', 'اسم', 'שם', '名前', '이름', 'tên', 'nama', 'नाम'],
];

/** These have names too, and other rules for them. */
export const THINGS = [
  ...['user name', 'username', 'nick name', 'nickname', 'screen name', 'display name', 'company', 'business'],
  ...['organisation', 'organization', 'domain', 'file', 'folder', 'project', 'product', 'card', 'street', 'city'],
  ...['town', 'country', 'state', 'region', 'host', 'server', 'event', 'team', 'group', 'channel', 'room', 'brand'],
  ...['school', 'class', 'course', 'workspace', 'list', 'playlist', 'album', 'collection', 'app', 'application'],
  ...['site', 'website', 'store', 'shop', 'database', 'table', 'bucket', 'branch', 'repo', 'repository', 'package'],
  ...['service', 'device', 'network', 'wi fi', 'wifi', 'ssid', 'book', 'recipe', 'tag', 'category', 'label', 'key'],
  ...['token', 'hotel', 'bank', 'department', 'pet', 'dog', 'cat', 'horse', 'plant', 'tool', 'coupon', 'voucher'],
  ...['cardholder', 'gift', 'environment', 'webhook', 'workflow', 'role', 'theme', 'report', 'board', 'segment'],
  ...['game', 'character', 'boat', 'car', 'vehicle', 'computer', 'printer', 'machine', 'template', 'campaign'],
  ...['firma', 'entreprise', 'empresa', 'azienda', 'bedrijf', 'benutzername', 'usuario', 'utilisateur', 'utente'],
];

export const PHONE = [
  ...['phone', 'telephone', 'mobile', 'cell phone', 'tel', 'whatsapp', 'telefon', 'telefonnummer', 'handynummer'],
  ...['téléphone', 'teléfono', 'telefone', 'móvil', 'celular', 'telefono', 'cellulare', 'telefoon', 'telefoonnummer'],
  ...['mobilnummer', 'mobiltelefon', 'mobilen', 'puhelin', 'telefonszám', 'telefonul', 'телефон', 'τηλέφωνο'],
  ...['هاتف', 'الهاتف', 'موبايل', 'الموبايل', 'جوال', 'الجوال', 'טלפון', 'נייד', '电话', '手机', '電話', '携帯'],
  ...['전화', '휴대폰', 'điện thoại', 'telepon', 'nomor hp', 'โทรศัพท์', 'फ़ोन', 'मोबाइल'],
];
