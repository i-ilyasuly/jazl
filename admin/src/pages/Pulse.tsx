// Пульс (Figma «Басқару · Пульс» 11:2): KPI + сызықтар, ақша жолағы, «Назар аударыңыздар», тірі лента, GMV, қала және санат, воронка, үздік мекемелер, жүйе денсаулығы.
import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, ArrowRight, Download, FileCheck2, Image, MessageSquareWarning, RotateCcw, ShoppingBag, Tag, UserPlus, Wallet, Wrench, Zap } from "lucide-react";
import { useL } from "../lib/i18n";
import { download, errCode } from "../lib/api";
import { Adm, type Attention, type FeedItem, type Period } from "../lib/adm";
import { ago, dayMonth, hm, kindL, mask, money, num, short, useData } from "../lib/data";
import { Bars, Card, Chip, Empty, Load, Meter, PageHead, PageSkeleton, Seg, Skeleton, useToast, type Tone } from "../components/ui";
import { errText } from "../lib/i18n";

export default function Pulse() {
  const L = useL(); const toast = useToast();
  const [p, setP] = useState<Period>("today");
  const q = useData(`pulse:${p}`, () => Adm.pulse(p));
  const money30 = useData(`money:${p}`, () => Adm.money(p));
  const venues = useData("venues:", () => Adm.venues(""));
  const funnel = useData("funnel:7", () => Adm.funnel(7));
  useEffect(() => { const t = setInterval(() => void q.reload(), 30_000); return () => clearInterval(t); }, [q.reload]); // eslint-disable-line react-hooks/exhaustive-deps
  const pl: Record<Period, string> = { today: L("Бүгін", "Сегодня"), "7": L("7 күн", "7 дней"), "30": L("30 күн", "30 дней"), all: L("Барлығы", "Всё время") };
  const exp = () => download(`/export?period=${p === "today" ? "7" : p}&parts=payments,settlements,refunds`, "medeo-export.csv").catch((e) => toast(errText(errCode(e)), "err"));

  return (
    <>
      <PageHead title={L("Пульс", "Пульс")} sub={<span className="row" style={{ gap: 8 }}><Chip tone="green" dot>{L("тірі", "live")}</Chip>{dayMonth(new Date())} · {hm(new Date().toISOString())}{q.data ? ` · ${num(q.data.pulse.venuesActive)} ${L("мекеме белсенді", "заведений активно")}` : ""}</span>}>
        <Seg value={p} onChange={setP} items={(["today", "7", "30", "all"] as Period[]).map((k) => [k, pl[k]])} />
        <button className="btn secondary" onClick={exp}><Download size={16} />{L("Экспорт", "Экспорт")}</button>
      </PageHead>
      <Load q={q} skeleton={<PageSkeleton />}>{({ pulse: d, attention: a }) => {
        const w = d.week.map((x) => x.sales);
        return (
          <>
            <div className="grid g4">
              <Kpi icon={<ShoppingBag size={14} />} tone="amber" label={p === "today" ? L("Бүгінгі GMV", "GMV сегодня") : `GMV · ${pl[p]}`} value={money(d.sales)} delta={d.salesGrowth} sub={`${num(d.packs)} ${L("пакет сатылды", "пакетов продано")}`} spark={w} />
              <Kpi icon={<Wallet size={14} />} tone="blue" label={L("Комиссия", "Комиссия")} value={money(d.fee)} delta={d.feeGrowth} sub={d.sales ? `${L("орташа ставка", "средняя ставка")} ${((d.fee / d.sales) * 100).toFixed(1).replace(".", ",")}%` : "—"} />
              <Kpi icon={<Zap size={14} />} tone="green" label={L("Қолдану", "Использования")} value={num(d.units)} delta={d.unitsGrowth} sub={`${num(d.venuesActive)} ${L("белсенді мекеме", "активных заведений")}`} meter={[d.venuesActive, Math.max(1, d.venuesTotal)]} />
              <Kpi icon={<UserPlus size={14} />} tone="purple" label={L("Жаңа клиент", "Новые клиенты")} value={num(d.clients)} delta={null} sub={`${d.clientsDelta >= 0 ? "+" : ""}${num(d.clientsDelta)} ${L("алдыңғы кезеңмен", "к прошлому периоду")}`} />
            </div>
            <MoneyStrip a={a} m={money30.data} />
            <div className="grid side-r">
              <AttentionCard a={a} />
              <Feed items={d.feed} />
            </div>
            <div className="grid side-r">
              <Card title={L("GMV · соңғы 7 күн", "GMV · последние 7 дней")} extra={<span className="t-cap c3">{L("барлық қала", "все города")}</span>}>
                <div className="row" style={{ alignItems: "baseline", gap: 12 }}><span className="t-num-xl">{short(d.weekTotal)}</span><span className="t-cap c3">GMV · {L("7 күн", "7 дней")}</span></div>
                <Bars values={w} labels={d.week.map((x) => dayMonth(x.d).split(" ")[0])} height={180} />
              </Card>
              <CityCard rows={venues.data?.venues ?? null} />
            </div>
            <div className="grid g3">
              <FunnelCard f={funnel.data?.funnel ?? null} />
              <TopVenues rows={venues.data?.venues ?? null} />
              <Health a={a} />
            </div>
          </>
        );
      }}</Load>
    </>
  );
}

