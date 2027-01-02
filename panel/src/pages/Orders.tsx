// Тапсырыстар (Figma 21): жаңа → қабылданды → дайын → берілді (клиенттің 4 таңбалы кодымен). 15 с сайын жаңарады.
import { useEffect, useState } from "react";
import { Bike, CalendarClock, Check, KeyRound, PackageCheck, X } from "lucide-react";
import { useL } from "../lib/i18n";
import { Card, Chip, Empty, Load, Modal, PageHead, Seg, Skeleton, useAction, useFocus } from "../components/ui";
import { dayMonth, hm, isToday, useCurrent, useData, V, type VOrder } from "../lib/venue";

type F = "all" | "sent" | "accepted" | "ready";
export default function Orders() {
  const L = useL();
  const cur = useCurrent()!;
  const q = useData(`orders:${cur.venue.id}`, () => V.orders(cur.venue.id));
  const [f, setF] = useState<F>("all");
  const focus = useFocus("o");
  const [code, setCode] = useState(false);
  const { busy, run } = useAction();
  useEffect(() => { const t = setInterval(() => void q.reload(), 15_000); return () => clearInterval(t); }, [q.reload]); // eslint-disable-line react-hooks/exhaustive-deps
  // «Келмеді» — тек уақыты өткен соң; «Дайын» — тек жоспар уақытына 2 сағат не одан аз қалғанда: әйтпесе клиентке «дайын» хабары ерте барып, бас тарту бұғатталады (#10)
  const late = (o: VOrder) => Date.now() >= (o.scheduledAt ? Date.parse(o.scheduledAt) : Date.parse(o.createdAt) + 15 * 60_000);
  const due = (o: VOrder) => !o.scheduledAt || Date.parse(o.scheduledAt) - Date.now() <= 2 * 3600_000;
  const mine = (o: VOrder) => (cur.branchId ? o.branchId === cur.branchId : cur.branches.length > 0 && cur.branches.some((b) => b.id === o.branchId));
  const status = (s: string) => s === "sent" ? <Chip tone="blue" dot>{L("Жаңа", "Новый")}</Chip> : s === "accepted" ? <Chip tone="amber" dot>{L("Дайындалуда", "Готовится")}</Chip> : s === "ready" ? <Chip tone="green" dot>{L("Дайын", "Готов")}</Chip> : <Chip>{s}</Chip>;
  const set = (o: VOrder, s: "accepted" | "ready" | "missed") => run(async () => { try { await V.setOrderStatus(o.id, s); } finally { await q.reload(); } }, s === "accepted" ? L("Қабылданды", "Принят") : s === "ready" ? L("Клиентке «дайын» деп хабарладық", "Клиенту сообщили «готов»") : L("Белгіленді", "Отмечено"));

  return (
    <>
      <PageHead title={L("Тапсырыстар", "Заказы")} sub={L("Ашық тапсырыстар мен алдағы жоспарлар", "Открытые заказы и предстоящие записи")}>
        <button className="btn primary" onClick={() => setCode(true)}><KeyRound size={16} />{L("Кодпен беру", "Выдать по коду")}</button>
      </PageHead>
      <Load q={q} skeleton={<div className="card"><Skeleton rows={6} /></div>}>{(all) => {
        const list = all.filter(mine);
        const n = (s: F) => (s === "all" ? list.length : list.filter((o) => o.status === s).length);
        const rows = f === "all" ? list : list.filter((o) => o.status === f);
        return (
          <>
            <Seg value={f} onChange={setF} items={[["all", `${L("Барлығы", "Все")} ${n("all")}`], ["sent", `${L("Жаңа", "Новые")} ${n("sent")}`], ["accepted", `${L("Дайындалуда", "Готовятся")} ${n("accepted")}`], ["ready", `${L("Дайын", "Готовы")} ${n("ready")}`]]} />
            <Card pad={false}>
              {rows.length ? rows.map((o) => (
                <div key={o.id} className="li wrap" {...focus(o.id)}>
                  <div className="t-mono" style={{ minWidth: 56 }}>№{o.no}</div>
                  <div className="grow" style={{ minWidth: 200 }}>
                    <div className="t-strong">{o.title.split(" · ")[0]}</div>
                    <div className="t-cap c3 row wrap" style={{ gap: 6 }}>{o.customer} · {o.branch}
                      {o.type === "plan" && o.scheduledAt && <span className="row" style={{ gap: 4 }}><CalendarClock size={12} />{isToday(o.scheduledAt) ? L("бүгін", "сегодня") : dayMonth(o.scheduledAt)}, {hm(o.scheduledAt)}</span>}
                      {o.courier && <span className="row" style={{ gap: 4 }}><Bike size={12} />{L("курьер", "курьер")}</span>}
                      {o.choice && Object.values(o.choice).length > 0 && <span>· {Object.values(o.choice).join(", ")}</span>}
                    </div>
                  </div>
                  {status(o.status)}
                  <div className="row">
                    {o.status === "sent" && <button className="btn primary s" disabled={busy} onClick={() => set(o, "accepted")}><Check size={14} />{L("Қабылдау", "Принять")}</button>}
                    {o.status === "accepted" && due(o) && <button className="btn primary s" disabled={busy} onClick={() => set(o, "ready")}><PackageCheck size={14} />{L("Дайын", "Готово")}</button>}
                    {o.status === "ready" && <button className="btn secondary s" onClick={() => setCode(true)}><KeyRound size={14} />{L("Беру", "Выдать")}</button>}
                    {late(o) && <button className="btn ghost s" disabled={busy} onClick={() => { if (confirm(L(`№${o.no} ${o.customer}: клиент келмеді ме? Бірлігі жұмсалады, кері қайтаруға болмайды.`, `№${o.no} ${o.customer}: клиент не пришёл? Единица спишется, отменить это нельзя.`))) void set(o, "missed"); }} title={L("Клиент келмеді", "Клиент не пришёл")}><X size={14} />{L("Келмеді", "Не пришёл")}</button>}
                  </div>
                </div>
              )) : <Empty title={L("Ашық тапсырыс жоқ", "Открытых заказов нет")} text={L("Клиент қосымшадан тапсырыс бергенде осында бірден шығады.", "Как только клиент оформит заказ в приложении, он появится здесь.")} />}
            </Card>
          </>
        );
      }}</Load>
      {code && <CodeModal vid={cur.venue.id} onClose={() => setCode(false)} onDone={() => { setCode(false); void q.reload(); }} />}
    </>
  );
}

