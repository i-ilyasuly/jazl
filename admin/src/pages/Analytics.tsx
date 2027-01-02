// Терең талдау (Figma 16): өсім, ұстау, юнит-экономика, пайдалану, төлемдер, воронка, пилот бағалары, қосымша қателері, касса бағдарламалары, қаржы жазбалары.
import { channelName } from "../lib/channels";
import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { useL } from "../lib/i18n";
import { Adm } from "../lib/adm";
import { dayKey, dayMonth, money, num, short, useData, useFeatureOn, when } from "../lib/data";
import { Card, Chip, Delta, Empty, Field, Load, Meter, PageHead, PageSkeleton, PinConfirm, Seg, Skeleton, useAction } from "../components/ui";

/* eslint-disable @typescript-eslint/no-explicit-any */
type Any = any;
const pc = (v: number | null | undefined) => (v == null ? "—" : `${String(v).replace(".", ",")}%`);

export default function Analytics() {
  const L = useL();
  const [days, setDays] = useState("30");
  const q = useData(`metrics:${days}`, () => Adm.metrics(Number(days)));
  const f = useData(`funnel:${days === "365" ? 90 : days}`, () => Adm.funnel(days === "365" ? 90 : Number(days)));
  return (
    <>
      <PageHead title={L("Терең талдау", "Глубокий анализ")} sub={L("Барлық стартап көрсеткіштері бір жерде.", "Все метрики стартапа в одном месте.")}>
        <Seg value={days} onChange={setDays} items={[["7", L("7 күн", "7 дн.")], ["30", L("30 күн", "30 дн.")], ["90", L("90 күн", "90 дн.")], ["365", L("Жыл", "Год")]]} />
      </PageHead>
      <Load q={q} skeleton={<PageSkeleton />}>{(m0) => { const m = m0 as Any; return (
        <>
          <div className="card stats">
            <div><span className="t-label">{L("Солтүстік жұлдыз · қолдану", "North star · использования")}</span><span className="t-num">{num(m.northStar?.units)}</span><Delta v={m.northStar?.growth ?? null} /></div>
            <div><span className="t-label">GMV</span><span className="t-num">{short(m.growth?.gmv ?? 0)}</span><Delta v={m.growth?.gmvGrowth ?? null} /></div>
            <div><span className="t-label">{L("Табыс", "Выручка")}</span><span className="t-num">{short(m.growth?.revenue ?? 0)}</span><Delta v={m.growth?.revenueGrowth ?? null} /></div>
            <div><span className="t-label">{L("Жаңа сатып алушы", "Новые покупатели")}</span><span className="t-num">{num(m.growth?.newBuyers)}</span><Delta v={m.growth?.newBuyersGrowth ?? null} /></div>
          </div>
          <div className="grid g3">
            <Kv title={L("Өсім", "Рост")} rows={[[L("Пакет", "Пакеты"), num(m.growth?.packs)], [L("Орташа чек", "Средний чек"), money(m.growth?.aov)], [L("Take rate", "Take rate"), pc(m.growth?.takeRate)], [L("Жаңа клиент", "Новые клиенты"), num(m.growth?.newUsers)], [L("Тіркелу → сатып алу", "Регистрация → покупка"), pc(m.growth?.conversion)]]} />
            <Kv title={L("Ұстау", "Удержание")} rows={[["D1", pc(m.retention?.d1)], ["D7", pc(m.retention?.d7)], ["D30", pc(m.retention?.d30)], [L("Қайта сатып алу", "Повторная покупка"), pc(m.retention?.repeat)], ["Churn", pc(m.retention?.churn)]]} />
            <Kv title={L("Юнит-экономика", "Юнит-экономика")} rows={[["LTV · GMV", money(m.unit?.ltvGmv)], ["LTV · " + L("табыс", "выручка"), money(m.unit?.ltvRevenue)], ["CAC", money(m.unit?.cac)], ["LTV / CAC", m.unit?.ltvCac ?? "—"], [L("Өтелу, ай", "Окупаемость, мес."), m.unit?.payback ?? "—"]]} />
            <Kv title={L("Пайдалану", "Использование")} rows={[[L("Сатылған бірлік", "Продано единиц"), num(m.usage?.soldUnits)], [L("Жұмсалған", "Использовано"), num(m.usage?.usedUnits)], [L("Пайдалану үлесі", "Доля использования"), pc(m.usage?.utilization)], [L("Міндеттеме", "Обязательства"), short(m.usage?.liability ?? 0)], [L("Алғашқы қолдануға дейін", "До первого использования"), m.usage?.firstUseHours != null ? `${m.usage.firstUseHours} ${L("сағ", "ч")}` : "—"]]} />
            <Kv title={L("Нарық", "Рынок")} rows={[[L("Сатылымы бар мекеме", "Заведения с продажами"), `${num(m.market?.venuesWithSale)} / ${num(m.market?.venues)}`], [L("Мекеме өтімділігі", "Ликвидность заведений"), pc(m.market?.venueLiquidity)], [L("Ұсыныс өтімділігі", "Ликвидность предложений"), pc(m.market?.offerLiquidity)], [L("GMV / мекеме", "GMV / заведение"), money(m.market?.gmvPerVenue)], [L("Үздік мекеме үлесі", "Доля лидера"), pc(m.market?.topShare)]]} />
            <Kv title={L("Төлемдер", "Оплаты")} rows={[[L("Сәттілік", "Успешность"), pc(m.payments?.successRate)], [L("Қайтару үлесі", "Доля возвратов"), pc(m.payments?.refundRate)], ...((m.payments?.failures ?? []) as Any[]).slice(0, 3).map((x: Any) => [x.reason, num(x.n)] as [string, string])]} />
          </div>
          <Load q={f} skeleton={<Skeleton rows={4} />}>{(fd) => {
            const s: [string, number][] = [[L("Ашты", "Открыли"), fd.funnel.opened], [L("Ұсынысты көрді", "Смотрели предложение"), fd.funnel.viewed], [L("Төлемге өтті", "Перешли к оплате"), fd.funnel.started], [L("Төледі", "Оплатили"), fd.funnel.bought], [L("Қолданды", "Использовали"), fd.funnel.used], [L("Қайта алды", "Купили снова"), fd.funnel.repeat]];
            const top = Math.max(1, s[0][1]);
            return (
              <div className="grid g2">
                <Card title={`${L("Воронка", "Воронка")} · ${fd.days} ${L("күн", "дн.")}`}>{s.map(([t, n]) => <div key={t} className="col"><div className="row t-s"><span className="grow">{t}</span><b>{num(n)}</b><span className="t-cap c3" style={{ width: 48, textAlign: "right" }}>{Math.round((n / top) * 1000) / 10}%</span></div><Meter value={n} max={top} tone="blue" /></div>)}</Card>
                <Card pad={false} title={L("Ең көп қаралған ұсыныстар", "Самые просматриваемые")} extra={fd.lines && <span className="t-cap c3">{L(`«Тексеру керек»: < ${fd.lines.maxConv}% · ${fd.lines.minViews}+ қарау`, `«Нужна проверка»: < ${fd.lines.maxConv}% · ${fd.lines.minViews}+ просмотров`)}</span>}>{fd.top.length ? <table className="table"><thead><tr><th>{L("Ұсыныс", "Предложение")}</th><th className="num">{L("Көрді", "Смотрели")}</th><th className="num">{L("Алды", "Купили")}</th></tr></thead><tbody>{fd.top.map((x) => <tr key={x.slug}><td className="t-s">{x.title.split(" · ")[0]}{x.check && <> <Chip tone="amber">{L("Тексеру керек", "Нужна проверка")}</Chip></>}</td><td className="num">{num(x.viewers)}</td><td className="num">{num(x.buyers)} <span className="t-cap c3">{x.viewers ? Math.round((x.buyers / x.viewers) * 100) : 0}%</span></td></tr>)}</tbody></table> : <Empty title={L("Дерек жоқ", "Нет данных")} />}</Card>
              </div>
            );
          }}</Load>
        </>
      ); }}</Load>
      <div className="grid g2"><Pilot /><Channels /></div>
      <div className="grid g2"><Errors /><Pos /></div>
      <Finance />
    </>
  );
}

