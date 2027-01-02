// Пакет беті (Figma 41:432 · bonusPin 41:6473): клиент, қалдық, тарих; мерзімді ұзарту, қолдануды қайтару — PIN-мен. Бонус беру — features.bonus қосулы болса ғана.
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, CalendarPlus, Gift, KeyRound, Undo2 } from "lucide-react";
import { useL } from "../lib/i18n";
import { ApiError } from "../lib/api";
import { Adm, type PackFull } from "../lib/adm";
import { dayMonth, dropCache, mask, money, useData, useFeatureOn, when } from "../lib/data";
import { Card, Chip, Field, Load, Meter, PageSkeleton, PinConfirm, useToast } from "../components/ui";

export default function PackPage() {
  const L = useL(); const { id = "" } = useParams();
  const q = useData(`pack:${id}`, () => Adm.pack(id));
  return (
    <>
      <Link to="/clients" className="btn ghost s" style={{ alignSelf: "flex-start", marginLeft: -8 }}><ArrowLeft size={14} />{L("Клиенттер", "Клиенты")}</Link>
      <Load q={q} skeleton={<PageSkeleton />}>{(p) => <View p={p} reload={() => { dropCache("packs:"); return q.reload(); }} />}</Load>
    </>
  );
}

const evName = (t: string, L: (k: string, r: string) => string) => ({ purchase: L("Сатып алынды", "Куплен"), gift: L("Сыйлық", "Подарок"), use: L("Қолданылды", "Использован"), use_cancelled: L("Қолдану қайтарылды", "Использование возвращено"), extend: L("Мерзім ұзартылды", "Срок продлён"), complaint_refund: L("Шағым бойынша қайтарылды", "Возврат по жалобе"), expire: L("Мерзімі өтті", "Срок истёк"), burn: L("Қалдық күйді", "Остаток сгорел"), bonus: L("Пакет жабылды", "Пакет закрыт"), carry: L("Жаңа пакетке ауысты", "Перенесён"), carry_out: L("Қалғаны жаңа пакетке көшті", "Остаток перенесён в новый пакет"), carry_in: L("Бұрынғы пакеттен қосылды", "Добавлено из прежнего пакета"), carry_back: L("Көшкен бірлік қайта оралды", "Перенесённые единицы вернулись"), refund: L("Ақша қайтарылды", "Деньги возвращены") }[t] ?? t);

