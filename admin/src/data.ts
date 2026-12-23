// Деректер кэші (бетке қайта оралғанда бірден көрсетіледі, фонда жаңарады) және пішімдеу (Алматы уақыты).
import { useCallback, useEffect, useRef, useState } from "react";
import { getLang, L } from "./i18n";
import { Adm, type FeatureKey } from "./adm";

const cache = new Map<string, unknown>();
export interface Q<T> { data: T | null; error: unknown; loading: boolean; reload: () => Promise<void>; set: (v: T) => void }
export function useData<T>(key: string | null, fetcher: () => Promise<T>): Q<T> {
  const [data, setData] = useState<T | null>(() => (key && cache.has(key) ? (cache.get(key) as T) : null));
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(false);
  const keyRef = useRef(key); keyRef.current = key;
  const fRef = useRef(fetcher); fRef.current = fetcher;
  const reload = useCallback(async () => {
    const k = keyRef.current; if (!k) return;
    setLoading(true);
    try { const v = await fRef.current(); cache.set(k, v); if (keyRef.current === k) { setData(v); setError(null); } }
    catch (e) { if (keyRef.current === k) setError(e); }
    finally { if (keyRef.current === k) setLoading(false); }
  }, []);
  const set = useCallback((v: T) => { if (keyRef.current) cache.set(keyRef.current, v); setData(v); }, []);
  useEffect(() => { if (!key) return; setData(cache.has(key) ? (cache.get(key) as T) : null); setError(null); void reload(); }, [key, reload]);
  return { data, error, loading, reload, set };
}
/** Қосымша мүмкіндік қосулы ма (settings.features). Баптау келмейінше — өшірулі: жасырын тұруы тиіс батырма жылт етіп шықпайды */
export const useFeatureOn = (k: FeatureKey) => useData("settings", Adm.settings).data?.settings.features?.[k] === true;
export const clearCache = () => cache.clear();
/** Кэштен өшіру (кілт басы бойынша): әрекеттен кейін басқа беттер жаңа дерек алсын */
export const dropCache = (prefix: string) => { for (const k of [...cache.keys()]) if (k.startsWith(prefix)) cache.delete(k); };

const tz = { timeZone: "Asia/Almaty" } as const;
const sp = (s: string) => s.replace(/[   ,]/g, " ");
export const money = (n: number | null | undefined) => (n == null ? "—" : sp(Math.round(n).toLocaleString("ru-RU")) + " ₸");
export const num = (n: number | null | undefined) => (n == null ? "—" : sp(Math.round(n).toLocaleString("ru-RU")));
/** 1,2 млн ₸ / 845 мың ₸ */
export const short = (n: number) => {
  const a = Math.abs(n);
  if (a >= 1e6) return `${(n / 1e6).toFixed(a >= 1e7 ? 0 : 1).replace(".", ",")} ${L("млн", "млн")} ₸`;
  if (a >= 1e4) return `${Math.round(n / 1e3)} ${L("мың", "тыс.")} ₸`;
  return money(n);
};
export const hm = (d: string) => new Date(d).toLocaleTimeString("ru-RU", { hour: "2-digit", minute: "2-digit", ...tz });
const MON_KK = ["қаңтар", "ақпан", "наурыз", "сәуір", "мамыр", "маусым", "шілде", "тамыз", "қыркүйек", "қазан", "қараша", "желтоқсан"];
const MON_RU = ["января", "февраля", "марта", "апреля", "мая", "июня", "июля", "августа", "сентября", "октября", "ноября", "декабря"];
const local = (d: string | Date) => new Date(new Date(d).toLocaleString("en-US", tz));
export const dayMonth = (d: string | Date) => { const x = local(d); return `${x.getDate()} ${(getLang() === "ru" ? MON_RU : MON_KK)[x.getMonth()]}`; };
export const dayKey = (d: string | Date) => new Date(d).toLocaleDateString("sv-SE", tz);
export const isToday = (d: string) => dayKey(d) === dayKey(new Date());
export const when = (d: string | null | undefined) => (!d ? "—" : isToday(d) ? L("Бүгін", "Сегодня") + ", " + hm(d) : dayMonth(d) + ", " + hm(d));
export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((x) => x[0]?.toUpperCase()).join("") || "?";
export const ago = (d: string | null | undefined) => {
  if (!d) return "—";
  const m = Math.round((Date.now() - new Date(d).getTime()) / 60000);
  if (m < 2) return L("қазір", "сейчас");
  if (m < 60) return L(`${m} мин бұрын`, `${m} мин назад`);
  const h = Math.round(m / 60); if (h < 24) return L(`${h} сағ бұрын`, `${h} ч назад`);
  const dd = Math.round(h / 24); if (dd < 7) return L(`${dd} күн бұрын`, `${dd} дн. назад`);
  return dayMonth(d);
};
/** Жеке деректі жасыру (Figma топбар ауыстырғышы): клиент атын бас әріппен қалдырады */
let privacy = (() => { try { return localStorage.getItem("medeo_admin_privacy") === "1"; } catch { return false; } })();
const pSubs = new Set<() => void>();
export const onPrivacy = (f: () => void) => { pSubs.add(f); return () => { pSubs.delete(f); }; };
export const getPrivacy = () => privacy;
export function setPrivacy(v: boolean) { privacy = v; try { localStorage.setItem("medeo_admin_privacy", v ? "1" : "0"); } catch { /* */ } pSubs.forEach((f) => f()); }
export const mask = (s: string | null | undefined) => (!s ? "—" : privacy ? s.split(" ").map((w) => (w[0] ?? "") + "•••").join(" ") : s);
/** Санат атауы екі тілде (сервер тек қазақша береді) */
export const kindL = (k: string | null | undefined, fb?: string) => ({ food: L("Тағамдар", "Еда"), coffee: L("Кофе", "Кофе"), hair: L("Шаштараз", "Парикмахерская") } as Record<string, string>)[k ?? ""] ?? fb ?? "—";