function Kv({ title, rows }: { title: string; rows: [string, React.ReactNode][] }) {
  return <Card title={title}><div className="kv">{rows.map(([k, v], i) => [<span key={"k" + i}>{k}</span>, <span key={"v" + i} className="t-strong">{v}</span>])}</div></Card>;
}

function Pilot() {
  const L = useL();
  const giftsOn = useFeatureOn("gifts");
  const q = useData("pilot:30", () => Adm.pilot(30));
  const g = (x: string | undefined) => x === "pass" ? <Chip tone="green">{L("өтті", "прошло")}</Chip> : x === "fix" ? <Chip tone="red">{L("өзгерту керек", "нужно менять")}</Chip> : <Chip>{L("дерек аз", "мало данных")}</Chip>;
  return (
    <Card title={L("Пилот · 30 күн", "Пилот · 30 дней")}>
      <Load q={q} skeleton={<Skeleton rows={4} />}>{(p0) => { const p = p0 as Any; return (
        <div className="col" style={{ gap: 0 }}>
          {[[L("Екінші пакет", "Второй пакет"), pc(p.secondPack?.value), p.secondPack?.grade], [L("Мекемеге жаңа клиент", "Новые для заведения"), pc(p.newToVenue?.value), p.newToVenue?.grade], ...(giftsOn ? [[L("Сыйлық үлесі", "Доля подарков"), pc(p.gifts?.value), p.gifts?.grade]] : []), [L("Кассадағы уақыт (медиана)", "Время на кассе (медиана)"), p.till?.medianSec != null ? `${p.till.medianSec} с` : "—", p.till?.grade]].map(([t, v, gr]) => (
            <div key={String(t)} className="chk"><div className="grow t-s">{t}</div><b className="t-s">{v}</b>{g(gr as string)}</div>
          ))}
          <div className="t-cap c3" style={{ paddingTop: 8 }}>{L(`Күніне ${p.sales?.perDay ?? 0} пакет · ${p.sales?.buyers ?? 0} сатып алушы`, `${p.sales?.perDay ?? 0} пакетов в день · ${p.sales?.buyers ?? 0} покупателей`)}</div>
        </div>
      ); }}</Load>
    </Card>
  );
}

