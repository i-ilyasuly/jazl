// Push хабарламалар (Expo Notifications): рұқсат + токенді серверге жазу (POST /v1/me/push-token) және басқанда тиісті бетке өту.
// • Рұқсат бірден сұралмайды: сатып алу сәтті болғанда («Пакет сіздікі!») не баптауларда ауыстырғышты қосқанда (askPush).
//   Рұқсат бұрын берілген болса — кіргенде үнсіз тіркейміз (syncPush).
// • Сервер жіберетін data: { start } не { url } (backend notify.ts) — lib/start.ts арқылы бетке.
// • Веб пен эмуляторда (Device.isDevice = false) ештеңе істемейді. EAS projectId болмаса токен алынбайды — үнсіз өткіземіз.
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

import { api } from '@/api';
import { bannerFrom } from '@/lib/pushBanner';
import { isSafeUrl } from '@/lib/safeUrl';
import { showInApp } from '@/ui/feedback/InAppBanner';
import { pathForStart } from './start';

const native = Platform.OS === 'ios' || Platform.OS === 'android';
if (native) {
  Notifications.setNotificationHandler({
    // Duet 2 · 12: қосымша ашық тұрғанда жүйелік баннер шықпайды — оның орнына қосымшаның өз баннері (ui/InAppBanner, listenPushReceived).
    // Хабар жүйелік тізімде (шторка) бәрібір қалады.
    handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
}

async function register(): Promise<boolean> {
  const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId ?? Constants.easConfig?.projectId;
  if (!projectId) return false;
  if (Platform.OS === 'android') {
    // eslint-disable-next-line import/namespace -- AndroidImportance типте бар (tsc тексереді), eslint-plugin-import enum экспортын көрмейді
    await Notifications.setNotificationChannelAsync('default', { name: 'Medeo', importance: Notifications.AndroidImportance.HIGH }).catch(() => undefined);
  }
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  await api.post('/v1/me/push-token', { token: data, platform: Platform.OS, kind: 'expo' });
  return true;
}

/** Рұқсат бұрын берілген болса — токенді жаңарту (кіргенде, қосымша ашылғанда) */
export async function syncPush() {
  if (!native || !Device.isDevice) return;
  try { const p = await Notifications.getPermissionsAsync(); if (p.granted) await register(); } catch { /* желі жоқ — келесі ашылғанда */ }
}

/** Жүйелік рұқсат терезесі (сұрауға болатын болса) + тіркеу. true — хабарламалар қосулы. */
export async function askPush(): Promise<boolean> {
  if (!native || !Device.isDevice) return false;
  try {
    let p = await Notifications.getPermissionsAsync();
    if (!p.granted && p.canAskAgain) p = await Notifications.requestPermissionsAsync();
    if (!p.granted) return false;
    return await register();
  } catch { return false; }
}

/** push data { start } не { url } → тиісті бет (басқанда да, ішкі баннердегі «Көру»-де де) */
export function openPushData(data: unknown) {
  const d = (data ?? {}) as { start?: string; url?: string };
  const path = pathForStart(d.start);
  if (path) router.push(path as never);
  else if (d.url && isSafeUrl(d.url)) /* H5 · P5 */ void WebBrowser.openBrowserAsync(d.url).catch(() => undefined);
}

/** Хабарламаны басу: қосымша ашық не фонда болса — тыңдаушы; жабық күйден ашылса — соңғы жауап */
export function listenPushTaps(): () => void {
  if (!native) return () => undefined;
  const sub = Notifications.addNotificationResponseReceivedListener((r) => openPushData(r.notification.request.content.data));
  void Notifications.getLastNotificationResponseAsync().then((r) => {
    if (r) { openPushData(r.notification.request.content.data); void Notifications.clearLastNotificationResponseAsync?.(); }
  }).catch(() => undefined);
  return () => sub.remove();
}

/** Қосымша ашық тұрғанда келген хабар → ішкі баннер (Duet 2 · 12) */
export function listenPushReceived(): () => void {
  if (!native) return () => undefined;
  const sub = Notifications.addNotificationReceivedListener((n) => {
    const b = bannerFrom(n.request.content as { title?: string | null; body?: string | null; data?: Record<string, unknown> | null });
    if (b) showInApp(b);
  });
  return () => sub.remove();
}
