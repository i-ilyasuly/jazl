// Филиалдар (Figma 25): тізім, бүгінгі қолдану, кассирлер, жұмыс уақыты (апта күндері / 24/7), мереке күндері, картадағы орны, уақытша жабу, қосу/өшіру.
import { lazy, Suspense, useState } from "react";
import { CalendarOff, MapPin, Plus, Store, X } from "lucide-react";
import { useL } from "../lib/i18n";
import { Card, Chip, Empty, Field, Load, Modal, PageHead, Seg, Skeleton, Toggle, useAction, useToast } from "../components/ui";
import { hm, isToday, dayMonth, num, useCurrent, useData, V, loadStaff, type Branch } from "../lib/venue";

const PinPicker = lazy(() => import("../map/PinPicker"));

/** Уақыты жабылған жоспарлар болса, сақтаған соң айтамыз: клиенттеріне хабар барды, бірлігі сақталады */
const plansNote = (L: (kk: string, ru: string) => string, n: number | undefined, base: string) => (n ? `${base}. ${L(`Осы уақытқа жазылған ${n} клиентке хабарладық`, `Уведомили клиентов, записанных на это время: ${n}`)}` : base);

export default function Branches() {
  const L = useL();
  const cur = useCurrent()!;
  const vid = cur.venue.id;
  const q = useData(`br:${vid}`, () => V.branches(vid));
  const [edit, setEdit] = useState<Branch | null>(null);
  const [close, setClose] = useState<Branch | null>(null);
  const [add, setAdd] = useState(false);
  const { busy, run } = useAction(); const toast = useToast();
  const owner = cur.role === "owner";
  const refresh = async () => { await q.reload(); await loadStaff().catch(() => null); };
  return (
    <>
      <PageHead title={L("Филиалдар", "Филиалы")} sub={L("Жұмыс уақыты клиентке картада және мекеме бетінде көрінеді", "Часы работы видны клиенту на карте и странице заведения")}>
        {owner && <button className="btn primary" onClick={() => setAdd(true)}><Plus size={16} />{L("Филиал қосу", "Добавить филиал")}</button>}
      </PageHead>
      <Load q={q} skeleton={<div className="card"><Skeleton rows={5} /></div>}>{(d) => d.branches.length ? (
        <div className="grid g2">{d.branches.map((b) => {
          const closed = b.closedUntil && new Date(b.closedUntil).getTime() > Date.now();
          const stOpen = typeof b.status === "object" && b.status ? b.status.open : !closed;
          return (
            <Card key={b.id} title={<span className="row"><MapPin size={16} className="c3" />{b.address}</span>} extra={closed ? <Chip tone="red" dot>{L("Уақытша жабық", "Временно закрыт")}</Chip> : !stOpen ? <Chip tone="amber" dot>{L("Жабық", "Закрыт")}</Chip> : <Chip tone="green" dot>{L("Ашық", "Открыт")}</Chip>}>
              <div className="grid g2" style={{ gap: 12 }}>
                <div className="col" style={{ gap: 2 }}><span className="t-label">{L("Бүгін", "Сегодня")}</span><span className="t-num">{num(b.today)}</span></div>
                <div className="col" style={{ gap: 2 }}><span className="t-label">{L("Кассир", "Кассиров")}</span><span className="t-num">{num(b.cashiers)}</span></div>
              </div>
              <div className="t-s c2">{b.is247 ? L("Тәулік бойы", "Круглосуточно") : <Hours b={b} />}</div>
              {(b.lat == null || b.lng == null) && <div className="banner amber t-s">{L("Картада белгіленбеген: клиент бұл филиалды картадан таба алмайды. «Өңдеу» ішінде орнын көрсетіңіз.", "Не отмечен на карте: клиент не найдёт этот филиал на карте. Укажите место в «Изменить».")}</div>}
              {upcoming(b).map((h, i) => <div key={i} className="t-cap c3 row" style={{ gap: 6 }}><CalendarOff size={12} />{h.name} · {holDays(h)} · {h.closed ? L("жабық", "закрыто") : `${h.open}–${h.close}`}</div>)}
              {closed && <div className="banner red t-s">{L(`${b.closedReason || "Себебі көрсетілмеген"} · ${isToday(b.closedUntil!) ? hm(b.closedUntil!) : dayMonth(b.closedUntil!)} дейін`, `${b.closedReason || "Причина не указана"} · до ${isToday(b.closedUntil!) ? hm(b.closedUntil!) : dayMonth(b.closedUntil!)}`)}</div>}
              <div className="row wrap">
                <button className="btn secondary s" onClick={() => setEdit(b)}>{L("Өңдеу", "Изменить")}</button>
                {closed ? <button className="btn secondary s" disabled={busy} onClick={() => run(async () => { await V.openBranch(vid, b.id); await q.reload(); }, L("Филиал ашылды", "Филиал открыт"))}>{L("Ашу", "Открыть")}</button>
                  : <button className="btn ghost s" onClick={() => setClose(b)}>{L("Уақытша жабу", "Временно закрыть")}</button>}
                {owner && d.branches.length > 1 && <button className="btn danger s" style={{ marginLeft: "auto" }} disabled={busy} onClick={() => { if (confirm(L("Филиалды өшіру? Тарихы сақталады. Алдағы жоспары бар клиенттерге хабар барады.", "Удалить филиал? История сохранится. Клиентам с будущими записями придёт уведомление."))) void run(async () => { const r = await V.removeBranch(vid, b.id); await refresh(); toast(plansNote(L, r.plans, L("Өшірілді", "Удалено"))); }); }}>{L("Өшіру", "Удалить")}</button>}
              </div>
            </Card>
          );
        })}</div>
      ) : <div className="card"><Empty icon={<Store size={20} />} title={L("Филиал жоқ", "Филиалов нет")} /></div>}</Load>
      {add && <AddModal vid={vid} onClose={() => setAdd(false)} onDone={async () => { setAdd(false); await refresh(); }} />}
      {edit && <EditModal vid={vid} hair={cur.venue.kind === "hair"} b={edit} onClose={() => setEdit(null)} onDone={async () => { setEdit(null); await refresh(); }} />}
      {close && <CloseModal vid={vid} b={close} onClose={() => setClose(null)} onDone={async () => { setClose(null); await q.reload(); }} />}
    </>
  );
}

