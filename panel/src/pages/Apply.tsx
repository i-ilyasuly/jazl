// Мекеме өтінімі: /apply. Бұрын бұл тек мини аппта (8 қадам) болатын — енді бір бетте 8 бөлім, жазған сайын өзі сақталады.
// Тексеруді сервер жасайды (backend/src/routes/apply.ts, missing): толмаған бөлімдердің тізімі сонда есептеледі, жібергенде қайта тексеріледі.
// Өтінімді Medeo командасы Басқаруда қарайды; нәтижесі Telegram-ға және осы бетке келеді.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { Check, Clock, FileText, ImagePlus, Paperclip, PartyPopper, Plus, Trash2, X, XCircle } from "lucide-react";
import { api, ApiError, errCode, put } from "../lib/api";
import { Full, TopBar } from "../auth/Frame";
import { errText, useL, useLang } from "../lib/i18n";
import { SITE, SUPPORT } from "../lib/links";
import { Card, Chip, Field, PageSkeleton, Seg, useAction, useToast } from "../components/ui";
import { loadStaff, pickVenue, when } from "../lib/venue";
import { clean, localMissing, type Application, type Branch, type Data, type Kind, type Part, type Pos } from "./applyData";

const POS: [Pos, string, string][] = [["iiko", "iiko", "iiko"], ["r_keeper", "r_keeper", "r_keeper"], ["poster", "Poster", "Poster"], ["syrve", "Syrve", "Syrve"], ["paloma", "Paloma365", "Paloma365"], ["other", "Басқа", "Другая"], ["none", "Жоқ", "Нет"]];
const DOCS: [string, string, string][] = [["bin", "БИН анықтамасы", "Справка о БИН"], ["id", "Басшының жеке куәлігі", "Удостоверение личности руководителя"], ["charter", "Жарғы (ТОО үшін)", "Устав (для ТОО)"], ["halal", "Халал сертификаты", "Халал-сертификат"]];
const getApp = () => api<{ application: Application | null }>("/v1/venue/application").then((r) => r.application);
const saveApp = (data: Data) => put<{ application: Application }>("/v1/venue/application", { data: clean(data) }).then((r) => r.application);

export default function Apply() {
  const L = useL();
  const [a, setA] = useState<Application | null | undefined>(undefined);
  const [err, setErr] = useState<unknown>(null);
  const load = useCallback(() => getApp().then((x) => { setA(x); setErr(null); }, setErr), []);
  useEffect(() => { document.title = L("Мекемені тіркеу · Medeo Бизнес", "Регистрация заведения · Medeo Бизнес"); }, [L]);
  useEffect(() => { void load(); }, [load]);
  // Қаралып жатқанда нәтижесін 15 с сайын сұраймыз
  useEffect(() => { if (a?.status !== "review") return; const t = setInterval(() => void load(), 15_000); return () => clearInterval(t); }, [a?.status, load]);
  if (a === undefined) return err ? <Full icon={<XCircle size={22} />} tone="red" title={L("Жүктелмеді", "Не загрузилось")} text={errText(errCode(err))} action={<button className="btn secondary" onClick={() => void load()}>{L("Қайта көру", "Повторить")}</button>} /> : <div className="content" style={{ margin: "0 auto" }}><PageSkeleton /></div>;
  if (a && a.status !== "draft" && a.status !== "need_info") return <Status a={a} />;
  return <Form first={a} onSent={setA} />;
}

