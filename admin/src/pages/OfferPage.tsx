// Ұсынысты тексеру (Figma 35:512): тексеру парағы, клиент көретін мәтін мен фото, бекіту / түзету сұрау / қайтару / тоқтату (PIN).
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Check, CircleHelp, Pause, Play, X } from "lucide-react";
import { useL } from "../i18n";
import { ApiError } from "../api";
import { Adm, type OfferFull } from "../adm";
import { dropCache, money, num, useData, when } from "../data";
import { Card, Field, Load, Modal, PageSkeleton, PinConfirm, Toggle, useAction, useToast } from "../ui";
import { offerChip } from "./Offers";

export default function OfferPage() {
  const L = useL(); const { id = "" } = useParams();
  const q = useData(`offer:${id}`, () => Adm.offer(id));
  return (
    <>
      <Link to="/offers" className="btn ghost s" style={{ alignSelf: "flex-start", marginLeft: -8 }}><ArrowLeft size={14} />{L("Ұсыныстар", "Предложения")}</Link>
      <Load q={q} skeleton={<PageSkeleton />}>{(o) => <View o={o} reload={() => { dropCache("offers:"); dropCache("attention"); return q.reload(); }} />}</Load>
    </>
  );
}

function View({ o, reload }: { o: OfferFull; reload: () => void }) {
  const L = useL(); const nav = useNavigate(); const toast = useToast();
  const [dlg, setDlg] = useState<null | "fix" | "stop" | "resume">(null);
  const { busy, run } = useAction();
  const approve = () => run(async () => { await Adm.approveOffer(o.id); await reload(); nav("/offers"); }, L("Ұсыныс бекітілді", "Предложение одобрено"));
  const fails = o.checks.filter((c) => c.s === "fail").length;
  return (
    <>
      <div className="phead">
        <div className="ttl"><div className="row wrap"><h1 className="t-page">{o.title}</h1>{offerChip(o.status, L)}</div><div className="c2"><Link to={`/venues/${o.venueId}`} className="cb">{o.venue}</Link> · {o.kindName} · {when(o.createdAt)}</div></div>
        <div className="row wrap">
          {o.status === "review" && <><button className="btn secondary" onClick={() => setDlg("fix")}>{L("Түзету сұрау", "Запросить правку")}</button><button className="btn primary" disabled={busy} onClick={approve}><Check size={15} />{L("Бекіту", "Одобрить")}</button></>}
          {o.status === "active" && <button className="btn danger" onClick={() => setDlg("stop")}><Pause size={15} />{L("Тоқтату", "Остановить")}</button>}
          {o.status === "paused" && <button className="btn primary" onClick={() => setDlg("resume")}><Play size={15} />{L("Қайта қосу", "Возобновить")}</button>}
        </div>
      </div>
      {o.reviewNote && <div className="banner amber t-s"><AlertTriangle size={16} />{L("Соңғы ескерту", "Последнее замечание")}: {o.reviewNote.text}</div>}
      <div className="grid side-r-wide">
        <div className="col" style={{ gap: 20 }}>
          <div className="card stats">
            <div><span className="t-label">{L("Баға", "Цена")}</span><span className="t-num">{money(o.price)}</span><span className="t-cap c3">{L("бөлек", "отдельно")} {money(o.regular)}</span></div>
            <div><span className="t-label">{L("Жеңілдік", "Скидка")}</span><span className={`t-num ${o.discount < 10 ? "cr" : "cg"}`}>{o.discount}%</span></div>
            <div><span className="t-label">{L("Бірлік", "Единица")}</span><span className="t-num">{money(o.unitPrice)}</span><span className="t-cap c3">{o.units} {o.unitName}</span></div>
            <div><span className="t-label">{L("Сатылды", "Продано")}</span><span className="t-num">{num(o.sold)}</span></div>
          </div>
          <Card title={L("Клиент көретін мәтін", "Что увидит клиент")}>
            <div className="t-s" style={{ whiteSpace: "pre-wrap" }}>{o.about || <span className="c3">{L("Сипаттама жоқ", "Нет описания")}</span>}</div>
            {!!o.photosList?.length && <div className="row wrap" style={{ gap: 8 }}>{o.photosList.map((u) => <a key={u} href={u} target="_blank" rel="noopener noreferrer"><img src={u} alt="" style={{ width: 120, height: 90, objectFit: "cover", borderRadius: 10, border: "1px solid var(--border)" }} /></a>)}</div>}
            <div className="kv"><span>{L("Мерзімі", "Срок")}</span><span>{o.validDays} {L("күн", "дн.")}</span><span>{L("Бөлек бірлік бағасы", "Цена единицы отдельно")}</span><span>{money(o.regularUnitPrice)}</span></div>
          </Card>
        </div>
        <Card title={L("Тексеру парағы", "Чек-лист")} extra={<span className={`t-cap ${fails ? "cr" : "cg"}`}>{fails ? L(`${fails} сәйкессіздік`, `${fails} несоответствий`) : L("бәрі дұрыс", "всё верно")}</span>}>
          {o.checks.map((c) => <div key={c.t} className="chk">{c.s === "ok" ? <Check size={16} className="cg" /> : c.s === "fail" ? <X size={16} className="cr" /> : <CircleHelp size={16} className="ca" />}<div className="grow"><div className="t-s t-strong">{c.t}</div><div className="t-cap c3">{c.sub}</div></div></div>)}
        </Card>
      </div>
      {dlg === "fix" && <FixDlg o={o} onClose={() => setDlg(null)} onDone={() => { setDlg(null); void reload(); nav("/offers"); }} />}
      {dlg === "stop" && <StopDlg o={o} onClose={() => setDlg(null)} onDone={() => { setDlg(null); toast(L("Ұсыныс тоқтатылды", "Предложение остановлено")); void reload(); }} />}
      {dlg === "resume" && <ResumeDlg o={o} onClose={() => setDlg(null)} onDone={() => { setDlg(null); toast(L("Ұсыныс қайта қосылды", "Предложение возобновлено")); void reload(); }} />}
    </>
  );
}

