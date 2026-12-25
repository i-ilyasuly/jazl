// Medeo ботының мәтіндері (Патша, 2026-11-18: мінезі «байсалды-жылы, орнымен көңілді», символсыз; клиентке «Сіз»/«вы» — CLAUDE.md, 2026-12-24: бүкіл бот ауыстырылды).
// Ережелер: хабар 3–5 жолдан аспайды, бір эмодзи, ақша туралы мәтінде әзіл жоқ. Қазақша — әдепкі (language_code жоқ), орысша — «ru», ағылшынша — «en» (42-құжат, 2026-12-23).
import { moneyIn } from "../i18n.js";
import type { Settings } from "../settings.js";

export type BotLang = "kk" | "ru" | "en";
export const LANGS: BotLang[] = ["kk", "ru", "en"];
/** users.lang → бот тілі */
export const botLang = (v: unknown): BotLang => (v === "ru" || v === "en" ? v : "kk");

/** Бот профиліндегі қысқа сипаттама (≤120 таңба) */
export const SHORT: Record<BotLang, string> = {
  kk: "Сүйікті кафе, кофе мен шаштаразға пакетпен төлеңіз — 30%-ға дейін үнем.",
  ru: "Платите пакетами в любимых кафе, кофейнях и барбершопах — экономия до 30%.",
  en: "Pay with packs at your favorite cafes, coffee shops and barbers. Save up to 30%.",
};
/** «Бот не істей алады?» — бос чатта көрінеді (≤512 таңба) */
export const DESCRIPTION: Record<BotLang, string> = {
  kk: "Medeo — сүйікті орындарыңызға пакетпен төлеу.\n\n☕ Кофе, тағам, шаштараз — 4, 8, 12 данадан\n💸 Бөлек алғаннан 30%-ға дейін арзан\n📲 Кассада QR сканерлейсіз — болды\n🛡 Қолданылмаған пакет 14 күнде қайтарылады\n\nПакеттер — Medeo қосымшасында. Бұл бот хабарлама жібереді, кіруді растайды, сұрағыңызды командаға жеткізеді 👇",
  ru: "Medeo — оплата пакетами в любимых местах.\n\n☕ Кофе, еда, стрижки — пакеты по 4, 8, 12\n💸 До 30% дешевле, чем по отдельности\n📲 На кассе сканируете QR — и готово\n🛡 Неиспользованный пакет вернём в течение 14 дней\n\nПакеты — в приложении Medeo. Этот бот присылает уведомления, подтверждает вход и передаёт вопросы команде 👇",
  en: "Medeo lets you pay with packs at your favorite places.\n\n☕ Coffee, food, haircuts: packs of 4, 8 or 12\n💸 Up to 30% cheaper than paying one by one\n📲 Scan the QR at the counter, and you're done\n🛡 We refund an unused pack within 14 days\n\nYour packs are in the Medeo app. This bot sends updates, confirms your login and passes your questions to our team 👇",
};
/** Командалар мәзірі («/» басқанда) */
export const COMMANDS: Record<BotLang, { command: string; description: string }[]> = {
  kk: [
    { command: "start", description: "Бастау" },
    { command: "packs", description: "Пакеттерім" },
    { command: "help", description: "Қалай жұмыс істейді" },
    { command: "support", description: "Қолдауға жазу" },
    { command: "business", description: "Мекемеңізді Medeo-ға қосу" },
    { command: "lang", description: "Тіл / Язык" },
  ],
  ru: [
    { command: "start", description: "Начать" },
    { command: "packs", description: "Мои пакеты" },
    { command: "help", description: "Как это работает" },
    { command: "support", description: "Написать в поддержку" },
    { command: "business", description: "Подключить своё заведение" },
    { command: "lang", description: "Язык / Тіл" },
  ],
  en: [
    { command: "start", description: "Start" },
    { command: "packs", description: "My packs" },
    { command: "help", description: "How it works" },
    { command: "support", description: "Contact support" },
    { command: "business", description: "Add your place to Medeo" },
    { command: "lang", description: "Language" },
  ],
};

