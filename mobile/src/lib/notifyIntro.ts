// Интродағы хабарландыру таңдауы (Duet 2 · 03 v2-b): клиент әлі кірмеген, сондықтан таңдау телефонда сақталады
// және ол кірген сәтте бір рет серверге жазылады (users.notify, PATCH /v1/me), сосын өшіріледі.
import { prefs } from '@/lib/prefs';

type Pick = { expiry: boolean; offers: boolean };

export async function saveNotifyIntro(v: Pick): Promise<void> {
  await prefs.set('notifyIntro', JSON.stringify(v));
}

/** Кірген соң: сақталған таңдау болса — серверге жіберіп, телефоннан өшіреміз */
export async function applyNotifyIntro(update: (b: { notify: Partial<Pick> }) => Promise<unknown>): Promise<void> {
  const raw = await prefs.get('notifyIntro');
  if (!raw) return;
  try {
    const v = JSON.parse(raw) as Partial<Pick>;
    const notify: Partial<Pick> = {};
    if (typeof v.expiry === 'boolean') notify.expiry = v.expiry;
    if (typeof v.offers === 'boolean') notify.offers = v.offers;
    await update({ notify });
    await prefs.remove('notifyIntro');
  } catch { /* желі жоқ — келесі ашылғанда қайталанады */ }
}
