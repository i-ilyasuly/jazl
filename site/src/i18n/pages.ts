// «Ұсыныстар» және «Біз туралы» беттері. Figma-да макеті жоқ — сайттың дизайн жүйесімен жасалды (2026-11-27).
// Мәтін жаңа жазылған (Патша растауы керек). «Біз туралы» — 28-құжат: Medeo атауының мәні, миссия; ойдан дерек (жыл, сан) жоқ.

type Lang = "kk" | "ru" | "en";

const kk = {
  offers: {
    meta: { title: "Ұсыныстар — Medeo", description: "Кофе, тағам, шаштараз пакеттері: бағасы, жеңілдігі, мерзімі. Сатып алу — Telegram-дағы Medeo қосымшасында." },
    title: "Ұсыныстар",
    lead: "Мекемелердің пакеттері: бірнеше ретін алдын ала төлейсіз — арзанға аласыз. Сатып алу Telegram-дағы Medeo қосымшасында, жүктеусіз.",
    all: "Барлығы",
    kinds: { coffee: "Кофе", food: "Тағам", hair: "Шаштараз" } as Record<string, string>,
    valid: "{d} күн жарамды",
    perUnit: "{p} / {u}",
    buy: "Telegram-да алу",
    ended: "Сату аяқталды",
    note: "Баға теңгемен, барлық салықтарды қоса. Қосымша комиссия жоқ. Жеңілдік мекеменің әдеттегі бағасымен салыстырғанда.",
    howLink: "Қалай сатып алуға болады →",
    empty: "Ұсыныстар жақында шығады. Әзірге Medeo қосымшасын Telegram-да ашып көріңіз.",
    unitsSuffix: "",
  },
  about: {
    meta: { title: "Біз туралы — Medeo", description: "Medeo — Алматыдағы сүйікті орындардың абонементтері. Атауымыздың мәні, мақсатымыз және қағидаларымыз." },
    kicker: "Біз туралы",
    title: "Сүйікті орынға қайта оралу оңай болсын",
    lead: "Medeo — Telegram ішіндегі абонементтер сервисі. Клиент сүйікті кофеханасының, асханасының не шаштаразының бірнеше қызметін алдын ала және арзанға сатып алады, ал мекеме — тұрақты қонақ пен алдын ала түскен ақшаны.",
    nameTitle: "Атауымыз неге Medeo?",
    nameText: [
      "Медеу — Алматының символы: тау арасындағы мұз айдыны. Талай алматылық онда маусымдық абонемент алып, қайта-қайта барған.",
      "Біздің пакетіміз де сондай абонемент: бір рет төлейсіз, сосын сүйікті орныңызға кез келген күні келесіз. Сайттағы билет бейнесіндегі тесілген дөңгелектер — қолданылған бірліктер.",
    ],
    missionTitle: "Мақсатымыз",
    mission: "Клиент үнемдесін, мекеме тұрақты қонақ тапсын, ал екеуінің арасындағы есеп ашық әрі қарапайым болсын.",
    valuesTitle: "Қағидаларымыз",
    values: [
      { t: "Ашық баға", d: "Баға мен жеңілдік сатып алғанға дейін көрінеді. Клиенттен қосымша комиссия алынбайды.", tone: "ice" },
      { t: "Ақша қорғалған", d: "Төлемді банк өңдейді. Пайдаланылмағаны оферта бойынша қайтарылады.", tone: "peach" },
      { t: "Мекемеге әділ", d: "Комиссия келісімшартта алдын ала жазылады, рейтинг өссе — азаяды.", tone: "lilac" },
      { t: "Жергілікті", d: "Алматыдан бастаймыз, жергілікті кафе мен шеберлермен бірге өсеміз.", tone: "lime" },
    ],
    companyTitle: "Компания туралы",
    contactsTitle: "Байланыс",
    cta: "Medeo-ны ашу",
    ctaVenue: "Мекемелерге",
  },
};

export type PagesDict = typeof kk;