function Kpi({ icon, tone, label, value, delta, sub, spark, meter }: { icon: React.ReactNode; tone: Tone; label: string; value: string; delta: number | null; sub: string; spark?: number[]; meter?: [number, number] }) {
  return (
    <div className="card kpi">
      <div className="row"><span className="feed-i" style={{ width: 22, height: 22, borderRadius: 6, background: `var(--${tone}-soft)`, color: `var(--${tone})` }}>{icon}</span><span className="t-s c2 grow">{label}</span>{delta != null && <Chip tone={delta >= 0 ? "green" : "red"}>{delta >= 0 ? "↑" : "↓"} {Math.abs(delta)}%</Chip>}</div>
      <span className="t-num-xl" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{value}</span>
      <span className="t-cap c3">{sub}</span>
      {spark && <Bars values={spark} height={28} />}
      {meter && <Meter value={meter[0]} max={meter[1]} tone="green" />}
    </div>
  );
}

function MoneyStrip({ a, m }: { a: Attention; m: { balance: number; venue: number; expired: number; payments: number } | null }) {
  const L = useL();
  return (
    <div className="card stats">
      <div><span className="t-label">{L("Міндеттеме", "Обязательства")}</span><span className="t-num">{m ? short(m.balance) : "—"}</span><span className="t-cap c3">{L("клиенттерде жұмсалмаған бірлік құны", "стоимость неиспользованных единиц")}</span></div>
      <div><span className="t-label">{L("Мекемелерге", "Заведениям")}</span><span className="t-num">{m ? short(m.venue) : "—"}</span><span className="t-cap c3">{L("кезеңде қолданудан есептелді", "начислено за период")}</span></div>
      <div><span className="t-label">{L("Мерзімі өткен", "Истёкшие")}</span><span className="t-num">{m ? short(m.expired) : "—"}</span><span className="t-cap c3">{num(a.grace)} {L("пакет күту кезеңінде бітеді", "пакетов выйдут из льготного срока")}</span></div>
      <div><span className="t-label">{L("Фискал чектер", "Фискальные чеки")}</span><span className={`t-num ${a.fiscal_problems ? "cr" : "cg"}`}>{a.fiscal_problems ? num(a.fiscal_problems) : L("Сәйкес", "В норме")}</span><span className="t-cap c3">{a.fiscal_problems ? L("сәтсіз не салыстыру керек", "ошибки или сверка") : L("бәрі жіберілді", "все отправлены")}</span></div>
      <div><span className="t-label">{L("Сәтсіз қайтару", "Неудачные возвраты")}</span><span className={`t-num ${a.refund_failed ? "cr" : ""}`}>{num(a.refund_failed)}</span><span className="t-cap c3">{a.refund_failed ? <Link to="/money" className="cb">{L("қайталау керек", "нужно повторить")}</Link> : L("жоқ", "нет")}</span></div>
    </div>
  );
}

