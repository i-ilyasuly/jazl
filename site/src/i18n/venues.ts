// «Мекемелерге» беті — Figma «Medeo · Мекемелерге · Таңдалған нұсқа (B негізінде)» (76:5422): қазақша 76:5424, орысша 80:5563,
// мобиль 78:5547 / 80:6172. Мәтін Figma-дан сөзбе-сөз. Форма мәтіндері (қате, сәтті жіберілді) — жаңа жазылған.

type Lang = "kk" | "ru" | "en";

const kk = {
  meta: { title: "Мекемелерге — Medeo", description: "Ақша — алдын ала, қонақ — қайта-қайта. Medeo арқылы мекемеңіздің пакеттерін қосымшада сатыңыз. Алғашқы 3 айда комиссия 5%, қосылу тегін." },
  hero: {
    badge: "Мекемелерге · Medeo серіктестері",
    line1: "Ақша — алдын ала.",
    line2: "Қонақ — қайта-қайта.",
    lead: "Қонақтар Medeo қосымшасы арқылы мекемеңізден жеңілдікпен пакет сатып алады — «10 кофе», «5 түскі ас» — сосын қайта келіп пайдаланады. Кассаны ауыстыру қажет емес.",
    apply: "Өтінім қалдыру",
    demo: "15 минуттық демо",
    stats: [["5%", "комиссия, алғашқы 3 ай"], ["0 ₸", "қосылу"], ["10 мин", "кассирді үйрету"]],
  },
  hundred: {
    title: "Әр 100 ₸-ден сізге қанша қалады?",
    lead: "Агрегатор комиссиясы, жарнамасы мен акциялары қосылғанда — әдеттегі жағдай. Банк комиссиясы екі жақта да бөлек.",
    rows: [
      { name: "Жеткізу агрегаторы", note: "комиссия 25–35%", value: "65–75 ₸", pct: 70, hi: false },
      { name: "Medeo", note: "алғашқы 3 айда 5%", value: "95 ₸", pct: 95, hi: true },
    ],
  },
  benefits: {
    title: "Мекемеңізге не береді?",
    chartTitle: "Бос сағаттар толады",
    chartLead: "Пакетті тек таңертеңге не түскі уақытқа арнап жасаңыз — қонақ сол уақытта келеді.",
    legendBase: "әдеттегі ағын",
    legendMedeo: "Medeo пакеттері",
    cards: [
      { t: "Ақша алдын ала", d: "Қонақ пакетті бірден төлейді, ақша келісімшарт бойынша аударылады.", tone: "peach" },
      { t: "Қонақ қайта оралады", d: "Пакет алынған — қонақ бәсекелеске емес, сізге келеді.", tone: "ice" },
      { t: "Курьер де келе алады", d: "Қонақ үйден тапсырыс беріп, өз курьерін жібереді. Курьер 4 таңбалы кодты айтады.", tone: "paper" },
      { t: "Филиалды өзіңіз таңдайсыз", d: "Пакет тек белгілі филиалдарда жұмыс істей алады.", tone: "lime" },
    ],
  },
  climb: {
    title: "Қосылу — тауға шығу сияқты, бірақ жеңіл",
    lead: "Әр қадамда жаныңыздамыз. Бірінші пакеттен тұрақты қонаққа дейін — шамамен 2 апта.",
    steps: [
      { h: "1 700 м", t: "Тұрақты қонақтар", d: "Қонақтар пакетпен қайта-қайта келеді. Рейтинг өссе — комиссия азаяды.", tone: "lime" },
      { h: "1 200 м", t: "Іске қосу", d: "Кассаға QR жапсырмасын қоямыз, кассирді 10 минутта үйретеміз.", tone: "peach" },
      { h: "500 м", t: "Пакеттер", d: "Мәзірден 2–3 позиция: жеңілдік, мерзім, филиал — бәрін өзіңіз белгілейсіз.", tone: "lilac" },
      { h: "0 м", t: "Кездесу", d: "15 минутта телефоннан тірі көрсетеміз. Қосылу тегін.", tone: "ice" },
    ],
  },
  terms: {
    kicker: "Алғашқы 10 серіктеске",
    title: "Ең жақсы шарт — қазір қосылғандарға",
    stats: [["5%", "комиссия алғашқы 3 айда"], ["0 ₸", "қосылу және мәзірді енгізу"], ["1 рет", "аптасына аударым (жоспар бойынша)"]],
    note: "Кейін — стандарт тариф: ол келісімшартта алдын ала жазылады, күтпеген өзгеріс болмайды. Банк комиссиясы бөлек көрсетіледі.",
    rateTitle: "Рейтинг жоғары болса — комиссия азаяды",
    rateLead: "Қонақтар риза болған сайын тариф автоматты түрде төмендейді.",
    rates: [["4,7 ★ · 20 пікір", "8% (−2%)"]],
  },
  faq: {
    title: "Мекемелер жиі сұрайды",
    items: [
      ["«Бізде Kaspi бар»", "Kaspi — төлем тәсілі. Medeo оны ауыстырмайды, қонаққа қайта оралуға себеп береді: пакет алынып қойған."],
      ["«Жеңілдік — шығын емес пе?»", "Жеңілдікті өзіңіз белгілейсіз. Есесіне ақша алдын ала түседі, бос сағаттар толады."],
      ["«Қонақ сатып алып, келмесе ше?»", "Пакеттің ақшасы келісімшарт бойынша сізде. Мерзімін өзіңіз қоясыз, кейін оферта ережесі қолданылады."],
      ["«Кассир қалай түсінеді?»", "Экранда бірлік санымен «Төленді» шығады. Үйрету — 10 минут."],
      ["«Фискальдық чек ше?»", "Онлайн-кассалармен чек автоматты шығатындай нақтылап жатырмыз. Толығы — келісімшартта."],
      ["«Сатылымға кепілдік бар ма?»", "Кепілдік бермейміз — бұл адал болмас еді. Сондықтан бір нүктеден пилот ұсынамыз."],
    ],
  },
  form: {
    title: "Өтінім қалдырыңыз",
    lead: "Хабарласып, 15 минутта телефоннан көрсетеміз. Қосылу тегін, мәзіріңізді өзіміз енгіземіз.",
    checks: ["Кассаны ауыстырудың қажеті жоқ", "Бір нүктеден және 2–3 пакеттен бастаймыз", "Тәуекел жоқ: ештеңе төлемейсіз"],
    venue: "Мекеме атауы", venuePh: "Мысалы, Tolqyn Coffee",
    kind: "Санаты", kinds: { coffee: "Кофехана", food: "Тағам", hair: "Шаштараз" },
    name: "Атыңыз", namePh: "Аты-жөні",
    phone: "Телефон", phonePh: "+7 (___) ___ __ __",
    pos: "Касса бағдарламасы (міндетті емес)", posPh: "iiko, r_keeper, Poster…",
    posOptions: ["iiko", "r_keeper", "Poster", "Syrve", "Paloma365", "Басқа", "Касса бағдарламасы жоқ"],
    consentA: "Құпиялылық саясатымен", consentB: " келісемін",
    submit: "Өтінім жіберу",
    sending: "Жіберіліп жатыр…",
    or: "Немесе толық өтінімді бірден өзіңіз толтырыңыз:", orLink: "өтінім беті",
    ok: "Рахмет! Өтінім қабылданды. Жақын арада хабарласамыз.",
    okNo: "Өтінім №{no}",
    err: "Жіберілмеді. Өрістерді тексеріп, қайта көріңіз немесе Telegram-да жазыңыз.",
    errFields: { venue: "Мекеме атауын жазыңыз", name: "Атыңызды жазыңыз", phone: "Телефонды толық жазыңыз", consent: "Келісімді белгілеңіз" } as Record<string, string>,
  },
};

