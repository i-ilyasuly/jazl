// Сыртқы сілтемелер (Expo Router «native intent»): medeo://open?start=gift_…, medeo://s/pk_… —
// бот пен push кілттері қосымша бетіне айналады (lib/start.ts). Басқа жолдар (medeo://pay/<id>, medeo://auth/telegram) өзгеріссіз.
import { rememberSource, sourceFromUrl } from '@/lib/source';
import { pathFromUrl, tgReturnPath } from '@/lib/start';

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    const tg = tgReturnPath(path); // Telegram-да растап оралды → (auth)/tglogin
    if (tg) return tg;
    const from = sourceFromUrl(path); // жарнама не жапсырма: кодын есте сақтаймыз, бет ашылуын күттірмейміз
    if (from) void rememberSource(from);
    const mapped = pathFromUrl(path);
    if (mapped) return mapped;
    return path;
  } catch {
    return '/';
  }
}