function AttentionCard({ a }: { a: Attention }) {
  const L = useL();
  const rows: { show: boolean; icon: React.ReactNode; tone: Tone; t: string; sub: string; chip: string; chipTone: Tone; to: string; cta: string }[] = [
    { show: a.complaints > 0, icon: <MessageSquareWarning size={16} />, tone: "red", t: L(`${a.complaints} жаңа шағым`, `${a.complaints} новых жалоб`), sub: a.due_today ? L(`${a.due_today} шағымның мерзімі < 6 сағатта бітеді`, `У ${a.due_today} жалоб срок истекает < 6 ч`) : L("Мекеме жауабын күтуде", "Ждут ответа заведения"), chip: a.due_today ? L("< 6 сағ", "< 6 ч") : L("кезек", "очередь"), chipTone: a.due_today ? "red" : "blue", to: "/complaints", cta: L("Шешу", "Решить") },
    { show: a.refund_failed > 0, icon: <RotateCcw size={16} />, tone: "red", t: L(`Сәтсіз қайтару · ${a.refund_failed}`, `Неудачный возврат · ${a.refund_failed}`), sub: L("Провайдер қабылдамады не 15 минуттан астам күтуде", "Провайдер отклонил или ждёт дольше 15 минут"), chip: L("ақша", "деньги"), chipTone: "red", to: "/money", cta: L("Қайталау", "Повторить") },
    { show: a.failed > 0, icon: <AlertTriangle size={16} />, tone: "amber", t: L(`Сәтсіз төлем · ${a.failed}`, `Неудачная оплата · ${a.failed}`), sub: L("Соңғы 24 сағат", "За последние 24 часа"), chip: "24 сағ", chipTone: "amber", to: "/money", cta: L("Ашу", "Открыть") },
    { show: a.apps > 0, icon: <FileCheck2 size={16} />, tone: "amber", t: L(`${a.apps} өтінім тексеруде`, `${a.apps} заявок на проверке`), sub: a.oldest ? L(`Ең ескісі ${ago(a.oldest)}`, `Самая старая ${ago(a.oldest)}`) : "", chip: a.oldest ? ago(a.oldest) : "", chipTone: "amber", to: "/applications", cta: L("Тексеру", "Проверить") },
    { show: a.offers_new + a.offers_changed > 0, icon: <Tag size={16} />, tone: "blue", t: L(`Модерация кезегі: ${a.offers_new + a.offers_changed} ұсыныс`, `Очередь модерации: ${a.offers_new + a.offers_changed}`), sub: L(`${a.offers_new} жаңа · ${a.offers_changed} өзгертілген`, `${a.offers_new} новых · ${a.offers_changed} изменённых`), chip: L("кезек", "очередь"), chipTone: "blue", to: "/offers", cta: L("Кезек", "Очередь") },
    { show: a.photos > 0, icon: <Image size={16} />, tone: "amber", t: L(`${a.photos} фото тексеруде`, `${a.photos} фото на проверке`), sub: L("Күмәнді суреттер", "Спорные фото"), chip: L("кезек", "очередь"), chipTone: "amber", to: "/photos", cta: L("Тексеру", "Проверить") },
    { show: a.fiscal_problems > 0 || !!a.fiscalAlert, icon: <Wrench size={16} />, tone: "red", t: L("Фискал чек мәселесі", "Проблема с фискальными чеками"), sub: a.fiscalAlert ?? L(`${a.fiscal_problems} чек жіберілмеді`, `${a.fiscal_problems} чеков не отправлено`), chip: L("жүйе", "система"), chipTone: "red", to: "/settings", cta: L("Ашу", "Открыть") },
  ];
  const vis = rows.filter((x) => x.show);
  return (
    <Card pad={false} title={<span className="row" style={{ gap: 8 }}>{L("Назар аударыңыздар", "Требует внимания")}{vis.length > 0 && <Chip tone="red">{vis.length}</Chip>}</span>}>
      {vis.length ? vis.map((x) => (
        <div key={x.t} className="li">
          <div className="feed-i" style={{ background: `var(--${x.tone}-soft)`, color: `var(--${x.tone})` }}>{x.icon}</div>
          <div className="grow"><div className="t-s t-strong">{x.t}</div><div className="t-cap c3">{x.sub}</div></div>
          {x.chip && <span className="hide-m"><Chip tone={x.chipTone} dot>{x.chip}</Chip></span>}
          <Link to={x.to} className="btn secondary s">{x.cta}</Link>
        </div>
      )) : <Empty title={L("Бәрі реттелген", "Всё в порядке")} text={L("Шешілмеген шағым, өтінім, сәтсіз төлем жоқ.", "Нет нерешённых жалоб, заявок и неудачных оплат.")} />}
      {a.tickAt && <div className="li t-cap c3" style={{ justifyContent: "flex-end" }}>{L(`Тексерілді ${hm(a.tickAt)}`, `Проверено ${hm(a.tickAt)}`)}</div>}
    </Card>
  );
}

