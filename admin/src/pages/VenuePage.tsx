// Мекеме профилі (Figma 23:523): тақырып, табтар (Шолу · Ақша · Ұсыныстар · Шағымдар · Команда · Жапсырма).
// Комиссия, күйі, міндеттеме шегі, аударым, алушы — PIN-мен (сервер де тексереді), әрқайсысы журналға жазылады.
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Ban, Lock, Pause, Play, Plus, Send, ExternalLink, Trash2 } from "lucide-react";
import { reasonText, staffStatusText, useL } from "../lib/i18n";
import { ApiError } from "../lib/api";
import { Adm, type PayGroup, type Payee, type VenueFull } from "../lib/adm";
import { ago, dayMonth, kindL, dropCache, money, num, short, useData, when } from "../lib/data";
import { Card, Chip, Delta, Empty, Field, Load, Meter, Modal, PageSkeleton, PinConfirm, Seg, Skeleton, Toggle, useAction, useToast } from "../components/ui";
import { venueStatus } from "./Venues";
import { offerChip } from "./Offers";

type Tab = "overview" | "money" | "offers" | "complaints" | "team" | "stickers";
export default function VenuePage() {
  const L = useL(); const { id = "" } = useParams();
  const q = useData(`venue:${id}`, () => Adm.venue(id));
  const [tab, setTab] = useState<Tab>("overview");
  const reload = () => { dropCache("venues:"); return q.reload(); };
  return (
    <>
      <Link to="/venues" className="btn ghost s" style={{ alignSelf: "flex-start", marginLeft: -8 }}><ArrowLeft size={14} />{L("Мекемелер", "Заведения")}</Link>
      <Load q={q} skeleton={<PageSkeleton />}>{(v) => (
        <>
          <Head v={v} onChange={reload} />
          <div className="tabs" style={{ padding: 0 }}>{([["overview", L("Шолу", "Обзор")], ["money", L("Ақша", "Деньги")], ["offers", `${L("Ұсыныстар", "Предложения")} · ${v.offers}`], ["complaints", `${L("Шағымдар", "Жалобы")} · ${v.complaints}`], ["team", `${L("Команда", "Команда")} · ${v.team}`], ["stickers", L("Жапсырма", "Наклейки")]] as [Tab, string][]).map(([k, t]) => <button key={k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>{t}</button>)}</div>
          {tab === "overview" && <Overview v={v} onChange={reload} />}
          {tab === "money" && <MoneyTab v={v} />}
          {tab === "offers" && <OffersTab vid={v.id} />}
          {tab === "complaints" && <ComplaintsTab vid={v.id} />}
          {tab === "team" && <TeamTab vid={v.id} />}
          {tab === "stickers" && <StickersTab vid={v.id} />}
        </>
      )}</Load>
    </>
  );
}

function Head({ v, onChange }: { v: VenueFull; onChange: () => void }) {
  const L = useL(); const toast = useToast();
  const [st, tone] = venueStatus(v.status, L);
  const [dlg, setDlg] = useState<null | "msg" | "pause" | "close" | "resume">(null);
  const [text, setText] = useState("");
  const { busy, run } = useAction();
  const send = () => run(async () => { const r = await Adm.message(v.id, text.trim()); toast(L(`Жіберілді: ${r.sent} адамға`, `Отправлено: ${r.sent} получателям`)); setDlg(null); setText(""); });
  const months = Math.max(0, Math.round((Date.now() - new Date(v.createdAt).getTime()) / (30 * 86400_000)));
  return (
    <div className="card" style={{ padding: 24 }}>
      <div className="row wrap" style={{ gap: 16, alignItems: "flex-start" }}>
        <div className="sb-logo" style={{ width: 56, height: 56, fontSize: 22, borderRadius: 14 }}>{v.name[0]}</div>
        <div className="col grow" style={{ gap: 6, minWidth: 220 }}>
          <div className="row wrap" style={{ gap: 8 }}><h1 className="t-page" style={{ marginRight: 4 }}>{v.name}</h1><Chip tone={tone} dot>{st}</Chip>{v.rating != null && <Chip tone={Number(v.rating) >= 4.3 ? "green" : "amber"}>★ {Number(v.rating).toFixed(1)} · {v.reviews}</Chip>}{v.feeCustom && <Chip tone="purple">{L("Жеке комиссия", "Индив. комиссия")}</Chip>}</div>
          <div className="c2 t-s">{v.city} · {kindL(v.kind, v.kindName)} · {v.branches} {L("филиал", "филиал.")} · {L(`Medeo-да ${months} айдан бері`, `В Medeo ${months} мес.`)}</div>
          {v.statusNote && <div className="t-cap ca">{L("Себебі", "Причина")}: {v.statusNote}</div>}
        </div>
        <div className="row wrap">
          <button className="btn secondary" onClick={() => setDlg("msg")}><Send size={15} />{L("Хабар", "Сообщение")}</button>
          {v.status === "active" ? <button className="btn danger" onClick={() => setDlg("pause")}><Pause size={15} />{L("Тоқтату", "Приостановить")}</button>
            : <button className="btn primary" onClick={() => setDlg("resume")}><Play size={15} />{L("Қайта қосу", "Включить")}</button>}
          {v.status !== "closed" && <button className="btn ghost" onClick={() => setDlg("close")} title={L("Біржола жабу", "Закрыть навсегда")}><Ban size={15} /></button>}
        </div>
      </div>
      {dlg === "msg" && <Modal title={L("Мекемеге хабар", "Сообщение заведению")} onClose={() => setDlg(null)} footer={<><button className="btn ghost" onClick={() => setDlg(null)}>{L("Болдырмау", "Отмена")}</button><button className="btn primary" disabled={busy || text.trim().length < 3} onClick={send}>{L("Жіберу", "Отправить")}</button></>}>
        <div className="t-s c2">{L("Мекеме иесіне Telegram арқылы барады.", "Придёт владельцу в Telegram.")}</div>
        <Field label={L("Мәтін", "Текст")} hint={`${text.length}/800`}><textarea rows={5} maxLength={800} value={text} onChange={(e) => setText(e.target.value)} autoFocus /></Field>
      </Modal>}
      {(dlg === "pause" || dlg === "close" || dlg === "resume") && <StatusDlg v={v} to={dlg === "pause" ? "paused" : dlg === "close" ? "closed" : "active"} onClose={() => setDlg(null)} onDone={() => { setDlg(null); onChange(); }} />}
    </div>
  );
}

function StatusDlg({ v, to, onClose, onDone }: { v: VenueFull; to: "active" | "paused" | "closed"; onClose: () => void; onDone: () => void }) {
  const L = useL(); const toast = useToast();
  const [reason, setReason] = useState("");
  const title = to === "active" ? L("Мекемені қайта қосу", "Включить заведение") : to === "paused" ? L("Мекемені тоқтату", "Приостановить заведение") : L("Мекемені біржола жабу", "Закрыть заведение навсегда");
  return (
    <PinConfirm title={title} danger={to !== "active"} cta={to === "active" ? L("Қосу", "Включить") : to === "paused" ? L("Тоқтату", "Приостановить") : L("Жабу", "Закрыть")}
      text={to === "active" ? L("Сатылым қайта ашылады. Мекемеге хабар барады.", "Продажи снова откроются. Заведение получит уведомление.") : L("Жаңа сатылым тоқтайды. Сатылған пакеттер жарамды. Себебі мекемеге көрінеді.", "Новые продажи остановятся. Проданные пакеты действуют. Причину увидит заведение.")}
      onClose={onClose} onConfirm={async (pin) => {
        if (to !== "active" && reason.trim().length < 3) throw new ApiError(400, "reason_required");
        await Adm.setStatus(v.id, to, reason.trim(), pin); toast(L("Күйі өзгерді", "Статус изменён")); onDone();
      }}>
      {to !== "active" && <Field label={L("Себебі (мекемеге көрінеді)", "Причина (увидит заведение)")}><input value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} /></Field>}
    </PinConfirm>
  );
}