// Арналар (ad_<код>, b_<код>): тіркелгеннен сатып алу ≥ 12% → «Жалғастыру», төмен → «Тоқтату?» (Патша, 2026-12-06)
function Channels() {
  const L = useL();
  const q = useData("pilot:30", () => Adm.pilot(30));
  const v = (x: string) => x === "keep" ? <Chip tone="green">{L("Жалғастыру", "Продолжать")}</Chip> : x === "stop" ? <Chip tone="red">{L("Тоқтату?", "Остановить?")}</Chip> : <Chip>{L("дерек аз", "мало данных")}</Chip>;
  return (
    <Load q={q} skeleton={<Card title={L("Арналар · 30 күн", "Каналы · 30 дней")}><Skeleton rows={4} /></Card>}>{(p0) => { const p = p0 as Any; const ch = (p.channels ?? []) as Any[]; const ln = p.analyticsLines?.channel; return (
      <Card pad={false} title={L("Арналар · 30 күн", "Каналы · 30 дней")} extra={ln && <span className="t-cap c3">{L(`≥ ${ln.keepConv}% · ${ln.minUsers}+ адам`, `≥ ${ln.keepConv}% · ${ln.minUsers}+ чел.`)}</span>}>
        {ch.length ? <table className="table"><thead><tr><th>{L("Арна", "Канал")}</th><th className="num">{L("Тіркелді", "Пришли")}</th><th className="num">{L("Алды", "Купили")}</th><th></th></tr></thead><tbody>{ch.map((x: Any) => <tr key={x.channel}><td>{channelName(x, L)}</td><td className="num">{num(x.users)}</td><td className="num">{num(x.buyers)} <span className="t-cap c3">{pc(x.conv)}</span></td><td>{v(x.verdict)}</td></tr>)}</tbody></table> : <Empty title={L("Дерек жоқ", "Нет данных")} />}
      </Card>
    ); }}</Load>
  );
}

function Errors() {
  const L = useL();
  const q = useData("errors", Adm.errors);
  return (
    <Card pad={false} title={L("Қосымша қателері · 7 күн", "Ошибки приложения · 7 дней")} extra={q.data && <Chip tone={q.data.dayUsers ? "red" : "green"}>{q.data.dayUsers} {L("адам · 24 сағ", "чел. · 24 ч")}</Chip>}>
      <Load q={q} skeleton={<Skeleton rows={3} />}>{(d) => d.items.length ? d.items.slice(0, 8).map((x) => <div key={x.msg} className="li"><div className="grow" style={{ minWidth: 0 }}><div className="t-mono" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.msg}</div><div className="t-cap c3">{x.route ?? "—"} · {x.platform ?? "—"} · {x.ver ?? "—"} · {when(x.last_at)}</div></div><span className="t-s">{x.n}×</span><span className="t-cap c3">{x.users} {L("адам", "чел.")}</span></div>) : <Empty title={L("Қате жоқ", "Ошибок нет")} />}</Load>
    </Card>
  );
}

