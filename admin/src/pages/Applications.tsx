// Өтінімдер · KYC (Figma 34:3): тексеруде / түзетуде / қабылданбаған.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useL } from "../lib/i18n";
import { Adm } from "../lib/adm";
import { ago, dayMonth, useData } from "../lib/data";
import { Card, Chip, Empty, Load, PageHead, Skeleton } from "../components/ui";

export default function Applications() {
  const L = useL(); const nav = useNavigate();
  const [st, setSt] = useState("review");
  const q = useData(`apps:${st}`, () => Adm.applications(st));
  const c = q.data?.counts;
  const tabs: [string, string, number | undefined][] = [["review", L("Тексеруде", "На проверке"), c?.review], ["need_info", L("Түзетуде", "На доработке"), c?.need_info], ["rejected", L("Қабылданбаған", "Отклонены"), c?.rejected], ["approved", L("Бекітілген", "Одобрены"), undefined]];
  return (
    <>
      <PageHead title={L("Өтінімдер · KYC", "Заявки · KYC")} sub={L("Жаңа мекемелердің құжаттары, шот және қабылдау шарттары.", "Документы новых заведений, счёт и условия приёма.")} />
      <Card pad={false}>
        <div className="tabs">{tabs.map(([k, t, n]) => <button key={k} className={st === k ? "on" : ""} onClick={() => setSt(k)}>{t}{n != null && <span className="n">{n}</span>}</button>)}</div>
        <Load q={q} skeleton={<Skeleton rows={5} />}>{(d) => d.applications.length ? (
          <div style={{ overflowX: "auto" }}><table className="table">
            <thead><tr><th>{L("Мекеме", "Заведение")}</th><th className="hide-m">{L("Заңды тұлға", "Юр. лицо")}</th><th>{L("Санат", "Категория")}</th><th className="num">{st === "review" ? L("Күтуде", "Ожидает") : L("Шешім", "Решение")}</th></tr></thead>
            <tbody>{d.applications.map((a) => (
              <tr key={a.id} className="click" onClick={() => nav(`/applications/${a.id}`)}>
                <td><div className="t-strong">{a.name ?? "—"}</div>{a.note && <div className="t-cap c3" style={{ maxWidth: 320, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{a.note}</div>}</td>
                <td className="hide-m c2 t-s"><Chip>{a.form}</Chip> {a.legal_name ?? "—"}</td>
                <td className="c2">{a.kindName}</td>
                <td className="num">{st === "review" ? <Chip tone={a.submitted_at && Date.now() - +new Date(a.submitted_at) > 2 * 86400_000 ? "red" : "amber"} dot>{ago(a.submitted_at)}</Chip> : <span className="c2 t-s">{a.decided_at ? dayMonth(a.decided_at) : "—"}</span>}</td>
              </tr>
            ))}</tbody>
          </table></div>
        ) : <Empty title={L("Өтінім жоқ", "Заявок нет")} />}</Load>
      </Card>
    </>
  );
}