function Overview({ v, onChange }: { v: VenueFull; onChange: () => void }) {
  const L = useL();
  const signals: { t: string; sub: string; bad: boolean }[] = [
    { t: L(`Шағым үлесі ${v.complaintShare}%`, `Доля жалоб ${v.complaintShare}%`), sub: L("30 күндегі қолдануға шаққанда · шек 2%", "к использованиям за 30 дней · порог 2%"), bad: v.complaintShare >= 2 },
    { t: L(`Күйген бірлік ${v.burnShare}%`, `Сгоревшие единицы ${v.burnShare}%`), sub: L(`платформа орташасы ${v.burnAvg}%`, `в среднем по платформе ${v.burnAvg}%`), bad: v.burnShare > v.burnAvg * 1.5 && v.burnShare > 5 },
    { t: L(`«Қабылдамады» шағымы · ${v.refused30}`, `Жалобы «отказали» · ${v.refused30}`), sub: L("30 күнде түрлі клиенттен", "от разных клиентов за 30 дней"), bad: v.refused30 >= 2 },
    { t: L(`Рейтинг ${v.rating != null ? Number(v.rating).toFixed(1) : "—"}`, `Рейтинг ${v.rating != null ? Number(v.rating).toFixed(1) : "—"}`), sub: L("ереже шегі 4,3", "порог правила 4,3"), bad: v.rating != null && Number(v.rating) < 4.3 },
  ];
  const bad = signals.filter((s) => s.bad).length;
  return (
    <div className="grid side-r-wide">
      <div className="col" style={{ gap: 20 }}>
        <div className="card stats">
          <div><span className="t-label">GMV · 30 {L("күн", "дн.")}</span><span className="t-num">{short(v.sales30)}</span><Delta v={v.salesGrowth} /></div>
          <div><span className="t-label">{L("Комиссия · 30 күн", "Комиссия · 30 дн.")}</span><span className="t-num">{short(v.fee30)}</span></div>
          <div><span className="t-label">{L("Белсенді пакет", "Активные пакеты")}</span><span className="t-num">{num(v.activePacks)}</span></div>
          <div><span className="t-label">{L("Шағым · барлығы", "Жалобы · всего")}</span><span className={`t-num ${v.complaints ? "cr" : ""}`}>{num(v.complaints)}</span></div>
        </div>
        <Card title={<span className="row" style={{ gap: 8 }}>{L("Тәуекел белгілері", "Сигналы риска")}<Chip tone="blue">{L("тек сізге", "только вам")}</Chip></span>} extra={<Chip tone={bad ? "red" : "green"} dot>{bad ? L(`${bad} белгі`, `${bad} сигн.`) : L("таза", "чисто")}</Chip>} pad={false}>
          {signals.map((s) => <div key={s.t} className="li"><i style={{ width: 8, height: 8, borderRadius: 4, background: s.bad ? "var(--red)" : "var(--green)", flex: "none" }} /><div className="grow"><div className="t-s t-strong">{s.t}</div><div className="t-cap c3">{s.sub}</div></div></div>)}
          {bad > 0 && <div style={{ padding: 16 }}><div className="banner amber t-s"><AlertTriangle size={16} />{L("Ұсыныс: иесіне хабар жіберіп, себебін сұраңыз. Қайталанса — уақытша тоқтатыңыз.", "Совет: напишите владельцу и уточните причину. Если повторится — приостановите.")}</div></div>}
        </Card>
        <Notes vid={v.id} />
      </div>
      <div className="col" style={{ gap: 20 }}>
        <FeeCard v={v} onChange={onChange} />
        <CapCard v={v} onChange={onChange} />
        <Recent vid={v.id} />
      </div>
    </div>
  );
}

