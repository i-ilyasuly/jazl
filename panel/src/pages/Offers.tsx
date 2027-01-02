// Ұсыныстар (Figma 21 «Ұсыныстар»): күйі бойынша сүзгі, кесте, тоқтату/қосу, өңдеуге өту.
import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Pause, Play, Plus, Tag } from "lucide-react";
import { useL } from "../lib/i18n";
import { Card, Chip, Empty, Load, PageHead, Seg, Skeleton, useAction } from "../components/ui";
import { money, num, useCurrent, useData, V, type OfferStatus, type VOffer } from "../lib/venue";

export const offerChip = (s: OfferStatus, L: (a: string, b: string) => string) =>
  s === "active" ? <Chip tone="green" dot>{L("Сатылуда", "В продаже")}</Chip>
  : s === "paused" ? <Chip tone="amber" dot>{L("Тоқтатылған", "На паузе")}</Chip>
  : s === "review" ? <Chip tone="blue" dot>{L("Тексерілуде", "На проверке")}</Chip>
  : s === "draft" ? <Chip dot>{L("Жоба", "Черновик")}</Chip>
  : <Chip tone="red" dot>{L("Аяқталды", "Завершено")}</Chip>;

export default function Offers() {
  const L = useL();
  const vid = useCurrent()!.venue.id;
  const q = useData(`offers:${vid}`, () => V.offers(vid));
  const [f, setF] = useState<"all" | OfferStatus>("all");
  const nav = useNavigate();
  const { busy, run } = useAction();
  const toggle = (o: VOffer) => run(async () => { await V.offerStatus(vid, o.id, o.status === "active" ? "paused" : "active"); await q.reload(); }, o.status === "active" ? L("Сатылым тоқтатылды", "Продажи остановлены") : L("Сатылым қосылды", "Продажи включены"));
  return (
    <>
      <PageHead title={L("Ұсыныстар", "Предложения")} sub={L("Пакеттер: клиент алдын ала төлейді, бірлікпен қолданады", "Пакеты: клиент платит заранее и использует по единице")}>
        <Link to="/offers/new" className="btn primary"><Plus size={16} />{L("Жаңа ұсыныс", "Новое предложение")}</Link>
      </PageHead>
      <Load q={q} skeleton={<div className="card"><Skeleton rows={6} /></div>}>{(all) => {
        const n = (s: OfferStatus) => all.filter((o) => o.status === s).length;
        const rows = f === "all" ? all.filter((o) => o.status !== "ended") : all.filter((o) => o.status === f);
        return (
          <>
            <Seg value={f} onChange={setF} items={[["all", L("Барлығы", "Все")], ["active", `${L("Сатылуда", "В продаже")} ${n("active")}`], ["paused", `${L("Тоқтатылған", "Пауза")} ${n("paused")}`], ["draft", `${L("Жоба", "Черновики")} ${n("draft")}`], ["review", `${L("Тексерілуде", "Проверка")} ${n("review")}`], ["ended", L("Аяқталған", "Завершённые")]]} />
            <Card pad={false}>{rows.length ? (
              <div style={{ overflowX: "auto" }}>
                <table className="table">
                  <thead><tr><th>{L("Ұсыныс", "Предложение")}</th><th>{L("Күйі", "Статус")}</th><th className="hide-m">{L("Көлемдер", "Объёмы")}</th><th className="num">{L("Бағасы", "Цена")}</th><th className="num hide-m">{L("Сатылды", "Продано")}</th><th /></tr></thead>
                  <tbody>{rows.map((o) => (
                    <tr key={o.id} className="click" onClick={() => nav(`/offers/${o.id}`)}>
                      <td><div className="row"><div className="avatar" style={{ borderRadius: 10, width: 40, height: 40 }}>{o.photo ? <img src={o.photo} alt="" /> : <Tag size={16} />}</div><div><div className="t-strong">{o.title}</div><div className="t-cap c3">{o.validDays} {L("күн жарамды", "дней действует")}</div></div></div></td>
                      <td>{offerChip(o.status, L)}</td>
                      <td className="hide-m c2 t-s">{o.sizes.join(" · ")} {L("бірлік", "ед.")}</td>
                      <td className="num">{o.fromPrice != null ? `${L("бастап", "от")} ${money(o.fromPrice)}` : "—"}{o.unitPrice != null && <div className="t-cap c3">{money(o.unitPrice)} / {o.unitName}</div>}</td>
                      <td className="num hide-m">{num(o.sold)}{o.limit ? <div className="t-cap c3">{o.soldMonth}/{o.limit} {L("осы айда", "в этом мес.")}</div> : null}</td>
                      <td className="num" onClick={(e) => e.stopPropagation()}>{(o.status === "active" || (o.status === "paused" && !o.stoppedByAdmin)) ? <button className="btn ghost s" disabled={busy} onClick={() => toggle(o)} aria-label={o.status === "active" ? L("Тоқтату", "Пауза") : L("Қосу", "Включить")}>{o.status === "active" ? <Pause size={14} /> : <Play size={14} />}</button> : o.status === "paused" && o.stoppedByAdmin ? <span className="t-cap c3">{L("Medeo", "Medeo")}</span> : null}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            ) : <Empty icon={<Tag size={20} />} title={L("Ұсыныс жоқ", "Предложений нет")} text={L("Алғашқы пакетті жасаңыз: мысалы, 10 кофе 10% жеңілдікпен.", "Создайте первый пакет: например, 10 кофе со скидкой 10%.")} action={<Link to="/offers/new" className="btn primary s"><Plus size={14} />{L("Жаңа ұсыныс", "Новое предложение")}</Link>} />}</Card>
          </>
        );
      }}</Load>
    </>
  );
}
