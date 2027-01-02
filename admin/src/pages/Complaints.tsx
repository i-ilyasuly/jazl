// Шағымдар кезегі (Figma 44:3): жаңа (мекеме жауабын күтуде) · қайта қарау (мекеме қайтармаған) · шешілген. Мерзімге дейінгі сағат.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { reasonText, useL } from "../lib/i18n";
import { Adm } from "../lib/adm";
import { mask, num, useData, when } from "../lib/data";
import { Card, Chip, Empty, Load, PageHead, Skeleton } from "../components/ui";

export default function Complaints() {
  const L = useL(); const nav = useNavigate();
  const [tab, setTab] = useState("new");
  const q = useData(`complaints:${tab}:`, () => Adm.complaints(tab));
  const c = q.data?.counts;
  const hrs = q.data?.complaintHours ?? 24;
  return (
    <>
      <PageHead title={L("Шағым және пікір", "Жалобы и отзывы")} sub={L(`Мекеме ${hrs} сағатта жауап береді. Қайтармаса — Medeo қайта қарайды.`, `Заведение отвечает за ${hrs} часов. Если отказало — Medeo пересматривает.`)} />
      <div className="card stats">
        <div><span className="t-label">{L("Жаңа", "Новые")}</span><span className={`t-num ${c?.new ? "cr" : ""}`}>{num(c?.new)}</span></div>
        <div><span className="t-label">{L("Қайта қарау", "На пересмотр")}</span><span className="t-num">{num(c?.review)}</span></div>
        <div><span className="t-label">{L("Орташа шешім", "Среднее решение")}</span><span className="t-num">{c?.avgMin != null ? (c.avgMin >= 60 ? `${Math.round(c.avgMin / 60)} ${L("сағ", "ч")}` : `${c.avgMin} ${L("мин", "мин")}`) : "—"}</span></div>
        <div><span className="t-label">{L("Шағымы көп мекеме", "Заведений с частыми жалобами")}</span><span className={`t-num ${c?.repeat ? "ca" : ""}`}>{num(c?.repeat)}</span><span className="t-cap c3">{L("30 күнде қолданудың 5%-ынан көп", ">5% использований за 30 дн.")}</span></div>
      </div>
      <Card pad={false}>
        <div className="tabs">{([["new", L("Жаңа", "Новые"), c?.new], ["review", L("Қайта қарау", "Пересмотр"), c?.review], ["done", L("Шешілген", "Решены"), undefined]] as [string, string, number | undefined][]).map(([k, t, n]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{t}{n != null && <span className="n">{n}</span>}</button>)}</div>
        <Load q={q} skeleton={<Skeleton rows={6} />}>{(d) => d.complaints.length ? (
          <div style={{ overflowX: "auto" }}><table className="table">
            <thead><tr><th>№</th><th>{L("Себебі", "Причина")}</th><th className="hide-m">{L("Клиент", "Клиент")}</th><th className="hide-m">{L("Мекеме", "Заведение")}</th><th className="num">{tab === "done" ? L("Түсті", "Поступила") : L("Мерзім", "Срок")}</th></tr></thead>
            <tbody>{d.complaints.map((x) => (
              <tr key={x.id} className="click" onClick={() => nav(`/complaints/${x.id}`)}>
                <td className="t-mono">{x.no}</td>
                <td><div className="t-strong">{reasonText(x.reason, L)}</div><div className="t-cap c3">{x.offer}</div></td>
                <td className="hide-m">{mask(x.customer)}</td>
                <td className="hide-m c2 t-s">{x.venue}</td>
                <td className="num">{tab === "new" ? <Chip tone={x.hoursLeft <= 4 ? "red" : x.hoursLeft <= 12 ? "amber" : "blue"} dot>{x.hoursLeft > 0 ? L(`${x.hoursLeft} сағ`, `${x.hoursLeft} ч`) : L("өтті", "истёк")}</Chip> : <span className="c2 t-s">{when(x.at)}</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <Empty title={tab === "new" ? L("Жаңа шағым жоқ", "Новых жалоб нет") : L("Тізім бос", "Список пуст")} />}</Load>
      </Card>
      <div className="t-cap c3">{L("Пікірлерге мекеме өз панелінде жауап береді.", "На отзывы заведение отвечает в своей панели.")}</div>
    </>
  );
}
