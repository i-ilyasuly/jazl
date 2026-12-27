// Банк (Halyk ePay) талап ететін беттер — Figma «Medeo · Банк талап ететін беттер» (69:2230: қазақша, орысша, мобиль).
// Мәтін Figma-дан сөзбе-сөз. Мекенжайлар беті (places) — үлгі деректер: тек DEMO режимінде, әйтпесе бос күй.
import type { PageKey } from "../routes";

export type DocSection = { h: string; items: string[] };
export type DocPage = { key: PageKey; title: string; lead: string; sections: DocSection[] };
export type Place = { letter: string; tone: "ice" | "peach" | "lilac"; cat: "coffee" | "food" | "barber"; name: string; kind: string; address: string; contact: string; map: string };

type Lang = "kk" | "ru" | "en";

export const DOC_ORDER: PageKey[] = ["payment", "buy", "service", "security", "personal", "places"];

export const DOC_UI: Record<Lang, { home: string; docs: string; updated: string; date: string; filterAll: string; filters: Record<Place["cat"], string>; demoNote: string; empty: string; emptyCta: string }> = {
  kk: {
    home: "Басты бет", docs: "Құжаттар", updated: "Соңғы жаңарту", date: "27.11.2026",
    filterAll: "Барлығы", filters: { coffee: "Кофе", food: "Тағам", barber: "Шаштараз" },
    demoNote: "Үлгі деректер: серіктестермен шарт жасалған соң нақты мекемелер шығады.",
    empty: "Серіктес мекемелердің тізімі шарттар жасалған соң осы жерде жарияланады. Әзірге толық тізімді Medeo қосымшасынан көре аласыз.",
    emptyCta: "Medeo қосымшасы",
  },
  ru: {
    home: "Главная", docs: "Документы", updated: "Обновлено", date: "27.11.2026",
    filterAll: "Все", filters: { coffee: "Кофе", food: "Еда", barber: "Стрижка" },
    demoNote: "Пример данных: реальные заведения появятся после подписания договоров с партнёрами.",
    empty: "Список заведений-партнёров будет опубликован здесь после подписания договоров. Пока полный список доступен в приложении Medeo.",
    emptyCta: "Приложение Medeo",
  },
  en: {
    home: "Home", docs: "Documents", updated: "Last updated", date: "Nov 27, 2026",
    filterAll: "All", filters: { coffee: "Coffee", food: "Food", barber: "Haircuts" },
    demoNote: "Sample data: real places will appear once agreements with partners are signed.",
    empty: "The list of partner places will be published here once agreements are signed. For now, you can see the full list in the Medeo app.",
    emptyCta: "The Medeo app",
  },
};