type T = Record<BotLang, string>;
export const B: Record<string, T> = {
  loginOk: { kk: "Иә, кіремін", ru: "Да, войти", en: "Yes, log me in" },
  loginNo: { kk: "Бұл мен емес", ru: "Это не я", en: "This isn't me" },
  open: { kk: "Medeo қосымшасын ашу", ru: "Открыть приложение Medeo", en: "Open the Medeo app" },
  openPacks: { kk: "Пакеттерімді ашу", ru: "Открыть мои пакеты", en: "Open my packs" },
  how: { kk: "Қалай жұмыс істейді?", ru: "Как это работает?", en: "How does it work?" },
  owner: { kk: "Мен мекеме иесімін", ru: "Я владелец заведения", en: "I own a place" },
  support: { kk: "Қолдауға жазу", ru: "Написать в поддержку", en: "Contact support" },
  faq: { kk: "Жиі сұрақтар", ru: "Частые вопросы", en: "FAQ" },
  apply: { kk: "Өтінім толтыру", ru: "Заполнить заявку", en: "Fill out the application" },
};

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
/** Telegram уақыт белгісі (Bot API 9.5): әр адамға өз тілі мен уақыт белдеуінде; ескі клиент ішіндегі мәтінді көрсетеді */
export const tgTime = (d: Date, fallback: string, format = "D") => `<tg-time unix="${Math.floor(d.getTime() / 1000)}" format="${format}">${esc(fallback)}</tg-time>`;
export { esc };