function FixDlg({ o, onClose, onDone }: { o: OfferFull; onClose: () => void; onDone: () => void }) {
  const L = useL();
  const fields: [string, string][] = [["price", L("Баға", "Цена")], ["discount", L("Жеңілдік", "Скидка")], ["photo", L("Фото", "Фото")], ["about", L("Сипаттама", "Описание")], ["other", L("Басқа", "Другое")]];
  const [field, setField] = useState(o.checks.find((c) => c.s === "fail")?.t.includes("Фото") ? "photo" : "discount");
  const [text, setText] = useState(""); const [reject, setReject] = useState(false);
  const { busy, run } = useAction();
  const go = () => run(async () => { await Adm.fixOffer(o.id, field, text.trim(), reject); onDone(); }, reject ? L("Ұсыныс қайтарылды", "Предложение отклонено") : L("Түзету сұралды", "Правка запрошена"));
  return (
    <Modal title={L("Түзету сұрау", "Запросить правку")} onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>{L("Болдырмау", "Отмена")}</button><button className={`btn ${reject ? "danger" : "primary"}`} disabled={busy || text.trim().length < 3} onClick={go}>{reject ? L("Қайтару", "Отклонить") : L("Жіберу", "Отправить")}</button></>}>
      <div className="row wrap" style={{ gap: 6 }}>{fields.map(([k, t]) => <button key={k} className={`btn s ${field === k ? "primary" : "secondary"}`} onClick={() => setField(k)}>{t}</button>)}</div>
      <Field label={L("Мекемеге не түзету керек", "Что исправить заведению")} hint={`${text.length}/300`}><textarea rows={4} maxLength={300} value={text} onChange={(e) => setText(e.target.value)} autoFocus /></Field>
      <div className="row"><span className="grow t-s">{L("Мүлде қайтару (түзетуге емес)", "Отклонить совсем (не на правку)")}</span><Toggle on={reject} onChange={setReject} label={L("Қайтару", "Отклонить")} /></div>
    </Modal>
  );
}
function StopDlg({ o, onClose, onDone }: { o: OfferFull; onClose: () => void; onDone: () => void }) {
  const L = useL();
  const [reason, setReason] = useState("");
  return (
    <PinConfirm danger title={L("Ұсынысты тоқтату", "Остановить предложение")} cta={L("Тоқтату", "Остановить")} text={L("Жаңа сатылым тоқтайды. Сатылған пакеттер жарамды. Себебі мекемеге барады.", "Новые продажи остановятся. Проданные пакеты действуют. Причину получит заведение.")} onClose={onClose}
      onConfirm={async (pin) => { if (reason.trim().length < 3) throw new ApiError(400, "reason_required"); await Adm.stopOffer(o.id, reason.trim(), pin); onDone(); }}>
      <Field label={L("Себебі", "Причина")}><input maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
    </PinConfirm>
  );
}
function ResumeDlg({ o, onClose, onDone }: { o: OfferFull; onClose: () => void; onDone: () => void }) {
  const L = useL();
  return (
    <PinConfirm title={L("Ұсынысты қайта қосу", "Возобновить предложение")} cta={L("Қайта қосу", "Возобновить")} text={L("Ұсыныс каталогқа қайта оралады және сатылым ашылады.", "Предложение вернётся в каталог и продажи откроются.")} onClose={onClose}
      onConfirm={async (pin) => { await Adm.resumeOffer(o.id, pin); onDone(); }} />
  );
}
