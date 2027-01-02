// Есептер (Figma 24): қолдану тарихын Excel-ге (CSV) жүктеу; иесіне — кезең қорытындысы.
import { useState } from "react";
import { Download, FileSpreadsheet } from "lucide-react";
import { useL } from "../lib/i18n";
import { Card, PageHead, useAction } from "../components/ui";
import { money, num, useCurrent, useData, V } from "../lib/venue";

export default function Reports() {
  const L = useL();
  const cur = useCurrent()!;
  const vid = cur.venue.id;
  const [branch, setBranch] = useState("");
  const { busy, run } = useAction();
  const s7 = useData(`hist:${vid}:7:${branch}`, () => V.history(vid, 7, branch || undefined));
  const s30 = useData(`hist:${vid}:30:${branch}`, () => V.history(vid, 30, branch || undefined));
  const branches = !cur.branchId ? cur.branches : [];
  const rows: { days: number; kk: string; ru: string; s?: { count: number; amount?: number } }[] = [
    { days: 1, kk: "Бүгін", ru: "Сегодня" },
    { days: 7, kk: "Соңғы 7 күн", ru: "Последние 7 дней", s: s7.data?.summary },
    { days: 30, kk: "Соңғы 30 күн", ru: "Последние 30 дней", s: s30.data?.summary },
    { days: 92, kk: "Соңғы 3 ай", ru: "Последние 3 месяца" },
  ];
  return (
    <>
      <PageHead title={L("Есептер", "Отчёты")} sub={L("Бухгалтерге: әр қолдану, сомасы, комиссиясы, филиалы. Excel кириллицаны дұрыс ашады.", "Для бухгалтера: каждое использование, сумма, комиссия, филиал. Excel корректно откроет кириллицу.")}>
        {branches.length > 1 && <div className="input" style={{ minHeight: 34 }}><select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label={L("Филиал", "Филиал")}><option value="">{L("Барлық филиал", "Все филиалы")}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.address}</option>)}</select></div>}
      </PageHead>
      <Card title={L("Қолдану тарихы (CSV)", "История использований (CSV)")} pad={false}>
        {rows.map((r) => (
          <div key={r.days} className="li">
            <div className="avatar av-green" style={{ borderRadius: 10 }}><FileSpreadsheet size={16} /></div>
            <div className="grow"><div className="t-strong t-s">{L(r.kk, r.ru)}</div>{r.s && <div className="t-cap c3">{num(r.s.count)} {L("қолдану", "использований")}{r.s.amount != null ? ` · ${money(r.s.amount)}` : ""}</div>}</div>
            <button className="btn secondary s" disabled={busy} onClick={() => run(() => V.historyCsv(vid, r.days, branch || undefined))}><Download size={14} />{L("Жүктеу", "Скачать")}</button>
          </div>
        ))}
      </Card>
      <div className="t-cap c3">{L("Бағандар: уақыты, тәсілі, тапсырыс №, ұсыныс, бірлік, клиент, филиал, сома, комиссия, мекемеге, күйі.", "Колонки: время, способ, № заказа, предложение, единицы, клиент, филиал, сумма, комиссия, заведению, статус.")}</div>
    </>
  );
}
