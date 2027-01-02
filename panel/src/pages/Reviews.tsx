// Пікірлер (Figma 22): орташа баға, жұлдыз бөлінісі, сүзгі, жауап беру.
import { useState } from "react";
import { MessageSquare, Star } from "lucide-react";
import { useL } from "../lib/i18n";
import { Avatar, Card, Chip, Empty, Load, PageHead, Seg, Skeleton, Stars, toneOf, useAction } from "../components/ui";
import { dayMonth, num, useCurrent, useData, V, type Review } from "../lib/venue";

export default function Reviews() {
  const L = useL();
  const vid = useCurrent()!.venue.id;
  const [f, setF] = useState<"all" | "noreply" | "low">("all");
  const q = useData(`rev:${vid}:${f}`, () => V.reviews(vid, f));
  return (
    <>
      <PageHead title={L("Пікірлер", "Отзывы")} sub={L("Жауапты клиент мекеме бетінде көреді", "Ответ клиент увидит на странице заведения")} />
      <Load q={q} skeleton={<div className="card"><Skeleton rows={6} /></div>}>{(d) => (
        <div className="grid side-r">
          <div className="col" style={{ gap: 12 }}>
            <Seg value={f} onChange={setF} items={[["all", L("Барлығы", "Все")], ["noreply", `${L("Жауапсыз", "Без ответа")} ${d.summary.noReply}`], ["low", L("3★ және төмен", "3★ и ниже")]]} />
            <Card pad={false}>{d.items.length ? d.items.map((r) => <ReviewRow key={r.id} r={r} vid={vid} onDone={q.reload} />) : <Empty icon={<MessageSquare size={20} />} title={L("Пікір жоқ", "Отзывов нет")} />}</Card>
          </div>
          <Card title={L("Орташа баға", "Средняя оценка")}>
            <div className="row"><span className="t-num-xl">{d.summary.avg?.toFixed(1) ?? "—"}</span><Star size={22} style={{ color: "var(--amber)" }} fill="currentColor" /></div>
            <div className="t-cap c3">{num(d.summary.count)} {L("пікір", "отзывов")}</div>
            {d.summary.dist.map((n, i) => (
              <div key={i} className="row t-s"><span style={{ width: 24 }}>{5 - i}★</span><div className="track grow"><i style={{ width: `${d.summary.count ? (n / d.summary.count) * 100 : 0}%`, background: "var(--amber)" }} /></div><span className="c3 t-mono" style={{ width: 32, textAlign: "right" }}>{n}</span></div>
            ))}
          </Card>
        </div>
      )}</Load>
    </>
  );
}

function ReviewRow({ r, vid, onDone }: { r: Review; vid: string; onDone: () => void }) {
  const L = useL();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const { busy, run } = useAction();
  const send = async () => { const ok = await run(() => V.reply(vid, r.id, text.trim()), L("Жауап жарияланды", "Ответ опубликован")); if (ok) { setOpen(false); onDone(); } };
  return (
    <div className="li" style={{ alignItems: "flex-start" }}>
      <Avatar name={r.customer} tone={toneOf(r.customer)} />
      <div className="grow col" style={{ gap: 6 }}>
        <div className="row wrap"><b className="t-s">{r.customer}</b><Stars n={r.stars} /><span className="t-cap c3">{dayMonth(r.at)}</span>{r.offer && <Chip>{r.offer}</Chip>}</div>
        {r.text ? <div className="t-s">{r.text}</div> : <div className="t-s c3">{L("Мәтінсіз баға", "Оценка без текста")}</div>}
        {r.reply && <div className="t-s" style={{ background: "var(--bg-subtle)", borderRadius: 10, padding: "8px 12px" }}><span className="t-label">{L("Сіздің жауабыңыз", "Ваш ответ")}</span><div>{r.reply}</div></div>}
        {!r.reply && r.text && !open && <button className="btn ghost s" style={{ alignSelf: "flex-start", marginLeft: -8 }} onClick={() => setOpen(true)}>{L("Жауап беру", "Ответить")}</button>}
        {open && (
          <div className="col" style={{ gap: 8 }}>
            <div className="input"><textarea rows={3} maxLength={300} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder={L("Рақмет! Келесі жолы…", "Спасибо! В следующий раз…")} /></div>
            <div className="row"><span className="t-cap c3 grow">{text.length}/300</span><button className="btn ghost s" onClick={() => setOpen(false)}>{L("Болдырмау", "Отмена")}</button><button className="btn primary s" disabled={busy || text.trim().length < 2} onClick={send}>{L("Жариялау", "Опубликовать")}</button></div>
          </div>
        )}
      </div>
    </div>
  );
}