const DAYS_KK = ["Дүйсенбі", "Сейсенбі", "Сәрсенбі", "Бейсенбі", "Жұма", "Сенбі", "Жексенбі"];
const DAYS_RU = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"];
type Holiday = NonNullable<Branch["holidays"]>[number];
const today = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Almaty" });
/** Өтіп кетпеген мереке күндері, жақынынан бастап (тізімде екеуі) */
const upcoming = (b: Branch) => [...(b.holidays ?? [])].filter((h) => h.to >= today()).sort((a, z) => a.from.localeCompare(z.from)).slice(0, 2);
const holDays = (h: Holiday) => (h.from === h.to ? dayMonth(`${h.from}T12:00:00+05:00`) : `${dayMonth(`${h.from}T12:00:00+05:00`)} – ${dayMonth(`${h.to}T12:00:00+05:00`)}`);
function Hours({ b }: { b: Branch }) {
  const L = useL();
  const days = b.hours?.days ?? [];
  if (!days.length && Array.isArray(b.hours?.daily) && b.hours.daily.length === 2) {
    return <>{L("Күн сайын", "Ежедневно")} {b.hours.daily[0]}–{b.hours.daily[1]}</>;
  }
  const same = days.length === 7 && days.every((d) => d.on && d.open === days[0].open && d.close === days[0].close);
  if (same) return <>{L("Күн сайын", "Ежедневно")} {days[0].open}–{days[0].close}</>;
  const off = days.map((d, i) => (!d.on ? L(DAYS_KK[i], DAYS_RU[i]).slice(0, 2) : null)).filter(Boolean);
  const on = days.find((d) => d.on);
  return <>{on ? `${on.open}–${on.close}` : L("Жабық", "Закрыто")}{off.length ? ` · ${L("демалыс", "выходной")}: ${off.join(", ")}` : ""}</>;
}