function CodeModal({ vid, onClose, onDone }: { vid: string; onClose: () => void; onDone: () => void }) {
  const L = useL();
  const [v, setV] = useState("");
  const [ok, setOk] = useState<{ no: number; title: string; customer: string } | null>(null);
  const { busy, run } = useAction();
  const go = async () => { const r = await run(() => V.verify(v, vid)); if (r) setOk(r.order); };
  return (
    <Modal title={L("Тапсырысты беру", "Выдача заказа")} onClose={ok ? onDone : onClose}
      footer={ok ? <button className="btn primary" onClick={onDone}>{L("Дайын", "Готово")}</button> : <><button className="btn ghost" onClick={onClose}>{L("Болдырмау", "Отмена")}</button><button className="btn primary" disabled={busy || v.length !== 4} onClick={go}>{L("Растау", "Подтвердить")}</button></>}>
      {ok ? (
        <div className="banner green"><Check size={18} /><div className="t-s"><b>№{ok.no} {L("берілді", "выдан")}</b><div>{ok.title.split(" · ")[0]} · {ok.customer}</div></div></div>
      ) : (
        <>
          <div className="c2 t-s">{L("Клиент айтқан 4 таңбалы кодты енгізіңіз.", "Введите 4-значный код, который назовёт клиент.")}</div>
          <div className="input"><input autoFocus inputMode="numeric" maxLength={4} value={v} onChange={(e) => setV(e.target.value.replace(/\D/g, "").slice(0, 4))} onKeyDown={(e) => e.key === "Enter" && v.length === 4 && go()}
            style={{ fontFamily: "var(--mono)", fontSize: 28, letterSpacing: "0.5em", textAlign: "center" }} aria-label={L("Код", "Код")} /></div>
        </>
      )}
    </Modal>
  );
}
