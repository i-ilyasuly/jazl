// Мекемелер тізімі (Figma 18:3): жиынтық, табтар (барлығы / белсенді / тоқтатылған / жабылған / өтінім), іздеу, кесте.
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Search, Star } from "lucide-react";
import { useL } from "../lib/i18n";
import { Adm, type VenueRow } from "../lib/adm";
import { ago, kindL, money, num, useData } from "../lib/data";
import { Card, Chip, Empty, Load, PageHead, Skeleton, type Tone } from "../components/ui";

export const venueStatus = (s: string, L: (k: string, r: string) => string): [string, Tone] =>
  s === "active" ? [L("Белсенді", "Активно"), "green"] : s === "paused" ? [L("Тоқтатылған", "Приостановлено"), "amber"] : [L("Жабылған", "Закрыто"), "red"];

type Tab = "all" | "active" | "paused" | "closed" | "apps";
export default function Venues() {
  const L = useL(); const nav = useNavigate();
  const q = useData("venues:", () => Adm.venues(""));
  const [tab, setTab] = useState<Tab>("all");
  const [s, setS] = useState("");
  const [sort, setSort] = useState<"sales" | "rating" | "new">("sales");
  const list = useMemo(() => {
    const t = s.trim().toLowerCase();
    const v = (q.data?.venues ?? []).filter((x) => (tab === "all" || x.status === tab) && (!t || x.name.toLowerCase().includes(t) || x.city?.toLowerCase().includes(t)));
    return [...v].sort((a, b) => sort === "sales" ? b.sales30 - a.sales30 : sort === "rating" ? Number(b.rating ?? 0) - Number(a.rating ?? 0) : +new Date(b.created_at) - +new Date(a.created_at));
  }, [q.data, tab, s, sort]);
  const c = (st: string) => (q.data?.venues ?? []).filter((x) => x.status === st).length;
  const rated = (q.data?.venues ?? []).filter((x) => x.rating != null);
  const avg = rated.length ? rated.reduce((a, x) => a + Number(x.rating), 0) / rated.length : null;
  const tabs: [Tab, string, number][] = [["all", L("Барлығы", "Все"), q.data?.venues.length ?? 0], ["active", L("Белсенді", "Активные"), c("active")], ["paused", L("Тоқтатылған", "Приостановлены"), c("paused")], ["closed", L("Жабылған", "Закрыты"), c("closed")], ["apps", L("Өтінім", "Заявки"), q.data?.applications.length ?? 0]];

  return (
    <>
      <PageHead title={L("Мекемелер", "Заведения")} sub={L("Желідегі барлық мекеме: сатылым, күйі, рейтинг.", "Все заведения сети: продажи, статус, рейтинг.")}>
        <Link to="/applications" className="btn secondary">{L("Өтінімдер", "Заявки")}</Link>
      </PageHead>
      <div className="card stats">
        <div><span className="t-label">{L("Белсенді", "Активные")}</span><span className="t-num">{num(c("active"))}</span></div>
        <div><span className="t-label">{L("Тоқтатылған", "Приостановлены")}</span><span className={`t-num ${c("paused") ? "ca" : ""}`}>{num(c("paused"))}</span></div>
        <div><span className="t-label">{L("Өтінім", "Заявки")}</span><span className="t-num">{num(q.data?.applications.length ?? 0)}</span></div>
        <div><span className="t-label">GMV · 30 {L("күн", "дн.")}</span><span className="t-num">{money((q.data?.venues ?? []).reduce((a, x) => a + x.sales30, 0))}</span></div>
        <div><span className="t-label">{L("Орташа рейтинг", "Средний рейтинг")}</span><span className="t-num">{avg ? avg.toFixed(1).replace(".", ",") : "—"}</span></div>
      </div>
      <Card pad={false}>
        <div className="tabs">{tabs.map(([k, t, n]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{t}<span className="n">{n}</span></button>)}</div>
        {tab !== "apps" && <div className="row wrap" style={{ padding: "12px 20px", borderBottom: "1px solid var(--border)" }}>
          <div className="input grow" style={{ maxWidth: 360, minHeight: 34 }}><Search size={15} className="c3" /><input value={s} onChange={(e) => setS(e.target.value)} placeholder={L("Атауы не қала", "Название или город")} aria-label={L("Іздеу", "Поиск")} /></div>
          <div className="grow" />
          <div className="input" style={{ minHeight: 34 }}><select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label={L("Сұрыптау", "Сортировка")}><option value="sales">{L("GMV бойынша", "По GMV")}</option><option value="rating">{L("Рейтинг бойынша", "По рейтингу")}</option><option value="new">{L("Жаңалары", "Новые")}</option></select></div>
        </div>}
        <Load q={q} skeleton={<Skeleton rows={6} />}>{(d) => tab === "apps" ? (
          d.applications.length ? <div style={{ overflowX: "auto" }}><table className="table"><thead><tr><th>{L("Мекеме", "Заведение")}</th><th>{L("Санат", "Категория")}</th><th className="hide-m">{L("БСН", "БИН")}</th><th className="num">{L("Жіберілді", "Отправлена")}</th></tr></thead>
            <tbody>{d.applications.map((a) => <tr key={a.id} className="click" onClick={() => nav(`/applications/${a.id}`)}><td className="t-strong">{a.name ?? "—"}</td><td className="c2">{kindL(a.kind, a.kindName)}</td><td className="hide-m t-mono">{a.bin ?? "—"}</td><td className="num c2">{ago(a.submitted_at)}</td></tr>)}</tbody></table></div>
            : <Empty title={L("Тексерудегі өтінім жоқ", "Нет заявок на проверке")} />
        ) : list.length ? <VenueTable rows={list} /> : <Empty title={L("Мекеме табылмады", "Заведения не найдены")} />}</Load>
      </Card>
    </>
  );
}

function VenueTable({ rows }: { rows: VenueRow[] }) {
  const L = useL(); const nav = useNavigate();
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="table">
        <thead><tr><th>{L("Мекеме", "Заведение")}</th><th className="hide-m">{L("Қала · санат", "Город · категория")}</th><th>{L("Күйі", "Статус")}</th><th className="num">GMV · 30 {L("күн", "дн.")}</th><th className="num hide-m">{L("Филиал", "Филиалы")}</th><th className="num">{L("Рейтинг", "Рейтинг")}</th></tr></thead>
        <tbody>{rows.map((v) => { const [t, tone] = venueStatus(v.status, L); return (
          <tr key={v.id} className="click" onClick={() => nav(`/venues/${v.id}`)}>
            <td><div className="row"><div className="sb-logo" style={{ width: 30, height: 30, fontSize: 13 }}>{v.name[0]}</div><div><div className="t-strong">{v.name}</div><div className="t-cap c3 show-m">{v.city} · {kindL(v.kind, v.kindName)}</div></div></div></td>
            <td className="hide-m c2 t-s">{v.city} · {kindL(v.kind, v.kindName)}</td>
            <td><Chip tone={tone} dot>{t}</Chip></td>
            <td className="num">{money(v.sales30)}</td>
            <td className="num hide-m">{v.branches}</td>
            <td className="num">{v.rating != null ? <span className="row" style={{ justifyContent: "flex-end", gap: 4 }}><Star size={13} style={{ color: "var(--amber)" }} fill="currentColor" />{Number(v.rating).toFixed(1)}<span className="t-cap c3">({v.reviews})</span></span> : <span className="c3">—</span>}</td>
          </tr>
        ); })}</tbody>
      </table>
    </div>
  );
}