function AddModal({ vid, onClose, onDone }: { vid: string; onClose: () => void; onDone: () => void }) {
  const L = useL(); const [a, setA] = useState(""); const { busy, run } = useAction();
  return (
    <Modal title={L("Жаңа филиал", "Новый филиал")} onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>{L("Болдырмау", "Отмена")}</button><button className="btn primary" disabled={busy || a.trim().length < 3} onClick={async () => { const r = await run(() => V.addBranch(vid, a.trim()), L("Филиал қосылды", "Филиал добавлен")); if (r) onDone(); }}>{L("Қосу", "Добавить")}</button></>}>
      <Field label={L("Мекенжайы", "Адрес")} hint={L("Жұмыс уақыты әдепкі: күн сайын 09:00–22:00. Кейін өзгертесіз.", "Часы по умолчанию: ежедневно 09:00–22:00. Измените позже.")}><input autoFocus maxLength={120} value={a} onChange={(e) => setA(e.target.value)} placeholder={L("Абай даңғ., 10", "пр. Абая, 10")} /></Field>
    </Modal>
  );
}

function EditModal({ vid, hair, b, onClose, onDone }: { vid: string; hair: boolean; b: Branch; onClose: () => void; onDone: () => void }) {
  const L = useL(); const { busy, run } = useAction(); const toast = useToast();
  const hasCap = b.slotCapacity !== undefined; // ескі сервер бұл өрісті білмейді: ондайда көрсетпейміз де, жібермейміз де
  const [cap, setCap] = useState(b.slotCapacity ? String(b.slotCapacity) : "");
  const [address, setAddress] = useState(b.address);
  const [is247, set247] = useState(b.is247);
  const initDaily = Array.isArray(b.hours?.daily) && b.hours.daily.length === 2 ? b.hours.daily : null;
  const [days, setDays] = useState(b.hours?.days?.length === 7 ? b.hours.days : Array.from({ length: 7 }, () => ({ on: true, open: initDaily?.[0] ?? "09:00", close: initDaily?.[1] ?? "22:00" })));
  const [hol, setHol] = useState<Holiday[]>(b.holidays ?? []);
  const [pin, setPin] = useState(b.lat != null && b.lng != null ? { lat: b.lat, lng: b.lng } : null);
  const [picking, setPicking] = useState(false);
  const upH = (i: number, p: Partial<Holiday>) => setHol(hol.map((h, j) => (j === i ? { ...h, ...p } : h)));
  const holBad = hol.some((h) => !h.name.trim() || !h.from || !h.to || h.to < h.from || (!h.closed && (!h.open || !h.close)));
  const save = async () => {
    const holidays = hol.map((h) => ({ name: h.name.trim(), from: h.from, to: h.to, closed: h.closed, ...(h.closed ? {} : { open: h.open, close: h.close }) }));
    const r = await run(() => V.saveBranch(vid, b.id, { address: address.trim(), is247, days, holidays, ...(hasCap ? { slotCapacity: Number(cap) || null } : {}), ...(pin ?? {}) }));
    if (r) { toast(plansNote(L, r.plans, L("Сақталды", "Сохранено"))); onDone(); }
  };
  return (
    <Modal wide title={L("Филиалды өңдеу", "Изменить филиал")} onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>{L("Болдырмау", "Отмена")}</button><button className="btn primary" disabled={busy || holBad || address.trim().length < 3} onClick={save}>{L("Сақтау", "Сохранить")}</button></>}>
      <Field label={L("Мекенжайы", "Адрес")}><input maxLength={120} value={address} onChange={(e) => setAddress(e.target.value)} /></Field>
      <div className="row"><MapPin size={16} className={pin ? "cg" : "c3"} /><span className="grow t-s">{pin ? L("Картада белгіленген", "Отмечен на карте") : L("Картада белгіленбеген — клиент мекемені картадан көрмейді", "Не отмечен на карте — клиент не увидит заведение на карте")}</span>
        <button className="btn secondary s" onClick={() => setPicking(true)}>{pin ? L("Орнын өзгерту", "Изменить место") : L("Картада белгілеу", "Отметить на карте")}</button></div>
      <div className="row"><span className="grow t-strong t-s">{L("Тәулік бойы (24/7)", "Круглосуточно (24/7)")}</span><Toggle on={is247} onChange={set247} label="24/7" /></div>
      {!is247 && <div className="col" style={{ gap: 6 }}>{days.map((d, i) => (
        <div key={i} className="row t-s" style={{ gap: 8 }}>
          <Toggle on={d.on} onChange={(v) => setDays(days.map((x, j) => (j === i ? { ...x, on: v } : x)))} label={L(DAYS_KK[i], DAYS_RU[i])} />
          <span style={{ width: 110 }}>{L(DAYS_KK[i], DAYS_RU[i])}</span>
          {d.on ? <>
            <input type="time" value={d.open} onChange={(e) => setDays(days.map((x, j) => (j === i ? { ...x, open: e.target.value } : x)))} className="input" style={{ minHeight: 32, padding: "0 8px" }} aria-label={L("Ашылады", "Открытие")} />–
            <input type="time" value={d.close} onChange={(e) => setDays(days.map((x, j) => (j === i ? { ...x, close: e.target.value } : x)))} className="input" style={{ minHeight: 32, padding: "0 8px" }} aria-label={L("Жабылады", "Закрытие")} />
          </> : <span className="c3">{L("Демалыс", "Выходной")}</span>}
        </div>
      ))}</div>}
      <div className="col" style={{ gap: 10 }}>
        <span className="t-strong t-s">{L("Мереке және ерекше күндер", "Праздники и особые дни")}</span>
        {hol.map((h, i) => (
          <div key={i} className="col" style={{ gap: 10, padding: 12, border: "1px solid var(--border)", borderRadius: 14 }}>
            <div className="row" style={{ gap: 8 }}><div className="input grow"><input maxLength={40} value={h.name} placeholder={L("Наурыз мейрамы", "Наурыз")} aria-label={L("Мереке атауы", "Название праздника")} onChange={(e) => upH(i, { name: e.target.value })} /></div>
              <button className="iconbtn" onClick={() => setHol(hol.filter((_, j) => j !== i))} aria-label={L("Күнді өшіру", "Удалить день")}><X size={16} /></button></div>
            <div className="row wrap t-s" style={{ gap: 8 }}>
              <input type="date" className="input" style={{ minHeight: 32, padding: "0 8px" }} value={h.from} aria-label={L("Басталу күні", "Дата начала")} onChange={(e) => upH(i, { from: e.target.value, to: h.to < e.target.value ? e.target.value : h.to })} />–
              <input type="date" className="input" style={{ minHeight: 32, padding: "0 8px" }} value={h.to} min={h.from} aria-label={L("Аяқталу күні", "Дата окончания")} onChange={(e) => upH(i, { to: e.target.value })} />
            </div>
            <div className="row wrap t-s" style={{ gap: 8 }}>
              <Seg value={h.closed ? "c" : "o"} onChange={(v) => upH(i, v === "c" ? { closed: true } : { closed: false, open: h.open ?? "10:00", close: h.close ?? "18:00" })} items={[["c", L("Жабық", "Закрыто")], ["o", L("Ерекше уақыт", "Особые часы")]]} />
              {!h.closed && <><input type="time" className="input" style={{ minHeight: 32, padding: "0 8px" }} value={h.open ?? ""} aria-label={L("Ашылады", "Открытие")} onChange={(e) => upH(i, { open: e.target.value })} />–
                <input type="time" className="input" style={{ minHeight: 32, padding: "0 8px" }} value={h.close ?? ""} aria-label={L("Жабылады", "Закрытие")} onChange={(e) => upH(i, { close: e.target.value })} /></>}
            </div>
          </div>
        ))}
        {hol.length < 20 && <button className="btn secondary s" style={{ alignSelf: "flex-start" }} onClick={() => setHol([...hol, { name: "", from: today(), to: today(), closed: true }])}><Plus size={14} />{L("Күн қосу", "Добавить день")}</button>}
        <div className="hint">{L("Бұл күндері клиентке «Қазір жабық» көрсетіледі (не ерекше уақыт), QR төлем де сол бойынша қабылданады.", "В эти дни клиент увидит «Сейчас закрыто» (или особые часы), оплата по QR принимается по этому же времени.")}</div>
      </div>
      {picking && <Suspense fallback={null}><PinPicker start={pin} onClose={() => setPicking(false)} onPick={(p) => { setPin(p); setPicking(false); }} /></Suspense>}
      {hasCap && <Field label={L("Бір уақытқа неше клиент жазыла алады", "Сколько клиентов можно записать на одно время")}
        hint={hair ? L("Мысалы, екі шебер болса — 2. Бос қалса — 1 клиент.", "Например, если два мастера — 2. Пусто — 1 клиент.") : L("Бос қалса — шектеусіз.", "Пусто — без ограничений.")}>
        <input inputMode="numeric" maxLength={2} value={cap} placeholder={hair ? "1" : L("Шектеусіз", "Без ограничений")} onChange={(e) => { const n = Number(e.target.value.replace(/\D/g, "")); setCap(n ? String(Math.min(50, n)) : ""); }} />
      </Field>}
    </Modal>
  );
}