export type VenuesDict = typeof kk;

const ru: VenuesDict = {
  meta: { title: "Заведениям — Medeo", description: "Деньги — заранее, гость — снова и снова. Продавайте пакеты своего заведения в приложении Medeo. Первые 3 месяца комиссия 5%, подключение бесплатно." },
  hero: {
    badge: "Заведениям · партнёры Medeo",
    line1: "Деньги — заранее.",
    line2: "Гость — снова и снова.",
    lead: "Гости покупают у вас пакеты со скидкой через приложение Medeo — «10 кофе», «5 обедов» — и возвращаются, чтобы их использовать. Менять кассу не нужно.",
    apply: "Оставить заявку",
    demo: "Демо за 15 минут",
    stats: [["5%", "комиссия, первые 3 месяца"], ["0 ₸", "подключение"], ["10 мин", "обучение кассира"]],
  },
  hundred: {
    title: "Сколько остаётся вам с каждых 100 ₸?",
    lead: "Обычная картина с учётом комиссии, рекламы и акций агрегатора. Комиссия банка в обоих случаях отдельно.",
    rows: [
      { name: "Агрегатор доставки", note: "комиссия 25–35%", value: "65–75 ₸", pct: 70, hi: false },
      { name: "Medeo", note: "5% первые 3 месяца", value: "95 ₸", pct: 95, hi: true },
    ],
  },
  benefits: {
    title: "Что это даёт заведению?",
    chartTitle: "Пустые часы заполняются",
    chartLead: "Сделайте пакет только на утро или обед — гость придёт именно в это время.",
    legendBase: "обычный поток",
    legendMedeo: "пакеты Medeo",
    cards: [
      { t: "Деньги заранее", d: "Гость оплачивает пакет сразу, деньги перечисляются по договору.", tone: "peach" },
      { t: "Гость возвращается", d: "Пакет уже куплен — гость придёт к вам, а не к конкуренту.", tone: "ice" },
      { t: "Придёт и курьер", d: "Гость заказывает из дома, курьер называет 4-значный код.", tone: "paper" },
      { t: "Филиалы выбираете вы", d: "Пакет может действовать только в выбранных филиалах.", tone: "lime" },
    ],
  },
  climb: {
    title: "Подключение — как подъём в горы, только легче",
    lead: "Мы рядом на каждом шаге. От первого пакета до постоянного гостя — около 2 недель.",
    steps: [
      { h: "1 700 м", t: "Постоянные гости", d: "Гости возвращаются снова и снова. Растёт рейтинг — снижается комиссия.", tone: "lime" },
      { h: "1 200 м", t: "Запуск", d: "Ставим QR-наклейку на кассу, обучаем кассира за 10 минут.", tone: "peach" },
      { h: "500 м", t: "Пакеты", d: "2–3 позиции из меню: скидку, срок и филиал задаёте сами.", tone: "lilac" },
      { h: "0 м", t: "Встреча", d: "За 15 минут покажем вживую на телефоне. Подключение бесплатно.", tone: "ice" },
    ],
  },
  terms: {
    kicker: "Первым 10 партнёрам",
    title: "Лучшие условия — тем, кто подключится сейчас",
    stats: [["5%", "комиссия первые 3 месяца"], ["0 ₸", "подключение и внесение меню"], ["1 раз", "в неделю выплата (по плану)"]],
    note: "Дальше — стандартный тариф: он заранее прописан в договоре, без неожиданных изменений. Комиссия банка указывается отдельно.",
    rateTitle: "Высокий рейтинг — ниже комиссия",
    rateLead: "Чем довольнее гости, тем ниже тариф — автоматически.",
    rates: [["4,7 ★ · 20 отзывов", "8% (−2%)"]],
  },
  faq: {
    title: "Заведения часто спрашивают",
    items: [
      ["«У нас есть Kaspi»", "Kaspi — способ оплаты. Medeo его не заменяет, а даёт гостю причину вернуться: пакет уже куплен."],
      ["«Скидка — это же убыток?»", "Скидку задаёте вы. Взамен деньги приходят заранее, а пустые часы заполняются."],
      ["«А если гость купит и не придёт?»", "Деньги за пакет — у вас по договору. Срок задаёте вы, дальше действуют правила оферты."],
      ["«Как поймёт кассир?»", "На экране появляется «Оплачено» с количеством единиц. Обучение — 10 минут."],
      ["«А фискальный чек?»", "Уточняем автоматическую печать чека через онлайн-кассы. Подробности — в договоре."],
      ["«Есть гарантия продаж?»", "Не даём — это было бы нечестно. Поэтому предлагаем пилот с одной точки."],
    ],
  },
  form: {
    title: "Оставьте заявку",
    lead: "Свяжемся и за 15 минут покажем на телефоне. Подключение бесплатно, меню внесём сами.",
    checks: ["Менять кассу не нужно", "Начинаем с одной точки и 2–3 пакетов", "Без риска: вы ничего не платите"],
    venue: "Название заведения", venuePh: "Например, Tolqyn Coffee",
    kind: "Категория", kinds: { coffee: "Кофейня", food: "Еда", hair: "Барбершоп" },
    name: "Ваше имя", namePh: "Имя и фамилия",
    phone: "Телефон", phonePh: "+7 (___) ___ __ __",
    pos: "Кассовая программа (необязательно)", posPh: "iiko, r_keeper, Poster…",
    posOptions: ["iiko", "r_keeper", "Poster", "Syrve", "Paloma365", "Другая", "Нет кассовой программы"],
    consentA: "Согласен с политикой конфиденциальности", consentB: "",
    submit: "Отправить заявку",
    sending: "Отправляем…",
    or: "Или сразу заполните полную заявку сами:", orLink: "страница заявки",
    ok: "Спасибо! Заявка принята. Скоро свяжемся.",
    okNo: "Заявка №{no}",
    err: "Не отправилось. Проверьте поля и попробуйте ещё раз или напишите в Telegram.",
    errFields: { venue: "Укажите название заведения", name: "Укажите имя", phone: "Укажите телефон полностью", consent: "Отметьте согласие" },
  },
};

