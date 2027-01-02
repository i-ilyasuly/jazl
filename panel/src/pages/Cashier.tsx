// Касса QR (Figma 25): филиал → ұсыныс → бірлік саны (+ қосымша сома) → QR. Клиент сканерлегенше 2 с сайын тексереміз.
import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { CheckCircle2, Clock, Minus, Plus, QrCode, RotateCcw, X } from "lucide-react";
import { ApiError } from "../lib/api";
import { useL } from "../lib/i18n";
import { Card, Empty, Load, PageHead, Skeleton, useAction } from "../components/ui";
import { clearCache, dayMonth, hm, loadStaff, money, useCurrent, useData, V, type Paid, type QrState, type VOffer } from "../lib/venue";

type Sess = { id: string; offer: VOffer; units: number; extra: number; branchId: string };

export default function Cashier() {
  const L = useL();
  const cur = useCurrent()!;
  const vid = cur.venue.id;
  const offers = useData(`offers:${vid}`, () => V.offers(vid));
  const branches = cur.branchId ? cur.branches.filter((b) => b.id === cur.branchId) : cur.branches;
  const [branchId, setBranch] = useState(cur.branchId ?? branches[0]?.id ?? "");
  const [offerId, setOffer] = useState("");
  const [units, setUnits] = useState(1);
  const [extra, setExtra] = useState("");
  const [sess, setSess] = useState<Sess | null>(null);
  const [paid, setPaid] = useState<Paid | null>(null);
  const { busy, run } = useAction();

  const start = async (o: VOffer) => {
    const r = await run(() => V.qr(branchId, o.id, units, Number(extra) || 0));
    if (r) { setSess({ id: r.id, offer: o, units, extra: Number(extra) || 0, branchId }); setPaid(null); }
  };
  const reset = () => { setSess(null); setPaid(null); setUnits(1); setExtra(""); };

  return (
    <>
      <PageHead title={L("Касса QR", "QR кассы")} sub={L("Клиент Medeo қосымшасындағы сканермен оқиды — бірлік пакеттен шегеріледі.", "Клиент сканирует QR в приложении Medeo — единицы списываются с пакета.")} />
      <div className="grid side-r-wide">
        <Card title={L("Төлем жасау", "Новое списание")}>
          {!branches.length ? <Empty title={L("Филиал жоқ", "Нет филиалов")} text={L("Алдымен филиал қосыңыз.", "Сначала добавьте филиал.")} /> : <>
            {branches.length > 1 && (
              <label className="field"><span>{L("Филиал", "Филиал")}</span><div className="input"><select value={branchId} onChange={(e) => setBranch(e.target.value)} disabled={!!sess}>{branches.map((b) => <option key={b.id} value={b.id}>{b.address}</option>)}</select></div></label>
            )}
            <div className="field"><span>{L("Клиенттің пакеті", "Пакет клиента")}</span>
              <Load q={offers} skeleton={<Skeleton rows={3} />}>{(list) => {
                const act = list.filter((o) => (o.status === "active" || o.status === "paused" || (o.status === "ended" && (o.activePacks ?? 0) > 0)) && (!o.branches?.length || !branchId || o.branches.includes(branchId)));
                return act.length ? (
                  <div className="col" style={{ gap: 8 }}>{act.map((o) => (
                    <button key={o.id} disabled={!!sess} onClick={() => setOffer(o.id)} className="row" style={{ padding: 12, borderRadius: 12, textAlign: "left", background: offerId === o.id ? "var(--blue-soft)" : "var(--bg-surface)", border: `1px solid ${offerId === o.id ? "var(--blue)" : "var(--border)"}` }}>
                      <div className="avatar" style={{ borderRadius: 10 }}>{o.photo ? <img src={o.photo} alt="" /> : <QrCode size={16} />}</div>
                      <div className="grow"><div className="t-strong t-s">{o.title}</div><div className="t-cap c3">{o.unitPrice != null ? `${money(o.unitPrice)} / ${o.unitName}` : o.unitName}{o.status === "ended" ? ` · ${L("Аяқталған · белсенді пакеті бар", "Завершено · есть активные пакеты")}` : o.status === "paused" ? ` · ${L("Паузада", "На паузе")}` : ""}</div></div>
                    </button>
                  ))}</div>
                ) : <div className="t-s c3">{L("Белсенді ұсыныс жоқ.", "Нет активных предложений.")}</div>;
              }}</Load>
            </div>
            <div className="row wrap" style={{ gap: 16 }}>
              <div className="field"><span>{L("Бірлік саны", "Количество единиц")}</span>
                <div className="row"><button className="iconbtn" disabled={units <= 1 || !!sess} onClick={() => setUnits(units - 1)} aria-label="−"><Minus size={16} /></button><span className="t-num" style={{ minWidth: 32, textAlign: "center" }}>{units}</span><button className="iconbtn" disabled={units >= 20 || !!sess} onClick={() => setUnits(units + 1)} aria-label="+"><Plus size={16} /></button></div>
              </div>
              <label className="field grow"><span>{L("Қосымша сома, ₸ (міндетті емес)", "Доплата, ₸ (необязательно)")}</span><div className="input"><input inputMode="numeric" value={extra} disabled={!!sess} onChange={(e) => setExtra(e.target.value.replace(/\D/g, "").slice(0, 7))} placeholder="0" /></div></label>
            </div>
            <button className="btn primary block" disabled={busy || !!sess || !offerId || !branchId} onClick={() => { const o = offers.data?.find((x) => x.id === offerId); if (o) void start(o); }}><QrCode size={16} />{L("QR жасау", "Создать QR")}</button>
          </>}
        </Card>
        <Card title={L("Клиентке көрсетіңіз", "Покажите клиенту")}>
          {paid ? <PaidView p={paid} onNext={reset} /> : sess ? <QrView key={sess.id} s={sess} onPaid={setPaid} onCancel={reset} onAgain={() => start(sess.offer)} /> : (
            <Empty icon={<QrCode size={20} />} title={L("QR осында шығады", "QR появится здесь")} text={L("Пакет пен бірлік санын таңдап, «QR жасау» басыңыз.", "Выберите пакет и количество, нажмите «Создать QR».")} />
          )}
        </Card>
      </div>
    </>
  );
}

