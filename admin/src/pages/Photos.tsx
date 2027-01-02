// Сурет тексеру кезегі (Патша, 2026-12-06): Gemini күмәнданған (0,5–0,8) не «адам қарасын» ережесі іске қосылған жазылым суреттері.
// Сурет бұған дейін де қолданылады (мекемеге кедергі жоқ). «Мақұлдау» — кезектен алады; «Алып тастау» — суретті ұсыныстардан да шығарады.
import { useState } from "react";
import { Link } from "react-router-dom";
import { useL } from "../lib/i18n";
import { Adm } from "../lib/adm";
import { dropCache, useData, when } from "../lib/data";
import { Card, Chip, Empty, Load, PageHead, Skeleton, useAction } from "../components/ui";

export default function Photos() {
  const L = useL();
  const [tab, setTab] = useState<"pending" | "done">("pending");
  const q = useData(`photos:${tab}:`, () => Adm.photoReviews(tab));
  const { busy, run } = useAction();
  const decide = async (id: string, action: "approve" | "remove") => {
    const ok = await run(() => Adm.decidePhoto(id, action), action === "approve" ? L("Мақұлданды", "Одобрено") : L("Алынып тасталды", "Удалено"));
    if (ok) {
      dropCache("photos:");
      dropCache("attention");
      dropCache("pulse:");
      if (action === "remove") dropCache("offers:");
      q.reload();
    }
  };
  return (
    <>
      <PageHead title={L("Суреттер", "Фото")} sub={L("Күмәнді суреттер: сурет қолданылып жүр, біз қарап шығамыз.", "Спорные фото: оно уже показывается, мы проверяем.")} />
      <Card pad={false}>
        <div className="tabs">{([["pending", L("Тексеруде", "На проверке"), q.data?.counts.pending], ["done", L("Шешілген", "Решены"), undefined]] as [typeof tab, string, number | undefined][]).map(([k, label, n]) => (
          <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{label}{n ? <span className="chip red" style={{ marginLeft: 6 }}>{n}</span> : null}</button>
        ))}</div>
        <Load q={q} skeleton={<Skeleton rows={4} />}>{(d) => d.photos.length ? (
          <div className="col" style={{ gap: 0 }}>{d.photos.map((x) => (
            <div key={x.id} className="row" style={{ gap: 14, padding: 14, borderTop: "1px solid var(--border)", alignItems: "flex-start" }}>
              <a href={x.url} target="_blank" rel="noreferrer"><img src={x.url} alt="" style={{ width: 160, height: 120, objectFit: "cover", borderRadius: 12, border: "1px solid var(--border)" }} /></a>
              <div className="col grow" style={{ gap: 6, minWidth: 0 }}>
                <div className="t-strong">{x.venue ? (x.venueId ? <Link to={`/venues/${x.venueId}`}>{x.venue}</Link> : x.venue) : "—"}{x.offer ? <span className="c3"> · {x.offer}</span> : null}</div>
                <div className="t-cap c3">{when(x.at)}</div>
                <div className="row wrap" style={{ gap: 6 }}>{x.reasons.map((r) => <Chip key={r.code} tone="amber" dot>{L(r.kk, r.ru)}</Chip>)}</div>
                {x.status === "pending"
                  ? <div className="row" style={{ gap: 8, marginTop: 4 }}>
                      <button className="btn" disabled={busy} onClick={() => void decide(x.id, "approve")}>{L("Мақұлдау", "Одобрить")}</button>
                      <button className="btn danger" disabled={busy} onClick={() => void decide(x.id, "remove")}>{L("Алып тастау", "Удалить")}</button>
                    </div>
                  : <Chip tone={x.status === "approved" ? "green" : "red"}>{x.status === "approved" ? L("Мақұлданды", "Одобрено") : L("Алынып тасталды", "Удалено")}</Chip>}
              </div>
            </div>
          ))}</div>
        ) : <Empty title={tab === "pending" ? L("Тексеретін сурет жоқ", "Нет фото на проверке") : L("Тізім бос", "Список пуст")} />}</Load>
      </Card>
    </>
  );
}