const feedMeta: Record<FeedItem["kind"], { tone: Tone; kk: string; ru: string }> = {
  buy: { tone: "green", kk: "Сатып алу", ru: "Покупка" }, use: { tone: "blue", kk: "Қолдану", ru: "Использование" }, order: { tone: "blue", kk: "Тапсырыс", ru: "Заказ" },
  plan: { tone: "purple", kk: "Жоспар", ru: "План" }, gift: { tone: "purple", kk: "Сыйлық", ru: "Подарок" }, complaint: { tone: "red", kk: "Шағым", ru: "Жалоба" },
};
function Feed({ items }: { items: FeedItem[] }) {
  const L = useL();
  return (
    <Card pad={false} title={<span className="row" style={{ gap: 8 }}>{L("Тірі лента", "Живая лента")}<Chip tone="green" dot>{L("тірі", "live")}</Chip></span>} extra={<Link to="/log" className="btn ghost s">{L("Журнал", "Журнал")}<ArrowRight size={14} /></Link>}>
      {items.length ? items.map((x, i) => { const m = feedMeta[x.kind]; return (
        <div key={i} className="li" style={{ alignItems: "flex-start" }}>
          <span className="t-mono c3" style={{ width: 40 }}>{hm(x.at)}</span>
          <i style={{ width: 8, height: 8, borderRadius: 4, background: `var(--${m.tone})`, marginTop: 6, flex: "none" }} />
          <div className="grow"><div className="t-s t-strong">{L(m.kk, m.ru)}</div><div className="t-cap c3">{mask(x.who)} · {x.venue} · «{x.title}»{x.units > 1 ? ` · ${x.units}` : ""}</div></div>
          {x.amount > 0 && <span className="t-s cg" style={{ whiteSpace: "nowrap" }}>+{money(x.amount)}</span>}
        </div>
      ); }) : <Empty title={L("Әзірге оқиға жоқ", "Пока нет событий")} />}
    </Card>
  );
}