function QrView({ s, onPaid, onCancel, onAgain }: { s: Sess; onPaid: (p: Paid) => void; onCancel: () => void; onAgain: () => void }) {
  const L = useL();
  const [st, setSt] = useState<QrState | null>(null);
  const [svg, setSvg] = useState("");
  const [now, setNow] = useState(Date.now());
  const shown = useRef({ code: "", exp: 0 });
  useEffect(() => {
    let dead = false;
    const poll = async () => {
      try {
        const r = await V.qrState(s.id); if (dead) return;
        setSt(r);
        if (r.status === "paid") onPaid(r.paid);
        if (r.status === "waiting" && (r.code !== shown.current.code || Date.now() / 1000 > shown.current.exp - 5)) {
          shown.current = { code: r.code, exp: r.exp };
          setSvg(await QRCode.toString(r.payload, { type: "svg", margin: 0, errorCorrectionLevel: "M", color: { dark: "#111111", light: "#ffffff" } }));
        }
      } catch (e) {
        if (e instanceof ApiError && (e.status === 403 || e.status === 404)) {
          dead = true;
          onCancel();
          if (e.status === 403) { clearCache(); void loadStaff().catch(() => null); }
        }
      }
    };
    void poll();
    const t = setInterval(() => { if (!dead && document.visibilityState === "visible") void poll(); }, 2000);
    const c = setInterval(() => setNow(Date.now()), 1000);
    return () => { dead = true; clearInterval(t); clearInterval(c); };
  }, [s.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (st?.status === "expired" && st.reason === "branch_closed") {
    return <Empty icon={<Clock size={20} />} title={L("Филиал қазір жабық", "Филиал сейчас закрыт")} text={L("Жұмыс уақыты аяқталды немесе филиал уақытша жабылды.", "Рабочее время закончилось или филиал временно закрыт.")} action={<button className="btn ghost s" onClick={onCancel}>{L("Жабу", "Закрыть")}</button>} />;
  }
  const expired = st?.status === "expired" || st?.status === "cancelled" || (st?.status === "waiting" && new Date(st.expiresAt).getTime() <= now);
  if (expired) return <Empty icon={<Clock size={20} />} title={L("QR мерзімі өтті", "Срок QR истёк")} text={L("Қауіпсіздік үшін QR шектеулі уақыт жарамды.", "В целях безопасности QR действует ограниченное время.")} action={<div className="row"><button className="btn primary s" onClick={onAgain}><RotateCcw size={14} />{L("Жаңа QR", "Новый QR")}</button><button className="btn ghost s" onClick={onCancel}>{L("Жабу", "Закрыть")}</button></div>} />;
  const left = st?.status === "waiting" ? Math.max(0, Math.round((new Date(st.codeExp).getTime() - now) / 1000)) : 30;
  return (
    <div className="col" style={{ alignItems: "center", gap: 14 }}>
      <div className="t-num">{s.units} {L("бірлік", "ед.")}{s.extra ? ` + ${money(s.extra)}` : ""}</div>
      <div className="t-cap c3">{s.offer.title}</div>
      <div style={{ width: 240, height: 240, padding: 14, background: "#fff", borderRadius: 16, border: "1px solid var(--border)" }}>
        {svg ? <div style={{ width: "100%", height: "100%" }} dangerouslySetInnerHTML={{ __html: svg }} /> : <div className="skel" style={{ width: "100%", height: "100%" }} />}
      </div>
      <div className="track" style={{ width: 240 }}><i style={{ width: `${(left / 30) * 100}%`, background: left <= 5 ? "var(--red)" : "var(--blue)" }} /></div>
      {st?.status === "waiting" && <div className="row t-s"><span className="c2">{L("Код", "Код")}</span><b className="t-mono" style={{ fontSize: 18, letterSpacing: "0.2em" }}>{st.code}</b></div>}
      <div className="t-cap c3" style={{ textAlign: "center" }}>{L("Сканер істемесе, клиент осы кодты енгізеді. Клиент төлемін күтеміз…", "Если сканер не работает, клиент вводит этот код. Ждём оплату клиента…")}</div>
      <button className="btn ghost s" onClick={async () => { await V.qrCancel(s.id).catch(() => null); onCancel(); }}><X size={14} />{L("Бас тарту", "Отменить")}</button>
    </div>
  );
}

function PaidView({ p, onNext }: { p: Paid; onNext: () => void }) {
  const L = useL();
  return (
    <div className="col" style={{ gap: 12 }}>
      <div className="col" style={{ alignItems: "center", gap: 6, padding: "8px 0" }}><CheckCircle2 size={44} style={{ color: "var(--green)" }} /><h3 className="t-section">{L("Төлем өтті", "Оплата прошла")}</h3><div className="c2 t-s">{L("Клиенттің пакетінен шегерілді", "Списано с пакета клиента")}</div></div>
      {[[L("Клиент", "Клиент"), p.customer], [L("Пакет", "Пакет"), `${p.title} × ${p.units}`], [L("Қалды", "Осталось"), `${p.left} / ${p.total}`], ...(p.venueAmount != null ? [[L("Мекемеге", "Заведению"), money(p.venueAmount)]] : []), [L("Уақыты", "Время"), `${dayMonth(p.at)}, ${hm(p.at)}`]].map(([k, v]) => (
        <div key={k} className="row t-s"><span className="grow c2">{k}</span><b>{v}</b></div>
      ))}
      <button className="btn primary block" onClick={onNext}>{L("Жаңа төлем", "Новая оплата")}</button>
    </div>
  );
}