function FeeCard({ v, onChange }: { v: VenueFull; onChange: () => void }) {
  const L = useL(); const toast = useToast();
  const [to, setTo] = useState<8 | 10 | "auto" | null>(null);
  return (
    <Card title={L("Комиссия ережесі", "Правило комиссии")} extra={<span className="row t-cap c3" style={{ gap: 4 }}><Lock size={12} />PIN</span>}>
      <div className="row" style={{ alignItems: "baseline" }}><span className="t-num-xl">{v.feePct}%</span><span className="t-cap c3">{v.feeCustom ? L("жеке ереже", "индивидуально") : L("автоматты · әр сатудан", "авто · с каждой продажи")}</span></div>
      <div className="kv">
        <span>{L("Автоматты деңгей", "Автоматический уровень")}</span><span>{v.autoFeePct != null ? `${v.autoFeePct}%` : "10%"}</span>
        <span>{L("Жеңілдетілген деңгейге лайық", "Подходит под сниженную ставку")}</span><span>{v.eligible8 ? <Chip tone="green">{L("иә", "да")}</Chip> : <Chip>{L("әзірге жоқ", "пока нет")}</Chip>}</span>
      </div>
      <div className="row wrap">
        {([10, 8] as const).filter((x) => !(v.feeCustom && v.feePct === x)).map((x) => <button key={x} className="btn secondary s" onClick={() => setTo(x)}>{L(`${x}%-ға ауыстыру`, `Сменить на ${x}%`)}</button>)}
        {v.feeCustom && <button className="btn ghost s" onClick={() => setTo("auto")}>{L("Автоматты режим", "Авто-режим")}</button>}
      </div>
      <div className="t-cap c3">{L("Ақша ережесін тек сіз өзгертесіз. Өзгеріс мекемеге хатпен ескертілмейді, журналға жазылады.", "Денежные правила меняете только вы. Изменение пишется в журнал.")}</div>
      {to !== null && <PinConfirm title={to === "auto" ? L("Автоматты комиссияға қайтару", "Вернуть авто-комиссию") : L(`Комиссия ${v.feePct}% → ${to}%`, `Комиссия ${v.feePct}% → ${to}%`)} text={L("Жаңа сатылымдарға қолданылады.", "Применится к новым продажам.")} onClose={() => setTo(null)} onConfirm={async (pin) => { await Adm.setFee(v.id, to === "auto" ? null : to, pin); toast(L("Комиссия өзгерді", "Комиссия изменена")); setTo(null); onChange(); }} />}
    </Card>
  );
}

