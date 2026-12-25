// Сыртқы сілтемелер. Заңды мәтіндер қосымшаға көшірілмейді — сайттағы бір нұсқасы ашылады (site/src/routes.ts).
import * as WebBrowser from 'expo-web-browser';

import { byLang, type Lang } from '@/i18n';

export const SITE = 'https://medeo-site.vercel.app';

export const LEGAL = {
  terms: '/docs/terms', // Пайдалану (қолдану) шарттары
  privacy: '/docs/privacy', // Құпиялылық саясаты
  refund: '/docs/refund', // Қайтару және көшіру ережесі
  offer: '/docs/offer', // Жария оферта
} as const;

/** Мекеме өтінімі: сайттағы мекемелер бетінің форма бөлімі (Патша, 2026-12-02: қосымшадан — сайтқа). Толық өтінім (құжаттар, банк) — мекеме панелінде: medeo-panel.vercel.app/apply */
export const VENUE_APPLY = '/venues#apply';
/** Қолдау (Telegram бот): «Қолдауға жазу», «Нөмірді ауыстыру керек пе?». Бот хабарды командаға жеткізеді, жауап сол чатқа келеді (backend bot/support.ts) */
export const SUPPORT_BOT = 'https://t.me/Mmedeo_bot?start=support';

/** Сайт тілі: қазақша — түбір, орысша — /ru, ағылшынша — /en (заң мәтінінің ағылшыншасы анықтама үшін, site/) */
export const siteUrl = (lang: Lang, path: string) => `${SITE}${byLang(lang, { kk: '', ru: '/ru', en: '/en' })}${path}`;

/** Қосымша ішіндегі браузер (SFSafariViewController / Custom Tabs) */
export function openLegal(lang: Lang, key: keyof typeof LEGAL) {
  return WebBrowser.openBrowserAsync(siteUrl(lang, LEGAL[key]), { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET }).catch(() => undefined);
}

/** Сайттың кез келген беті сыртқы браузерде (форма толтыру — толық бет керек) */
export function openSite(lang: Lang, path: string) {
  return WebBrowser.openBrowserAsync(siteUrl(lang, path)).catch(() => undefined);
}
