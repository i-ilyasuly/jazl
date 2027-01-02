// Клиенттер (Figma 39:3): пакеттер арқылы — белсенді / мерзімі бітуге жақын / күту кезеңі / аяқталған. Іздеу: аты, чек №, тапсырыс коды.
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Search } from "lucide-react";
import { useL } from "../lib/i18n";
import { Adm } from "../lib/adm";
import { dayMonth, mask, useData, useFeatureOn } from "../lib/data";
import { Card, Chip, Empty, Load, Meter, PageHead, Skeleton } from "../components/ui";

export default function Clients() {
  const L = useL(); const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const qs = sp.get("q") ?? "";
  const [s, setS] = useState(qs);
  const [tab, setTab] = useState("active");
  const bonusOn = useFeatureOn("bonus");
  const q = useData(`packs:${tab}:${qs}`, () => Adm.packs(tab, qs));
  const c = q.data?.counts;
  return (
    <>
      <PageHead title={L("Клиенттер", "Клиенты")} sub={bonusOn ? L("Клиенттердің пакеттері: қалдық, мерзім, қолдану тарихы. Ұзарту, бонус, қолдануды қайтару — PIN-мен.", "Пакеты клиентов: остаток, срок, история. Продление, бонус, возврат использования — по PIN.")
        : L("Клиенттердің пакеттері: қалдық, мерзім, қолдану тарихы. Ұзарту, қолдануды қайтару — PIN-мен.", "Пакеты клиентов: остаток, срок, история. Продление, возврат использования — по PIN.")} />
      <Card pad={false}>
        <div className="tabs">{([["active", L("Белсенді", "Активные"), c?.active], ["expiring", L("7 күнде бітеді", "Истекают за 7 дн."), c?.expiring], ["grace", L("Күту кезеңі", "Льготный срок"), c?.grace], ["ended", L("Аяқталған", "Завершены"), undefined]] as [string, string, number | undefined][]).map(([k, t, n]) => <button key={k} className={tab === k && !qs ? "on" : ""} onClick={() => { setTab(k); setSp({}); setS(""); }}>{t}{n != null && <span className="n">{n}</span>}</button>)}</div>
        <form className="row" style={{ padding: "12px 20px", borderBottom: "1px solid var(--border)" }} onSubmit={(e) => { e.preventDefault(); setSp(s.trim() ? { q: s.trim() } : {}); }}>
          <div className="input grow" style={{ maxWidth: 420, minHeight: 34 }}><Search size={15} className="c3" /><input value={s} onChange={(e) => setS(e.target.value)} placeholder={L("Аты, чек № (MD-…), тапсырыс коды", "Имя, № чека (MD-…), код заказа")} aria-label={L("Іздеу", "Поиск")} /></div>
          <button className="btn secondary s">{L("Іздеу", "Найти")}</button>
          {qs && <Chip tone="blue">«{qs}»</Chip>}
        </form>
        <Load q={q} skeleton={<Skeleton rows={6} />}>{(d) => d.packs.length ? (
          <div style={{ overflowX: "auto" }}><table className="table">
            <thead><tr><th>{L("Клиент", "Клиент")}</th><th>{L("Пакет", "Пакет")}</th><th className="hide-m">{L("Мекеме", "Заведение")}</th><th style={{ width: 160 }}>{L("Қалдық", "Остаток")}</th><th className="num">{L("Мерзімі", "Срок")}</th></tr></thead>
            <tbody>{d.packs.map((p) => (
              <tr key={p.id} className="click" onClick={() => nav(`/clients/${p.id}`)}>
                <td><div className="t-strong">{mask(p.customer)}</div><div className="t-mono c3">{p.ref}</div></td>
                <td className="t-s">{p.title}</td>
                <td className="hide-m c2 t-s">{p.venue}</td>
                <td><div className="row t-cap" style={{ gap: 6 }}><span className="grow"><Meter value={p.left} max={p.total} tone="blue" /></span>{p.left}/{p.total}</div></td>
                <td className="num"><span className={p.daysLeft < 0 ? "cr" : p.daysLeft <= 7 ? "ca" : "c2"}>{dayMonth(p.validUntil)}</span><div className="t-cap c3">{p.daysLeft >= 0 ? L(`${p.daysLeft} күн`, `${p.daysLeft} дн.`) : L("өтті", "истёк")}</div></td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <Empty title={L("Пакет табылмады", "Пакеты не найдены")} />}</Load>
      </Card>
    </>
  );
}
