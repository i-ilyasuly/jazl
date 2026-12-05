// Екі тіл: әр жолдың қазақша және орысша нұсқасы бір жерде — L("Басты бет", "Главная"). Тіл таңдауы браузерде сақталады.
import { useSyncExternalStore } from "react";

export type Lang = "kk" | "ru";
const KEY = "medeo_admin_lang";
let lang: Lang = (() => { try { const v = localStorage.getItem(KEY); if (v === "kk" || v === "ru") return v; } catch { /* */ } return navigator.language?.startsWith("ru") ? "ru" : "kk"; })();
const subs = new Set<() => void>();
document.documentElement.lang = lang;
export function setLang(l: Lang) { lang = l; document.documentElement.lang = l; try { localStorage.setItem(KEY, l); } catch { /* */ } subs.forEach((f) => f()); }
export const getLang = () => lang;
export const useLang = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => lang);
/** Қазақша / орысша жол */
export const useL = () => { const l = useLang(); return (kk: string, ru: string) => (l === "ru" ? ru : kk); };
export const L = (kk: string, ru: string) => (lang === "ru" ? ru : kk);

/** Сервер қателерінің мәтіні */
export function errText(code: string): string {
  const m: Record<string, [string, string]> = {
    network: ["Желі жоқ. Интернетті тексеріңіз.", "Нет сети. Проверьте интернет."],
    forbidden: ["Бұл аккаунтқа Басқару ашық емес.", "Для этого аккаунта Управление закрыто."],
    not_found: ["Табылмады.", "Не найдено."],
    bad_request: ["Деректер дұрыс емес. Өрістерді тексеріңіз.", "Неверные данные. Проверьте поля."],
    admin_session: ["Сеанс аяқталды. Қайта кіріңіз.", "Сеанс истёк. Войдите снова."],
    bad_pin: ["PIN қате.", "Неверный PIN."],
    locked: ["PIN 3 рет қате терілді. 15 минуттан соң көріңіз.", "PIN введён неверно 3 раза. Попробуйте через 15 минут."],
    pin_required: ["PIN-мен растаңыз.", "Подтвердите PIN-кодом."],
    weak_pin: ["Тым оңай PIN. Басқа 6 таңба таңдаңыз.", "Слишком простой PIN. Выберите другие 6 цифр."],
    no_pin: ["PIN әлі орнатылмаған.", "PIN ещё не установлен."],
    expired: ["Сілтеменің мерзімі өтті. Қайта бастаңыз.", "Ссылка истекла. Начните заново."],
    reason_required: ["Себебін жазыңыз (кемінде 3 таңба).", "Укажите причину (минимум 3 символа)."],
    not_in_review: ["Бұл өтінім не ұсыныс тексеруде емес.", "Заявка или предложение не на проверке."],
    admission_failed: ["Қабылдау шарттары орындалмаған.", "Условия приёма не выполнены."],
    already_decided: ["Бұл шағым шешіліп қойған.", "Эта жалоба уже решена."],
    overlap: ["Бұл кезеңге аударым жазылған.", "За этот период выплата уже записана."],
    payee_required: ["Алушыны таңдаңыз.", "Выберите получателя."],
    bad_payee: ["Алушы дұрыс емес.", "Неверный получатель."],
    bad_bin: ["БСН/ЖСН дұрыс емес.", "Неверный БИН/ИИН."],
    bad_iban: ["IBAN дұрыс емес.", "Неверный IBAN."],
    main_payee: ["Негізгі алушыны жоюға болмайды.", "Нельзя удалить основного получателя."],
    has_payouts: ["Бұл алушыға аударым жазылған, жоюға болмайды.", "У получателя есть выплаты, удалить нельзя."],
    not_failed: ["Бұл қайтару сәтсіз емес.", "Этот возврат не в статусе ошибки."],
    no_use: ["Қайтаратын қолдану жоқ.", "Нет использования для возврата."],
    bad_value: ["Мән рұқсат етілмеген.", "Недопустимое значение."],
    error: ["Қате шықты. Қайта көріңіз.", "Произошла ошибка. Попробуйте снова."],
  };
  const x = m[code];
  return x ? L(x[0], x[1]) : L("Қате шықты. Қайта көріңіз.", "Произошла ошибка. Попробуйте снова.") + ` (${code})`;
}