function Status({ a }: { a: Application }) {
  const L = useL(); const nav = useNavigate();
  const name = a.data.name ?? "";
  if (a.status === "approved") return (
    <Full icon={<PartyPopper size={22} />} tone="green" title={L("Мекеме тіркелді", "Заведение зарегистрировано")}
      text={L(`«${name}» енді Medeo қосымшасында. Келесі қадам — бірінші ұсынысты құру, филиалдың картадағы орнын белгілеу және кассир шақыру.`, `«${name}» теперь в приложении Medeo. Дальше: создайте первое предложение, отметьте филиал на карте и пригласите кассира.`)}
      action={<button className="btn primary" onClick={async () => { await loadStaff().catch(() => null); if (a.venueId) pickVenue(a.venueId); nav("/offers/new", { replace: true }); }}>{L("Ұсыныс құру", "Создать предложение")}</button>} />
  );
  if (a.status === "rejected") return (
    <Full icon={<XCircle size={22} />} tone="red" title={L("Өтінім қабылданбады", "Заявка отклонена")} text={a.note ?? L("Себебін қолдау қызметінен біле аласыз.", "Причину можно узнать в службе поддержки.")}
      action={<a className="btn secondary" href={SUPPORT} target="_blank" rel="noreferrer">{L("Қолдауға жазу", "Написать в поддержку")}</a>} />
  );
  return (
    <Full icon={<Clock size={22} />} tone="amber" title={L("Өтінім қаралуда", "Заявка на рассмотрении")}
      text={<>{L("Қарау 1 жұмыс күні ішінде аяқталады. Нәтижесі осы бетте шығады және Telegram-ға келеді.", "Рассмотрение займёт до 1 рабочего дня. Результат появится на этой странице и придёт в Telegram.")}{a.submittedAt && <div className="t-cap c3" style={{ marginTop: 8 }}>{L("Жіберілді", "Отправлено")}: {when(a.submittedAt)}</div>}</>}
      action={<button className="btn secondary" onClick={() => nav("/")}>{L("Түсінікті", "Понятно")}</button>} />
  );
}