const en: VenuesDict = {
  meta: { title: "For places · Medeo", description: "Money upfront, guests coming back again and again. Sell your place's packs in the Medeo app. 5% commission for the first 3 months, free to join." },
  hero: {
    badge: "For places · Medeo partners",
    line1: "Money upfront.",
    line2: "Guests, again and again.",
    lead: "Guests buy discounted packs from you in the Medeo app, like “10 coffees” or “5 lunches”, and come back to use them. No need to change your POS.",
    apply: "Apply",
    demo: "15-minute demo",
    stats: [["5%", "commission, first 3 months"], ["0 ₸", "to join"], ["10 min", "cashier training"]],
  },
  hundred: {
    title: "How much of every 100 ₸ do you keep?",
    lead: "A typical picture, including an aggregator's commission, advertising and promotions. The bank fee is separate in both cases.",
    rows: [
      { name: "Delivery aggregator", note: "25–35% commission", value: "65–75 ₸", pct: 70, hi: false },
      { name: "Medeo", note: "5% for the first 3 months", value: "95 ₸", pct: 95, hi: true },
    ],
  },
  benefits: {
    title: "What does it give your place?",
    chartTitle: "Quiet hours fill up",
    chartLead: "Make a pack just for mornings or lunchtime, and guests will come exactly then.",
    legendBase: "regular traffic",
    legendMedeo: "Medeo packs",
    cards: [
      { t: "Money upfront", d: "The guest pays for the pack right away, and the money is transferred under the agreement.", tone: "peach" },
      { t: "Guests come back", d: "The pack is already bought, so the guest comes to you, not a competitor.", tone: "ice" },
      { t: "Couriers come too", d: "Guests order from home, and the courier gives a 4-digit code.", tone: "paper" },
      { t: "You choose the branches", d: "A pack can work only at the branches you choose.", tone: "lime" },
    ],
  },
  climb: {
    title: "Joining is like climbing a mountain, only easier",
    lead: "We're with you at every step. From the first pack to a regular guest takes about 2 weeks.",
    steps: [
      { h: "1,700 m", t: "Regular guests", d: "Guests come back again and again. As your rating grows, your commission goes down.", tone: "lime" },
      { h: "1,200 m", t: "Launch", d: "We put a QR sticker at the counter and train your cashier in 10 minutes.", tone: "peach" },
      { h: "500 m", t: "Packs", d: "2–3 menu items: you set the discount, validity and branch yourself.", tone: "lilac" },
      { h: "0 m", t: "Meeting", d: "We'll show you live on a phone in 15 minutes. Joining is free.", tone: "ice" },
    ],
  },
  terms: {
    kicker: "For the first 10 partners",
    title: "The best terms for those who join now",
    stats: [["5%", "commission for the first 3 months"], ["0 ₸", "to join and add your menu"], ["Once", "a week payout (as planned)"]],
    note: "After that, the standard tariff applies: it's set in the agreement upfront, with no surprise changes. The bank fee is stated separately.",
    rateTitle: "Higher rating, lower commission",
    rateLead: "The happier your guests, the lower your tariff, automatically.",
    rates: [["4.7 ★ · 20 reviews", "8% (−2%)"]],
  },
  faq: {
    title: "What places often ask",
    items: [
      ["“We already have Kaspi”", "Kaspi is a way to pay. Medeo doesn't replace it; it gives guests a reason to come back, because the pack is already bought."],
      ["“Isn't a discount a loss?”", "You set the discount. In return, the money comes upfront and quiet hours fill up."],
      ["“What if a guest buys and doesn't come?”", "The money for the pack is yours under the agreement. You set the validity period, and after that the public offer rules apply."],
      ["“How will the cashier know?”", "The screen shows “Paid” with the number of uses. Training takes 10 minutes."],
      ["“What about the fiscal receipt?”", "We're working out automatic receipt printing through online cash registers. The details are in the agreement."],
      ["“Do you guarantee sales?”", "We don't, because that wouldn't be honest. That's why we offer a pilot at one location."],
    ],
  },
  form: {
    title: "Apply",
    lead: "We'll get in touch and show you on a phone in 15 minutes. Joining is free, and we'll add your menu ourselves.",
    checks: ["No need to change your POS", "Start with one location and 2–3 packs", "No risk: you don't pay anything"],
    venue: "Place name", venuePh: "For example, Tolqyn Coffee",
    kind: "Category", kinds: { coffee: "Coffee shop", food: "Food", hair: "Barber" },
    name: "Your name", namePh: "First and last name",
    phone: "Phone", phonePh: "+7 (___) ___ __ __",
    pos: "POS software (optional)", posPh: "iiko, r_keeper, Poster…",
    posOptions: ["iiko", "r_keeper", "Poster", "Syrve", "Paloma365", "Other", "No POS software"],
    consentA: "I agree to the Privacy Policy", consentB: "",
    submit: "Send application",
    sending: "Sending…",
    or: "Or fill out the full application yourself:", orLink: "application page",
    ok: "Thank you! We've received your application and will be in touch soon.",
    okNo: "Application #{no}",
    err: "It didn't send. Check the fields and try again, or message us in Telegram.",
    errFields: { venue: "Enter the place name", name: "Enter your name", phone: "Enter your full phone number", consent: "Tick the consent box" },
  },
};

export const VENUES: Record<Lang, VenuesDict> = { kk, ru, en };

/** «Бос сағаттар толады» кестесі (Figma «кесте»): сағат, жалпы биіктік, оның ішінде Medeo пакеттері */
export const HOURS_CHART: [string, number, number][] = [
  ["08", 60, 0], ["09", 90, 0], ["10", 90, 50], ["11", 90, 60], ["12", 110, 0], ["13", 120, 0], ["14", 105, 55],
  ["15", 95, 65], ["16", 95, 60], ["17", 60, 0], ["18", 100, 0], ["19", 90, 0], ["20", 70, 0],
];