function CapCard({ v, onChange }: { v: VenueFull; onChange: () => void }) {
  const L = useL(); const toast = useToast();
  const [edit, setEdit] = useState(false);
  const [rev, setRev] = useState(v.monthlyRevenue != null ? String(v.monthlyRevenue) : "");
  const [cap, setCap] = useState(v.capCustom && v.liabilityCap != null ? String(v.liabilityCap) : "");
  const p = v.liabilityCap ? Math.round((v.outstanding / v.liabilityCap) * 100) : 0;
  const n = (s: string) => (s.trim() ? Math.max(0, Math.round(Number(s.replace(/\s/g, "")))) : null);
  const openEdit = () => {
    setRev(v.monthlyRevenue != null ? String(v.monthlyRevenue) : "");
    setCap(v.capCustom && v.liabilityCap != null ? String(v.liabilityCap) : "");
    setEdit(true);
  };
  return (
    <Card title={L("Міндеттеме шегі", "Лимит обязательств")} extra={<button className="btn ghost s" onClick={openEdit}><Lock size={12} />{L("Өзгерту", "Изменить")}</button>}>
      <div className="row" style={{ alignItems: "baseline" }}><span className="t-num">{short(v.outstanding)}</span><span className="t-cap c3">/ {v.liabilityCap ? short(v.liabilityCap) : "∞"} · {p}%</span></div>
      <Meter value={v.outstanding} max={v.liabilityCap ?? 0} />
      <div className="t-cap c3">{L("Қолданылмаған бірліктер сомасы. 100%-ға жеткенде жаңа пакет сатылмайды.", "Сумма неиспользованных единиц. При 100% новые пакеты не продаются.")}{v.monthlyRevenue ? ` ${L("Айлық табыс", "Месячная выручка")}: ${money(v.monthlyRevenue)}.` : ""}</div>
      {edit && <PinConfirm title={L("Міндеттеме шегі", "Лимит обязательств")} onClose={() => setEdit(false)} onConfirm={async (pin) => { await Adm.setRisk(v.id, n(rev), n(cap), pin); toast(L("Шек сақталды", "Лимит сохранён")); setEdit(false); onChange(); }}>
        <Field label={L("Айлық табыс, ₸", "Месячная выручка, ₸")}><input inputMode="numeric" value={rev} onChange={(e) => setRev(e.target.value.replace(/[^\d\s]/g, ""))} /></Field>
        <Field label={L("Қолмен шек, ₸ (бос — айлық табыстың %-ы)", "Ручной лимит, ₸ (пусто — % от выручки)")}><input inputMode="numeric" value={cap} onChange={(e) => setCap(e.target.value.replace(/[^\d\s]/g, ""))} /></Field>
      </PinConfirm>}
    </Card>
  );
}

function Notes({ vid }: { vid: string }) {
  const L = useL();
  const q = useData(`notes:${vid}`, () => Adm.notes(vid));
  const [t, setT] = useState("");
  const { busy, run } = useAction();
  const add = () => run(async () => { await Adm.addNote(vid, t.trim()); setT(""); await q.reload(); });
  return (
    <Card title={<span className="row" style={{ gap: 8 }}>{L("Ішкі жазбалар", "Внутренние заметки")}<Chip tone="blue">{L("тек сізге", "только вам")}</Chip></span>}>
      <Load q={q} skeleton={<Skeleton rows={2} />}>{(ns) => ns.length ? <div className="col" style={{ gap: 8 }}>{ns.map((n) => <div key={n.id} style={{ background: "var(--bg-inset)", borderRadius: 10, padding: "10px 12px" }}><div className="t-label">{dayMonth(n.at)} · {n.author}</div><div className="t-s" style={{ whiteSpace: "pre-wrap" }}>{n.text}</div></div>)}</div> : <div className="t-s c3">{L("Жазба жоқ.", "Заметок нет.")}</div>}</Load>
      <div className="row"><div className="input grow"><input value={t} maxLength={1000} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => e.key === "Enter" && t.trim().length >= 2 && void add()} placeholder={L("Жазба қосу… (мекеме көрмейді)", "Добавить заметку… (заведение не видит)")} /></div><button className="btn secondary" disabled={busy || t.trim().length < 2} onClick={add}><Plus size={15} /></button></div>
    </Card>
  );
}

