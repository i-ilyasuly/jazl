// Ақша (Figma 47:3 · payoutPin · payments): шолу, төлемдер, мекемелермен есеп (айлар), қайтарулар, сәтсіз қайтару (PIN-мен қайта жіберу), экспорт.
import { useState } from "react";
import { Link } from "react-router-dom";
import { Download, RotateCcw } from "lucide-react";
import { useL, errText } from "../lib/i18n";
import { download, errCode } from "../lib/api";
import { Adm, type FailedRefund, type Period } from "../lib/adm";
import { dayKey, mask, money, num, short, useData, when } from "../lib/data";
import { Card, Chip, Delta, Empty, Load, PageHead, PinConfirm, Seg, Skeleton, useToast } from "../components/ui";

type Tab = "payments" | "settlements" | "refunds" | "failed";
export default function Money() {
  const L = useL(); const toast = useToast();
  const [p, setP] = useState<Period>("30");
  const [tab, setTab] = useState<Tab>("payments");
  const q = useData(`money:${p}`, () => Adm.money(p));
  const failed = useData("refunds:failed", Adm.failedRefunds);
  const [parts, setParts] = useState<string[]>(["payments", "settlements"]);
  const exp = () => download(`/export?period=${p === "today" ? "7" : p}&parts=${parts.join(",")}`, `medeo-${dayKey(new Date())}.csv`).then(() => toast(L("Файл жүктелді", "Файл скачан"))).catch((e) => toast(errText(errCode(e)), "err"));
  return (
    <>
      <PageHead title={L("Ақша", "Деньги")} sub={L("Сатылым, комиссия, мекемелерге төленетін сома және қайтарулар.", "Продажи, комиссия, выплаты заведениям и возвраты.")}>
        <Seg value={p} onChange={setP} items={[["today", L("Бүгін", "Сегодня")], ["7", L("7 күн", "7 дн.")], ["30", L("30 күн", "30 дн.")], ["all", L("Барлығы", "Всё")]]} />
      </PageHead>
      <Load q={q} skeleton={<Skeleton rows={3} />}>{(m) => (
        <>
          {m.testMode && <div className="banner amber t-s">{L("Төлемдер сынақ режимінде.", "Оплаты в тестовом режиме.")}</div>}
          <div className="card stats">
            <div><span className="t-label">GMV</span><span className="t-num">{short(m.sales)}</span><Delta v={m.salesGrowth} /></div>
            <div><span className="t-label">{L("Комиссия", "Комиссия")}</span><span className="t-num">{short(m.fee)}</span><Delta v={m.feeGrowth} /></div>
            <div><span className="t-label">{L("Мекемелерге", "Заведениям")}</span><span className="t-num">{short(m.venue)}</span><span className="t-cap c3">{num(m.uses)} {L("қолдану", "использ.")}</span></div>
            <div><span className="t-label">{L("Міндеттеме", "Обязательства")}</span><span className="t-num">{short(m.balance)}</span><span className="t-cap c3">{L("жұмсалмаған бірлік", "неиспольз. единицы")}</span></div>
            <div><span className="t-label">{L("Қайтару", "Возвраты")}</span><span className="t-num">{num(m.refunds)}</span><span className="t-cap c3">{num(m.payments)} {L("сәтті төлем", "успешных оплат")}</span></div>
            {m.burned != null && <div><span className="t-label">{L("Күйген қалдық", "Сгоревший остаток")}</span><span className="t-num">{short(m.burned)}</span><span className="t-cap c3">{L("соңғы 60 күнде", "за последние 60 дней")}</span></div>}
          </div>
        </>
      )}</Load>
      <Card pad={false}>
        <div className="tabs">{([["payments", L("Төлемдер", "Оплаты")], ["settlements", L("Мекемелермен есеп", "Расчёты с заведениями")], ["refunds", L("Қайтарулар", "Возвраты")], ["failed", L("Сәтсіз қайтару", "Неудачные возвраты")]] as [Tab, string][]).map(([k, t]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{t}{k === "failed" && !!failed.data?.length && <Chip tone="red">{failed.data.length}</Chip>}</button>)}</div>
        {tab === "payments" && <Payments />}
        {tab === "settlements" && <Settlements />}
        {tab === "refunds" && <Refunds />}
        {tab === "failed" && <Failed q={failed} />}
      </Card>
      <Card title={L("Экспорт (CSV, Excel ашады)", "Экспорт (CSV, открывается в Excel)")}>
        <div className="row wrap">{([["payments", L("Төлемдер", "Оплаты")], ["settlements", L("Мекемелермен есеп", "Расчёты")], ["refunds", L("Қайтарулар", "Возвраты")]] as [string, string][]).map(([k, t]) => <label key={k} className="row t-s"><input type="checkbox" checked={parts.includes(k)} onChange={(e) => setParts(e.target.checked ? [...parts, k] : parts.filter((x) => x !== k))} />{t}</label>)}
          <div className="grow" /><button className="btn secondary" disabled={!parts.length} onClick={exp}><Download size={15} />{L("Жүктеу", "Скачать")}</button></div>
        <div className="t-cap c3">{L("Экспорт журналға жазылады. Файлда клиент аты бар — сақтап жүріңіз.", "Экспорт пишется в журнал. В файле есть имена клиентов — храните бережно.")}</div>
      </Card>
    </>
  );
}

const payTone = (s: string) => (s === "paid" ? "green" : s === "failed" ? "red" : s === "refunded" ? "purple" : "amber") as "green" | "red" | "purple" | "amber";
function Payments() {
  const L = useL();
  const [t, setT] = useState("all");
  const q = useData(`payments:${t}`, () => Adm.payments(t));
  const st: Record<string, string> = { paid: L("Сәтті", "Успешно"), failed: L("Сәтсіз", "Ошибка"), created: L("Күтуде", "Ожидает"), pending: L("Күтуде", "Ожидает"), refunded: L("Қайтарылды", "Возвращено") };
  return (
    <>
      <div style={{ padding: "12px 20px", borderBottom: "1px solid var(--border)" }}><Seg value={t} onChange={setT} items={[["all", L("Барлығы", "Все")], ["paid", L("Сәтті", "Успешные")], ["pending", L("Күтуде", "Ожидают")], ["failed", `${L("Сәтсіз", "Ошибки")}${q.data?.counts.failed ? " · " + q.data.counts.failed : ""}`]]} /></div>
      <Load q={q} skeleton={<Skeleton rows={6} />}>{(d) => d.payments.length ? <div style={{ overflowX: "auto" }}><table className="table">
        <thead><tr><th>{L("Уақыты", "Время")}</th><th>{L("Клиент", "Клиент")}</th><th className="hide-m">{L("Ұсыныс", "Предложение")}</th><th className="hide-m">{L("Тәсіл", "Способ")}</th><th>{L("Күйі", "Статус")}</th><th className="num">{L("Сома", "Сумма")}</th></tr></thead>
        <tbody>{d.payments.map((x) => <tr key={x.id}><td className="t-mono">{when(x.at)}</td><td>{mask(x.customer)}</td><td className="hide-m t-s c2">{x.title}</td><td className="hide-m c2">{x.method ?? "—"}</td><td><Chip tone={payTone(x.status)} dot>{st[x.status] ?? x.status}</Chip></td><td className="num">{money(x.amount)}</td></tr>)}</tbody>
      </table></div> : <Empty title={L("Төлем жоқ", "Оплат нет")} />}</Load>
    </>
  );
}

function Settlements() {
  const L = useL();
  const now = dayKey(new Date()).slice(0, 7);
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(`${now}-15`); d.setMonth(d.getMonth() - i); return d.toISOString().slice(0, 7); });
  const [m, setM] = useState(now);
  const q = useData(`settle:${m}`, () => Adm.settlements(m));
  return (
    <>
      <div className="row" style={{ padding: "12px 20px", borderBottom: "1px solid var(--border)" }}><div className="input" style={{ minHeight: 34 }}><select value={m} onChange={(e) => setM(e.target.value)} aria-label={L("Ай", "Месяц")}>{months.map((x) => <option key={x} value={x}>{x}</option>)}</select></div><span className="t-cap c3">{L("Ақша мекемеге әр қолданған сайын өтеді.", "Деньги переходят заведению при каждом использовании.")}</span></div>
      <Load q={q} skeleton={<Skeleton rows={6} />}>{(d) => { const rows = d.venues.filter((v) => v.uses > 0); const tot = rows.reduce((a, v) => a + v.amount, 0); return rows.length ? <div style={{ overflowX: "auto" }}><table className="table">
        <thead><tr><th>{L("Мекеме", "Заведение")}</th><th className="num">{L("Қолдану", "Использ.")}</th><th className="num hide-m">{L("Жалпы", "Всего")}</th><th className="num hide-m">%</th><th className="num">{L("Мекемеге", "Заведению")}</th></tr></thead>
        <tbody>{rows.map((v) => <tr key={v.id}><td><Link to={`/venues/${v.id}`} className="t-strong">{v.name}</Link></td><td className="num">{num(v.uses)}</td><td className="num hide-m">{money(v.gross)}</td><td className="num hide-m c2">{v.fee}%</td><td className="num">{money(v.amount)}</td></tr>)}
          <tr><td className="t-strong">{L("Барлығы", "Итого")}</td><td /><td className="hide-m" /><td className="hide-m" /><td className="num t-strong">{money(tot)}</td></tr></tbody>
      </table></div> : <Empty title={L("Бұл айда қолдану жоқ", "В этом месяце использований нет")} />; }}</Load>
    </>
  );
}

