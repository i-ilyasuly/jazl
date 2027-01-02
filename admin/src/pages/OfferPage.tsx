// Ұсынысты тексеру (Figma 35:512): тексеру парағы, клиент көретін мәтін мен фото, бекіту / түзету сұрау / қайтару / тоқтату (PIN).
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Check, CircleHelp, Pause, Play, X } from "lucide-react";
import { useL } from "../lib/i18n";
import { ApiError } from "../lib/api";
import { Adm, type OfferFull } from "../lib/adm";
import { dropCache, money, num, useData, when } from "../lib/data";
import { Card, Field, Load, Modal, PageSkeleton, PinConfirm, Toggle, useAction, useToast } from "../components/ui";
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
  const sizes = o.sizes?.length ? o.sizes : o.client?.sizes?.length ? o.client.sizes : [{ units: o.units, price: o.price }];
  const det = (o.client?.details ?? {}) as Record<string, unknown>;
  const rules = (o.client?.rules ?? {}) as {
    offPeak?: { days?: number[]; from?: string; to?: string; pct?: number } | null;
    planOnly?: boolean; preorder?: boolean; extend?: boolean;
    branches?: string[] | null; monthlyLimit?: number | null; perUserLimit?: number | null; saleUntil?: string | null;
  };
  const choices = Array.isArray(det.choices) ? det.choices as { title?: string; titleRu?: string; items?: string[] }[] : [];
  const str = (k: string) => (typeof det[k] === "string" && (det[k] as string).trim() ? (det[k] as string).trim() : null);
  const strList = (k: string) => {
    const v = det[k];
    if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean).join(", ");
    return typeof v === "string" && v.trim() ? v.trim() : null;
  };
  const branchNames = rules.branches?.length
    ? rules.branches.map((bid) => o.venueBranches?.find((b) => b.id === bid)?.address ?? bid).join(" · ")
    : L("Барлық филиалда", "Во всех филиалах");
  const discOf = (units: number, price: number) => (o.regularUnitPrice > 0 && units > 0 ? Math.round((1 - price / (units * o.regularUnitPrice)) * 100) : 0);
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
          {sizes.length > 1 && (
            <Card pad={false} title={L("Барлық өлшемдер", "Все объёмы")}>
              <div style={{ overflowX: "auto" }}><table className="table">
                <thead><tr><th>{L("Бірлік", "Единиц")}</th><th className="num">{L("Баға", "Цена")}</th><th className="num">{L("Бөлек", "Отдельно")}</th><th className="num">{L("1 бірлік", "За 1 ед.")}</th><th className="num">{L("Жеңілдік", "Скидка")}</th></tr></thead>
                <tbody>{sizes.map((sz) => {
                  const d = discOf(sz.units, sz.price);
                  return <tr key={sz.units}><td>{sz.units} {o.unitName}</td><td className="num">{money(sz.price)}</td><td className="num c3">{money(sz.units * o.regularUnitPrice)}</td><td className="num">{money(Math.round(sz.price / Math.max(1, sz.units)))}</td><td className={`num ${d < 10 ? "cr" : "cg"}`}>{d}%</td></tr>;
                })}</tbody>
              </table></div>
            </Card>
          )}
          <Card title={L("Клиент көретін мәтін", "Что увидит клиент")}>
            {(o.client?.titleRu || o.client?.titleEn) && (
              <div className="kv">
                {o.client?.titleRu && <><span>{L("Атауы (RU)", "Название (RU)")}</span><span>{o.client.titleRu}</span></>}
                {o.client?.titleEn && <><span>{L("Атауы (EN)", "Название (EN)")}</span><span>{o.client.titleEn}</span></>}
              </div>
            )}
            <div className="t-s" style={{ whiteSpace: "pre-wrap" }}>{o.about || <span className="c3">{L("Сипаттама жоқ", "Нет описания")}</span>}</div>
            {str("aboutRu") && <div className="t-s c2" style={{ whiteSpace: "pre-wrap" }}><b>RU:</b> {str("aboutRu")}</div>}
            {str("aboutEn") && <div className="t-s c2" style={{ whiteSpace: "pre-wrap" }}><b>EN:</b> {str("aboutEn")}</div>}
            {!!o.photosList?.length && <div className="row wrap" style={{ gap: 8 }}>{o.photosList.map((u) => <a key={u} href={u} target="_blank" rel="noopener noreferrer"><img src={u} alt="" style={{ width: 120, height: 90, objectFit: "cover", borderRadius: 10, border: "1px solid var(--border)" }} /></a>)}</div>}
            <div className="kv">
              <span>{L("Мерзімі", "Срок")}</span><span>{o.validDays} {L("күн", "дн.")}</span>
              <span>{L("Бөлек бірлік бағасы", "Цена единицы отдельно")}</span><span>{money(o.regularUnitPrice)}</span>
              {str("composition") && <><span>{L("Не кіреді", "Что входит")}</span><span>{str("composition")}{str("compositionRu") ? ` · RU: ${str("compositionRu")}` : ""}{str("compositionEn") ? ` · EN: ${str("compositionEn")}` : ""}</span></>}
              {strList("excludes") && <><span>{L("Не кірмейді", "Что не входит")}</span><span>{strList("excludes")}{strList("excludesRu") ? ` · RU: ${strList("excludesRu")}` : ""}{strList("excludesEn") ? ` · EN: ${strList("excludesEn")}` : ""}</span></>}
              {str("bonus") && <><span>{L("Сыйлық", "Подарок")}</span><span>{str("bonus")}{str("bonusRu") ? ` · RU: ${str("bonusRu")}` : ""}{str("bonusEn") ? ` · EN: ${str("bonusEn")}` : ""}</span></>}
              {str("perk") && <><span>{L("Артықшылық", "Привилегия")}</span><span>{str("perk")}{str("perkRu") ? ` · RU: ${str("perkRu")}` : ""}{str("perkEn") ? ` · EN: ${str("perkEn")}` : ""}</span></>}
              {choices.length > 0 && <><span>{L("Таңдаулар", "Выборы")}</span><span>{choices.map((ch) => `${ch.title ?? ""}: ${(ch.items ?? []).join(", ")}`).join(" | ")}</span></>}
              <span>{L("Филиалдар", "Филиалы")}</span><span>{branchNames}</span>
              {rules.planOnly && <><span>{L("Тек жоспар", "Только по записи")}</span><span>{L("Иә", "Да")}</span></>}
              {rules.offPeak?.pct && <><span>{L("Бос сағат", "Тихие часы")}</span><span>−{rules.offPeak.pct}% · {rules.offPeak.from ?? ""}–{rules.offPeak.to ?? ""}</span></>}
              {(rules.monthlyLimit || o.client?.limit?.monthly) && <><span>{L("Айлық шек", "Лимит в месяц")}</span><span>{rules.monthlyLimit ?? o.client?.limit?.monthly}</span></>}
              {(rules.perUserLimit || o.client?.limit?.perUser) && <><span>{L("Бір адамға", "На одного")}</span><span>{rules.perUserLimit ?? o.client?.limit?.perUser}</span></>}
              {(rules.saleUntil || o.client?.saleUntil) && <><span>{L("Сатылым соңы", "Окончание продаж")}</span><span>{rules.saleUntil ?? o.client?.saleUntil}</span></>}
            </div>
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