function Recent({ vid }: { vid: string }) {
  const L = useL();
  const q = useData(`log:${vid}`, () => Adm.log(vid));
  const rows = (q.data ?? []).slice(0, 6);
  return (
    <Card pad={false} title={L("Соңғы әрекеттер", "Последние действия")} extra={<Link to="/log" className="btn ghost s">{L("Журнал", "Журнал")}</Link>}>
      {!q.data ? <Skeleton rows={3} /> : rows.length ? rows.map((x) => <div key={x.id} className="li"><span className="t-mono c3" style={{ width: 70 }}>{ago(x.at)}</span><div className="grow t-s">{x.action}<div className="t-cap c3">{x.author}</div></div></div>) : <div className="t-s c3" style={{ padding: 20 }}>{L("Әрекет жоқ.", "Действий нет.")}</div>}
    </Card>
  );
}

// ── Ақша: қалдық, аударымдар, алушылар ──
export function MoneyTab({ v }: { v: VenueFull }) {
  const L = useL(); const toast = useToast();
  const q = useData(`payouts:${v.id}`, () => Adm.payouts(v.id));
  const pq = useData(`payees:${v.id}`, () => Adm.payees(v.id));
  const [pay, setPay] = useState<{ g: PayGroup; mode: "normal" | "remainder" } | null>(null);
  const [del, setDel] = useState<string | null>(null);
  const [payee, setPayee] = useState<Payee | "new" | null>(null);
  const [delPayee, setDelPayee] = useState<Payee | null>(null);
  const reload = () => { void q.reload(); void pq.reload(); };
  return (
    <div className="grid side-r-wide">
      <div className="col" style={{ gap: 20 }}>
        <Load q={q} skeleton={<Skeleton rows={4} />}>{(d) => (
          <>
            <div className="card stats">
              <div><span className="t-label">{L("Есептелді", "Начислено")}</span><span className="t-num">{money(d.balance.earned)}</span></div>
              <div><span className="t-label">{L("Аударылды", "Выплачено")}</span><span className="t-num">{money(d.balance.paid)}</span></div>
              <div><span className="t-label">{L("Қарыз", "К выплате")}</span><span className={`t-num ${d.balance.due ? "ca" : ""}`}>{money(d.balance.due)}</span><span className="t-cap c3">{d.balance.paidThrough ? L(`${d.balance.paidThrough} дейін төленді`, `оплачено по ${d.balance.paidThrough}`) : L("әлі аударым жоқ", "выплат ещё не было")}</span></div>
            </div>
            {d.groups.map((g, i) => (
              <Card key={g.payee?.id ?? i} title={g.payee ? g.payee.legalName : L("Алушы көрсетілмеген", "Получатель не указан")} extra={
                <div className="row" style={{ gap: 8 }}>
                  {g.remainder && g.remainder.amount > 0 && <button className="btn secondary s" onClick={() => setPay({ g, mode: "remainder" })}>{L("Қалдықты жазу", "Доплатить остаток")}</button>}
                  <button className="btn primary s" disabled={!g.suggest || g.suggest.amount <= 0} onClick={() => setPay({ g, mode: "normal" })}>{L("Аударым жазу", "Записать выплату")}</button>
                </div>
              }>
                <div className="kv">
                  <span>{L("Филиалдар", "Филиалы")}</span><span>{g.branches.map((b) => b.address).join(" · ") || "—"}</span>
                  <span>{L("Қарыз", "К выплате")}</span><span><b>{money(g.due)}</b></span>
                  <span>{L("Ұсынылатын кезең", "Предлагаемый период")}</span><span>{g.suggest ? `${g.suggest.from ?? "…"} — ${g.suggest.to} · ${money(g.suggest.amount)}` : L("бәрі төленді", "всё оплачено")}</span>
                  {g.remainder && g.remainder.amount > 0 && <><span>{L("Аударым қалдығы", "Остаток выплаты")}</span><span><b>{g.remainder.from ?? "…"} — {g.remainder.to} · {money(g.remainder.amount)}</b></span></>}
                </div>
              </Card>
            ))}
            <Card pad={false} title={L("Аударымдар тарихы", "История выплат")}>
              {d.payouts.length ? <div style={{ overflowX: "auto" }}><table className="table"><thead><tr><th>{L("Кезең", "Период")}</th><th className="hide-m">{L("Күні", "Дата")}</th><th className="hide-m">{L("Құжат", "Документ")}</th><th className="num">{L("Сома", "Сумма")}</th><th /></tr></thead>
                <tbody>{d.payouts.map((p) => <tr key={p.id}><td className="t-mono">{p.from} — {p.to}</td><td className="hide-m c2">{p.paidAt}</td><td className="hide-m c2 t-s">{p.ref ?? "—"}</td><td className="num">{money(p.amount)}</td><td className="num"><button className="iconbtn" style={{ width: 28, height: 28 }} onClick={() => setDel(p.id)} aria-label={L("Жою", "Удалить")}><Trash2 size={13} /></button></td></tr>)}</tbody></table></div>
                : <Empty title={L("Аударым әлі жоқ", "Выплат пока нет")} />}
            </Card>
          </>
        )}</Load>
      </div>
      <Card pad={false} title={L("Ақша алушылар", "Получатели")} extra={<button className="btn secondary s" onClick={() => setPayee("new")}><Plus size={14} />{L("Қосу", "Добавить")}</button>}>
        <Load q={pq} skeleton={<Skeleton rows={3} />}>{(d) => d.payees.length ? <>{d.payees.map((p) => (
          <div key={p.id} className="li" style={{ alignItems: "flex-start" }}>
            <div className="grow"><div className="row" style={{ gap: 6 }}><span className="t-s t-strong">{p.legalName}</span>{p.isMain && <Chip tone="blue">{L("негізгі", "основной")}</Chip>}</div>
              <div className="t-cap c3 t-mono">{L("БСН", "БИН")} {p.bin ?? "—"} · {p.iban ?? "—"}{p.bank ? ` · ${p.bank}` : ""}</div>
              <div className="t-cap c3">{d.branches.filter((b) => b.payeeId === p.id || (p.isMain && !b.payeeId)).length} {L("филиал", "филиал.")}{p.contractNo ? ` · ${L("шарт", "договор")} ${p.contractNo}` : ""}</div></div>
            <button className="btn ghost s" onClick={() => setPayee(p)}>{L("Өзгерту", "Изменить")}</button>
            {!p.isMain && <button className="iconbtn" style={{ width: 28, height: 28 }} onClick={() => setDelPayee(p)} aria-label={L("Жою", "Удалить")}><Trash2 size={13} /></button>}
          </div>))}</> : <Empty title={L("Алушы жоқ", "Получателей нет")} text={L("Өтінім бекітілгенде негізгі алушы қосылады.", "Основной получатель добавляется при одобрении заявки.")} />}</Load>
      </Card>
      {pay && <PayoutDlg vid={v.id} g={pay.g} mode={pay.mode} many={(q.data?.groups.length ?? 1) > 1} onClose={() => setPay(null)} onDone={() => { setPay(null); reload(); }} />}
      {del && <PinConfirm danger title={L("Аударымды жою", "Удалить выплату")} text={L("Жазба ғана жойылады, ақша қайтарылмайды.", "Удалится только запись, деньги не вернутся.")} cta={L("Жою", "Удалить")} onClose={() => setDel(null)} onConfirm={async (pin) => { await Adm.delPayout(v.id, del, pin); toast(L("Жойылды", "Удалено")); setDel(null); reload(); }} />}
      {delPayee && <PinConfirm danger title={L("Алушыны жою", "Удалить получателя")} text={delPayee.legalName} cta={L("Жою", "Удалить")} onClose={() => setDelPayee(null)} onConfirm={async (pin) => { await Adm.delPayee(v.id, delPayee.id, pin); toast(L("Жойылды", "Удалено")); setDelPayee(null); reload(); }} />}
      {payee && pq.data && <PayeeDlg vid={v.id} p={payee === "new" ? null : payee} branches={pq.data.branches} onClose={() => setPayee(null)} onDone={() => { setPayee(null); reload(); }} />}
    </div>
  );
}