function Form({ first, onSent }: { first: Application | null; onSent: (a: Application) => void }) {
  const L = useL(); const lang = useLang(); const toast = useToast(); const { busy, run } = useAction();
  const [app, setApp] = useState(first);
  const [d, setD] = useState<Data>(first?.data ?? {});
  const [state, setState] = useState<"idle" | "wait" | "saving" | "saved" | "error">(first ? "saved" : "idle");
  const [loading, setLoading] = useState("");
  const [tried, setTried] = useState(false);
  const latest = useRef(d); latest.current = d;
  const timer = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve()); // сақтаулар ретімен: ескі жауап жаңасын баспасын
  const flush = useCallback(() => {
    clearTimeout(timer.current);
    const job = chain.current.catch(() => null).then(async () => {
      setState("saving");
      try { const x = await saveApp(latest.current); setApp(x); setState("saved"); return x; } catch (e) { setState("error"); throw e; }
    });
    chain.current = job;
    return job;
  }, []);
  const up = (p: Partial<Data>) => { setD((x) => ({ ...x, ...p })); setState("wait"); clearTimeout(timer.current); timer.current = window.setTimeout(() => void flush().catch(() => null), 900); };
  // Сақталмай тұрып бетті жапса — браузер ескертеді
  useEffect(() => { const f = (e: BeforeUnloadEvent) => { if (state === "wait" || state === "saving") e.preventDefault(); }; addEventListener("beforeunload", f); return () => removeEventListener("beforeunload", f); }, [state]);
  useEffect(() => () => clearTimeout(timer.current), []);

  const bin = useCheck<{ valid: boolean }>(d.bin?.length === 12 ? `/v1/venue/check/bin/${d.bin}` : null);
  const ibanV = (d.iban ?? "").replace(/\s/g, "");
  const bank = useCheck<{ valid: boolean; bank: string | null; bik: string | null }>(ibanV.length === 20 ? `/v1/venue/check/iban/${ibanV}` : null);
  const missing = useMemo(() => new Set<string>([...(app?.missing ?? ["about", "legal", "contact", "branches", "photos", "bank", "docs", "terms"]), ...localMissing(d)]), [app, d]);
  const uploadErr = (e: unknown, maxMb = 10) => toast(errCode(e) === "too_large" ? L(`Файл ${maxMb} МБ-тан үлкен.`, `Файл больше ${maxMb} МБ.`) : errCode(e) === "bad_type" ? L("Файл түрі сәйкес емес.", "Неподходящий тип файла.") : L("Жүктелмеді. Қайталап көріңіз.", "Не загрузилось. Попробуйте ещё раз."), "err");
  const photo = async (f: File, kind: "logo" | "cover" | "gallery") => {
    setLoading(kind);
    try {
      if (!app) await flush(); // сурет өтінімге тіркеледі — алдымен өтінімнің өзі ашылады
      const { url } = await api<{ url: string }>(`/v1/venue/application/media?kind=${kind === "gallery" ? "offer" : kind}`, { method: "POST", body: f, headers: { "Content-Type": f.type } });
      if (kind === "logo") up({ logoUrl: url }); else if (kind === "cover") up({ coverUrl: url }); else up({ gallery: [...(latest.current.gallery ?? []), url].slice(0, 9) });
    } catch (e) { uploadErr(e, 10); } finally { setLoading(""); }
  };
  const doc = async (f: File, kind: string) => {
    setLoading(kind);
    try {
      if (!app) await flush();
      await api(`/v1/venue/application/docs?kind=${kind}`, { method: "POST", body: f, headers: { "Content-Type": f.type || "application/pdf", "X-File-Name": encodeURIComponent(f.name) } });
      setApp(await getApp());
    } catch (e) { uploadErr(e, 5); } finally { setLoading(""); }
  };
  const dropDoc = (kind: string) => run(async () => { await api(`/v1/venue/application/docs/${kind}/remove`, { method: "POST" }); setApp(await getApp()); });
  const send = () => run(async () => {
    setTried(true);
    const say = (m: Part[]) => { const first = order.find((k) => m.includes(k)); toast(`${L("Толтырылмаған бөлім", "Не заполнено")}: ${order.filter((k) => m.includes(k)).map((k) => TITLE[k]).join(", ")}`, "err"); document.getElementById(`part-${first}`)?.scrollIntoView({ behavior: "smooth", block: "start" }); };
    const local = localMissing(d); if (local.length) return say([...new Set([...missing, ...local])] as Part[]);
    try { await flush(); const r = await api<{ application: Application }>("/v1/venue/application/submit", { method: "POST" }); onSent(r.application); scrollTo(0, 0); }
    catch (e) {
      if (!(e instanceof ApiError) || e.code !== "incomplete") throw e;
      const m = e.body.missing as Part[]; setApp((x) => (x ? { ...x, missing: m } : x)); say(m);
    }
  });

  const TITLE: Record<Part, string> = {
    about: L("Мекеме туралы", "О заведении"), legal: L("Заңды тұлға", "Юридическое лицо"), contact: L("Байланыс", "Контакты"), branches: L("Филиалдар мен касса", "Филиалы и касса"),
    photos: L("Фото", "Фото"), bank: L("Банк", "Банк"), docs: L("Құжаттар", "Документы"), terms: L("Шарттар", "Условия") };
  const order = Object.keys(TITLE) as Part[];
  const left = order.filter((k) => missing.has(k)).length;
  const part = (k: Part, body: ReactNode) => (
    <div id={`part-${k}`} style={{ scrollMarginTop: 16 }} data-part={k} data-done={!missing.has(k)}>
      <Card title={`${order.indexOf(k) + 1}. ${TITLE[k]}`} extra={missing.has(k) ? <Chip tone={tried ? "red" : undefined}>{L("Толтырылмаған", "Не заполнено")}</Chip> : <Chip tone="green"><Check size={12} />{L("Дайын", "Готово")}</Chip>}>{body}</Card>
    </div>
  );
  const check = (on: boolean | undefined, set: (v: boolean) => void, label: ReactNode) => <label className="row t-s" style={{ alignItems: "flex-start" }}><input type="checkbox" checked={Boolean(on)} onChange={(e) => set(e.target.checked)} style={{ marginTop: 3 }} /><span>{label}</span></label>;
  const note = (t: string) => <div className="t-cap c3">{t}</div>;
  const box = { borderRadius: 14, border: "1px dashed var(--border-strong)", display: "grid", placeItems: "center", cursor: "pointer", color: "var(--text-3)", overflow: "hidden", position: "relative" as const };
  const pick = (kind: "logo" | "cover" | "gallery", url: string | null | undefined, style: React.CSSProperties, label: string) => (
    <label style={{ ...box, ...style }} aria-label={label}>
      {loading === kind ? <span className="t-cap">…</span> : url ? <img src={url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <ImagePlus size={18} />}
      <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={Boolean(loading)} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void photo(f, kind); }} />
    </label>
  );
  const branches = d.branches ?? [];
  const setBranch = (i: number, p: Partial<Branch>) => up({ branches: branches.map((b, k) => (k === i ? { ...b, ...p } : b)) });
  const doc7 = (path: string) => `${SITE}${lang === "ru" ? "/ru" : ""}${path}`;

  return (
    <div style={{ minHeight: "100%", background: "var(--bg-sidebar)" }}>
      <TopBar />
      <div className="col" style={{ maxWidth: 720, margin: "0 auto", padding: "8px 16px 64px", gap: 20 }}>
        <div className="col" style={{ gap: 8 }}>
          <h1 className="t-page">{L("Мекемені тіркеу", "Регистрация заведения")}</h1>
          <div className="c2">{L("Толтыру шамамен 10–15 минут. Жазғаныңыз өзі сақталады: кез келген кезде тоқтатып, кейін жалғастыра аласыз.", "Заполнение займёт примерно 10–15 минут. Всё сохраняется само: можно остановиться и продолжить позже.")}</div>
          {app?.status === "need_info" && <div className="banner amber t-s"><b>{L("Түзету керек:", "Нужно исправить:")}</b> {app.note ?? L("Medeo командасы кейбір деректерді нақтылауды сұрады.", "Команда Medeo попросила уточнить некоторые данные.")}</div>}
        </div>

        {part("about", <>
          <Seg value={(d.kind ?? "") as Kind} onChange={(kind) => up({ kind })} items={[["food", L("Тағам", "Еда")], ["coffee", L("Кофе", "Кофе")], ["hair", L("Шаштараз", "Стрижки")]]} />
          <Field label={L("Қала", "Город")}>
            <select value={d.city ?? "karaganda"} onChange={(e) => up({ city: e.target.value })}>
              <option value="karaganda">{L("Қарағанды", "Караганда")}</option>
              <option value="astana">{L("Астана", "Астана")}</option>
              <option value="almaty">{L("Алматы", "Алматы")}</option>
            </select>
          </Field>
          <Field label={L("Мекеме атауы", "Название заведения")} hint={L("Клиенттер осы атауды көреді", "Это название увидят клиенты")}><input maxLength={60} value={d.name ?? ""} onChange={(e) => up({ name: e.target.value })} placeholder="Köshe Doner" /></Field>
          <Field label={L("Қысқаша сипаттама", "Краткое описание")} hint={`${L("Кемінде 20 таңба", "Не менее 20 символов")} · ${(d.about ?? "").trim().length}/120`}><textarea rows={2} maxLength={120} value={d.about ?? ""} onChange={(e) => up({ about: e.target.value })} placeholder={L("Мысалы: үй донері, лаваш, фирмалық соустар", "Например: домашний донер, лаваш, фирменные соусы")} /></Field>
          <Field label={L("Instagram немесе сайт (міндетті емес)", "Instagram или сайт (необязательно)")}><input maxLength={100} value={d.link ?? ""} onChange={(e) => up({ link: e.target.value })} placeholder="@damdi.doner" /></Field>
        </>)}

        {part("legal", <>
          <Field label={L("БИН немесе ЖСН", "БИН или ИИН")} error={bin && !bin.valid ? L("БСН/ЖСН дұрыс емес: бақылау саны сәйкес келмейді", "Неверный БИН/ИИН: не совпадает контрольная цифра") : null} hint={bin?.valid ? L("Нөмір дұрыс ✓", "Номер верный ✓") : L("12 сан", "12 цифр")}>
            <input inputMode="numeric" value={d.bin ?? ""} onChange={(e) => up({ bin: e.target.value.replace(/\D/g, "").slice(0, 12) })} /></Field>
          <Field label={L("Заңды тұлғаның атауы", "Наименование юридического лица")}><input maxLength={120} value={d.legalName ?? ""} onChange={(e) => up({ legalName: e.target.value })} placeholder="ТОО «Дамди Донер»" /></Field>
          <div className="grid g2" style={{ gap: 12 }}>
            <Field label={L("Басшысы", "Руководитель")}><input maxLength={80} value={d.director ?? ""} onChange={(e) => up({ director: e.target.value })} /></Field>
            <Field label={L("Тіркелген күні (міндетті емес)", "Дата регистрации (необязательно)")}><input maxLength={20} value={d.regDate ?? ""} onChange={(e) => up({ regDate: e.target.value })} placeholder="12.06.2018" /></Field>
          </div>
          {check(d.authorized, (authorized) => up({ authorized }), L("Мен осы мекемені Medeo қосымшасында ұсынуға құқылымын", "Я вправе представлять это заведение в приложении Medeo"))}
          {note(L("Атауы мен басшысын БСН анықтамасындағыдай жазыңыз. Medeo командасы құжатпен салыстырып тексереді.", "Укажите наименование и руководителя так же, как в справке о БИН. Команда Medeo сверит их с документом."))}
        </>)}

        {part("contact", <>
          <Field label={L("Байланыс тұлғасы", "Контактное лицо")}><input maxLength={80} autoComplete="name" value={d.contactName ?? ""} onChange={(e) => up({ contactName: e.target.value })} /></Field>
          <div className="grid g2" style={{ gap: 12 }}>
            <Field label={L("Телефон", "Телефон")}><input inputMode="tel" autoComplete="tel" maxLength={20} value={d.phone ?? ""} onChange={(e) => up({ phone: e.target.value })} placeholder="+7 701 234 56 78" /></Field>
            <Field label="E-mail"><input inputMode="email" autoComplete="email" maxLength={80} value={d.email ?? ""} onChange={(e) => up({ email: e.target.value.trim() })} placeholder="info@damdi.kz" /></Field>
          </div>
          {note(L("Телефон мен e-mail тек қолдау және шарт үшін қолданылады, клиенттерге көрсетілмейді.", "Телефон и e-mail используются только для поддержки и договора, клиентам не показываются."))}
        </>)}

        {part("branches", <>
          {branches.map((b, i) => (
            <div key={i} className="row wrap" style={{ gap: 8, alignItems: "flex-end" }}>
              <div style={{ flex: "1 1 220px" }}><Field label={i === 0 ? L("Мекенжай (негізгі филиал)", "Адрес (основной филиал)") : L("Мекенжай", "Адрес")}><input maxLength={120} value={b.address} onChange={(e) => setBranch(i, { address: e.target.value })} placeholder={L("Нұркен Әбдіров, 24", "Нуркена Абдирова, 24")} /></Field></div>
              <Field label={L("Ашылады", "Открывается")}><input type="time" value={b.open} onChange={(e) => e.target.value && setBranch(i, { open: e.target.value })} /></Field>
              <Field label={L("Жабылады", "Закрывается")}><input type="time" value={b.close} onChange={(e) => e.target.value && setBranch(i, { close: e.target.value })} /></Field>
              <button className="iconbtn" onClick={() => up({ branches: branches.filter((_, k) => k !== i) })} aria-label={L("Филиалды алып тастау", "Убрать филиал")}><Trash2 size={16} /></button>
            </div>
          ))}
          {branches.length < 20 && <button className="btn secondary s" style={{ alignSelf: "flex-start" }} onClick={() => up({ branches: [...branches, { address: "", open: "09:00", close: "22:00" }] })}><Plus size={14} />{L("Филиал қосу", "Добавить филиал")}</button>}
          <label className="field"><span>{L("Қандай касса бағдарламасын қолданасыз?", "Какую кассовую программу вы используете?")}</span><div className="input"><select value={d.pos ?? ""} onChange={(e) => up({ pos: (e.target.value || undefined) as Pos | undefined })}><option value="" disabled>{L("Таңдаңыз", "Выберите")}</option>{POS.map(([k, kk, ru]) => <option key={k} value={k}>{L(kk, ru)}</option>)}</select></div></label>
          {d.pos === "other" && <Field label={L("Бағдарлама атауы", "Название программы")}><input maxLength={40} value={d.posOther ?? ""} onChange={(e) => up({ posOther: e.target.value })} placeholder={L("Мысалы: Kaspi Kassa, 1C", "Например: Kaspi Kassa, 1C")} /></Field>}
          <div className="grid g2" style={{ gap: 12 }}>
            <Field label={L("Қашан ашылдыңыз (ай, жыл)", "Когда открылись (месяц, год)")}><input type="month" value={d.opened ?? ""} max={new Date().toISOString().slice(0, 7)} onChange={(e) => up({ opened: e.target.value || undefined })} /></Field>
            <Num label={L("2ГИС-тегі бағаңыз", "Рейтинг в 2ГИС")} placeholder={L("Мысалы: 4,6", "Например: 4,6")} value={d.rating2gis} onChange={(rating2gis) => up({ rating2gis })} max={5} decimal />
            <Field label={L("Бос сағаттарыңыз", "Свободные часы")}><input maxLength={60} value={d.quietHours ?? ""} onChange={(e) => up({ quietHours: e.target.value })} placeholder={L("Мысалы: 15:00–18:00, жұмыс күндері", "Например: 15:00–18:00, будни")} /></Field>
            <Num label={L("Айлық орташа табыс, ₸", "Средняя месячная выручка, ₸")} placeholder={L("Мысалы: 4 000 000", "Например: 4 000 000")} value={d.monthlyRevenue} onChange={(monthlyRevenue) => up({ monthlyRevenue })} max={10_000_000_000} />
          </div>
          <div className="field"><span>{L("Басқа несие не аванс алдыңыз ба (банк, табыстан аванс)?", "Брали ли другой кредит или аванс (банк, аванс под выручку)?")}</span>
            <Seg value={(d.otherFinancing == null ? "" : d.otherFinancing ? "y" : "n") as "y" | "n"} onChange={(v) => up({ otherFinancing: v === "y" })} items={[["n", L("Жоқ", "Нет")], ["y", L("Иә", "Да")]]} /></div>
          {note(L("Соңғы деректерді тек Medeo командасы көреді. Олар мекемеңізге неше пакет сатуға болатынын есептеуге көмектеседі: пакет бос сағаттары бар мекемеге көбірек тиімді.", "Последние данные видит только команда Medeo. Они помогают рассчитать, сколько пакетов можно продавать в вашем заведении: пакеты выгоднее заведениям со свободными часами."))}
        </>)}

        {part("photos", <>
          <div className="row" style={{ gap: 16, alignItems: "flex-start" }}>
            <div className="col" style={{ gap: 6 }}><span className="t-s c2">{L("Логотип", "Логотип")}</span>{pick("logo", d.logoUrl, { width: 84, height: 84 }, L("Логотип жүктеу", "Загрузить логотип"))}</div>
            <div className="col grow" style={{ gap: 6 }}><span className="t-s c2">{L("Мұқаба", "Обложка")}</span>{pick("cover", d.coverUrl, { width: "100%", height: 84 }, L("Мұқаба жүктеу", "Загрузить обложку"))}</div>
          </div>
          <div className="col" style={{ gap: 6 }}><span className="t-s c2">{L("Галерея", "Галерея")} · {(d.gallery ?? []).length} / 3+</span>
            <div className="row wrap" style={{ gap: 8 }}>
              {(d.gallery ?? []).map((g, i) => <div key={g} style={{ ...box, width: 84, height: 84, border: "1px solid var(--border)", cursor: "default" }}><img src={g} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /><button className="iconbtn" style={{ position: "absolute", top: 4, right: 4, width: 24, height: 24 }} onClick={() => up({ gallery: d.gallery!.filter((_, k) => k !== i) })} aria-label={L("Суретті алып тастау", "Убрать фото")}><X size={12} /></button></div>)}
              {(d.gallery?.length ?? 0) < 9 && pick("gallery", null, { width: 84, height: 84 }, L("Галереяға сурет қосу", "Добавить фото в галерею"))}
            </div></div>
          {note(L("Логотип — шаршы, мұқаба — 4:3, әр файл 10 МБ дейін, галереяда кемінде 3 фото. Адам беттері мен мәтін көрінбейтін анық фото таңдаңыз: сапалы суретпен пакет жиі сатылады.", "Логотип — квадрат, обложка — 4:3, файл до 10 МБ, в галерее не менее 3 фото. Выбирайте чёткие фото без лиц и текста: с хорошими фото пакеты покупают чаще."))}
        </>)}

        {part("bank", <>
          <Field label={L("ИИК (IBAN)", "ИИК (IBAN)")} error={bank && !bank.valid ? L("IBAN дұрыс емес: бақылау саны сәйкес келмейді", "Неверный IBAN: не совпадает контрольное число") : null} hint={bank?.valid ? `${bank.bank ?? L("Банк анықталмады", "Банк не определён")}${bank.bik ? ` · БИК ${bank.bik}` : ""} ✓` : L("20 таңба, KZ-пен басталады", "20 символов, начинается с KZ")}>
            <input value={d.iban ?? ""} onChange={(e) => up({ iban: e.target.value.toUpperCase().replace(/[^0-9A-Z]/g, "").slice(0, 20) })} placeholder="KZ" /></Field>
          {check(d.ownAccount, (ownAccount) => up({ ownAccount }), L("Шот мекеме атына ашылған", "Счёт открыт на заведение"))}
          {note(L("Шот иесі БИН-мен сәйкес келмесе, ақша аударылмайды. Мекеменің үлесі клиент қызметті алған сәтте (бірлік қолданылғанда) есептеліп, осы шотқа аударылады.", "Если владелец счёта не совпадает с БИН, перечисления не будет. Доля заведения начисляется, когда клиент получает услугу (списывается единица), и перечисляется на этот счёт."))}
        </>)}

        {part("docs", <>
          {DOCS.map(([k, kk, ru]) => {
            const x = app?.docs.find((y) => y.kind === k);
            return (
              <div key={k} className="row" style={{ gap: 12 }}>
                <FileText size={18} className="c3" />
                <div className="grow" style={{ minWidth: 0 }}><div className="t-s t-strong">{L(kk, ru)}{k === "halal" && d.kind === "food" ? " *" : k === "bin" || k === "id" ? " *" : ""}</div>
                  <div className="t-cap c3" style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{loading === k ? L("Жүктелуде…", "Загрузка…") : x ? `${x.fileName} · ${(x.size / 1024 / 1024).toFixed(1)} МБ` : L("Файл жоқ", "Файла нет")}</div></div>
                {x && <button className="iconbtn" disabled={busy} onClick={() => void dropDoc(k)} aria-label={L("Файлды өшіру", "Удалить файл")}><Trash2 size={16} /></button>}
                <label className="btn secondary s" style={{ cursor: "pointer" }}><Paperclip size={14} />{x ? L("Ауыстыру", "Заменить") : L("Қосу", "Добавить")}<input type="file" hidden disabled={Boolean(loading)} accept="application/pdf,image/jpeg,image/png" aria-label={L(kk, ru)} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void doc(f, k); }} /></label>
              </div>
            );
          })}
          {note(L("* — міндетті. Халал сертификаты тамақ мекемелеріне керек. PDF, JPG немесе PNG, 5 МБ дейін. Құжаттар тек тексеру үшін қолданылады және клиенттерге көрсетілмейді.", "* — обязательно. Халал-сертификат нужен заведениям общепита. PDF, JPG или PNG, до 5 МБ. Документы используются только для проверки и не показываются клиентам."))}
        </>)}

        {part("terms", <>
          <ul className="t-s" style={{ margin: 0, paddingLeft: 18, display: "grid", gap: 6 }}>
            <li>{L("Пакет ақшасы мекемеге бірлік қолданылған сәтте бөлінеді", "Деньги за пакет распределяются заведению в момент использования единицы")}</li>
            <li>{L("Төлем әр қолдану сәтінде бірден бөлініп, шотқа түседі", "Оплата распределяется сразу при каждом использовании и поступает на счёт")}</li>
            <li>{L("Баға өзгерсе, жаңа бағам тек жаңа пакетке қолданылады", "При изменении цены новая цена применяется только к новым пакетам")}</li>
          </ul>
          <a className="btn secondary s" style={{ alignSelf: "flex-start" }} href={doc7("/docs/venue")} target="_blank" rel="noreferrer"><FileText size={14} />{L("Мекеме шартын толық оқу", "Прочитать договор полностью")}</a>
          {check(d.agreeTerms, (agreeTerms) => up({ agreeTerms }), L("Қолдану шарттарымен және тарифпен келісемін", "Согласен с условиями использования и тарифом"))}
          {check(d.agreePrivacy, (agreePrivacy) => up({ agreePrivacy }), <>{L("Құпиялылық саясатымен келісемін", "Согласен с политикой конфиденциальности")} (<a href={doc7("/docs/privacy")} target="_blank" rel="noreferrer">{L("оқу", "прочитать")}</a>)</>)}
        </>)}

        <div className="card" style={{ position: "sticky", bottom: 12, padding: "12px 16px", boxShadow: "var(--shadow-pop)" }}>
          <div className="row wrap">
            <div className="grow t-s"><b>{left ? L(`Тағы ${left} бөлім қалды`, `Осталось разделов: ${left}`) : L("Бәрі дайын", "Всё готово")}</b>
              <div className={`t-cap ${state === "error" ? "cr" : "c3"}`} role="status">{state === "saving" || state === "wait" ? L("Сақталуда…", "Сохраняем…") : state === "saved" ? L("Сақталды", "Сохранено") : state === "error" ? L("Сақталмады. Интернетті тексеріңіз.", "Не сохранено. Проверьте интернет.") : ""}</div></div>
            {state === "error" && <button className="btn secondary" onClick={() => void flush().catch(() => null)}>{L("Қайта сақтау", "Сохранить снова")}</button>}
            <button className="btn primary" disabled={busy || Boolean(loading)} onClick={send}>{L("Өтінімді жіберу", "Отправить заявку")}</button>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Сан өрісі: жазып жатқан мәтіні сақталады («4,» — әлі сан емес), мәні бөлек */
