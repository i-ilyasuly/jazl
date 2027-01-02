// Журнал (Figma 17 · journal): Басқарудағы әр өзгеріс — кім, не, қашан. Сүзгі мен іздеу.
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { useL } from "../lib/i18n";
import { Adm } from "../lib/adm";
import { dayKey, dayMonth, hm, useData } from "../lib/data";
import { Card, Empty, Load, PageHead, Skeleton } from "../components/ui";

export default function Log() {
  const L = useL();
  const q = useData("log", Adm.log);
  const [s, setS] = useState("");
  const groups = useMemo(() => {
    const t = s.trim().toLowerCase();
    const rows = (q.data ?? []).filter((x) => !t || x.action.toLowerCase().includes(t) || x.target.toLowerCase().includes(t) || x.author.toLowerCase().includes(t));
    const m = new Map<string, typeof rows>();
    for (const r of rows) { const k = dayKey(r.at); m.set(k, [...(m.get(k) ?? []), r]); }
    return [...m.entries()];
  }, [q.data, s]);
  return (
    <>
      <PageHead title={L("Журнал", "Журнал")} sub={L("Басқарудағы соңғы 200 әрекет. Өшірілмейді.", "Последние 200 действий в Управлении. Не удаляются.")} />
      <Card pad={false}>
        <div className="row" style={{ padding: "12px 20px", borderBottom: "1px solid var(--border)" }}><div className="input grow" style={{ maxWidth: 360, minHeight: 34 }}><Search size={15} className="c3" /><input value={s} onChange={(e) => setS(e.target.value)} placeholder={L("Әрекет, мекеме, автор", "Действие, заведение, автор")} aria-label={L("Іздеу", "Поиск")} /></div></div>
        <Load q={q} skeleton={<Skeleton rows={8} />}>{() => groups.length ? groups.map(([d, rows]) => (
          <div key={d}><div className="t-label" style={{ padding: "14px 20px 6px", background: "var(--bg-inset)" }}>{dayMonth(d + "T12:00:00+05:00")}</div>
            {rows.map((x) => <div key={x.id} className="li"><span className="t-mono c3" style={{ width: 44 }}>{hm(x.at)}</span><div className="grow"><div className="t-s t-strong">{x.action}</div><div className="t-cap c3">{x.target}</div></div><span className="t-cap c2">{x.author}</span></div>)}</div>
        )) : <Empty title={L("Жазба жоқ", "Записей нет")} />}</Load>
      </Card>
    </>
  );
}