const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" });
function PayoutDlg({ vid, g, mode, many, onClose, onDone }: { vid: string; g: PayGroup; mode: "normal" | "remainder"; many: boolean; onClose: () => void; onDone: () => void }) {
  const L = useL(); const toast = useToast();
  const s = mode === "remainder" ? g.remainder! : g.suggest!;
  const [amount, setAmount] = useState(String(s.amount));
  const [from, setFrom] = useState(s.from ?? s.to); const [to, setTo] = useState(s.to);
  const [paidAt, setPaidAt] = useState(today()); const [ref, setRef] = useState("");
  return (
    <PinConfirm title={mode === "remainder" ? L("Аударым қалдығын жазу", "Записать остаток выплаты") : L("Аударымды жазу", "Записать выплату")} text={L("Банк арқылы аударған соң жазыңыз. Мекемеге хабар барады.", "Запишите после перевода через банк. Заведение получит уведомление.")} onClose={onClose}
      onConfirm={async (pin) => { await Adm.addPayout(vid, { amount: Math.round(Number(amount.replace(/\s/g, ""))), from, to, paidAt, ref: ref.trim() || undefined, ...(many && g.payee ? { payeeId: g.payee.id } : {}), ...(mode === "remainder" ? { remainder: true } : {}), pin }); toast(L("Аударым жазылды", "Выплата записана")); onDone(); }}>
      {g.payee && <div className="t-s"><b>{g.payee.legalName}</b> · <span className="t-mono c3">{g.payee.iban ?? ""}</span></div>}
      <Field label={L("Сома, ₸", "Сумма, ₸")} hint={mode === "remainder" ? L(`Қалдық: ${money(s.amount)}`, `Остаток: ${money(s.amount)}`) : L(`Есептелген: ${money(s.amount)}`, `Начислено: ${money(s.amount)}`)}><input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ""))} /></Field>
      <div className="grid g2" style={{ gap: 12 }}><Field label={L("Кезең басы", "Начало")}><input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field label={L("Кезең соңы", "Конец")}><input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field></div>
      <div className="grid g2" style={{ gap: 12 }}><Field label={L("Аударылған күн", "Дата перевода")}><input type="date" value={paidAt} onChange={(e) => setPaidAt(e.target.value)} /></Field><Field label={L("Құжат №", "№ документа")}><input value={ref} maxLength={80} onChange={(e) => setRef(e.target.value)} /></Field></div>
    </PinConfirm>
  );
}