function CloseModal({ vid, b, onClose, onDone }: { vid: string; b: Branch; onClose: () => void; onDone: () => void }) {
  const L = useL(); const { busy, run } = useAction(); const toast = useToast();
  const [f, setF] = useState<"1h" | "3h" | "today" | "tomorrow">("1h");
  const [reason, setReason] = useState("");
  const opts: [typeof f, string, string][] = [["1h", "1 сағат", "1 час"], ["3h", "3 сағат", "3 часа"], ["today", "Бүгін күні бойы", "До конца дня"], ["tomorrow", "Ертеңге дейін", "До завтра"]];
  return (
    <Modal title={L("Уақытша жабу", "Временно закрыть")} onClose={onClose} footer={<><button className="btn ghost" onClick={onClose}>{L("Болдырмау", "Отмена")}</button><button className="btn danger" disabled={busy} onClick={async () => { const r = await run(() => V.closeBranch(vid, b.id, f, reason.trim())); if (r) { toast(plansNote(L, r.plans, L("Филиал жабылды", "Филиал закрыт"))); onDone(); } }}>{L("Жабу", "Закрыть")}</button></>}>
      <div className="t-s c2">{b.address}. {L("Клиенттер бұл уақытта тапсырыс бере алмайды.", "В это время клиенты не смогут оформить заказ.")} {L("Осы уақытқа жазылғандарға өзіміз хабарлаймыз.", "Тех, кто записан на это время, мы уведомим сами.")}</div>
      <div className="col" style={{ gap: 6 }}>{opts.map(([k, kk, ru]) => <label key={k} className="row t-s"><input type="radio" name="for" checked={f === k} onChange={() => setF(k)} />{L(kk, ru)}</label>)}</div>
      <Field label={L("Себебі (міндетті емес)", "Причина (необязательно)")}><input maxLength={40} value={reason} onChange={(e) => setReason(e.target.value)} placeholder={L("Санитарлық күн", "Санитарный день")} /></Field>
    </Modal>
  );
}
