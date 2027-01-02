// Өтінім беті (Figma 34:3 · returnDialog 37:830 · overridePin 37:1109): деректер, филиалдар, банк, құжаттар, қабылдау шарттары.
// Бекіту; шарт орындалмаса — тек себебі жазылған «бәрібір бекіту». Түзетуге қайтару / қабылдамау — себебімен.
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Check, FileText, X } from "lucide-react";
import { useL } from "../lib/i18n";
import { API_BASE, errCode } from "../lib/api";
import { errText } from "../lib/i18n";
import { Adm, type AppFull } from "../lib/adm";
import { dayMonth, dropCache, mask, money, useData, when } from "../lib/data";
import { Card, Chip, Field, Load, Modal, PageSkeleton, Seg, useAction, useToast } from "../components/ui";

export default function ApplicationPage() {
  const L = useL(); const { id = "" } = useParams();
  const q = useData(`app:${id}`, () => Adm.application(id));
  return (
    <>
      <Link to="/applications" className="btn ghost s" style={{ alignSelf: "flex-start", marginLeft: -8 }}><ArrowLeft size={14} />{L("Өтінімдер", "Заявки")}</Link>
      <Load q={q} skeleton={<PageSkeleton />}>{(a) => <View a={a} reload={q.reload} />}</Load>
    </>
  );
}