function PayeeDlg({ vid, p, branches, onClose, onDone }: { vid: string; p: Payee | null; branches: { id: string; address: string; payeeId: string | null; active: boolean }[]; onClose: () => void; onDone: () => void }) {
  const L = useL(); const toast = useToast();
  const [name, setName] = useState(p?.legalName ?? ""); const [bin, setBin] = useState(p?.bin ?? ""); const [iban, setIban] = useState(p?.iban ?? ""); const [contract, setContract] = useState(p?.contractNo ?? "");
  const [main, setMain] = useState(p?.isMain ?? false);
  const [sel, setSel] = useState<string[]>(p ? branches.filter((b) => b.payeeId === p.id).map((b) => b.id) : []);
  return (
    <PinConfirm title={p ? L("Алушыны өзгерту", "Изменить получателя") : L("Жаңа алушы", "Новый получатель")} onClose={onClose}
      onConfirm={async (pin) => { await Adm.savePayee(vid, { ...(p ? { id: p.id } : {}), legalName: name.trim(), bin: bin.trim(), iban: iban.trim(), contractNo: contract.trim(), isMain: main, branchIds: sel, pin }); toast(L("Сақталды", "Сохранено")); onDone(); }}>
      <Field label={L("Заңды атауы", "Юр. название")}><input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} /></Field>
      <div className="grid g2" style={{ gap: 12 }}><Field label={L("БСН/ЖСН", "БИН/ИИН")}><input inputMode="numeric" maxLength={12} value={bin} onChange={(e) => setBin(e.target.value.replace(/\D/g, ""))} /></Field><Field label={L("Шарт №", "№ договора")}><input value={contract} maxLength={60} onChange={(e) => setContract(e.target.value)} /></Field></div>
      <Field label="IBAN"><input value={iban} maxLength={40} onChange={(e) => setIban(e.target.value.toUpperCase())} style={{ fontFamily: "var(--mono)" }} /></Field>
      <div className="row"><span className="grow t-s">{L("Негізгі алушы", "Основной получатель")}</span><Toggle on={main} onChange={setMain} label={L("Негізгі", "Основной")} /></div>
      {!main && <div className="col" style={{ gap: 6 }}><span className="t-s c2">{L("Осы алушыға тиесілі филиалдар", "Филиалы этого получателя")}</span>{branches.map((b) => <label key={b.id} className="row t-s"><input type="checkbox" checked={sel.includes(b.id)} onChange={(e) => setSel(e.target.checked ? [...sel, b.id] : sel.filter((x) => x !== b.id))} />{b.address}{!b.active && <Chip>{L("өшірулі", "выкл.")}</Chip>}</label>)}</div>}
    </PinConfirm>
  );
}

function OffersTab({ vid }: { vid: string }) {
  const L = useL(); const nav = useNavigate();
  const [tab, setTab] = useState("active");
  const q = useData(`offers:${tab}:v:${vid}`, () => Adm.offers(tab, "", vid));
  return (
    <Card pad={false} extra={<Seg value={tab} onChange={setTab} items={[["active", L("Сатылуда", "В продаже")], ["queue", L("Тексеруде", "На проверке")], ["stopped", L("Тоқтаған", "Остановлены")]]} />} title={L("Ұсыныстар", "Предложения")}>
      <Load q={q} skeleton={<Skeleton rows={4} />}>{(d) => d.offers.length ? <table className="table"><tbody>{d.offers.map((o) => <tr key={o.id} className="click" onClick={() => nav(`/offers/${o.id}`)}><td><div className="t-strong">{o.title}</div><div className="t-cap c3">{o.units} {o.unitName} · −{o.discount}%</div></td><td>{offerChip(o.status, L)}</td><td className="num">{money(o.price)}<div className="t-cap c3">{num(o.sold)} {L("сатылды", "продано")}</div></td></tr>)}</tbody></table> : <Empty title={L("Ұсыныс жоқ", "Предложений нет")} />}</Load>
    </Card>
  );
}