type VR = { id: string; name: string; city: string; kind: string; kindName: string; sales30: number; rating: number | null; status: string };
function CityCard({ rows }: { rows: VR[] | null }) {
  const L = useL();
  const agg = (k: (v: VR) => string) => { const m = new Map<string, { s: number; n: number }>(); for (const v of rows ?? []) { const x = m.get(k(v)) ?? { s: 0, n: 0 }; x.s += v.sales30; x.n += 1; m.set(k(v), x); } return [...m.entries()].sort((a, b) => b[1].s - a[1].s); };
  const cities = useMemo(() => agg((v) => v.city || "—").slice(0, 4), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const kinds = useMemo(() => agg((v) => kindL(v.kind, v.kindName)), [rows]); // eslint-disable-line react-hooks/exhaustive-deps
  const total = Math.max(1, cities.reduce((a, [, x]) => a + x.s, 0));
  const ktotal = Math.max(1, kinds.reduce((a, [, x]) => a + x.s, 0));
  const tones: Tone[] = ["blue", "amber", "green", "purple", "red"];
  return (
    <Card title={L("Қала және санат · 30 күн", "Город и категория · 30 дней")}>
      {!rows ? <Skeleton rows={4} /> : <>
        {cities.map(([c, x]) => <div key={c} className="col"><div className="row t-s"><b className="t-strong">{c}</b><span className="t-cap c3 grow">{x.n} {L("мекеме", "завед.")}</span><span>{money(x.s)}</span><span className="t-cap c3" style={{ width: 36, textAlign: "right" }}>{Math.round((x.s / total) * 100)}%</span></div><Meter value={x.s} max={total} tone="blue" /></div>)}
        <div className="t-label">{L("Санат бойынша GMV", "GMV по категориям")}</div>
        <div className="row" style={{ gap: 3, height: 8 }}>{kinds.map(([k, x], i) => <i key={k} style={{ flex: Math.max(0.02, x.s / ktotal), height: 8, borderRadius: 3, background: `var(--${tones[i % 5]})` }} />)}</div>
        {kinds.map(([k, x], i) => <div key={k} className="row t-s"><i style={{ width: 8, height: 8, borderRadius: 2, background: `var(--${tones[i % 5]})` }} /><span className="grow">{k}</span><span className="c2">{Math.round((x.s / ktotal) * 100)}%</span></div>)}
      </>}
    </Card>
  );
}

function FunnelCard({ f }: { f: { opened: number; viewed: number; started: number; bought: number; used: number; repeat: number } | null }) {
  const L = useL();
  const steps: [string, number][] = f ? [[L("Қосымшаны ашты", "Открыли приложение"), f.opened], [L("Ұсынысты көрді", "Смотрели предложение"), f.viewed], [L("Төлемге өтті", "Перешли к оплате"), f.started], [L("Төледі", "Оплатили"), f.bought], [L("Қолданды", "Использовали"), f.used], [L("Қайта алды", "Купили повторно"), f.repeat]] : [];
  const top = Math.max(1, steps[0]?.[1] ?? 1);
  return (
    <Card title={L("Воронка · 7 күн", "Воронка · 7 дней")} extra={<Link to="/analytics" className="btn ghost s"><ArrowRight size={14} /></Link>}>
      {!f ? <Skeleton rows={5} /> : <>
        {steps.map(([t, n]) => <div key={t} className="col"><div className="row t-s"><span className="grow">{t}</span><b className="t-strong">{num(n)}</b><span className="t-cap c3" style={{ width: 44, textAlign: "right" }}>{Math.round((n / top) * 1000) / 10}%</span></div><Meter value={n} max={top} tone="blue" /></div>)}
        <div className="t-cap c3">{L("Төлем конверсиясы", "Конверсия оплаты")} {f.started ? Math.round((f.bought / f.started) * 100) : 0}% ({num(f.bought)} / {num(f.started)})</div>
      </>}
    </Card>
  );
}

function TopVenues({ rows }: { rows: VR[] | null }) {
  const L = useL();
  const top = (rows ?? []).slice(0, 5);
  return (
    <Card pad={false} title={L("Үздік мекемелер · 30 күн", "Лучшие заведения · 30 дней")} extra={<Link to="/venues" className="btn ghost s">{L("Барлығы", "Все")}<ArrowRight size={14} /></Link>}>
      {!rows ? <Skeleton rows={5} /> : top.length ? top.map((v, i) => (
        <Link key={v.id} to={`/venues/${v.id}`} className="li">
          <span className="t-mono c3" style={{ width: 14 }}>{i + 1}</span>
          <div className="sb-logo" style={{ width: 30, height: 30, fontSize: 13 }}>{v.name[0]}</div>
          <div className="grow"><div className="t-s t-strong" style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{v.name}</div><div className="t-cap c3">{v.city} · {kindL(v.kind, v.kindName)}</div></div>
          <div className="col" style={{ alignItems: "flex-end", gap: 0 }}><span className="t-s">{money(v.sales30)}</span><span className="t-cap ca">★ {v.rating?.toFixed(1) ?? "—"}</span></div>
        </Link>
      )) : <Empty title={L("Мекеме жоқ", "Нет заведений")} />}
    </Card>
  );
}

function Health({ a }: { a: Attention }) {
  const L = useL();
  const tickOk = a.tickAt ? Date.now() - new Date(a.tickAt).getTime() < 20 * 60_000 : false;
  const rows: [string, boolean | null, string][] = [
    ["API", true, L("жауап береді", "отвечает")],
    [L("Фондық тапсырмалар", "Фоновые задачи"), a.tickAt ? tickOk : null, a.tickAt ? ago(a.tickAt) : L("дерек жоқ", "нет данных")],
    [L("Фискал чектер", "Фискальные чеки"), !a.fiscal_problems, a.fiscal_problems ? `${a.fiscal_problems} ${L("мәселе", "проблем")}` : "OK"],
    [L("Қайтарулар", "Возвраты"), !a.refund_failed, a.refund_failed ? `${a.refund_failed} ${L("сәтсіз", "ошибок")}` : "OK"],
    [L("Төлемдер (24 сағ)", "Оплаты (24 ч)"), a.failed < 5, a.failed ? `${a.failed} ${L("сәтсіз", "неудачных")}` : "OK"],
    [L("Қосымша қателері", "Ошибки приложения"), a.app_errors < 3, `${a.app_errors} ${L("адам · 24 сағ", "чел. · 24 ч")}`],
  ];
  const ok = rows.filter((x) => x[1] !== false).length;
  return (
    <Card pad={false} title={L("Жүйе денсаулығы", "Здоровье системы")} extra={<Chip tone={ok === rows.length ? "green" : "amber"} dot>{ok} / {rows.length} {L("жұмыс істеп тұр", "работают")}</Chip>}>
      {rows.map(([t, s, v]) => <div key={t} className="li"><i style={{ width: 8, height: 8, borderRadius: 4, background: s === false ? "var(--red)" : s === null ? "var(--text-3)" : "var(--green)" }} /><span className="grow t-s">{t}</span><span className={`t-mono ${s === false ? "cr" : "c2"}`}>{v}</span></div>)}
    </Card>
  );
}
