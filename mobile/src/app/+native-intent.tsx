// Сыртқы сілтемелер (Expo Router «native intent»): medeo://open?start=gift_…, medeo://s/pk_… —
// бот пен push кілттері қосымша бетіне айналады (lib/start.ts). Басқа жолдар (medeo://pay/<id>, medeo://auth/telegram) өзгеріссіз.
import { pathForStart, startFromUrl, tgReturnPath } from '@/lib/start';

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const tg = tgReturnPath(path); // Telegram-да растап оралды → (auth)/tglogin
    if (tg) return tg;
    const start = startFromUrl(path);
    if (start) return pathForStart(start) ?? '/';
    return path;
  } catch {
    return '/';
  }
}
