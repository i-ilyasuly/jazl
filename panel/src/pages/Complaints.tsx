// Шағымдар (Figma 22): 24 сағатта шешу — бірлікті қайтару не себебін жазып бас тарту.
import { useState } from "react";
import { Clock, ShieldCheck } from "lucide-react";
import { reasonText, useL } from "../lib/i18n";
import { Avatar, Card, Chip, Empty, Load, Modal, PageHead, Seg, Skeleton, toneOf, useAction, useFocus } from "../components/ui";
import { money, useComplaintHours, useCurrent, useData, V, when, type Complaint } from "../lib/venue";

export default function Complaints() {
  const L = useL();
  const vid = useCurrent()!.venue.id;
  const complaintHours = useComplaintHours();
  const q = useData(`compl:${vid}`, () => V.complaints(vid));
  const [f, setF] = useState<"new" | "done">("new");
  const focus = useFocus("c");
  const [act, setAct] = useState<{ c: Complaint; a: "refund" | "reject" } | null>(null);
  return (
    <>
      <PageHead title={L("Шағымдар", "Жалобы")} sub={L(`Жаңа шағымға ${complaintHours} сағат ішінде жауап беріңіз — әйтпесе Medeo өзі шешеді.`, `Ответьте на новую жалобу в течение ${complaintHours} часов — иначе решение примет Medeo.`)} />
      <Load q={q} skeleton={<div className="card"><Skeleton rows={6} /></div>}>{(all) => {
        const neu = all.filter((c) => c.status === "new");
        const rows = f === "new" ? neu : all.filter((c) => c.status !== "new");
        return (
          <>
            <Seg value={f} onChange={setF} items={[["new", `${L("Жаңа", "Новые")} ${neu.length}`], ["done", L("Шешілген", "Решённые")]]} />
            <Card pad={false}>{rows.length ? rows.map((c) => {
              const hrs = Math.max(0, Math.round((new Date(c.dueAt).getTime() - Date.now()) / 3600_000));
              return (
                <div key={c.id} className="li" {...focus(c.id, { alignItems: "flex-start" })}>
                  <Avatar name={c.customer} tone={toneOf(c.customer)} />
                  <div className="grow col" style={{ gap: 6 }}>
                    <div className="row wrap"><b className="t-s">{c.customer}</b><span className="t-cap c3">{when(c.at)}</span><Chip>{c.offer}</Chip>{c.reason && <Chip tone="amber">{reasonText(c.reason, L)}</Chip>}</div>
                    <div className="t-s">{c.text}</div>
                    <div className="t-cap c3">{c.usedAt ? L(`Қолданылған: ${when(c.usedAt)} · ${c.units} бірлік · ${money(c.amount)}`, `Использовано: ${when(c.usedAt)} · ${c.units} ед. · ${money(c.amount)}`) : `${c.units} ${L("бірлік", "ед.")} · ${money(c.amount)}`}</div>
                    {c.reply && <div className="t-s" style={{ background: "var(--bg-subtle)", borderRadius: 10, padding: "8px 12px" }}>{c.reply}</div>}
                    {c.status === "new" ? (
                      <div className="row wrap">
                        {c.usedAt ? <button className="btn primary s" onClick={() => setAct({ c, a: "refund" })}>{L("Бірлікті қайтару", "Вернуть единицу")}</button>
                          : c.reason === "refused" ? <Chip tone="blue">{L("Бірлік шегерілмеген · мерзім +7 күн", "Единица не списывалась · срок +7 дн.")}</Chip> : null}
                        <button className="btn secondary s" onClick={() => setAct({ c, a: "reject" })}>{L("Бас тарту", "Отказать")}</button>
                        <span className={`t-cap row ${hrs < 6 ? "cr" : "c3"}`} style={{ gap: 4 }}><Clock size={12} />{L(`${hrs} сағ қалды`, `осталось ${hrs} ч`)}</span>
                      </div>
                    ) : <div>{c.status === "refunded" ? <Chip tone="green">{L("Қайтарылды", "Возвращено")}</Chip> : <Chip tone="red">{L("Бас тартылды", "Отказано")}</Chip>}</div>}
                  </div>
                </div>
              );
            }) : <Empty icon={<ShieldCheck size={20} />} title={f === "new" ? L("Жаңа шағым жоқ", "Новых жалоб нет") : L("Шешілген шағым жоқ", "Решённых жалоб нет")} />}</Card>
          </>
        );
      }}</Load>
      {act && <Resolve vid={vid} {...act} onClose={() => setAct(null)} onDone={() => { setAct(null); void q.reload(); }} />}
    </>
  );
}

function Resolve({ vid, c, a, onClose, onDone }: { vid: string; c: Complaint; a: "refund" | "reject"; onClose: () => void; onDone: () => void }) {
  const L = useL();
  const [reply, setReply] = useState("");
  const { busy, run } = useAction();
  const go = async () => { const r = await run(() => V.resolve(vid, c.id, a, reply.trim()), a === "refund" ? L("Бірлік клиентке қайтарылды", "Единица возвращена клиенту") : L("Жауап жіберілді", "Ответ отправлен")); if (r) onDone(); };
  return (
    <Modal title={a === "refund" ? L("Бірлікті қайтару", "Вернуть единицу") : L("Шағымнан бас тарту", "Отказать по жалобе")} onClose={onClose}
      footer={<><button className="btn ghost" onClick={onClose}>{L("Болдырмау", "Отмена")}</button><button className={`btn ${a === "refund" ? "primary" : "danger"}`} disabled={busy || (a === "reject" && reply.trim().length < 3)} onClick={go}>{a === "refund" ? L("Қайтару", "Вернуть") : L("Бас тарту", "Отказать")}</button></>}>
      <div className="t-s c2">{a === "refund" ? L(`${c.units} бірлік ${c.customer} пакетіне қайтады.`, `${c.units} ед. вернётся в пакет клиента ${c.customer}.`) : L("Клиент себебін көреді. Әділ әрі сыпайы жазыңыз.", "Клиент увидит причину. Напишите честно и вежливо.")}</div>
      <label className="field"><span>{a === "refund" ? L("Клиентке жауап (міндетті емес)", "Ответ клиенту (необязательно)") : L("Себебі", "Причина")}</span><div className="input"><textarea rows={3} maxLength={300} value={reply} onChange={(e) => setReply(e.target.value)} /></div></label>
    </Modal>
  );
}
