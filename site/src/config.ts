// Сайттың ортақ баптаулары. Деректемелер мен байланыс — БІР жерде: компания тіркелген соң тек осы файл толтырылады.
// [Тік жақшадағы] мәндер — әлі белгісіз (ойдан толтырылмайды). Бет оларды сол күйінде көрсетеді.

export const BOT = "Mmedeo_bot";
export const BOT_URL = `https://t.me/${BOT}`;
/** Мини аппты ашу. startapp=site — мини апп бетті ауыстырмайды (main.tsx), бірақ «Көздер» есебінде сайттан келгені көрінеді */
export const APP_URL = `https://t.me/${BOT}?startapp=site`;
/** Мекеме тіркелуі: мини апптағы бар ағын (startapp=v_new → /v/apply). Кейін сайттағы формаға ауысады */
export const VENUE_APPLY_URL = `https://t.me/${BOT}?startapp=v_new`;

/** Halyk ePay талабы: логотип epayment.kz сайтына апарады */
export const EPAY_URL = "https://epayment.kz";

export const COMPANY = {
  nameKk: "«Medeo» ЖШС",
  nameRu: "ТОО «Medeo»",
  bin: "[000000000000]",
  legalAddressKk: "[Заңды мекенжай]",
  legalAddressRu: "[Юридический адрес]",
  addressKk: "[Нақты мекенжай: Алматы қ., көше, үй]",
  addressRu: "[Фактический адрес: г. Алматы, улица, дом]",
  bankKk: "«Halyk Bank» АҚ",
  bankRu: "АО «Halyk Bank»",
  iik: "[ЖСК / IBAN]",
  email: "[email]",
  phone: "[+7 ___ ___ __ __]",
  /** Қолдау: Telegram (бот арқылы) */
  support: `@${BOT}`,
  hoursKk: "Дс–Жс, 09:00–23:00",
  hoursRu: "Пн–Вс, 09:00–23:00",
  // Ағылшынша (42-құжат). Заңды атаулар ресми аудармасы бекітілгенше — анықтама үшін.
  nameEn: "Medeo LLP",
  legalAddressEn: "[Legal address]",
  addressEn: "[Office address: street, building, Almaty]",
  bankEn: "Halyk Bank JSC",
  iikEn: "[IIK / IBAN]",
  hoursEn: "Mon–Sun, 09:00–23:00",
};

type CoField = "name" | "legalAddress" | "address" | "bank" | "hours";
/** Компания деректемесі тілге қарай (kk / ru / en) */
export function co(lang: string, f: CoField | "iik"): string {
  if (f === "iik") return lang === "en" && isBlank(COMPANY.iik) ? COMPANY.iikEn : COMPANY.iik;
  const suf = lang === "ru" ? "Ru" : lang === "en" ? "En" : "Kk";
  return COMPANY[`${f}${suf}` as keyof typeof COMPANY] as string;
}

/** Үлгі деректер (мысал ұсыныстар, серіктес белгілері, мысал пікірлер). Патша (2026-11-27): пилотқа дейін көрінеді —
 *  «пилот басталғалы жатыр» бұйрығымен өшіріледі (PUBLIC_DEMO=0 не осы мәнді false). Нақты пікір болса — үлгінің орнына сол шығады. */
export const DEMO = import.meta.env.PUBLIC_DEMO !== "0";

/** Medeo API (мини апппен бірдей). Сайттағы нақты пікірлер: GET /v1/catalog/site-reviews (CORS: ALLOWED_ORIGINS-та сайт домені болуы керек) */
export const API_URL = import.meta.env.PUBLIC_API_URL ?? "https://medeo-api-595435045772.europe-west3.run.app";

/** [тік жақшадағы] мән — әлі толтырылмаған */
export const isBlank = (v: string) => v.startsWith("[");
