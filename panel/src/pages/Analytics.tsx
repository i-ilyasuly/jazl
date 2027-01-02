// Аналитика (Figma 23, тек иесі): клиенттер, ақша, рейтинг, ұсыныстар, жүктеме (сағат пен апта күні).
import { useState } from "react";
import { useL } from "../lib/i18n";
import { Bars, Card, Delta, Load, PageHead, PageSkeleton, Seg } from "../components/ui";
import { money, num, pct, useCurrent, useData, V, type Period } from "../lib/venue";

export default function Analytics() {
  const L = useL();
  const vid = useCurrent()!.venue.id;
  const [p, setP] = useState<Period>("week");
  const q = useData(`ins:${vid}:${p}`, () => V.insights(vid, p));
  const wk = L("Дс Сс Ср Бс Жм Сб Жс", "Пн Вт Ср Чт Пт Сб Вс").split(" ");
  return (
    <>
      <PageHead title={L("Аналитика", "Аналитика")} sub={L("Клиенттер қайта келе ме, ақша қайда тұр, қай уақытта көп келеді", "Возвращаются ли клиенты, где деньги, когда больше всего гостей")}>
        <Seg value={p} onChange={setP} items={[["week", L("7 күн", "7 дней")], ["month", L("30 күн", "30 дней")], ["all", L("Жыл", "Год")]]} />
      </PageHead>
      <Load q={q} skeleton={<PageSkeleton />}>{(d) => (
        <>
          <div className="card stats">
            <div><span className="t-label">{L("Сатып алушылар", "Покупатели")}</span><span className="t-num-xl">{num(d.customers.buyers)}</span><Delta v={pct(d.customers.buyers, d.customers.buyersPrev)} /></div>
            <div><span className="t-label">{L("Жаңа клиенттер", "Новые клиенты")}</span><span className="t-num-xl">{num(d.customers.newBuyers)}</span><Delta v={pct(d.customers.newBuyers, d.customers.newPrev)} /></div>
            <div><span className="t-label">{L("Сатылған пакет", "Продано пакетов")}</span><span className="t-num-xl">{num(d.money.packs)}</span><Delta v={pct(d.money.packs, d.money.packsPrev)} /></div>
            <div><span className="t-label">{L("Алдын ала төлем", "Предоплата")}</span><span className="t-num-xl">{money(d.money.prepaid)}</span><Delta v={pct(d.money.prepaid, d.money.prepaidPrev)} /></div>
          </div>
          <div className="grid g2">
            <Card title={L("Сағат бойынша жүктеме", "Нагрузка по часам")} extra={<span className="t-cap c3">{num(d.load.total)} {L("қолдану", "использований")}</span>}>
              {(() => {
                const hasNight = d.load.hours.slice(0, 7).some((n) => n > 0);
                const start = hasNight ? 0 : 7;
                const vals = d.load.hours.slice(start, 24);
                return <Bars values={vals} hiLast={false} labels={vals.map((_, i) => ((i + start) % 3 === 0 ? String(i + start) : ""))} height={140} />;
              })()}
            </Card>
            <Card title={L("Апта күндері", "Дни недели")}>
              <Bars values={d.load.weekdays} hiLast={false} labels={wk} height={140} />
            </Card>
          </div>
          <div className="grid g3">
            <Card title={L("Клиенттер", "Клиенты")}>
              <Row k={L("Қайта алғандар", "Купили повторно")} v={num(d.customers.returning)} />
              <Row k={L("Қайталау үлесі", "Доля повторных")} v={d.customers.repeatRate != null ? `${d.customers.repeatRate}%` : "—"} />
              <Row k={L("Келушілер", "Посетители")} v={num(d.customers.visitors)} />
              <Row k={L("Барлық уақытта сатып алған", "Покупали за всё время")} v={num(d.customers.everBuyers)} />
            </Card>
            <Card title={L("Ақша", "Деньги")}>
              <Row k={L("Клиенттердегі қалдық", "Остаток у клиентов")} v={money(d.money.liability)} />
              <Row k={L("Қолданылмаған бірлік", "Неиспользованных ед.")} v={num(d.money.unitsLeft)} />
              <Row k={L("Белсенді пакет", "Активных пакетов")} v={num(d.money.activePacks)} />
              <Row k={L("Күйді", "Сгорело")} v={`${num(d.money.expiredUnits)} · ${money(d.money.expiredValue)}`} />
            </Card>
            <Card title={L("Рейтинг", "Рейтинг")}>
              <Row k={L("Жалпы", "Общий")} v={d.rating.all?.toFixed(1) ?? "—"} />
              <Row k={L("Барлық пікір", "Всего отзывов")} v={num(d.rating.reviews)} />
              <Row k={L("Осы кезеңде", "За период")} v={d.rating.period?.toFixed(1) ?? "—"} />
              <Row k={L("Кезеңдегі пікір", "Отзывов за период")} v={num(d.rating.periodReviews)} />
            </Card>
          </div>
          <Card title={L("Ұсыныстар", "Предложения")} pad={false}>
            <div style={{ overflowX: "auto" }}>
              <table className="table">
                <thead><tr><th>{L("Ұсыныс", "Предложение")}</th><th className="num">{L("Пакет", "Пакетов")}</th><th className="num">{L("Төлем", "Оплачено")}</th><th className="num hide-m">{L("Қолдану", "Использований")}</th><th className="num hide-m">{L("Пайдалану", "Использование")}</th><th className="num hide-m">{L("Қайталау", "Повтор")}</th></tr></thead>
                <tbody>{d.offers.map((o) => (
                  <tr key={o.id}><td>{o.title.split(" · ")[0]}</td><td className="num">{num(o.packs)}</td><td className="num">{money(o.prepaid)}</td><td className="num hide-m">{num(o.uses)}</td>
                    <td className="num hide-m">{o.utilization != null ? `${o.utilization}%` : "—"}</td><td className="num hide-m">{o.repeatRate != null ? `${o.repeatRate}%` : "—"}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </Card>
        </>
      )}</Load>
    </>
  );
}
const Row = ({ k, v }: { k: string; v: string }) => <div className="row t-s"><span className="grow c2">{k}</span><b>{v}</b></div>;
