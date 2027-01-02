// Қолдану тарихы (Figma 21): кезең, филиал, қорытынды, кесте; QR қолдануды болдырмау; Excel (CSV) жүктеу.
import { useState } from "react";
import { Download } from "lucide-react";
import { useL } from "../lib/i18n";
import { Card, Empty, Load, Modal, PageHead, Seg, Skeleton, useAction } from "../components/ui";
import { money, num, useCurrent, useData, V, type Use } from "../lib/venue";
import { UseTable } from "./Home";

export default function History() {
  const L = useL();
  const cur = useCurrent()!;
  const vid = cur.venue.id;
  const [days, setDays] = useState<"1" | "7" | "30">("1");
  const [branch, setBranch] = useState("");
  const q = useData(`hist:${vid}:${days}:${branch}`, () => V.history(vid, Number(days), branch || undefined));
  const [cancel, setCancel] = useState<Use | null>(null);
  const { busy, run } = useAction();
  const canCsv = cur.role !== "cashier";
  const branches = cur.role !== "cashier" && !cur.branchId ? cur.branches : [];

  return (
    <>
      <PageHead title={L("Қолдану тарихы", "История использований")} sub={cur.role === "cashier" ? L("Тек сіз өткізген қолданулар", "Только проведённые вами") : undefined}>
        {canCsv && <button className="btn secondary" disabled={busy} onClick={() => run(() => V.historyCsv(vid, Number(days), branch || undefined))}><Download size={16} />{L("Excel-ге жүктеу", "Выгрузить в Excel")}</button>}
      </PageHead>
      <div className="row wrap">
        <Seg value={days} onChange={setDays} items={[["1", L("Бүгін", "Сегодня")], ["7", L("7 күн", "7 дней")], ["30", L("30 күн", "30 дней")]]} />
        {branches.length > 1 && (
          <div className="input" style={{ minHeight: 34 }}><select value={branch} onChange={(e) => setBranch(e.target.value)} aria-label={L("Филиал", "Филиал")} style={{ padding: "6px 0" }}>
            <option value="">{L("Барлық филиал", "Все филиалы")}</option>{branches.map((b) => <option key={b.id} value={b.id}>{b.address}</option>)}</select></div>
        )}
      </div>
      <Load q={q} skeleton={<div className="card"><Skeleton rows={8} /></div>}>{(d) => (
        <>
          <div className="card stats">
            <div><span className="t-label">{L("Қолдану", "Использований")}</span><span className="t-num">{num(d.summary.count)}</span></div>
            {cur.role !== "cashier" && d.summary.amount != null && <div><span className="t-label">{L("Мекемеге", "Заведению")}</span><span className="t-num">{money(d.summary.amount)}</span></div>}
            <div><span className="t-label">{L("Болдырылмаған", "Отмен")}</span><span className="t-num">{num(d.summary.refunds)}</span></div>
          </div>
          {d.truncated && <div className="banner blue t-s">{L("Кестеде соңғы 500 жазба көрсетілген. Толық тізім Excel-де.", "Показаны последние 500 записей. Полный список — в Excel.")}</div>}
          <Card pad={false}>{d.items.length ? <UseTable rows={d.items} showMoney={cur.role !== "cashier"} onCancel={setCancel} /> : <Empty title={L("Бұл кезеңде қолдану жоқ", "За этот период использований нет")} />}</Card>
        </>
      )}</Load>
      {cancel && (
        <Modal title={L("Қолдануды болдырмау", "Отменить использование")} onClose={() => setCancel(null)}
          footer={<><button className="btn ghost" onClick={() => setCancel(null)}>{L("Жоқ", "Нет")}</button><button className="btn danger" disabled={busy} onClick={async () => { const r = await run(() => V.cancelUse(cancel.id), L("Бірлік клиентке қайтарылды", "Единицы возвращены клиенту")); if (r) { setCancel(null); void q.reload(); } }}>{L("Болдырмау", "Отменить")}</button></>}>
          <div className="t-s c2">{L(`${cancel.customer} · ${cancel.title} · ${cancel.units} бірлік. Бірлік клиенттің пакетіне қайтады.`, `${cancel.customer} · ${cancel.title} · ${cancel.units} ед. Единицы вернутся в пакет клиента.`)}</div>
        </Modal>
      )}
    </>
  );
}