export const DOCS: Record<Lang, DocPage[]> = {
  kk: [
    {
      key: "payment", title: "Төлем және қайтару",
      lead: "Пакетті банк картасымен немесе Halyk QR арқылы төлейсіз. Төлемді Halyk Bank (ePay) өңдейді.",
      sections: [
        { h: "Төлем тәсілдері", items: ["Visa және Mastercard — кез келген банктің картасы.", "Halyk QR — Homebank қосымшасы арқылы.", "Карта деректерін Medeo көрмейді және сақтамайды: оларды банктің қорғалған төлем беті қабылдайды."] },
        { h: "Баға және комиссия", items: ["Баға теңгемен көрсетіледі, барлық салықтарды қоса.", "Клиенттен қосымша комиссия алынбайды.", "Пакеттің толық бағасы төлем алдында көрсетіледі."] },
        { h: "Түбіртек", items: ["Төлем сәтті өткен соң түбіртек қосымшада бірден шығады."] },
        { h: "Қайтару шарттары", items: ["Пакеттен бірде-бір бірлік қолданылмаса — сатып алғаннан кейін 14 күн ішінде толық қайтарылады.", "Мекеме қызмет көрсете алмаса (жабылса, бас тартса) — пайдаланылмаған бірліктердің құны қайтарылады.", "Мерзімі өткен соң 3 күн ішінде пакетті қайта алсаңыз, қалған бірліктер жаңа пакетке көшеді. Әйтпесе күйеді, олардың ақшасы қайтарылмайды.", "Бұрын сатып алынған пакеттерге сатып алу сәтіндегі ереже қолданылады."] },
        { h: "Қайтаруды қалай сұрауға болады", items: ["Medeo → Пакеттерім → пакет → «Ақшаны қайтару».", "Немесе қолдау қызметіне жазыңыз: Telegram, күн сайын 09:00–23:00."] },
        { h: "Ақша қашан түседі", items: ["Halyk Bank картасына — сол күні.", "Қазақстанның басқа банктерінің карталарына — 3–5 жұмыс күні.", "Шетелдік банктердің карталарына — банк ережесіне байланысты ұзағырақ."] },
      ],
    },
    {
      key: "buy", title: "Қалай сатып алуға болады",
      lead: "Пакетті сатып алу — алты қадам, бәрі Medeo қосымшасында.",
      sections: [
        { h: "1. Medeo-ны ашыңыз", items: ["Телефоныңызда Medeo қосымшасын ашыңыз. Телефон нөмірі, Google, Apple не Telegram арқылы кіресіз."] },
        { h: "2. Ұсынысты таңдаңыз", items: ["Мекеме, пакет көлемі, бағасы, мерзімі және қай филиалда жұмыс істейтіні көрсетілген."] },
        { h: "3. «Төлеу» батырмасын басыңыз", items: ["Тәсілді таңдаңыз: банк картасы (Visa, Mastercard) немесе Halyk QR."] },
        { h: "4. Банк бетінде растаңыз", items: ["Төлем 3-D Secure арқылы расталады: банк SMS немесе қосымша арқылы сұрайды."] },
        { h: "5. Пакет сізде", items: ["Пакет «Пакеттерім» бөліміне түседі, түбіртек бірден келеді."] },
        { h: "6. Мекемеде қолданыңыз", items: ["Кассадағы QR-ды сканерлеңіз — пакеттен бір бірлік шегеріледі. Қалдық пен мерзім әрдайым көрініп тұрады."] },
        { h: "Тапсырыстан бас тарту", items: ["Пакеттен ештеңе қолданылмаса, 14 күн ішінде ақшаны толық қайтаруға болады."] },
      ],
    },
    {
      key: "service", title: "Қызмет көрсету шарттары",
      lead: "Пакет — мекеменің бірнеше қызметін алдын ала және жеңілдікпен сатып алу.",
      sections: [
        { h: "Қызметті кім көрсетеді", items: ["Қызметті мекеме көрсетеді. Medeo мекеменің агенті ретінде пакетті сатады және оның есебін жүргізеді."] },
        { h: "Мерзімі", items: ["Пакеттің мерзімі ұсыныс бетінде көрсетіледі (мысалы, 30 күн).", "Мерзімі өткен соң 3 күн ішінде пакетті қайта алсаңыз, қалған бірліктер жаңа пакетке көшеді, әйтпесе күйеді."] },
        { h: "Қай жерде және қашан", items: ["Пакет тек көрсетілген филиалдарда жұмыс істейді.", "Кейбір пакеттер белгілі уақытқа арналған (мысалы, таңертең 08:00–11:00) — бұл ұсыныста жазылады."] },
        { h: "Қалай алуға болады", items: ["Мекемеге өзіңіз келесіз және кассадағы QR-ды сканерлейсіз.", "Мекеме рұқсат етсе — тапсырыс беріп, курьер жіберуге болады; курьер 4 таңбалы кодты айтады."] },
        { h: "Шектеулер", items: ["Пакетті басқа мекемеде қолдануға болмайды.", "Бір қолдану — бір бірлік."] },
        { h: "Қызмет көрсетілмесе", items: ["Қосымшада «Мекеме қабылдамады» шағымын жіберіңіз — 24 сағат ішінде жауап береміз.", "Пайдаланылмаған бірліктердің құны қайтарылады."] },
      ],
    },
    {
      key: "security", title: "Төлем қауіпсіздігі",
      lead: "Карта деректеріңіз Medeo-ға түспейді: төлемді банк қабылдайды және өңдейді.",
      sections: [
        { h: "Төлемді банк өңдейді", items: ["Төлемдерді Halyk Bank (ePay) өңдейді. Банк халықаралық PCI DSS қауіпсіздік стандартына сай жұмыс істейді."] },
        { h: "3-D Secure", items: ["Visa Secure және Mastercard ID Check: әр төлемді банк SMS немесе банк қосымшасы арқылы растайды."] },
        { h: "Карта деректері", items: ["Medeo карта нөмірін, мерзімін және CVV кодын көрмейді және сақтамайды.", "Сақталған карта — банк беретін қауіпсіз белгі (токен), карта нөмірі емес."] },
        { h: "Қорғалған байланыс", items: ["Сайт пен қосымша тек қорғалған HTTPS байланысымен жұмыс істейді."] },
        { h: "Алаяқтыққа қарсы", items: ["Мекемедегі QR-код 30 секунд сайын жаңарады — оны көшіріп қолдану мүмкін емес.", "Күдікті әрекеттер бақыланады."] },
        { h: "Кеңес", items: ["Карта деректерін және SMS кодын ешкімге айтпаңыз. Medeo ешқашан SMS кодты сұрамайды."] },
      ],
    },
    {
      key: "personal", title: "Жеке деректерді қорғау",
      lead: "Дербес деректерді жинау және өңдеу туралы келісім — Қазақстан Республикасының «Дербес деректер және оларды қорғау туралы» Заңына сәйкес.",
      sections: [
        { h: "Қандай деректер жиналады", items: ["Аты-жөніңіз және кіру деректері: телефон нөмірі, e-mail (Google, Apple) не Telegram аты мен ID.", "Сатып алулар, қолданулар және төлемдер тарихы."] },
        { h: "Не үшін", items: ["Пакетті сату және есебін жүргізу, түбіртек беру, мекемеде қолдану.", "Қолдау қызметі, шағымдарды қарау, заң талаптарын орындау."] },
        { h: "Кімге беріледі", items: ["Мекемеге — тапсырысты орындауға қажеттісі ғана.", "Банкке — төлемді өңдеу үшін.", "Мемлекеттік органдарға — заң талап еткенде ғана."] },
        { h: "Сақтау және жою", items: ["Деректер қызмет көрсетуге қажетті мерзімге сақталады.", "Жою: Medeo → Профиль → Қолданба туралы → «Деректерді жою»."] },
        { h: "Сіздің құқықтарыңыз", items: ["Деректеріңізді білу, түзету және жою.", "Келісімді кез келген уақытта кері қайтару."] },
      ],
    },
    {
      key: "places", title: "Мекемелер мен мекенжайлар",
      lead: "Пакеттер қолданылатын мекемелер: мекенжайы, байланысы, жұмыс уақыты және жол сызбасы.",
      sections: [],
    },
  ],
  ru: [
    {
      key: "payment", title: "Оплата и возврат",
      lead: "Пакет оплачивается банковской картой или через Halyk QR. Платёж обрабатывает Halyk Bank (ePay).",
      sections: [
        { h: "Способы оплаты", items: ["Visa и Mastercard — карта любого банка.", "Halyk QR — через приложение Homebank.", "Medeo не видит и не хранит данные карты: их принимает защищённая платёжная страница банка."] },
        { h: "Цена и комиссия", items: ["Цены указаны в тенге, все налоги включены.", "Дополнительная комиссия с покупателя не взимается.", "Полная стоимость пакета показывается до оплаты."] },
        { h: "Чек", items: ["После успешной оплаты чек сразу появляется в приложении."] },
        { h: "Условия возврата", items: ["Если из пакета не использовано ни одной единицы — полный возврат в течение 14 дней с момента покупки.", "Если заведение не может оказать услугу (закрылось, отказало) — возвращается стоимость неиспользованных единиц.", "Если в течение 3 дней после окончания срока купить пакет снова, оставшиеся единицы перейдут в новый пакет. Иначе они сгорят, деньги за них не возвращаются.", "К пакетам, купленным ранее, применяются правила, действовавшие на момент покупки."] },
        { h: "Как запросить возврат", items: ["Medeo → Мои пакеты → пакет → «Вернуть деньги».", "Или напишите в поддержку: Telegram, ежедневно 09:00–23:00."] },
        { h: "Когда поступят деньги", items: ["На карту Halyk Bank — в тот же день.", "На карты других банков Казахстана — 3–5 рабочих дней.", "На карты зарубежных банков — дольше, по правилам банка."] },
      ],
    },
    {
      key: "buy", title: "Как купить",
      lead: "Покупка пакета — шесть шагов, всё в приложении Medeo.",
      sections: [
        { h: "1. Откройте Medeo", items: ["Откройте приложение Medeo на телефоне. Войти можно по номеру телефона, через Google, Apple или Telegram."] },
        { h: "2. Выберите предложение", items: ["Указаны заведение, объём пакета, цена, срок и филиалы, где он действует."] },
        { h: "3. Нажмите «Оплатить»", items: ["Выберите способ: банковская карта (Visa, Mastercard) или Halyk QR."] },
        { h: "4. Подтвердите в банке", items: ["Платёж подтверждается через 3-D Secure: банк запросит SMS или подтверждение в приложении."] },
        { h: "5. Пакет у вас", items: ["Пакет появится в разделе «Мои пакеты», чек придёт сразу."] },
        { h: "6. Используйте в заведении", items: ["Отсканируйте QR на кассе — из пакета спишется одна единица. Остаток и срок всегда видны."] },
        { h: "Отказ от покупки", items: ["Если из пакета ничего не использовано, деньги можно полностью вернуть в течение 14 дней."] },
      ],
    },
    {
      key: "service", title: "Условия оказания услуг",
      lead: "Пакет — это несколько услуг заведения, купленных заранее и со скидкой.",
      sections: [
        { h: "Кто оказывает услугу", items: ["Услугу оказывает заведение. Medeo как агент заведения продаёт пакет и ведёт его учёт."] },
        { h: "Срок", items: ["Срок пакета указан на странице предложения (например, 30 дней).", "Если в течение 3 дней после окончания срока купить пакет снова, оставшиеся единицы перейдут в новый пакет, иначе сгорят."] },
        { h: "Где и когда", items: ["Пакет действует только в указанных филиалах.", "Некоторые пакеты рассчитаны на определённое время (например, утром 08:00–11:00) — это указано в предложении."] },
        { h: "Как получить", items: ["Приходите в заведение и сканируйте QR на кассе.", "Если заведение разрешает — можно оформить заказ и отправить курьера; курьер называет 4-значный код."] },
        { h: "Ограничения", items: ["Пакет нельзя использовать в другом заведении.", "Одно использование — одна единица."] },
        { h: "Если услугу не оказали", items: ["Отправьте в приложении жалобу «Заведение не приняло» — ответим в течение 24 часов.", "Стоимость неиспользованных единиц будет возвращена."] },
      ],
    },
    {
      key: "security", title: "Безопасность платежей",
      lead: "Данные вашей карты не попадают в Medeo: платёж принимает и обрабатывает банк.",
      sections: [
        { h: "Платёж обрабатывает банк", items: ["Платежи обрабатывает Halyk Bank (ePay). Банк работает по международному стандарту безопасности PCI DSS."] },
        { h: "3-D Secure", items: ["Visa Secure и Mastercard ID Check: каждый платёж банк подтверждает через SMS или своё приложение."] },
        { h: "Данные карты", items: ["Medeo не видит и не хранит номер карты, срок действия и CVV.", "Сохранённая карта — это защищённый токен банка, а не номер карты."] },
        { h: "Защищённое соединение", items: ["Сайт и приложение работают только по защищённому соединению HTTPS."] },
        { h: "Защита от мошенничества", items: ["QR-код в заведении обновляется каждые 30 секунд — скопировать его нельзя.", "Подозрительные действия отслеживаются."] },
        { h: "Совет", items: ["Никому не сообщайте данные карты и SMS-код. Medeo никогда не запрашивает SMS-код."] },
      ],
    },
    {
      key: "personal", title: "Защита персональных данных",
      lead: "Согласие на сбор и обработку персональных данных — в соответствии с Законом Республики Казахстан «О персональных данных и их защите».",
      sections: [
        { h: "Какие данные собираются", items: ["Имя и данные для входа: номер телефона, e-mail (Google, Apple) либо имя и ID в Telegram.", "История покупок, использований и платежей."] },
        { h: "Для чего", items: ["Продажа и учёт пакетов, выдача чеков, использование в заведении.", "Поддержка, рассмотрение жалоб, выполнение требований закона."] },
        { h: "Кому передаются", items: ["Заведению — только то, что нужно для выполнения заказа.", "Банку — для обработки платежа.", "Государственным органам — только по требованию закона."] },
        { h: "Хранение и удаление", items: ["Данные хранятся столько, сколько нужно для оказания услуг.", "Удалить: Medeo → Профиль → О приложении → «Удалить данные»."] },
        { h: "Ваши права", items: ["Знать, исправлять и удалять свои данные.", "В любой момент отозвать согласие."] },
      ],
    },
    {
      key: "places", title: "Заведения и адреса",
      lead: "Заведения, где действуют пакеты: адрес, контакты, часы работы и схема проезда.",
      sections: [],
    },
  ],
  en: [
    {
      key: "payment", title: "Payment and refunds",
      lead: "You pay for a pack by bank card or via Halyk QR. The payment is processed by Halyk Bank (ePay).",
      sections: [
        { h: "Ways to pay", items: ["Visa and Mastercard: a card from any bank.", "Halyk QR: through the Homebank app.", "Medeo doesn't see or store your card data: it's taken by the bank's secure payment page."] },
        { h: "Price and fees", items: ["Prices are in tenge, all taxes included.", "Buyers pay no extra fee.", "The full price of the pack is shown before you pay."] },
        { h: "Receipt", items: ["After a successful payment, the receipt appears in the app right away."] },
        { h: "Refund terms", items: ["If you haven't used anything from the pack, you get a full refund within 14 days of purchase.", "If the place can't provide the service (it closed or refused), the value of the unused uses is refunded.", "If you buy the pack again within 3 days after it expires, the remaining uses move to the new pack. Otherwise they expire, and the money for them isn't refunded.", "Packs bought earlier follow the rules in effect at the time of purchase."] },
        { h: "How to request a refund", items: ["Medeo → My packs → the pack → “Refund”.", "Or write to support: Telegram, every day 09:00–23:00."] },
        { h: "When the money arrives", items: ["To a Halyk Bank card: the same day.", "To cards of other banks in Kazakhstan: 3–5 business days.", "To cards of foreign banks: longer, according to the bank's rules."] },
      ],
    },
    {
      key: "buy", title: "How to buy",
      lead: "Buying a pack takes six steps, all in the Medeo app.",
      sections: [
        { h: "1. Open Medeo", items: ["Open the Medeo app on your phone. You can sign in with your phone number, Google, Apple or Telegram."] },
        { h: "2. Choose an offer", items: ["You'll see the place, the pack size, the price, the validity period and the branches where it works."] },
        { h: "3. Tap “Pay”", items: ["Choose how to pay: bank card (Visa, Mastercard) or Halyk QR."] },
        { h: "4. Confirm with your bank", items: ["The payment is confirmed through 3-D Secure: the bank asks for an SMS code or confirmation in its app."] },
        { h: "5. The pack is yours", items: ["The pack appears in “My packs”, and the receipt arrives right away."] },
        { h: "6. Use it at the place", items: ["Scan the QR at the counter, and one use comes off your pack. You can always see what's left and the expiry date."] },
        { h: "Canceling a purchase", items: ["If you haven't used anything from the pack, you can get a full refund within 14 days."] },
      ],
    },
    {
      key: "service", title: "Terms of service",
      lead: "A pack is several services from a place, bought in advance at a discount.",
      sections: [
        { h: "Who provides the service", items: ["The place provides the service. As the place's agent, Medeo sells the pack and keeps its records."] },
        { h: "Validity period", items: ["The pack's validity period is stated on the offer page (for example, 30 days).", "If you buy the pack again within 3 days after it expires, the remaining uses move to the new pack. Otherwise they expire."] },
        { h: "Where and when", items: ["The pack works only at the listed branches.", "Some packs are for a set time of day (for example, mornings 08:00–11:00), as stated in the offer."] },
        { h: "How to get it", items: ["Come to the place and scan the QR at the counter.", "If the place allows it, you can place an order and send a courier; the courier gives a 4-digit code."] },
        { h: "Restrictions", items: ["A pack can't be used at a different place.", "One visit is one use."] },
        { h: "If you weren't served", items: ["Send a “The place didn't accept it” complaint in the app, and we'll reply within 24 hours.", "The value of the unused uses will be refunded."] },
      ],
    },
    {
      key: "security", title: "Payment security",
      lead: "Your card data never reaches Medeo: the bank takes and processes the payment.",
      sections: [
        { h: "The bank processes the payment", items: ["Payments are processed by Halyk Bank (ePay). The bank follows the international PCI DSS security standard."] },
        { h: "3-D Secure", items: ["Visa Secure and Mastercard ID Check: the bank confirms every payment by SMS or in its app."] },
        { h: "Card data", items: ["Medeo doesn't see or store the card number, expiry date or CVV.", "A saved card is a secure bank token, not the card number."] },
        { h: "Secure connection", items: ["The site and the app work only over a secure HTTPS connection."] },
        { h: "Fraud protection", items: ["The QR code at the place refreshes every 30 seconds, so it can't be copied.", "Suspicious activity is monitored."] },
        { h: "Tip", items: ["Never share your card details or SMS code with anyone. Medeo never asks for an SMS code."] },
      ],
    },
    {
      key: "personal", title: "Personal data protection",
      lead: "Consent to the collection and processing of personal data, in accordance with the Law of the Republic of Kazakhstan “On Personal Data and Their Protection”.",
      sections: [
        { h: "What data is collected", items: ["Your name and sign-in data: phone number, email (Google, Apple) or Telegram name and ID.", "Your history of purchases, uses and payments."] },
        { h: "What for", items: ["Selling and keeping records of packs, issuing receipts, using packs at places.", "Support, reviewing complaints, meeting legal requirements."] },
        { h: "Who it's shared with", items: ["The place: only what's needed to fulfill the order.", "The bank: to process the payment.", "Government authorities: only when required by law."] },
        { h: "Storage and deletion", items: ["Data is kept as long as needed to provide the services.", "To delete it: Medeo → Profile → About the app → “Delete data”."] },
        { h: "Your rights", items: ["To know, correct and delete your data.", "To withdraw your consent at any time."] },
      ],
    },
    {
      key: "places", title: "Places and addresses",
      lead: "The places where packs work: address, contacts, opening hours and directions.",
      sections: [],
    },
  ],
};

