// Филиалдың жұмыс уақыты (Figma «07 · Филиалдар»). Барлық есеп Алматы уақытымен.
// Тәртібі: уақытша жабық → мереке/ерекше күн → 24/7 → апта күні. Жұмыс уақытынан тыс QR төлем қабылданбайды.
// Ескі сид пішімі {daily:[open,close]} тек ақпарат үшін: шектеу мекеме кестені редакторда сақтағаннан кейін ғана қосылады.
export interface Day { on: boolean; open: string; close: string }
export interface Holiday { name: string; from: string; to: string; closed: boolean; open?: string; close?: string }
export interface BranchTime { hours: unknown; is247: boolean; closedUntil: Date | null; closedReason?: string | null; holidays: unknown }

const tz = "Asia/Almaty";
const parts = (d: Date) => {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short" }).formatToParts(d);
  const g = (t: string) => f.find((x) => x.type === t)!.value;
  return { date: `${g("year")}-${g("month")}-${g("day")}`, min: Number(g("hour")) * 60 + Number(g("minute")), dow: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(g("weekday")) };
};
const m = (t: string) => { const [h, mm] = t.split(":").map(Number); return h * 60 + mm; };
export const weekOf = (hours: unknown): Day[] | null => {
  const h = hours as { days?: Day[] } | null;
  return Array.isArray(h?.days) && h!.days.length === 7 ? h!.days : null;
};
/** Уақыт аралығына кіре ме (жабылу ашылудан ерте не тең болса — түн ортасынан асады) */
const inRange = (min: number, open: string, close: string) => { const a = m(open), b = m(close); return b > a ? min >= a && min < b : min >= a || min < b; };

export function branchStatus(b: BranchTime, now = new Date(), includeDaily = false): { open: boolean; kind: "open" | "temp" | "holiday" | "247" | "closed" | "unknown"; until: string | null; reason?: string | null } {
  const p = parts(now);
  if (b.closedUntil && b.closedUntil.getTime() > now.getTime()) {
    const u = parts(b.closedUntil);
    return { open: false, kind: "temp", until: (u.date === p.date ? "" : u.date + " ") + `${String(Math.floor(u.min / 60)).padStart(2, "0")}:${String(u.min % 60).padStart(2, "0")}`, reason: b.closedReason };
  }
  const hols = (b.holidays as Holiday[] | null) ?? [];
  // Кешегі мерекелік ауысым түн ортасынан асқан болса — таңғы бөлігін бірінші тексереміз (көпкүндік мерекеде де, #21/#31)
  const prevDate = parts(new Date(now.getTime() - 86_400_000)).date;
  const yHol = hols.find((x) => x.from <= prevDate && prevDate <= x.to);
  if (yHol && !yHol.closed && yHol.open && yHol.close && m(yHol.close) <= m(yHol.open) && p.min < m(yHol.close)) {
    return { open: true, kind: "holiday", until: yHol.close, reason: yHol.name };
  }
  const hol = hols.find((x) => x.from <= p.date && p.date <= x.to);
  if (hol) {
    if (hol.closed || !hol.open || !hol.close) return { open: false, kind: "holiday", until: null, reason: hol.name };
    const isOpen = inRange(p.min, hol.open, hol.close) && !(m(hol.close) <= m(hol.open) && p.min < m(hol.close));
    return { open: isOpen, kind: "holiday", until: isOpen ? hol.close : p.min < m(hol.open) ? hol.open : null, reason: hol.name };
  }
  if (b.is247) return { open: true, kind: "247", until: null };
  const week = weekOf(b.hours);
  if (!week) {
    if (includeDaily) {
      const daily = (b.hours as { daily?: [string, string] } | null)?.daily;
      if (Array.isArray(daily) && daily.length === 2 && daily[0] && daily[1]) {
        const isOpen = inRange(p.min, daily[0], daily[1]);
        return { open: isOpen, kind: isOpen ? "open" : "closed", until: isOpen ? daily[1] : p.min < m(daily[0]) ? daily[0] : null };
      }
      return { open: false, kind: "unknown", until: null };
    }
    return { open: true, kind: "unknown", until: null };
  }
  const d = week[p.dow];
  // Кеше басталып түннен асқан ауысым әлі жүріп жатыр ма (кеше мереке болмаса)
  const y = week[(p.dow + 6) % 7];
  if (!yHol && y.on && m(y.close) <= m(y.open) && p.min < m(y.close)) return { open: true, kind: "open", until: y.close };
  if (d.on && inRange(p.min, d.open, d.close) && !(m(d.close) <= m(d.open) && p.min < m(d.close))) return { open: true, kind: "open", until: d.close };
  return { open: false, kind: "closed", until: d.on && p.min < m(d.open) ? d.open : null };
}

/** Каталог пен «Қазір ашық» сүзгісі үшін: { daily } ескі пішімін де нақты Алматы уақытымен бағалайды (#31) */
export const branchDisplayStatus = (b: BranchTime, now = new Date()) => branchStatus(b, now, true);

/** Филиал [from, from + durMs) аралығында түгел ашық па (5 минуттық қадаммен + соңғы сәті). */
export function branchOpenFor(b: BranchTime, from: Date, durMs: number): boolean {
  if (durMs <= 0) return branchStatus(b, from).open;
  const start = from.getTime();
  const end = start + durMs;
  const step = 5 * 60_000;
  for (let t = start; t < end; t += step) {
    if (!branchStatus(b, new Date(t)).open) return false;
  }
  return branchStatus(b, new Date(end - 1)).open;
}

/** Бүгінгі жұмыс уақыты клиентке көрсету үшін: "09:00–22:00", "24/7", null (жабық не белгісіз)
 *  Басымдық: уақытша жабу → мереке → 24/7 → апта күні → ескі { daily } (#31) */
export function todayHours(b: BranchTime, now = new Date()): string | null {
  if (b.closedUntil && b.closedUntil.getTime() > now.getTime()) return null;
  const p = parts(now);
  const hol = ((b.holidays as Holiday[] | null) ?? []).find((x) => x.from <= p.date && p.date <= x.to);
  if (hol) return hol.closed || !hol.open || !hol.close ? null : `${hol.open}–${hol.close}`;
  if (b.is247) return "24/7";
  const week = weekOf(b.hours);
  if (!week) { const d = (b.hours as { daily?: [string, string] } | null)?.daily; return Array.isArray(d) ? `${d[0]}–${d[1]}` : null; }
  const d = week[p.dow];
  return d.on ? `${d.open}–${d.close}` : null;
}
