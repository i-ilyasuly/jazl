// Сыртқы сілтемелер. Заңды мәтіндер қосымшаға көшірілмейді — сайттағы бір нұсқасы ашылады (site/src/routes.ts).
import * as WebBrowser from 'expo-web-browser';

import type { Lang } from '@/i18n';

export const SITE = 'https://medeo-site.vercel.app';

export const LEGAL = {
  terms: '/docs/terms', // Пайдалану (қолдану) шарттары
  privacy: '/docs/privacy', // Құпиялылық саясаты
  refund: '/docs/refund', // Қайтару және көшіру ережесі
  offer: '/docs/offer', // Жария оферта
} as const;

export const siteUrl = (lang: Lang, path: string) => `${SITE}${lang === 'ru' ? '/ru' : ''}${path}`;

/** Қосымша ішіндегі браузер (SFSafariViewController / Custom Tabs) */
export function openLegal(lang: Lang, key: keyof typeof LEGAL) {
  return WebBrowser.openBrowserAsync(siteUrl(lang, LEGAL[key]), { presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET }).catch(() => undefined);
}