/** Үлгі мекемелер (Figma) — тек DEMO режимінде */
export const DEMO_PLACES: Record<Lang, Place[]> = {
  kk: [
    { letter: "T", tone: "ice", cat: "coffee", name: "Tolqyn Coffee", kind: "Кофехана", address: "Алматы қ., Абай д-лы, 10", contact: "+7 (727) 000-00-01 · Дс–Жс, 08:00–22:00", map: "2ГИС-те жол сызбасы" },
    { letter: "T", tone: "ice", cat: "coffee", name: "Tolqyn Coffee", kind: "Кофехана", address: "Алматы қ., Достық д-лы, 52", contact: "+7 (727) 000-00-02 · Дс–Жс, 08:00–22:00", map: "2ГИС-те жол сызбасы" },
    { letter: "K", tone: "peach", cat: "food", name: "Köshe Doner", kind: "Тағам", address: "Алматы қ., Сейфуллин д-лы, 500", contact: "+7 (727) 000-00-03 · Дс–Жс, 10:00–23:00", map: "2ГИС-те жол сызбасы" },
    { letter: "Q", tone: "lilac", cat: "barber", name: "Qaishy Barber", kind: "Шаштараз", address: "Алматы қ., Тимирязев к-сі, 42", contact: "+7 (727) 000-00-04 · Дс–Сб, 10:00–21:00", map: "2ГИС-те жол сызбасы" },
  ],
  ru: [
    { letter: "T", tone: "ice", cat: "coffee", name: "Tolqyn Coffee", kind: "Кофейня", address: "г. Алматы, пр. Абая, 10", contact: "+7 (727) 000-00-01 · Пн–Вс, 08:00–22:00", map: "Схема проезда в 2ГИС" },
    { letter: "T", tone: "ice", cat: "coffee", name: "Tolqyn Coffee", kind: "Кофейня", address: "г. Алматы, пр. Достык, 52", contact: "+7 (727) 000-00-02 · Пн–Вс, 08:00–22:00", map: "Схема проезда в 2ГИС" },
    { letter: "K", tone: "peach", cat: "food", name: "Köshe Doner", kind: "Еда", address: "г. Алматы, пр. Сейфуллина, 500", contact: "+7 (727) 000-00-03 · Пн–Вс, 10:00–23:00", map: "Схема проезда в 2ГИС" },
    { letter: "Q", tone: "lilac", cat: "barber", name: "Qaishy Barber", kind: "Барбершоп", address: "г. Алматы, ул. Тимирязева, 42", contact: "+7 (727) 000-00-04 · Пн–Сб, 10:00–21:00", map: "Схема проезда в 2ГИС" },
  ],
  en: [
    { letter: "T", tone: "ice", cat: "coffee", name: "Tolqyn Coffee", kind: "Coffee shop", address: "10 Abai Ave, Almaty", contact: "+7 (727) 000-00-01 · Mon–Sun, 08:00–22:00", map: "Directions in 2GIS" },
    { letter: "T", tone: "ice", cat: "coffee", name: "Tolqyn Coffee", kind: "Coffee shop", address: "52 Dostyk Ave, Almaty", contact: "+7 (727) 000-00-02 · Mon–Sun, 08:00–22:00", map: "Directions in 2GIS" },
    { letter: "K", tone: "peach", cat: "food", name: "Köshe Doner", kind: "Food", address: "500 Seifullin Ave, Almaty", contact: "+7 (727) 000-00-03 · Mon–Sun, 10:00–23:00", map: "Directions in 2GIS" },
    { letter: "Q", tone: "lilac", cat: "barber", name: "Qaishy Barber", kind: "Barber", address: "42 Timiryazev St, Almaty", contact: "+7 (727) 000-00-04 · Mon–Sat, 10:00–21:00", map: "Directions in 2GIS" },
  ],
};
