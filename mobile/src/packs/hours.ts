// Филиал жұмыс уақыты → жоспарлау уақыттары. Duet (27-блок, 14 «Жоспарлау», Figma 834:9323): әр 30 минут, ашылғаннан жабылардан
// 30 минут бұрынға дейін (10:00–22:00 → 10:00 … 21:30).
// Бүгін — қазірден кемінде 1 сағаттан кейін (сервер 15 минуттан кейінгісін қабылдайды; кассаға дайындалуға уақыт қалсын).
// Пакет мерзімінен кейінгі уақыт ұсынылмайды. Құрылғы уақыты — Алматы (клиенттер Қазақстанда).
import type { Day } from '@/catalog/types';

export type BranchHours = '247' | { daily?: [string, string]; days?: Day[] } | null;

const toMin = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + (m || 0); };
const fmt = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Сол күннің жұмыс уақыты: [ашылу, жабылу] минутпен; жабық — null */
export function dayRange(h: BranchHours, date: Date): [number, number] | null {
  if (h === '247') return [9 * 60, 22 * 60];
  if (!h) return [10 * 60, 20 * 60];
  const dow = (date.getDay() + 6) % 7;
  if (Array.isArray(h.days) && h.days.length === 7) {
    const d = h.days[dow];
    if (!d.on) return null;
    const o = toMin(d.open), c = toMin(d.close);
    return [o, c <= o ? 24 * 60 : c];
  }
  if (Array.isArray(h.daily)) { const o = toMin(h.daily[0]), c = toMin(h.daily[1]); return [o, c <= o ? 24 * 60 : c]; }
  return [10 * 60, 20 * 60];
}

export function slotsFor(h: BranchHours, date: Date, until: number, now = Date.now()): { time: string; at: Date; ok: boolean }[] {
  const r = dayRange(h, date);
  if (!r) return [];
  const out: { time: string; at: Date; ok: boolean }[] = [];
  for (let m = Math.ceil(r[0] / 30) * 30; m <= r[1] - 30; m += 30) {
    const at = new Date(date); at.setHours(Math.floor(m / 60), m % 60, 0, 0);
    out.push({ time: fmt(m), at, ok: at.getTime() >= now + 60 * 60_000 && at.getTime() <= until });
  }
  return out;
}

export const rangeText = (h: BranchHours, date: Date) => { const r = dayRange(h, date); return r ? `${fmt(r[0])}–${fmt(r[1])}` : null; };
