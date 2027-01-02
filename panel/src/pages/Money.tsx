// Табыс және төлемдер (Figma 24, тек иесі): табылған, төленген, қалдық; күндер бойынша; төлемдер тарихы; бірнеше алушы.
import { useState } from "react";
import { Wallet } from "lucide-react";
import { useL } from "../lib/i18n";
import { Bars, Card, Chip, Delta, Empty, Load, PageHead, PageSkeleton, Seg } from "../components/ui";
import { dayMonth, money, num, pct, useCurrent, useData, V, type Period } from "../lib/venue";

export default function Money() {
  const L = useL();
  const cur = useCurrent()!;
  const vid = cur.venue.id;
  const [p, setP] = useState<Period>("week");
  const q = useData(`rep:${vid}:${p}`, () => V.report(vid, p));
  return (
    <>
      <PageHead title={L("Табыс және төлемдер", "Доход и выплаты")} sub={L("Мекеме үлесі әр қолданудан кейін есептеледі", "Доля заведения начисляется после каждого использования")}>
        <Seg value={p} onChange={setP} items={[["week", L("7 күн", "7 дней")], ["month", L("30 күн", "30 дней")], ["all", L("Барлығы", "Всё время")]]} />
      </PageHead>
      <Load q={q} skeleton={<PageSkeleton />}>{(d) => (
        <>
          {d.testMode && <div className="banner amber t-s">{L("Сынақ режимі: төлемдер нақты аударылмайды.", "Тестовый режим: выплаты не переводятся по-настоящему.")}</div>}
          <div className="card stats">
            <div><span className="t-label">{L("Кезеңдегі табыс", "Доход за период")}</span><span className="t-num-xl">{money(d.total)}</span><Delta v={pct(d.total, d.prevTotal)} /></div>
            <div><span className="t-label">{L("Барлық табылғаны", "Заработано всего")}</span><span className="t-num-xl">{money(d.money.earned)}</span><span className="t-cap c3">{L("Комиссия", "Комиссия")}: {d.feePct}%</span></div>
            <div><span className="t-label">{L("Төленді", "Выплачено")}</span><span className="t-num-xl">{money(d.money.paid)}</span>{d.money.paidThrough && <span className="t-cap c3">{L(`${dayMonth(d.money.paidThrough)} дейін`, `по ${dayMonth(d.money.paidThrough)}`)}</span>}</div>
            <div><span className="t-label">{L("Төленуге тиіс", "К выплате")}</span><span className="t-num-xl cb">{money(d.money.due)}</span></div>
          </div>
          <div className="grid side-r">
            <Card title={L("Табыс динамикасы", "Динамика дохода")}><Bars values={d.bars.map((b) => b.amount)} labels={d.bars.map((b) => b.label)} height={180} /></Card>
            <Card title={L("Төлемдер тарихы", "История выплат")} pad={false}>
              {d.payouts.length ? d.payouts.map((x) => (
                <div key={x.id} className="li"><div className="avatar av-green" style={{ borderRadius: 10 }}><Wallet size={16} /></div>
                  <div className="grow"><div className="t-strong t-s">{money(x.amount)}</div><div className="t-cap c3">{dayMonth(x.from)} – {dayMonth(x.to)}{x.ref ? ` · ${x.ref}` : ""}</div></div>
                  <span className="t-cap c3">{dayMonth(x.paidAt)}</span></div>
              )) : <Empty title={L("Әзірге төлем болмады", "Выплат пока не было")} />}
            </Card>
          </div>
          {d.payees && d.payees.length > 1 && (
            <Card title={L("Ақша алушылар", "Получатели")} pad={false}>
              <table className="table"><thead><tr><th>{L("Заңды тұлға", "Юрлицо")}</th><th className="hide-m">{L("Филиалдар", "Филиалы")}</th><th className="num">{L("Табылды", "Заработано")}</th><th className="num">{L("Төленді", "Выплачено")}</th><th className="num">{L("Қалдық", "Остаток")}</th></tr></thead>
                <tbody>{d.payees.map((x, i) => <tr key={i}><td>{x.name ?? "—"}{x.iban4 && <div className="t-cap c3 t-mono">•••• {x.iban4}</div>}</td><td className="hide-m t-s c2">{x.branches.join(", ")}</td><td className="num">{money(x.earned)}</td><td className="num">{money(x.paid)}</td><td className="num">{money(x.due)}</td></tr>)}</tbody></table>
            </Card>
          )}
          <Card title={L("Күндер бойынша", "По дням")} pad={false}>
            {d.days.length ? (
              <div style={{ overflowX: "auto" }}>
                <table className="table"><thead><tr><th>{L("Күні", "Дата")}</th><th className="num">{L("Қолдану", "Использований")}</th><th className="num">{L("Мекемеге", "Заведению")}</th><th className="num">{L("Күйі", "Статус")}</th></tr></thead>
                  <tbody>{d.days.map((x) => <tr key={x.date}><td>{dayMonth(x.date)}</td><td className="num">{num(x.count)}</td><td className="num">{money(x.amount)}</td><td className="num">{x.status === "paid" ? <Chip tone="green">{L("Төленді", "Выплачено")}</Chip> : <Chip tone="amber">{L("Күтуде", "Ожидает")}</Chip>}</td></tr>)}</tbody></table>
              </div>
            ) : <Empty title={L("Бұл кезеңде табыс жоқ", "За этот период дохода нет")} />}
          </Card>
        </>
      )}</Load>
    </>
  );
}
