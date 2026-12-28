// Филиал жұмыс уақыты → жоспарлау уақыттары. Duet (27-блок, 14 «Жоспарлау», Figma 834:9323): әр 30 минут, ашылғаннан жабылардан
// 30 минут бұрынға дейін (10:00–22:00 → 10:00 … 21:30).
// Бүгін — қазірден кемінде 1 сағаттан кейін (сервер 15 минуттан кейінгісін қабылдайды; кассаға дайындалуға уақыт қалсын).
// Сервер қабылдамайтын уақыт ұсынылмайды (Патша, 2026-12-25; ережелері серверде: backend/src/hours.ts, offpeak.ts, orders.ts):
//   пакет мерзімінен кейінгі, мереке мен ерекше күн, уақытша жабық кез, «бос сағат» пакетінің терезесінен тыс; орны толғаны — «бос емес».
// Күн мен сағат әрқашан Алматы уақытымен (packs/time.ts wall): телефонның белдеуі бөлек не ескі болса да, кассадағы уақытпен бірдей.
import type { Day } from '@/catalog/types';

import { unwall } from './time';

export type BranchHours = '247' | { daily?: [string, string]; days?: Day[] } | null;
export type Holiday = { name: string; from: string; to: string; closed: boolean; open?: string; close?: string };
/** Бос сағат терезесі: күндері 1 — дүйсенбі … 7 — жексенбі */
export type OffPeak = { days: number[]; from: string; to: string };
/** Филиалдың уақыт ережелері (GET /v1/packs/:id/branches) және пакеттің бос сағат терезесі */
export type SlotRules = { hours: BranchHours; holidays?: Holiday[] | null; closedUntil?: string | null; busy?: string[] | null; offPeak?: OffPeak | null; durationMin?: number | null };
export type Slot = { time: string; at: Date; ok: boolean; /** орын толған */ busy: boolean };

const toMin = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + (m || 0); };
const pad = (n: number) => String(n).padStart(2, '0');
const fmt = (m: number) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
const span = (open: string, close: string): [number, number] => { const o = toMin(open), c = toMin(close); return [o, c <= o ? 24 * 60 : c]; };
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Сол күннің жұмыс уақыты: [ашылу, жабылу] минутпен; жабық — null. date — Алматы күнтізбесіндегі күн (wall) */
export function dayRange(r: SlotRules, date: Date): [number, number] | null {
  const dow = (date.getDay() + 6) % 7;
  const base = (): [number, number] | null => {
    const iso = isoDay(date);
    const hol = (r.holidays ?? []).find((x) => x.from <= iso && iso <= x.to);
    if (hol) return hol.closed || !hol.open || !hol.close ? null : span(hol.open, hol.close);
    const h = r.hours;
    if (h === '247') return [9 * 60, 22 * 60];
    if (!h) return null;
    if (Array.isArray(h.days) && h.days.length === 7) { const d = h.days[dow]; return d.on ? span(d.open, d.close) : null; }
    return Array.isArray(h.daily) && h.daily.length === 2 && h.daily[0] && h.daily[1] ? span(h.daily[0], h.daily[1]) : null;
  };
  const b = base();
  if (!b || !r.offPeak) return b;
  if (!r.offPeak.days.includes(dow + 1)) return null;
  const from = Math.max(b[0], toMin(r.offPeak.from)), to = Math.min(b[1], toMin(r.offPeak.to));
  return from < to ? [from, to] : null;
}

export function slotsFor(r: SlotRules, date: Date, until: number, now = Date.now()): Slot[] {
  const range = dayRange(r, date);
  if (!range) return [];
  const busy = new Set((r.busy ?? []).map((x) => Date.parse(x)));
  const closed = r.closedUntil ? Date.parse(r.closedUntil) : 0;
  const dur = Math.max(30, r.durationMin ?? 30);
  const out: Slot[] = [];
  for (let m = Math.ceil(range[0] / 30) * 30; m <= range[1] - dur; m += 30) {
    const w = new Date(date); w.setHours(Math.floor(m / 60), m % 60, 0, 0);
    const at = unwall(w), t = at.getTime(), full = busy.has(t);
    out.push({ time: fmt(m), at, busy: full, ok: !full && t >= now + 60 * 60_000 && t <= until && t >= closed });
  }
  return out;
}

export const rangeText = (r: SlotRules, date: Date) => { const x = dayRange(r, date); return x ? `${fmt(x[0])}–${fmt(x[1])}` : null; };