function View({ p, reload }: { p: PackFull; reload: () => void }) {
  const L = useL(); const toast = useToast();
  const bonusOn = useFeatureOn("bonus");
  const [dlg, setDlg] = useState<null | "extend" | "bonus" | "resetPin" | { use: string | null }>(null);
  const [days, setDays] = useState(7); const [reason, setReason] = useState(""); const [amount, setAmount] = useState("1000");
  const close = () => { setDlg(null); setReason(""); };
  const need = () => { if (reason.trim().length < 3) throw new ApiError(400, "reason_required"); };
  const lastUse = p.timeline.find((e) => e.type === "use" && !e.cancelled);
  return (
    <>
      <div className="phead">
        <div className="ttl"><div className="row wrap"><h1 className="t-page">{p.title}</h1><Chip tone={p.status === "active" ? "green" : undefined} dot>{p.status}</Chip></div>
          <div className="c2">{mask(p.customer)} · <Link to={`/venues/${p.venueId}`} className="cb">{p.venue}</Link> · <span className="t-mono">{p.ref}</span></div></div>
        <div className="row wrap">
          <button className="btn secondary" onClick={() => setDlg("extend")}><CalendarPlus size={15} />{L("Ұзарту", "Продлить")}</button>
          {bonusOn && <button className="btn secondary" onClick={() => setDlg("bonus")}><Gift size={15} />{L("Бонус беру", "Начислить бонус")}</button>}
          {p.userId && p.hasPin && <button className="btn secondary" onClick={() => setDlg("resetPin")}><KeyRound size={15} />{L("PIN-кодты тастау", "Сбросить PIN")}</button>}
          <button className="btn danger" disabled={!lastUse} onClick={() => setDlg({ use: null })}><Undo2 size={15} />{L("Қолдануды қайтару", "Вернуть использование")}</button>
        </div>
      </div>
      <div className="grid side-r-wide">
        <Card pad={false} title={L("Тарих", "История")}>
          {p.timeline.map((e, i) => (
            <div key={i} className="li" style={e.cancelled ? { opacity: 0.55 } : undefined}>
              <span className="t-mono c3" style={{ width: 92 }}>{when(e.at)}</span>
              <div className="grow"><div className="t-s t-strong">{evName(e.type, L)}{e.units ? ` · ${e.units}` : ""}{e.days ? ` · +${e.days} ${L("күн", "дн.")}` : ""}</div><div className="t-cap c3">{[e.address, e.cashier].filter(Boolean).join(" · ")}{e.venueAmount != null ? ` · ${L("мекемеге", "заведению")} ${money(e.venueAmount)} · ${L("комиссия", "комиссия")} ${money(e.fee ?? 0)}` : ""}</div></div>
              {e.cancelled ? <Chip tone="red">{L("қайтарылды", "возвращено")}</Chip> : e.type === "use" && e.redemptionId ? <button className="btn ghost s" onClick={() => setDlg({ use: e.redemptionId })}>{L("Қайтару", "Вернуть")}</button> : null}
            </div>
          ))}
        </Card>
        <Card title={L("Пакет", "Пакет")}>
          <div className="row" style={{ alignItems: "baseline" }}><span className="t-num-xl">{p.left}</span><span className="c3">/ {p.total} {p.unitName}</span></div>
          <Meter value={p.left} max={p.total} tone="blue" />
          <div className="kv">
            <span>{L("Төленді", "Оплачено")}</span><span>{money(p.pricePaid)}</span>
            <span>{L("Бірлік құны", "Цена единицы")}</span><span>{money(p.unitPrice)}</span>
            <span>{L("Тәсілі", "Способ")}</span><span>{p.method ?? "—"}</span>
            <span>{L("Сатып алынды", "Куплен")}</span><span>{dayMonth(p.createdAt)}</span>
            <span>{L("Мерзімі", "Срок")}</span><span>{dayMonth(p.validUntil)}</span>
          </div>
        </Card>
      </div>
      {dlg === "extend" && <PinConfirm title={L("Мерзімді ұзарту", "Продлить срок")} text={L("Мерзімі өтіп кеткен болса — бүгіннен бастап саналады.", "Если срок истёк — считается от сегодня.")} onClose={close} onConfirm={async (pin) => { await Adm.extend(p.id, days, reason.trim(), pin); toast(L("Ұзартылды", "Продлено")); close(); reload(); }}>
        <div className="row wrap" style={{ gap: 6 }}>{[3, 7, 14, 30].map((d) => <button key={d} className={`btn s ${days === d ? "primary" : "secondary"}`} onClick={() => setDays(d)}>+{d} {L("күн", "дн.")}</button>)}</div>
        <Field label={L("Себебі (міндетті емес)", "Причина (необязательно)")}><input maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </PinConfirm>}
      {dlg === "bonus" && <PinConfirm title={L("Бонус беру", "Начислить бонус")} text={L("Клиентке Medeo бонусы түседі (өтемақы не сынақ). Ақша әрекеті журналға жазылады.", "Клиент получит бонус Medeo (компенсация или тест). Запишется в журнал.")} onClose={close} onConfirm={async (pin) => { need(); await Adm.bonus(p.id, Math.round(Number(amount)), reason.trim(), pin); toast(L("Бонус берілді", "Бонус начислен")); close(); reload(); }}>
        <Field label={L("Сома, ₸ (100 – 50 000)", "Сумма, ₸ (100 – 50 000)")}><input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ""))} /></Field>
        <Field label={L("Себебі", "Причина")}><input maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </PinConfirm>}
      {dlg === "resetPin" && p.userId && <PinConfirm danger title={L("Клиент PIN-кодын тастау", "Сбросить PIN клиента")} cta={L("Тастау", "Сбросить")} text={L("Клиенттің PIN-коды, биометриясы және бұғаттауы өшеді. Әрекет журналға жазылады, клиентке хабарлама барады.", "PIN-код, биометрия и блокировка клиента будут сброшены. Запишется в журнал, клиент получит уведомление.")} onClose={close} onConfirm={async (pin) => { need(); await Adm.resetUserPin(p.userId!, reason.trim(), pin); toast(L("PIN-код тасталды", "PIN сброшен")); close(); reload(); }}>
        <Field label={L("Себебі (өтініш/тексеріс)", "Причина (обращение/проверка)")}><input maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
      </PinConfirm>}
      {dlg && typeof dlg === "object" && <PinConfirm danger title={L("Қолдануды қайтару", "Вернуть использование")} cta={L("Қайтару", "Вернуть")} text={L("Бірлік пакетке оралады, сомасы мекемеден ұсталады.", "Единица вернётся в пакет, сумма удержится у заведения.")} onClose={close}
        onConfirm={async (pin) => { need(); const r = await Adm.refundUse(p.id, reason.trim(), pin, dlg.use ?? undefined); toast(L(`${r.returned} бірлік қайтарылды`, `Возвращено единиц: ${r.returned}`)); close(); reload(); }}>
        <Field label={L("Себебі", "Причина")}><input maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
      </PinConfirm>}
    </>
  );
}