function Num({ label, value, onChange, max, decimal, placeholder }: { label: string; value: number | undefined; onChange: (v: number | undefined) => void; max: number; decimal?: boolean; placeholder?: string }) {
  const show = (v: number | undefined) => (v == null ? "" : decimal ? String(v).replace(".", ",") : v.toLocaleString("ru-RU").replace(/\s/g, " "));
  const [t, setT] = useState(show(value));
  return <Field label={label}><input inputMode={decimal ? "decimal" : "numeric"} value={t} placeholder={placeholder} maxLength={decimal ? 4 : 16} onBlur={() => setT(show(value))} onChange={(e) => {
    const raw = decimal ? e.target.value.replace(/[^\d.,]/g, "") : e.target.value.replace(/\D/g, "");
    const n = Number(raw.replace(",", ".")); const v = raw === "" || !Number.isFinite(n) ? undefined : Math.min(max, n);
    setT(decimal ? raw : show(v)); onChange(v);
  }} /></Field>;
}

/** Серверлік бақылау саны (БСН, IBAN): мекенжай өзгерсе — қайта сұрайды */
function useCheck<T>(path: string | null): T | null {
  const [r, setR] = useState<{ path: string; v: T } | null>(null);
  useEffect(() => { if (!path) return; let dead = false; api<T>(path).then((v) => { if (!dead) setR({ path, v }); }).catch(() => null); return () => { dead = true; }; }, [path]);
  return r && r.path === path ? r.v : null;
}