const yes = (b: unknown, L: (k: string, r: string) => string) => (b ? L("иә", "да") : L("жоқ", "нет"));
function View({ a, reload }: { a: AppFull; reload: () => void }) {
  const L = useL(); const nav = useNavigate(); const toast = useToast();
  const d = a.data as Record<string, unknown> & AppFull["data"];
  const [dlg, setDlg] = useState<null | "approve" | "return">(null);
  const st: Record<string, [string, "amber" | "blue" | "red" | "green" | undefined]> = { review: [L("Тексеруде", "На проверке"), "amber"], need_info: [L("Түзетуде", "На доработке"), "blue"], rejected: [L("Қабылданбады", "Отклонена"), "red"], approved: [L("Бекітілді", "Одобрена"), "green"], draft: [L("Жоба", "Черновик"), undefined] };
  const s = st[a.status] ?? [a.status, undefined];
  const branches = (d.branches as { address: string; open: string; close: string }[] | undefined) ?? [];
  const openDoc = async (docId: string) => { try { const u = await Adm.docLink(docId); window.open(API_BASE + u, "_blank", "noopener"); } catch (e) { toast(errText(errCode(e)), "err"); } };
  const docKind: Record<string, string> = { bin: L("БСН анықтамасы", "Справка БИН"), id: L("Жеке куәлік", "Удостоверение"), charter: L("Жарғы", "Устав"), halal: L("Халал сертификаты", "Сертификат халал") };
  const done = () => { dropCache("apps:"); dropCache("venues:"); dropCache("attention"); reload(); };
  return (
    <>
      <div className="phead">
        <div className="ttl"><div className="row wrap"><h1 className="t-page">{d.name ?? "—"}</h1><Chip tone={s[1]} dot>{s[0]}</Chip>{a.admission.ok ? <Chip tone="green">{L("Шарттар орындалды", "Условия выполнены")}</Chip> : <Chip tone="red">{L("Шарт орындалмаған", "Условия не выполнены")}</Chip>}</div>
          <div className="c2">{d.kindName} · {L("жіберілді", "отправлена")} {when(a.submittedAt)}</div></div>
        {a.status === "review" && <div className="row wrap"><button className="btn danger" onClick={() => setDlg("return")}><X size={15} />{L("Қайтару", "Вернуть")}</button><button className="btn primary" onClick={() => setDlg("approve")}><Check size={15} />{L("Бекіту", "Одобрить")}</button></div>}
        {a.venueId && <Link to={`/venues/${a.venueId}`} className="btn secondary">{L("Мекеме беті", "Страница заведения")}</Link>}
      </div>
      {a.note && <div className="banner blue t-s">{L("Ескерту", "Примечание")}: {a.note}</div>}
      <div className="grid side-r-wide">
        <div className="col" style={{ gap: 20 }}>
          <Card title={L("Мекеме", "Заведение")}><div className="kv">
            <span>{L("Сипаттама", "Описание")}</span><span>{String(d.about ?? "—")}</span>
            <span>{L("Сілтеме", "Ссылка")}</span><span>{d.link ? <a className="cb" href={String(d.link).startsWith("http") ? String(d.link) : "https://" + d.link} target="_blank" rel="noopener noreferrer">{String(d.link)}</a> : "—"}</span>
            <span>{L("Касса бағдарламасы", "Кассовая программа")}</span><span>{d.posName ?? "—"}</span>
            <span>{L("Ашылған", "Открыто")}</span><span>{String(d.opened ?? "—")}</span>
            <span>{L("2ГИС бағасы", "Оценка 2ГИС")}</span><span>{d.rating2gis != null ? `${d.rating2gis}★` : "—"}</span>
            <span>{L("Бос сағаттар", "Свободные часы")}</span><span>{String(d.quietHours ?? "—")}</span>
            <span>{L("Айлық табыс", "Месячная выручка")}</span><span>{d.monthlyRevenue != null ? money(Number(d.monthlyRevenue)) : "—"}</span>
            <span>{L("Басқа несие/аванс", "Другие кредиты/авансы")}</span><span>{yes(d.otherFinancing, L)}</span>
          </div></Card>
          <Card pad={false} title={`${L("Филиалдар", "Филиалы")} · ${branches.length}`}>{branches.map((b, i) => <div key={i} className="li"><span className="grow t-s">{b.address}</span><span className="t-mono c2">{b.open}–{b.close}</span></div>)}</Card>
          <Card title={L("Заңды тұлға және байланыс", "Юр. лицо и контакты")}><div className="kv">
            <span>{L("Атауы", "Название")}</span><span>{String(d.legalName ?? "—")}</span>
            <span>{L("БСН/ЖСН", "БИН/ИИН")}</span><span className="t-mono">{String(d.bin ?? "—")}</span>
            <span>{L("Басшы", "Руководитель")}</span><span>{mask(String(d.director ?? "—"))}</span>
            <span>{L("Тіркелген күні", "Дата регистрации")}</span><span>{String(d.regDate ?? "—")}</span>
            <span>{L("Өкілеттігі бар", "Есть полномочия")}</span><span>{yes(d.authorized, L)}</span>
            <span>{L("Байланыс", "Контакт")}</span><span>{mask(String(d.contactName ?? "—"))}</span>
            <span>{L("Телефон", "Телефон")}</span><span className="t-mono">{mask(String(d.phone ?? "—"))}</span>
            <span>Email</span><span>{mask(String(d.email ?? "—"))}</span>
          </div></Card>
        </div>
        <div className="col" style={{ gap: 20 }}>
          <Card title={L("Қабылдау шарттары", "Условия приёма")}>
            {a.admission.checks.map((c) => <div key={c.key} className="chk">{c.ok ? <Check size={16} className="cg" /> : <X size={16} className="cr" />}<div className="grow t-s">{c.label}</div><span className="t-s c2">{c.value == null ? "—" : String(c.value)}</span></div>)}
            {d.otherFinancing ? <div className="banner amber t-s"><AlertTriangle size={16} />{L("Басқа несие не аванс алған — тексеру кезінде сұраңыз.", "Есть другие кредиты или авансы — уточните при проверке.")}</div> : null}
          </Card>
          <Card title={L("Банк шоты", "Банковский счёт")}><div className="kv">
            <span>IBAN</span><span className="t-mono">{String(d.iban ?? "—")}</span>
            <span>{L("Банк", "Банк")}</span><span>{d.bank ?? "—"}</span>
            <span>{L("Өз шоты", "Собственный счёт")}</span><span>{yes(d.ownAccount, L)}</span>
          </div></Card>
          <Card pad={false} title={`${L("Құжаттар", "Документы")} · ${a.docs.length}`}>
            {a.docs.map((x) => <button key={x.id} className="li" style={{ width: "100%", border: 0, borderBottom: "1px solid var(--border)", background: "none", textAlign: "left" }} onClick={() => openDoc(x.id)}><FileText size={16} className="c3" /><div className="grow"><div className="t-s t-strong">{docKind[x.kind] ?? x.kind}</div><div className="t-cap c3">{x.file_name} · {Math.round(x.size / 1024)} КБ</div></div><span className="t-cap cb">{L("Ашу", "Открыть")}</span></button>)}
            {!a.docs.length && <div className="t-s c3" style={{ padding: 20 }}>{L("Құжат жоқ.", "Документов нет.")}</div>}
          </Card>
          {Array.isArray(d.gallery) && <Card title={L("Фото", "Фото")}><div className="row wrap" style={{ gap: 8 }}>{[d.logoUrl, d.coverUrl, ...(d.gallery as string[])].filter(Boolean).map((u) => <img key={String(u)} src={String(u)} alt="" style={{ width: 72, height: 72, objectFit: "cover", borderRadius: 10, border: "1px solid var(--border)" }} />)}</div></Card>}
        </div>
      </div>
      {dlg === "approve" && <ApproveDlg a={a} onClose={() => setDlg(null)} onDone={(vid) => { setDlg(null); done(); toast(L("Өтінім бекітілді", "Заявка одобрена")); nav(`/venues/${vid}`); }} />}
      {dlg === "return" && <ReturnDlg a={a} onClose={() => setDlg(null)} onDone={() => { setDlg(null); done(); }} />}
      <div className="t-cap c3">{L("Соңғы өзгеріс", "Последнее изменение")}: {a.submittedAt ? dayMonth(a.submittedAt) : "—"}</div>
    </>
  );
}