function ComplaintsTab({ vid }: { vid: string }) {
  const L = useL(); const nav = useNavigate();
  const [tab, setTab] = useState("new");
  const q = useData(`complaints:${tab}:v:${vid}`, () => Adm.complaints(tab, vid));
  return (
    <Card pad={false} title={L("Шағымдар", "Жалобы")} extra={<Seg value={tab} onChange={setTab} items={[["new", L("Жаңа", "Новые")], ["review", L("Қайта қарау", "Пересмотр")], ["done", L("Шешілген", "Решены")]]} />}>
      <Load q={q} skeleton={<Skeleton rows={4} />}>{(d) => d.complaints.length ? <table className="table"><tbody>{d.complaints.map((c) => <tr key={c.id} className="click" onClick={() => nav(`/complaints/${c.id}`)}><td className="t-mono">№{c.no}</td><td><div className="t-strong">{reasonText(c.reason, L)}</div><div className="t-cap c3">{c.offer}</div></td><td className="num c2">{when(c.at)}</td></tr>)}</tbody></table> : <Empty title={L("Шағым жоқ", "Жалоб нет")} />}</Load>
    </Card>
  );
}

function TeamTab({ vid }: { vid: string }) {
  const L = useL();
  const t = useData(`team:${vid}`, () => Adm.team(vid));
  const b = useData(`branches:${vid}`, () => Adm.branches(vid));
  const role: Record<string, string> = { owner: L("Иесі", "Владелец"), manager: L("Басқарушы", "Менеджер"), cashier: L("Кассир", "Кассир") };
  return (
    <div className="grid g2">
      <Card pad={false} title={L("Команда", "Команда")}><Load q={t} skeleton={<Skeleton rows={3} />}>{(rows) => rows.length ? rows.map((m, i) => <div key={i} className="li"><div className="avatar av-blue">{m.first_name[0]}</div><div className="grow"><div className="t-s t-strong">{m.first_name} {m.last_name ?? ""}</div><div className="t-cap c3">{m.username ? "@" + m.username : "—"}</div></div><Chip tone={m.role === "owner" ? "purple" : undefined}>{role[m.role] ?? m.role}</Chip>{m.status !== "active" && <Chip tone="amber">{staffStatusText(m.status, L)}</Chip>}</div>) : <Empty title={L("Қызметкер жоқ", "Нет сотрудников")} />}</Load></Card>
      <Card pad={false} title={L("Филиалдар", "Филиалы")}><Load q={b} skeleton={<Skeleton rows={3} />}>{(rows) => rows.map((x) => {
        const closedNow = !!x.closed_until && new Date(x.closed_until).getTime() > Date.now();
        return <div key={x.id} className="li"><div className="grow t-s">{x.address}</div>{x.is_247 && <Chip tone="blue">24/7</Chip>}{closedNow && <Chip tone="amber">{L("жабық", "закрыт")} · {dayMonth(x.closed_until!)}</Chip>}<Chip tone={x.active ? "green" : undefined} dot>{x.active ? L("белсенді", "активен") : L("өшірулі", "выкл.")}</Chip></div>;
      })}</Load></Card>
    </div>
  );
}

function StickersTab({ vid }: { vid: string }) {
  const L = useL();
  const q = useData(`stickers:${vid}`, () => Adm.stickers(vid));
  const { busy, run } = useAction();
  const flip = (on: boolean) => run(async () => { await Adm.setStickers(vid, on); await q.reload(); }, on ? L("Жапсырма режимі қосылды", "Режим наклеек включён") : L("Жапсырма режимі өшірілді", "Режим наклеек выключен"));
  return (
    <Load q={q} skeleton={<Skeleton rows={4} />}>{(d) => (
      <Card pad={false} title={L("Тұрақты QR жапсырмалар", "Постоянные QR-наклейки")} extra={<Toggle on={d.venue.enabled} disabled={busy} onChange={flip} label={L("Жапсырма режимі", "Режим наклеек")} />}>
        <table className="table"><thead><tr><th>{L("Филиал", "Филиал")}</th><th>{L("Код", "Код")}</th><th className="num">{L("Сканер · 30 күн", "Сканы · 30 дн.")}</th><th className="num">{L("Қолдану", "Использ.")}</th><th /></tr></thead>
          <tbody>{d.branches.map((b) => <tr key={b.id}><td>{b.address}</td><td className="t-mono">{b.code}</td><td className="num">{num(b.scans30)}</td><td className="num">{num(b.uses30)}</td><td className="num"><a className="btn ghost s" href={b.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={13} />{L("Ашу", "Открыть")}</a></td></tr>)}</tbody></table>
      </Card>
    )}</Load>
  );
}
