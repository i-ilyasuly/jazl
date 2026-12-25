// Баптаулар (Figma 27): мекеме профилі (иесі), хабарландырулар (әр қызметкерге), тіл мен тақырып, мекемені уақытша тоқтату.
import { useEffect, useState } from "react";
import { ImagePlus, X } from "lucide-react";
import { useL, setLang, useLang } from "../i18n";
import { setTheme, useTheme } from "../theme";
import { Card, Field, Load, Modal, PageHead, Seg, Skeleton, Toggle, useAction } from "../ui";
import { loadStaff, useCurrent, useData, V, type Prefs, type Profile } from "../venue";

export default function Settings() {
  const L = useL();
  const cur = useCurrent()!;
  const owner = cur.role === "owner";
  return (
    <>
      <PageHead title={L("Баптаулар", "Настройки")} sub={cur.venue.name} />
      <div className="grid side-r-wide">
        <div className="col" style={{ gap: 20 }}>
          {owner && <ProfileCard vid={cur.venue.id} />}
          <PrefsCard vid={cur.venue.id} role={cur.role} />
        </div>
        <div className="col" style={{ gap: 20 }}>
          <Appearance />
          {owner && <PauseCard vid={cur.venue.id} />}
        </div>
      </div>
    </>
  );
}

function ProfileCard({ vid }: { vid: string }) {
  const L = useL();
  const q = useData(`prof:${vid}`, () => V.profile(vid));
  return <Card title={L("Мекеме профилі", "Профиль заведения")}><Load q={q} skeleton={<Skeleton rows={4} />}>{(p) => <ProfileForm vid={vid} p={p} onSaved={q.reload} />}</Load></Card>;
}
function ProfileForm({ vid, p, onSaved }: { vid: string; p: Profile; onSaved: () => void }) {
  const L = useL();
  const [about, setAbout] = useState(p.about);
  const [logo, setLogo] = useState(p.logoUrl);
  const [cover, setCover] = useState(p.coverUrl);
  const [gallery, setGallery] = useState(p.gallery ?? []);
  const [tags, setTags] = useState((p.tags ?? []).join(", "));
  const { busy, run } = useAction();
  const up = async (f: File, kind: "logo" | "cover" | "gallery") => run(() => V.media(vid, f, kind));
  const pick = (kind: "logo" | "cover" | "gallery", done: (u: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void up(f, kind).then((u) => u && done(u)); };
  const save = () => run(async () => { await V.saveProfile(vid, { about: about.trim(), logoUrl: logo, coverUrl: cover, gallery, tags: tags.split(",").map((t) => t.trim()).filter(Boolean).slice(0, 6).map((t) => t.slice(0, 20)) }); onSaved(); await loadStaff().catch(() => null); }, L("Профиль сақталды", "Профиль сохранён"));
  const box = { width: 72, height: 72, borderRadius: 14, border: "1px dashed var(--border-strong)", display: "grid", placeItems: "center", cursor: "pointer", color: "var(--text-3)", overflow: "hidden", position: "relative" as const };
  return (
    <>
      <div className="row" style={{ gap: 16, alignItems: "flex-start" }}>
        <div className="col" style={{ gap: 6 }}><span className="t-s c2">{L("Логотип", "Логотип")}</span>
          <label style={box}>{logo ? <img src={logo} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <ImagePlus size={18} />}<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick("logo", setLogo)} /></label></div>
        <div className="col grow" style={{ gap: 6 }}><span className="t-s c2">{L("Мұқаба", "Обложка")}</span>
          <label style={{ ...box, width: "100%", height: 72 }}>{cover ? <img src={cover} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : <ImagePlus size={18} />}<input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick("cover", setCover)} /></label></div>
      </div>
      <Field label={L("Мекеме туралы", "О заведении")} hint={`${about.length}/300`}><textarea rows={3} maxLength={300} value={about} onChange={(e) => setAbout(e.target.value)} /></Field>
      <Field label={L("Белгілер (үтірмен, 6-ға дейін)", "Теги (через запятую, до 6)")}><input value={tags} onChange={(e) => setTags(e.target.value)} placeholder={L("кофе, десерт, Wi-Fi", "кофе, десерты, Wi-Fi")} /></Field>
      <div className="col" style={{ gap: 6 }}><span className="t-s c2">{L("Галерея", "Галерея")} · {gallery.length}/9</span>
        <div className="row wrap" style={{ gap: 8 }}>
          {gallery.map((g, i) => <div key={g} style={{ ...box, border: "1px solid var(--border)" }}><img src={g} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /><button className="iconbtn" style={{ position: "absolute", top: 4, right: 4, width: 22, height: 22 }} onClick={() => setGallery(gallery.filter((_, j) => j !== i))} aria-label={L("Өшіру", "Удалить")}><X size={12} /></button></div>)}
          {gallery.length < 9 && <label style={box}><ImagePlus size={18} /><input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={pick("gallery", (u) => setGallery((g) => [...g, u].slice(0, 9)))} /></label>}
        </div>
      </div>
      <button className="btn primary" style={{ alignSelf: "flex-start" }} disabled={busy} onClick={save}>{L("Сақтау", "Сохранить")}</button>
    </>
  );
}