export const TXT = {
  // Нативті қосымшаға Telegram арқылы кіру (бот арқылы растау)
  loginAsk: { kk: "📱 <b>Medeo қосымшасына кіру</b>\n\nТелефоныңыздағы Medeo қосымшасына осы Telegram аккаунтымен кіргіңіз келе ме?\n\nЕгер кіруді өзіңіз бастамасаңыз — «Бұл мен емес» деп басыңыз.", ru: "📱 <b>Вход в приложение Medeo</b>\n\nВойти в приложение Medeo на телефоне с этим аккаунтом Telegram?\n\nЕсли вы не начинали вход — нажмите «Это не я».",
    en: "📱 <b>Log in to the Medeo app</b>\n\nDo you want to log in to the Medeo app on your phone with this Telegram account?\n\nIf you didn't start this, tap “This isn't me”." } as T,
  loginDone: { kk: "✅ Расталды. Medeo қосымшасына оралыңыз — кіру өзі аяқталады.", ru: "✅ Подтверждено. Вернитесь в приложение Medeo — вход завершится сам.", en: "✅ Confirmed. Go back to the Medeo app, and the login will finish on its own." } as T,
  loginDenied: { kk: "Кіру тоқтатылды. Ешкім аккаунтыңызға кірген жоқ.", ru: "Вход отменён. Никто не вошёл в ваш аккаунт.", en: "Login canceled. Nobody has logged in to your account." } as T,
  loginExpired: { kk: "Сілтеменің мерзімі өтті. Medeo қосымшасында «Telegram арқылы кіру» батырмасын қайта басыңыз.", ru: "Срок ссылки истёк. Нажмите «Войти через Telegram» в приложении Medeo ещё раз.", en: "This link has expired. Tap “Log in with Telegram” in the Medeo app again." } as T,
  startNew: (name: string): T => ({
    kk: `Сәлем, ${esc(name)}! 👋\nMedeo-да сүйікті кафе мен шаштаразға пакетпен төлейсіз — әр жолы үнемдейсіз.\n\nҚосымшаны ашып, жаныңыздағы ұсыныстарды көріңіз. Сұрағыңыз болса — осы чатқа жазыңыз.`,
    ru: `Здравствуйте, ${esc(name)}! 👋\nВ Medeo вы платите пакетами в любимых кафе и барбершопах — и экономите каждый раз.\n\nОткройте приложение и посмотрите предложения рядом. Есть вопрос — напишите в этот чат.`,
    en: `Hello, ${esc(name)}! 👋\nWith Medeo, you pay with packs at your favorite cafes and barbers, and save every time.\n\nOpen the app and see the offers near you. Got a question? Just write here.`,
  }),
  startBack: (name: string, packs: number, bonus: number, nearest: string | null): T => ({
    kk: `Қайта қош келдіңіз, ${esc(name)}!\nБелсенді пакеттеріңіз: <b>${packs}</b>${bonus ? `, бонусыңыз: <b>${bonus.toLocaleString("ru-RU").replace(/\s/g, " ")} ₸</b>` : ""}.${nearest ? `\nЕң жақын мерзім: ${nearest}` : ""}`,
    ru: `С возвращением, ${esc(name)}!\nАктивных пакетов: <b>${packs}</b>${bonus ? `, бонусов: <b>${bonus.toLocaleString("ru-RU").replace(/\s/g, " ")} ₸</b>` : ""}.${nearest ? `\nБлижайший срок: ${nearest}` : ""}`,
    en: `Welcome back, ${esc(name)}!\nActive packs: <b>${packs}</b>${bonus ? `, bonus: <b>${moneyIn("en", bonus)}</b>` : ""}.${nearest ? `\nNext expiry: ${nearest}` : ""}`,
  }),
  /** «Қалай жұмыс істейді». Бонус, ұзарту, сыйлау туралы жауаптар тек қосқыштары қосулы кезде шығады (settings.features) */
  help: (f: Settings["features"]): T => {
    const faq = (...q: (string | false)[]) => `<blockquote expandable>${q.filter(Boolean).join("\n\n")}</blockquote>`;
    return {
      kk: "<b>Medeo қалай жұмыс істейді</b>\n\n1️⃣ Ұсынысты таңдап, пакетті бір рет төлеңіз\n2️⃣ Кассада «Medeo бойынша» деп айтып, QR-ды сканерлеңіз\n3️⃣ Әр жолы бір бірлік шегеріледі, үнем сізде қалады\n\n" + faq(
        f.bonus ? "<b>Пакетті қолданбай қалсам ше?</b>\nМерзімі өтіп, бірліктер қалса — олардың құны Medeo бонусы болып қайтады, сол мекемеде келесі сатып алуда жұмсайсыз." : "<b>Пакетті қолданбай қалсам ше?</b>\nМерзімі өткен соң 3 күн ішінде қайта алсаңыз, қалғаны жаңа пакетке көшеді. Әйтпесе күйеді.",
        "<b>Қайтаруға бола ма?</b>\nБірде-бір бірлік қолданылмаса, 14 күн ішінде ақша толық қайтарылады.",
        (f.extendFree || f.extendPaid) && (f.extendFree && f.extendPaid ? "<b>Мерзімін ұзартуға бола ма?</b>\nИә, пакет бетінде «Мерзімін ұзарту» бар: 7 күн — бір рет тегін, 14 күн — 1 000 ₸, 30 күн — 2 000 ₸." : f.extendFree ? "<b>Мерзімін ұзартуға бола ма?</b>\nИә, пакет бетінде 7 күнге бір рет тегін ұзартуға болады." : "<b>Мерзімін ұзартуға бола ма?</b>\nИә, пакет бетінде ақылы ұзарту бар: 14 күн — 1 000 ₸, 30 күн — 2 000 ₸."),
        f.gifts && "<b>Досыма сыйласам ше?</b>\nҰсыныс бетінде «Сыйлау» — сілтемені досыңызға жібересіз."),
      ru: "<b>Как работает Medeo</b>\n\n1️⃣ Выберите предложение и оплатите пакет один раз\n2️⃣ На кассе скажите «по Medeo» и отсканируйте QR\n3️⃣ Каждый раз списывается одна единица, а экономия остаётся у вас\n\n" + faq(
        f.bonus ? "<b>А если не успею использовать?</b>\nЕсли срок истёк и единицы остались — их стоимость вернётся бонусом Medeo на следующую покупку в том же заведении." : "<b>А если не успею использовать?</b>\nКупите снова в течение 3 дней после окончания срока — остаток перейдёт в новый пакет. Иначе он сгорит.",
        "<b>Можно вернуть деньги?</b>\nЕсли не использована ни одна единица — в течение 14 дней вернём полностью.",
        (f.extendFree || f.extendPaid) && (f.extendFree && f.extendPaid ? "<b>Можно продлить срок?</b>\nДа, на странице пакета есть «Продлить срок»: 7 дней — один раз бесплатно, 14 дней — 1 000 ₸, 30 дней — 2 000 ₸." : f.extendFree ? "<b>Можно продлить срок?</b>\nДа, на странице пакета можно один раз бесплатно продлить на 7 дней." : "<b>Можно продлить срок?</b>\nДа, на странице пакета доступно платное продление: 14 дней — 1 000 ₸, 30 дней — 2 000 ₸."),
        f.gifts && "<b>Можно подарить другу?</b>\nНа странице предложения нажмите «Подарить» и отправьте ссылку."),
      en: "<b>How Medeo works</b>\n\n1️⃣ Pick an offer and pay for the pack once\n2️⃣ At the counter, say “with Medeo” and scan the QR code\n3️⃣ Each time, one use comes off your pack, and you keep the savings\n\n" + faq(
        f.bonus ? "<b>What if I don't use it all?</b>\nIf the pack expires with uses left, their value comes back as a Medeo bonus for your next purchase at the same place." : "<b>What if I don't use it all?</b>\nBuy again within 3 days after the pack expires, and what's left moves to your new pack. Otherwise it expires.",
        "<b>Can I get a refund?</b>\nIf you haven't used anything, we'll refund the full amount within 14 days.",
        (f.extendFree || f.extendPaid) && (f.extendFree && f.extendPaid ? "<b>Can I extend it?</b>\nYes, the pack page has “Extend”: 7 days once for free, 14 days — 1,000 ₸, 30 days — 2,000 ₸." : f.extendFree ? "<b>Can I extend it?</b>\nYes, on the pack page you can extend once by 7 days for free." : "<b>Can I extend it?</b>\nYes, on the pack page you can extend for a fee: 14 days — 1,000 ₸, 30 days — 2,000 ₸."),
        f.gifts && "<b>Can I gift it to a friend?</b>\nOn the offer page, tap “Gift” and send the link."),
    };
  },
  packsEmpty: { kk: "Әзірге белсенді пакетіңіз жоқ. Ұсыныстарды көріп, алғашқы пакетіңізді таңдаңыз 🙂", ru: "Пока нет активных пакетов. Посмотрите предложения и выберите первый 🙂", en: "You don't have any active packs yet. Browse the offers and pick your first one 🙂" } as T,
  packsHead: { kk: "<b>Белсенді пакеттеріңіз</b>", ru: "<b>Ваши активные пакеты</b>", en: "<b>Your active packs</b>" } as T,
  packLine: (title: string, left: number, total: number, until: string): T => ({
    kk: `• ${esc(title)} — <b>${left}/${total}</b>, мерзімі: ${until}`,
    ru: `• ${esc(title)} — <b>${left}/${total}</b>, срок: ${until}`,
    en: `• ${esc(title)}: <b>${left}/${total}</b>, valid until ${until}`,
  }),
  packsMore: (n: number): T => ({ kk: `…және тағы ${n}`, ru: `…и ещё ${n}`, en: `…and ${n} more` }),
  /** Қолдау: жеке чат бапталған болса (SUPPORT_USERNAME) — сонда жазады */
  support: { kk: "Сұрағыңыз не мәселеңіз болса — жазыңыз, адам жауап береді.", ru: "Есть вопрос или проблема — напишите, ответит человек.", en: "Have a question or a problem? Write to us, and a person will reply." } as T,
  /** Әйтпесе хабар осы чаттан басқару иесіне жетеді (bot/support.ts) */
  supportAsk: { kk: "Сұрағыңызды не мәселеңізді осы чатқа бір хабарламамен жазыңыз, скриншот қоса аласыз. Medeo командасы оқып, осы жерде жауап береді.", ru: "Опишите вопрос или проблему одним сообщением в этом чате, можно добавить скриншот. Команда Medeo прочитает и ответит здесь же.", en: "Describe your question or problem in one message here. You can add a screenshot. The Medeo team will read it and reply in this chat." } as T,
  supportSent: { kk: "✅ Хабарыңыз Medeo командасына жетті. Жауабын осы чатқа жазамыз.", ru: "✅ Сообщение передано команде Medeo. Ответим в этом чате.", en: "✅ The Medeo team has your message. We'll reply in this chat." } as T,
  supportFail: { kk: "Хабар жетпеді. Бірнеше минуттан кейін қайта жазыңызшы.", ru: "Сообщение не доставлено. Попробуйте написать ещё раз через несколько минут.", en: "Your message wasn't delivered. Please try again in a few minutes." } as T,
  supportSlow: { kk: "Хабарларыңызды алдық. Келесісін 10 минуттан кейін жазыңызшы.", ru: "Мы получили ваши сообщения. Следующее отправьте, пожалуйста, через 10 минут.", en: "We have your messages. Please wait 10 minutes before sending another one." } as T,
  business: {
    kk: "<b>Мекемеңізді Medeo-ға қосыңыз</b>\n\nКлиенттер пакетті алдын ала төлейді — сіз тұрақты келушілер аласыз. Тіркелу 10–15 минут, комиссия тек қызмет көрсетілгенде ұсталады.",
    ru: "<b>Подключите своё заведение к Medeo</b>\n\nКлиенты оплачивают пакеты заранее — вы получаете постоянных гостей. Регистрация 10–15 минут, комиссия удерживается только за оказанную услугу.",
    en: "<b>Add your place to Medeo</b>\n\nCustomers pay for packs in advance, and you get regular guests. Signing up takes 10–15 minutes, and the commission is only taken when a service is provided.",
  } as T,
  lang: { kk: "Бот хабарламалары қай тілде келсін?", ru: "На каком языке присылать сообщения?", en: "Which language should the bot use?" } as T,
  langDone: { kk: "✅ Енді хабарламалар қазақша келеді.", ru: "✅ Теперь сообщения будут на русском.", en: "✅ Messages will now be in English." } as T,
  langGuest: { kk: "Тіл Medeo аккаунтында сақталады. Алдымен қосымшаға осы Telegram-мен кіріңіз.", ru: "Язык сохраняется в аккаунте Medeo. Сначала войдите в приложение через этот Telegram.", en: "Your language is saved in your Medeo account. First log in to the app with this Telegram account." } as T,
  priorThanks: { kk: "📋 Рақмет! Жауабыңыз Medeo-ны жақсартуға көмектеседі.", ru: "📋 Спасибо! Ваш ответ помогает улучшать Medeo.", en: "📋 Thank you! Your answer helps us improve Medeo." } as T,
};
