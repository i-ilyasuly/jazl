// Ұсыныстар модерациясы (Figma 35:512): кезек · сатылуда · тоқтаған.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Search } from "lucide-react";
import { useL } from "../lib/i18n";
import { Adm } from "../lib/adm";
import { ago, money, num, useData } from "../lib/data";
import { Card, Chip, Empty, Load, PageHead, Skeleton } from "../components/ui";

export const offerChip = (s: string, L: (k: string, r: string) => string) => {
  const m: Record<string, [string, "green" | "amber" | "red" | "blue" | undefined]> = { active: [L("Сатылуда", "В продаже"), "green"], review: [L("Тексеруде", "На проверке"), "amber"], paused: [L("Тоқтатылған", "Остановлено"), "red"], ended: [L("Аяқталған", "Завершено"), undefined], draft: [L("Жоба", "Черновик"), "blue"] };
  const [t, tone] = m[s] ?? [s, undefined];
  return <Chip tone={tone} dot>{t}</Chip>;
};

export default function Offers() {
  const L = useL(); const nav = useNavigate();
  const [tab, setTab] = useState("queue");
  const [s, setS] = useState(""); const [qs, setQs] = useState("");
  const q = useData(`offers:${tab}:${qs}`, () => Adm.offers(tab, qs));
  const c = q.data?.counts;
  return (
    <>
      <PageHead title={L("Ұсыныстар", "Предложения")} sub={L("Жаңа және өзгертілген ұсыныстарды тексеріп, бекітіңіз.", "Проверяйте и одобряйте новые и изменённые предложения.")} />
      <Card pad={false}>
        <div className="tabs">{([["queue", L("Кезек", "Очередь"), c?.queue], ["active", L("Сатылуда", "В продаже"), c?.active], ["stopped", L("Тоқтаған", "Остановлены"), c?.stopped]] as [string, string, number | undefined][]).map(([k, t, n]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{t}{n != null && <span className="n">{n}</span>}</button>)}</div>
        <form className="row" style={{ padding: "12px 20px", borderBottom: "1px solid var(--border)" }} onSubmit={(e) => { e.preventDefault(); setQs(s.trim()); }}>
          <div className="input grow" style={{ maxWidth: 360, minHeight: 34 }}><Search size={15} className="c3" /><input value={s} onChange={(e) => setS(e.target.value)} onBlur={() => setQs(s.trim())} placeholder={L("Ұсыныс не мекеме", "Предложение или заведение")} aria-label={L("Іздеу", "Поиск")} /></div>
        </form>
        <Load q={q} skeleton={<Skeleton rows={6} />}>{(d) => d.offers.length ? (
          <div style={{ overflowX: "auto" }}><table className="table">
            <thead><tr><th>{L("Ұсыныс", "Предложение")}</th><th className="hide-m">{L("Мекеме", "Заведение")}</th><th className="num">{L("Жеңілдік", "Скидка")}</th><th className="num">{L("Баға", "Цена")}</th><th>{L("Күйі", "Статус")}</th></tr></thead>
            <tbody>{d.offers.map((o) => (
              <tr key={o.id} className="click" onClick={() => nav(`/offers/${o.id}`)}>
                <td><div className="t-strong">{o.title}</div><div className="t-cap c3">{o.units} {o.unitName} · {o.validDays} {L("күн", "дн.")} · {o.photos} {L("фото", "фото")}{tab === "queue" ? ` · ${ago(o.createdAt)}` : ""}</div></td>
                <td className="hide-m c2 t-s">{o.venue}</td>
                <td className="num"><span className={o.discount < 10 ? "cr" : ""}>−{o.discount}%</span></td>
                <td className="num">{money(o.price)}<div className="t-cap c3">{num(o.sold)} {L("сатылды", "продано")}</div></td>
                <td>{tab === "queue" ? <Chip tone={o.isNew ? "blue" : "purple"}>{o.isNew ? L("Жаңа", "Новое") : L("Өзгертілген", "Изменено")}</Chip> : offerChip(o.status, L)}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <Empty title={tab === "queue" ? L("Кезек бос", "Очередь пуста") : L("Ұсыныс жоқ", "Предложений нет")} />}</Load>
      </Card>
    </>
  );
}