function Pos() {
  const L = useL();
  const q = useData("pos", Adm.posStats);
  return (
    <Card title={L("Мекемелердің касса бағдарламасы", "Кассовые программы заведений")}>
      <Load q={q} skeleton={<Skeleton rows={3} />}>{(d) => d.items.length ? <>{d.items.map((x) => <div key={x.pos + x.name} className="col"><div className="row t-s"><span className="grow">{x.name}</span><b>{x.n}</b><span className="t-cap c3" style={{ width: 40, textAlign: "right" }}>{d.total ? Math.round((x.n / d.total) * 100) : 0}%</span></div><Meter value={x.n} max={d.total} tone="purple" /></div>)}</> : <Empty title={L("Дерек жоқ", "Нет данных")} />}</Load>
    </Card>
  );
}

function Finance() {
  const L = useL();
  const q = useData("finance", Adm.finance);
  const [kind, setKind] = useState("marketing"); const [cat, setCat] = useState(""); const [amount, setAmount] = useState(""); const [day, setDay] = useState(dayKey(new Date()));
  const { busy, run } = useAction();
  const add = () => run(async () => { await Adm.addFinance({ kind, category: cat.trim(), amount: Math.round(Number(amount)), day }); setCat(""); setAmount(""); await q.reload(); }, L("Жазылды", "Записано"));
  const [delId, setDelId] = useState<string | null>(null);
  const kn: Record<string, string> = { marketing: L("Жарнама", "Маркетинг"), cost: L("Шығын", "Расход"), cash: L("Қолдағы ақша", "Остаток денег") };
  return (
    <Card pad={false} title={L("Қаржы жазбалары (CAC, burn, runway)", "Финансовые записи (CAC, burn, runway)")}>
      <div className="col" style={{ padding: 16, gap: 10, borderBottom: "1px solid var(--border)" }}>
        <Seg value={kind} onChange={setKind} items={Object.entries(kn) as [string, string][]} />
        <div className="grid g3" style={{ gap: 10 }}>
          <Field label={L("Санат", "Категория")}><input value={cat} maxLength={40} onChange={(e) => setCat(e.target.value)} placeholder="Instagram" /></Field>
          <Field label={L("Сома, ₸", "Сумма, ₸")}><input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} /></Field>
          <Field label={L("Күні", "Дата")}><input type="date" value={day} onChange={(e) => setDay(e.target.value)} /></Field>
        </div>
        <button className="btn secondary s" style={{ alignSelf: "flex-start" }} disabled={busy || !cat.trim() || !amount} onClick={add}><Plus size={14} />{L("Қосу", "Добавить")}</button>
      </div>
      <Load q={q} skeleton={<Skeleton rows={3} />}>{(rows) => rows.length ? rows.slice(0, 20).map((x) => <div key={x.id} className="li"><Chip tone={x.kind === "marketing" ? "blue" : x.kind === "cash" ? "green" : "amber"}>{kn[x.kind]}</Chip><div className="grow t-s">{x.category}<div className="t-cap c3">{dayMonth(x.day)}</div></div><span className="t-s">{money(x.amount)}</span><button className="iconbtn" style={{ width: 28, height: 28 }} disabled={busy} onClick={() => setDelId(x.id)} aria-label={L("Жою", "Удалить")}><Trash2 size={13} /></button></div>) : <Empty title={L("Жазба жоқ", "Записей нет")} />}</Load>
      {delId && <PinConfirm danger title={L("Қаржы жазбасын жою", "Удалить финансовую запись")} text={L("Жазба CAC, burn және runway есебінен алынады. Әрекет журналға жазылады.", "Запись уберётся из расчёта CAC, burn и runway. Действие попадёт в журнал.")} cta={L("Жою", "Удалить")} onClose={() => setDelId(null)}
        onConfirm={async (pin) => { await Adm.delFinance(delId, pin); setDelId(null); await q.reload(); }} />}
    </Card>
  );
}