const ru: PagesDict = {
  offers: {
    meta: { title: "Предложения — Medeo", description: "Пакеты кофе, еды и стрижек: цена, скидка, срок. Покупка — в приложении Medeo в Telegram." },
    title: "Предложения",
    lead: "Пакеты заведений: оплачиваете несколько раз заранее — получаете дешевле. Покупка в приложении Medeo в Telegram, без установки.",
    all: "Все",
    kinds: { coffee: "Кофе", food: "Еда", hair: "Стрижка" },
    valid: "Действует {d} дней",
    perUnit: "{p} / {u}",
    buy: "Купить в Telegram",
    ended: "Продажи завершены",
    note: "Цены в тенге, все налоги включены. Без дополнительных комиссий. Скидка — по сравнению с обычной ценой заведения.",
    howLink: "Как купить →",
    empty: "Предложения скоро появятся. Пока откройте приложение Medeo в Telegram.",
    unitsSuffix: " шт.",
  },
  about: {
    meta: { title: "О нас — Medeo", description: "Medeo — абонементы в любимые места Алматы. Что значит наше название, наша цель и принципы." },
    kicker: "О нас",
    title: "Чтобы возвращаться в любимые места было легко",
    lead: "Medeo — сервис абонементов внутри Telegram. Клиент заранее и дешевле покупает несколько услуг любимой кофейни, столовой или барбершопа, а заведение получает постоянного гостя и деньги заранее.",
    nameTitle: "Почему Medeo?",
    nameText: [
      "Медеу — символ Алматы: каток среди гор. Многие алматинцы брали туда сезонный абонемент и возвращались снова и снова.",
      "Наш пакет — такой же абонемент: платите один раз и приходите в любимое место в любой день. Пробитые кружки на билете на сайте — использованные единицы.",
    ],
    missionTitle: "Наша цель",
    mission: "Чтобы клиент экономил, заведение находило постоянных гостей, а расчёты между ними были прозрачными и простыми.",
    valuesTitle: "Наши принципы",
    values: [
      { t: "Открытая цена", d: "Цена и скидка видны до покупки. Дополнительной комиссии с покупателя нет.", tone: "ice" },
      { t: "Деньги под защитой", d: "Платёж обрабатывает банк. Неиспользованное возвращается по оферте.", tone: "peach" },
      { t: "Честно к заведению", d: "Комиссия заранее прописана в договоре и снижается с ростом рейтинга.", tone: "lilac" },
      { t: "Местные", d: "Начинаем с Алматы и растём вместе с местными кафе и мастерами.", tone: "lime" },
    ],
    companyTitle: "О компании",
    contactsTitle: "Контакты",
    cta: "Открыть Medeo",
    ctaVenue: "Заведениям",
  },
};

const en: PagesDict = {
  offers: {
    meta: { title: "Offers · Medeo", description: "Coffee, food and haircut packs: price, discount, validity. Buy them in the Medeo app in Telegram." },
    title: "Offers",
    lead: "Packs from places: pay for several visits in advance and get them cheaper. You buy in the Medeo app in Telegram, with nothing to install.",
    all: "All",
    kinds: { coffee: "Coffee", food: "Food", hair: "Haircuts" },
    valid: "Valid for {d} days",
    perUnit: "{p} / {u}",
    buy: "Buy in Telegram",
    ended: "No longer on sale",
    note: "Prices in tenge, all taxes included. No extra fees. The discount is compared with the place's regular price.",
    howLink: "How to buy →",
    empty: "Offers are coming soon. In the meantime, open the Medeo app in Telegram.",
    unitsSuffix: "",
  },
  about: {
    meta: { title: "About us · Medeo", description: "Medeo: packs for your favorite places in Almaty. What our name means, our goal and our principles." },
    kicker: "About us",
    title: "Making it easy to keep going back to your favorite places",
    lead: "Medeo is a pack service inside Telegram. Customers buy several services from their favorite coffee shop, canteen or barber in advance and for less, and the place gets a regular guest and money upfront.",
    nameTitle: "Why Medeo?",
    nameText: [
      "Medeu is a symbol of Almaty: an ice rink among the mountains. Many people in Almaty bought a season pass there and came back again and again.",
      "Our pack is the same kind of pass: pay once and come to your favorite place any day. The punched circles on the ticket on our site are the uses you've spent.",
    ],
    missionTitle: "Our goal",
    mission: "For customers to save, for places to find regular guests, and for the payments between them to be clear and simple.",
    valuesTitle: "Our principles",
    values: [
      { t: "Open prices", d: "You see the price and the discount before you buy. Buyers pay no extra fee.", tone: "ice" },
      { t: "Your money is protected", d: "The payment is processed by the bank. What's unused is refunded under the public offer.", tone: "peach" },
      { t: "Fair to places", d: "The commission is set in the agreement upfront and goes down as the rating goes up.", tone: "lilac" },
      { t: "Local", d: "We're starting in Almaty and growing together with local cafes and specialists.", tone: "lime" },
    ],
    companyTitle: "About the company",
    contactsTitle: "Contacts",
    cta: "Open Medeo",
    ctaVenue: "For places",
  },
};

export const PAGES: Record<Lang, PagesDict> = { kk, ru, en };