function Refunds() {
  const L = useL();
  const q = useData("refunds", Adm.refunds);
  return <Load q={q} skeleton={<Skeleton rows={6} />}>{(rows) => rows.length ? <div style={{ overflowX: "auto" }}><table className="table">
    <thead><tr><th>{L("Уақыты", "Время")}</th><th>{L("Клиент", "Клиент")}</th><th className="hide-m">{L("Мекеме", "Заведение")}</th><th>{L("Себебі", "Причина")}</th><th className="num">{L("Сома", "Сумма")}</th></tr></thead>
    <tbody>{rows.map((x) => <tr key={x.id}><td className="t-mono">{when(x.at)}</td><td>{mask(x.customer)}<div className="t-cap c3">{x.title}</div></td><td className="hide-m c2 t-s">{x.venue}</td><td><Chip tone={x.platform ? "purple" : undefined}>{x.why}</Chip></td><td className="num">{money(x.amount)}<div className="t-cap c3">{x.units} {L("бірлік", "ед.")}</div></td></tr>)}</tbody>
  </table></div> : <Empty title={L("90 күнде қайтару жоқ", "За 90 дней возвратов нет")} />}</Load>;
}

export function Failed({ q }: { q: { data: FailedRefund[] | null; error: unknown; reload: () => Promise<void> } }) {
  const L = useL(); const toast = useToast();
  const [x, setX] = useState<FailedRefund | null>(null);
  const [rb, setRb] = useState<FailedRefund | null>(null);
  return (
    <>
      <Load q={q} skeleton={<Skeleton rows={3} />}>{(rows) => rows.length ? rows.map((r) => (
        <div key={r.id} className="li"><div className="feed-i" style={{ background: "var(--red-soft)", color: "var(--red)" }}><RotateCcw size={15} /></div>
          <div className="grow"><div className="t-s t-strong">{money(r.amount)} · {mask(r.customer)}</div><div className="t-cap c3">{r.reason ?? (r.status === "pending" ? L("15 минуттан астам күтуде", "ждёт дольше 15 минут") : "—")} · {when(r.at)}</div></div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
            {r.hasPendingPack && <button className="btn ghost s" onClick={() => setRb(r)}>{L("Пакетті босату", "Разблокировать пакет")}</button>}
            <button className="btn secondary s" disabled={r.status !== "failed" && r.status !== "pending"} onClick={() => setX(r)}>{L("Қайта жіберу", "Отправить снова")}</button>
          </div></div>
      )) : <Empty title={L("Сәтсіз қайтару жоқ", "Неудачных возвратов нет")} />}</Load>
      {x && <PinConfirm title={L("Қайтаруды қайта жіберу", "Повторить возврат")} text={L(`${money(x.amount)} провайдерге қайта жіберіледі. Екі рет қайтарылмайды.`, `${money(x.amount)} будет отправлено провайдеру повторно. Двойного возврата не будет.`)} onClose={() => setX(null)}
        onConfirm={async (pin) => { const r = await Adm.retryRefund(x.id, pin); toast(r.ok ? L("Қайтарылды", "Возвращено") : L(`Күйі: ${r.refundStatus}`, `Статус: ${r.refundStatus}`), r.ok ? "ok" : "err"); setX(null); void q.reload(); }} />}
      {rb && <PinConfirm title={L("Пакетті босату", "Разблокировать пакет")} text={L("Банк қайтаруды жасамағанына көз жеткізіңіз. Пакет клиентке қайта «Белсенді» күйінде ашылады.", "Убедитесь, что банк не выполнил возврат. Пакет снова станет «Активен» для клиента.")} onClose={() => setRb(null)}
        onConfirm={async (pin) => { await Adm.rollbackRefund(rb.id, pin); toast(L("Пакет босатылды", "Пакет разблокирован"), "ok"); setRb(null); void q.reload(); }} />}
    </>
  );
}
