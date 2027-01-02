// Шағым ісі (Figma 45:695 · partialPin 45:1234): мән-жайы, клиент тарихы, қолдану; шешім: клиент пайдасына / мекеме пайдасына / жартылай (платформа есебінен).
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { reasonText, useL } from "../lib/i18n";
import { Adm, type ComplaintFull } from "../lib/adm";
import { dropCache, mask, money, useData, when } from "../lib/data";
import { Card, Chip, Field, Load, Modal, PageSkeleton, useAction } from "../components/ui";

export default function ComplaintPage() {
  const L = useL(); const { id = "" } = useParams();
  const q = useData(`complaint:${id}`, () => Adm.complaint(id));
  return (
    <>
      <Link to="/complaints" className="btn ghost s" style={{ alignSelf: "flex-start", marginLeft: -8 }}><ArrowLeft size={14} />{L("Шағымдар", "Жалобы")}</Link>
      <Load q={q} skeleton={<PageSkeleton />}>{(c) => <View c={c} reload={() => { dropCache("complaints:"); dropCache("attention"); return q.reload(); }} />}</Load>
    </>
  );
}

type Side = "client" | "venue" | "partial";
function View({ c, reload }: { c: ComplaintFull; reload: () => void }) {
  const L = useL();
  const [side, setSide] = useState<Side | null>(null);
  const open = c.status === "new" || (c.status === "rejected" && !c.byAdmin);
  const st: Record<string, [string, "red" | "amber" | "green" | undefined]> = { new: [L("Жаңа", "Новая"), "red"], rejected: [c.byAdmin ? L("Мекеме пайдасына", "В пользу заведения") : L("Мекеме қайтармады", "Заведение отказало"), "amber"], refunded: [L("Қайтарылды", "Возвращено"), "green"] };
  const s = st[c.status] ?? [c.status, undefined];
  return (
    <>
      <div className="phead"><div className="ttl"><div className="row wrap"><h1 className="t-page">{L("Шағым", "Жалоба")} №{c.no}</h1><Chip tone={s[1]} dot>{s[0]}</Chip></div><div className="c2">{reasonText(c.reason, L)} · {when(c.at)}</div></div></div>
      <div className="grid side-r-wide">
        <div className="col" style={{ gap: 20 }}>
          <Card title={L("Клиенттің сөзі", "Слова клиента")}><div className="t-s" style={{ whiteSpace: "pre-wrap" }}>{c.text || <span className="c3">{L("Мәтін жоқ", "Без текста")}</span>}</div></Card>
          {c.reply && <Card title={c.byAdmin ? L("Medeo жауабы", "Ответ Medeo") : L("Мекеме жауабы", "Ответ заведения")}><div className="t-s" style={{ whiteSpace: "pre-wrap" }}>{c.reply}</div>{c.decidedAt && <div className="t-cap c3">{when(c.decidedAt)}</div>}</Card>}
          {open && <Card title={L("Шешім", "Решение")}>
            <div className="grid g3" style={{ gap: 12 }}>
              <button className="card" style={{ padding: 16, textAlign: "left", opacity: c.usedAt ? 1 : 0.55 }} disabled={!c.usedAt} onClick={() => setSide("client")}><div className="t-card">{L("Клиент пайдасына", "В пользу клиента")}</div><div className="t-cap c3">{c.usedAt ? L(`Бірлік оралады, ${money(c.amount)} мекемеден ұсталады`, `Единица вернётся, ${money(c.amount)} удержится у заведения`) : L("Қолдану жоқ — бірлік қайтарылмайды", "Нет использования — единица не возвращается")}</div></button>
              <button className="card" style={{ padding: 16, textAlign: "left" }} onClick={() => setSide("partial")}><div className="t-card">{L("Жартылай", "Частично")}</div><div className="t-cap c3">{L("Бірлік оралады, шығынды Medeo көтереді", "Единица вернётся, расход несёт Medeo")}</div></button>
              <button className="card" style={{ padding: 16, textAlign: "left" }} onClick={() => setSide("venue")}><div className="t-card">{L("Мекеме пайдасына", "В пользу заведения")}</div><div className="t-cap c3">{L("Шағым жабылады, бірлік қайтпайды", "Жалоба закрывается без возврата")}</div></button>
            </div>
          </Card>}
        </div>
        <div className="col" style={{ gap: 20 }}>
          <Card title={L("Іс", "Дело")}><div className="kv">
            <span>{L("Клиент", "Клиент")}</span><span>{mask(c.customer)} {c.firstComplaint ? <Chip tone="green">{L("алғашқы шағым", "первая жалоба")}</Chip> : <Chip tone="amber">{L("қайталанған", "повторная")}</Chip>}</span>
            <span>{L("Клиент пакеттері", "Пакетов у клиента")}</span><span>{c.clientPacks}</span>
            <span>{L("Мекеме", "Заведение")}</span><span><Link to={`/venues/${c.venueId}`} className="cb">{c.venue}</Link></span>
            <span>{L("Ұсыныс", "Предложение")}</span><span>{c.offer}</span>
            <span>{L("Қолданылды", "Использовано")}</span><span>{c.usedAt ? when(c.usedAt) : "—"} · {c.units} {L("бірлік", "ед.")}</span>
            <span>{L("Кассир", "Кассир")}</span><span>{c.cashier ? mask(c.cashier) : "—"}</span>
            <span>{L("Сома", "Сумма")}</span><span>{money(c.amount)}</span>
          </div><Link to={`/clients/${c.packId}`} className="btn secondary s" style={{ alignSelf: "flex-start" }}>{L("Пакетті ашу", "Открыть пакет")}</Link></Card>
        </div>
      </div>
      {side && <DecideDlg c={c} side={side} onClose={() => setSide(null)} onDone={() => { setSide(null); reload(); }} />}
    </>
  );
}

function DecideDlg({ c, side, onClose, onDone }: { c: ComplaintFull; side: Side; onClose: () => void; onDone: () => void }) {
  const L = useL();
  const t = { client: L("Клиент пайдасына шешу", "Решить в пользу клиента"), venue: L("Мекеме пайдасына шешу", "Решить в пользу заведения"), partial: L("Жартылай шешу", "Решить частично") }[side];
  const [reply, setReply] = useState(side === "venue" ? "" : L("Кешіріңіз, бірлік пакетіңізге қайтарылды.", "Извините, единица возвращена в ваш пакет."));
  const { busy, run } = useAction();
  const go = () => run(async () => { await Adm.decide(c.id, side, reply.trim()); onDone(); }, L("Шешім жіберілді", "Решение отправлено"));
  return (
    <Modal title={t} onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>{L("Болдырмау", "Отмена")}</button><button className={`btn ${side === "venue" ? "danger" : "primary"}`} disabled={busy || reply.trim().length < 3} onClick={go}>{L("Шешу", "Решить")}</button></>}>
      <Field label={L("Клиентке жауап (Сіз деп жазыңыз)", "Ответ клиенту")} hint={`${reply.length}/400`}><textarea rows={4} maxLength={400} value={reply} onChange={(e) => setReply(e.target.value)} autoFocus /></Field>
    </Modal>
  );
}