function ApproveDlg({ a, onClose, onDone }: { a: AppFull; onClose: () => void; onDone: (vid: string) => void }) {
  const L = useL();
  const [why, setWhy] = useState("");
  const { busy, run } = useAction();
  const need = !a.admission.ok;
  const go = () => run(async () => { const r = await Adm.approve(a.id, need ? why.trim() : undefined); onDone(r.venueId); });
  return (
    <Modal title={need ? L("Шартсыз бекіту", "Одобрить вопреки условиям") : L("Өтінімді бекіту", "Одобрить заявку")} onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>{L("Болдырмау", "Отмена")}</button><button className="btn primary" disabled={busy || (need && why.trim().length < 3)} onClick={go}>{L("Бекіту", "Одобрить")}</button></>}>
      <div className="t-s c2">{L("Мекеме жасалады, иесіне хабар барады. Ұсыныстарын қосып, сата бастайды.", "Будет создано заведение, владелец получит уведомление и сможет запускать предложения.")}</div>
      {need && <><div className="banner red t-s"><AlertTriangle size={16} />{L("Орындалмаған", "Не выполнено")}: {a.admission.checks.filter((c) => !c.ok).map((c) => c.label).join(", ")}</div>
        <Field label={L("Неге бәрібір бекітесіз? (журналға жазылады)", "Почему одобряете всё равно? (в журнал)")}><textarea rows={3} maxLength={200} value={why} onChange={(e) => setWhy(e.target.value)} autoFocus /></Field></>}
    </Modal>
  );
}

function ReturnDlg({ a, onClose, onDone }: { a: AppFull; onClose: () => void; onDone: () => void }) {
  const L = useL();
  const [st, setSt] = useState<"need_info" | "rejected">("need_info");
  const reasons = st === "need_info" ? [L("Құжат анық емес", "Документ нечитаемый"), L("IBAN сәйкес емес", "IBAN не совпадает"), L("Фото сапасыз", "Плохие фото"), L("Сипаттама толық емес", "Неполное описание")] : [L("Қабылдау шарттарына сай емес", "Не соответствует условиям"), L("Құжаттар жалған", "Документы недостоверны"), L("Санат қолдау көрмейді", "Категория не поддерживается")];
  const [reason, setReason] = useState(reasons[0]);
  const [note, setNote] = useState("");
  const { busy, run } = useAction();
  const go = () => run(async () => { await Adm.returnApp(a.id, st, reason, note.trim()); onDone(); }, st === "need_info" ? L("Түзетуге жіберілді", "Отправлено на доработку") : L("Қабылданбады", "Отклонено"));
  return (
    <Modal title={L("Өтінімді қайтару", "Вернуть заявку")} onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>{L("Болдырмау", "Отмена")}</button><button className={`btn ${st === "rejected" ? "danger" : "primary"}`} disabled={busy || reason.trim().length < 2} onClick={go}>{st === "need_info" ? L("Түзетуге жіберу", "На доработку") : L("Қабылдамау", "Отклонить")}</button></>}>
      <Seg value={st} onChange={(v) => { setSt(v); setReason((v === "need_info" ? [L("Құжат анық емес", "Документ нечитаемый")] : [L("Қабылдау шарттарына сай емес", "Не соответствует условиям")])[0]); }} items={[["need_info", L("Түзетуге", "На доработку")], ["rejected", L("Қабылдамау", "Отклонить")]]} />
      <div className="row wrap" style={{ gap: 6 }}>{reasons.map((r) => <button key={r} className={`btn s ${reason === r ? "primary" : "secondary"}`} onClick={() => setReason(r)}>{r}</button>)}</div>
      <Field label={L("Себебі (мекеме көреді)", "Причина (увидит заведение)")}><input maxLength={60} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <Field label={L("Толығырақ", "Подробнее")} hint={`${note.length}/400`}><textarea rows={3} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
    </Modal>
  );
}