function PrefsCard({ vid, role }: { vid: string; role: string }) {
  const L = useL();
  const q = useData(`prefs:${vid}`, () => V.prefs(vid));
  const { run } = useAction();
  const [p, setP] = useState<Prefs | null>(null);
  useEffect(() => { if (q.data) setP(q.data); }, [q.data]);
  const set = (k: keyof Prefs, v: boolean) => { if (!p) return; const n = { ...p, [k]: v }; setP(n); void run(() => V.savePrefs(vid, n)).then((r) => { if (r === undefined) setP(p); else q.set(n); }); };
  const items: [keyof Prefs, string, string, string, string][] = [
    ["newOrder", "Жаңа тапсырыс", "Новый заказ", "Клиент тапсырыс бергенде", "Когда клиент оформил заказ"],
    ["orderFailed", "Тапсырыс орындалмады", "Заказ не выполнен", "Клиент келмесе не уақыт өтсе", "Если клиент не пришёл или время вышло"],
    ...(role !== "cashier" ? [
      ["newReview", "Жаңа пікір", "Новый отзыв", "Клиент баға қойғанда", "Когда клиент поставил оценку"],
      ["offerEnding", "Ұсыныс аяқталуға жақын", "Предложение скоро закончится", "Лимит не мерзім бітуге жақын", "Скоро лимит или срок продаж"],
      ["daily", "Күнделікті қорытынды", "Ежедневная сводка", "Әр кеш: қолдану мен табыс", "Каждый вечер: использования и доход"],
    ] as [keyof Prefs, string, string, string, string][] : []),
    ...(role === "owner" ? [["paymentSent", "Төлем жіберілді", "Выплата отправлена", "Ақша шотқа аударылғанда", "Когда деньги переведены на счёт"]] as [keyof Prefs, string, string, string, string][] : []),
  ];
  return (
    <Card title={L("Хабарландырулар", "Уведомления")} extra={<span className="t-cap c3">{L("Telegram / Push", "Telegram / Push")}</span>} pad={false}>
      {p ? items.map(([k, kk, ru, hk, hr]) => (
        <div key={k} className="setting"><div className="grow"><div className="t-s t-strong">{L(kk, ru)}</div><div className="t-cap c3">{L(hk, hr)}</div></div><Toggle on={!!p[k]} onChange={(v) => set(k, v)} label={L(kk, ru)} /></div>
      )) : <Load q={q} skeleton={<Skeleton rows={4} />}>{() => null}</Load>}
      <div className="t-cap c3" style={{ padding: "10px 18px 14px", borderTop: "1px solid var(--border)" }}>
        {L("Telegram байланбаған қызметкерлер хабарламаларды Medeo қосымшасының push хабарландыруынан және осы панельдің қоңырауынан алады.",
          "Сотрудники без привязанного Telegram получают уведомления через push в приложении Medeo и в колокольчике этой панели.")}
      </div>
    </Card>
  );
}

function Appearance() {
  const L = useL(); const lang = useLang(); const theme = useTheme();
  return (
    <Card title={L("Көрініс", "Внешний вид")}>
      <div className="row"><span className="grow t-s">{L("Тіл", "Язык")}</span><Seg value={lang} onChange={setLang} items={[["kk", "Қазақша"], ["ru", "Русский"]]} /></div>
      <div className="row"><span className="grow t-s">{L("Тақырып", "Тема")}</span><Seg value={theme} onChange={setTheme} items={[["light", L("Күндіз", "День")], ["dark", L("Түн", "Ночь")]]} /></div>
    </Card>
  );
}

function PauseCard({ vid }: { vid: string }) {
  const L = useL();
  // Тоқтату ұсыныстарға әсер етеді (мекеме күйіне емес): сатылуда ешбірі жоқ, тоқтатылғаны бар — тоқтаулы
  const offers = useData(`offers:${vid}`, () => V.offers(vid));
  const paused = !!offers.data && offers.data.some((o) => o.status === "paused" && !o.stoppedByAdmin) && !offers.data.some((o) => o.status === "active");
  const [ask, setAsk] = useState(false);
  const { busy, run } = useAction();
  const go = async () => { const r = await run(() => V.pause(vid, !paused), !paused ? L("Мекеме тоқтатылды", "Заведение на паузе") : L("Сатылым қайта қосылды", "Продажи снова включены")); if (r) { setAsk(false); await offers.reload(); } };
  return (
    <Card title={L("Мекемені уақытша тоқтату", "Приостановить заведение")}>
      <div className="t-s c2">{L("Жаңа сатылым тоқтайды. Сатылған пакеттер жарамды, клиенттер қолдана береді.", "Новые продажи остановятся. Проданные пакеты действуют, клиенты продолжают пользоваться.")}</div>
      <button className={`btn ${paused ? "primary" : "danger"}`} style={{ alignSelf: "flex-start" }} onClick={() => (paused ? void go() : setAsk(true))} disabled={busy}>{paused ? L("Сатылымды қайта қосу", "Включить продажи") : L("Тоқтату", "Приостановить")}</button>
      {ask && (
        <Modal title={L("Мекемені тоқтату?", "Приостановить заведение?")} onClose={() => setAsk(false)} footer={<><button className="btn ghost" onClick={() => setAsk(false)}>{L("Болдырмау", "Отмена")}</button><button className="btn danger" disabled={busy} onClick={go}>{L("Тоқтату", "Приостановить")}</button></>}>
          <div className="t-s c2">{L("Барлық белсенді ұсыныс тоқтатылады. Қайта қосқанда тек осылай тоқтатылғандары оралады.", "Все активные предложения встанут на паузу. При включении вернутся только они.")}</div>
        </Modal>
      )}
    </Card>
  );
}
