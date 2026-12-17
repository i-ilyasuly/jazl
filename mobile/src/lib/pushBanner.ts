// Қосымша ашық тұрғанда келген push → ішкі баннер мазмұны (Duet 2 · 12, Figma 883:12012).
// Сервер жіберетіні (backend notify.ts → push.ts): title (әдетте «Medeo»), body, data { start | url }.
// Қосымша өрістер келсе — пайдаланамыз: data.kicker (жоғарғы кіші жол), data.title, data.sub, data.image (https сурет).
// Олар жоқ болса: тақырып — мәтіннің бірінші сөйлемі, астындағы жол — қалғаны.
export type PushData = Record<string, unknown>;
export type BannerContent = { kicker: string; title: string; sub?: string; image?: string; data: PushData };

const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** «Тойымды: 2 донер қалды. Қалғаны жаңа пакетке көшеді.» → ['Тойымды: 2 донер қалды.', 'Қалғаны жаңа пакетке көшеді.'] */
export function splitFirst(body: string): [string, string | undefined] {
  const s = body.trim();
  const nl = s.indexOf('\n');
  if (nl > 0) return [s.slice(0, nl).trim(), s.slice(nl + 1).trim() || undefined];
  const m = /^(.+?[.!?])\s+(\S[\s\S]*)$/.exec(s);
  return m ? [m[1], m[2]] : [s, undefined];
}

export function bannerFrom(c: { title?: string | null; body?: string | null; data?: PushData | null }): BannerContent | null {
  const data = c.data ?? {};
  const body = str(c.body);
  const title = str(data.title) ?? (str(c.title) && c.title !== 'Medeo' ? str(c.title) : undefined);
  if (!body && !title) return null;
  const [first, rest] = title ? [title, body] : splitFirst(body ?? '');
  const image = str(data.image);
  return {
    kicker: (str(data.kicker) ?? 'Medeo').toUpperCase(),
    title: first,
    sub: str(data.sub) ?? rest,
    image: image && image.startsWith('https://') ? image : undefined,
    data,
  };
}
