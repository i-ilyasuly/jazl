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

const HM_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const HM_END_RE = /^([01]\d|2[0-3]):[0-5]\d$|^24:00$/;
const isHm = (s: unknown): s is string => typeof s === 'string' && HM_RE.test(s);
const isHmEnd = (s: unknown): s is string => typeof s === 'string' && HM_END_RE.test(s);
const toMin = (s: string) => { const [h, m] = s.split(':').map(Number); return h * 60 + (m || 0); };
const pad = (n: number) => String(n).padStart(2, '0');
const fmt = (m: number) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;
const span = (open: string, close: string): [number, number] | null => {
  if (!isHm(open) || !isHmEnd(close)) return null;
  const o = toMin(open), c = toMin(close);
  return [o, c <= o ? 24 * 60 : c];
};
const isoDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Кешегі түнгі ауысымнан (мыс. 18:00–02:00) бүгінге өтетін 00:00..жабылу бөлігі (минутпен); жоқ болса null */
function overnightTail(r: SlotRules, date: Date): [number, number] | null {
  const prev = new Date(date);
  prev.setDate(prev.getDate() - 1);
  const yDow = (prev.getDay() + 6) % 7;
  const yIso = isoDay(prev);
  const yHol = (r.holidays ?? []).find((x) => x.from <= yIso && yIso <= x.to);
  let open: string | undefined, close: string | undefined;
  if (yHol) {
    if (yHol.closed || !isHm(yHol.open) || !isHmEnd(yHol.close)) return null;
    open = yHol.open; close = yHol.close;
  } else {
    const h = r.hours;
    if (!h || h === '247') return null;
    if (Array.isArray(h.days) && h.days.length === 7) {
      const y = h.days[yDow];
      if (!y?.on || !isHm(y.open) || !isHmEnd(y.close)) return null;
      open = y.open; close = y.close;
    } else if (Array.isArray(h.daily) && h.daily.length === 2 && isHm(h.daily[0]) && isHmEnd(h.daily[1])) {
      open = h.daily[0]; close = h.daily[1];
    } else return null;
  }
  const o = toMin(open), c = toMin(close);
  if (c > o || c <= 0) return null;
  if (!r.offPeak) return [0, c];
  const dow = (date.getDay() + 6) % 7;
  if (!r.offPeak.days.includes(dow + 1) || !isHm(r.offPeak.from) || !isHmEnd(r.offPeak.to)) return null;
  const from = Math.max(0, toMin(r.offPeak.from)), to = Math.min(c, toMin(r.offPeak.to));
  return from < to ? [from, to] : null;
}

/** Сол күннің жұмыс уақыты: [ашылу, жабылу] минутпен; жабық — null. date — Алматы күнтізбесіндегі күн (wall) */
export function dayRange(r: SlotRules, date: Date): [number, number] | null {
  const dow = (date.getDay() + 6) % 7;
  const base = (): [number, number] | null => {
    const iso = isoDay(date);
    const hol = (r.holidays ?? []).find((x) => x.from <= iso && iso <= x.to);
    if (hol) return hol.closed || !hol.open || !hol.close ? null : span(hol.open, hol.close);
    const h = r.hours;
    if (h === '247') return r.offPeak ? [0, 24 * 60] : [9 * 60, 22 * 60];
    if (!h) return null;
    if (Array.isArray(h.days) && h.days.length === 7) { const d = h.days[dow]; return d?.on ? span(d.open, d.close) : null; }
    return Array.isArray(h.daily) && h.daily.length === 2 ? span(h.daily[0], h.daily[1]) : null;
  };
  const b = base();
  if (!b || !r.offPeak) return b;
  if (!r.offPeak.days.includes(dow + 1) || !isHm(r.offPeak.from) || !isHmEnd(r.offPeak.to)) return null;
  const from = Math.max(b[0], toMin(r.offPeak.from)), to = Math.min(b[1], toMin(r.offPeak.to));
  return from < to ? [from, to] : null;
}

export function slotsFor(r: SlotRules, date: Date, until: number, now = Date.now()): Slot[] {
  const tail = overnightTail(r, date);
  const range = dayRange(r, date);
  const ranges: [number, number][] = [];
  if (tail) ranges.push(tail);
  if (range) ranges.push(range);
  if (!ranges.length) return [];
  const busy = new Set((r.busy ?? []).map((x) => Date.parse(x)));
  const closed = r.closedUntil ? Date.parse(r.closedUntil) : 0;
  const dur = Math.max(30, r.durationMin ?? 30);
  const seen = new Set<number>();
  const out: Slot[] = [];
  for (const [start, end] of ranges) {
    for (let m = Math.ceil(start / 30) * 30; m <= end - dur; m += 30) {
      if (seen.has(m)) continue;
      seen.add(m);
      const w = new Date(date); w.setHours(Math.floor(m / 60), m % 60, 0, 0);
      const at = unwall(w), t = at.getTime(), full = busy.has(t);
      out.push({ time: fmt(m), at, busy: full, ok: !full && t >= now + 60 * 60_000 && t <= until && t >= closed });
    }
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime());
}

export const rangeText = (r: SlotRules, date: Date) => { const x = dayRange(r, date); return x ? `${fmt(x[0])}–${fmt(x[1])}` : null; };
